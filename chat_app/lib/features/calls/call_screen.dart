import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_ringtone_player/flutter_ringtone_player.dart';
import 'package:go_router/go_router.dart';
import 'package:livekit_client/livekit_client.dart';

import '../../shared/supabase/client.dart';
import '../../shared/widgets/common.dart';
import 'call_service.dart';

enum _Stage { ringingIn, starting, ringingOut, connecting, live, ended }

/// One call screen for voice and video, 1:1 and group. Incoming: Accept / Decline. Outgoing: rings for 45 seconds,
/// then ends as "no answer". Mute, speaker, camera on/off, front/back camera, hang up.
class CallScreen extends ConsumerStatefulWidget {
  const CallScreen({super.key, this.callId, required this.conversationId, required this.video, this.title = '', this.incoming = false, this.join = false, this.direct = false});
  final String? callId;
  final String conversationId, title;
  final bool video, incoming, join, direct;
  @override
  ConsumerState<CallScreen> createState() => _CallState();
}

class _CallState extends ConsumerState<CallScreen> {
  late _Stage _stage = widget.incoming ? _Stage.ringingIn : (widget.join ? _Stage.connecting : _Stage.starting);
  String? _callId;
  Room? _room;
  EventsListener<RoomEvent>? _listener;
  StreamSubscription<(String, String)>? _events;
  Timer? _noAnswer, _clock;
  DateTime? _since;
  bool _mic = true, _speaker = false, _camera = false, _front = true, _hadSomeone = false, _leaving = false;
  String _note = '';

  CallService get _svc => ref.read(callServiceProvider);

  @override
  void initState() {
    super.initState();
    _callId = widget.callId;
    _camera = widget.video;
    _speaker = widget.video;
    _svc.activeCall = _callId;
    _events = _svc.events.listen((e) {
      if (e.$2 != _callId) return;
      if (e.$1 == 'ended') _finish(_hadSomeone ? 'Call ended' : (widget.incoming ? 'Missed call' : 'No answer'), tellServer: false);
    });
    if (widget.incoming) {
      FlutterRingtonePlayer().playRingtone(looping: true, asAlarm: false);
    } else if (widget.join) {
      _joinAndConnect();
    } else {
      _startOutgoing();
    }
  }

  Future<void> _startOutgoing() async {
    try {
      _callId = await _svc.start(widget.conversationId, video: widget.video);
      _svc.activeCall = _callId;
      setState(() => _stage = _Stage.ringingOut);
      _noAnswer = Timer(const Duration(seconds: 45), () {
        if (!_hadSomeone) _finish('No answer');
      });
      await _connect();
    } catch (e) {
      _finish(friendlyError(e), tellServer: false);
    }
  }

  Future<void> _accept() async {
    FlutterRingtonePlayer().stop();
    setState(() => _stage = _Stage.connecting);
    await _joinAndConnect();
  }

  Future<void> _joinAndConnect() async {
    try {
      await _svc.join(_callId!);
      await _connect();
    } catch (e) {
      _finish(friendlyError(e), tellServer: false);
    }
  }

  Future<void> _decline() async {
    FlutterRingtonePlayer().stop();
    final id = _callId;
    if (id != null) unawaited(_svc.leave(id, decline: true).catchError((_) {}));
    _finish('Declined', tellServer: false);
  }

  Future<void> _connect() async {
    final t = await _svc.ticket(_callId!);
    final room = Room(roomOptions: const RoomOptions(adaptiveStream: true, dynacast: true));
    final l = room.createListener();
    l
      ..on<ParticipantConnectedEvent>((_) => _someoneHere())
      ..on<TrackSubscribedEvent>((_) => _someoneHere())
      ..on<TrackUnsubscribedEvent>((_) => _refresh())
      ..on<TrackMutedEvent>((_) => _refresh())
      ..on<TrackUnmutedEvent>((_) => _refresh())
      ..on<ParticipantDisconnectedEvent>((_) {
        _refresh();
        // a 1:1 call ends when the other person hangs up; a group call goes on until you leave
        if (widget.direct && room.remoteParticipants.isEmpty && _hadSomeone) _finish('Call ended');
      })
      ..on<RoomDisconnectedEvent>((_) {
        if (!_leaving) _finish('Call ended');
      });
    _room = room;
    _listener = l;
    await room.connect(t.url, t.token);
    await room.localParticipant?.setMicrophoneEnabled(true);
    if (widget.video) await room.localParticipant?.setCameraEnabled(true);
    await Hardware.instance.setSpeakerphoneOn(_speaker);
    if (room.remoteParticipants.isNotEmpty) _someoneHere();
    if (mounted && _stage == _Stage.connecting && widget.join) setState(() => _stage = room.remoteParticipants.isEmpty ? _Stage.ringingOut : _Stage.live);
    _refresh();
  }

  void _someoneHere() {
    if (!_hadSomeone) {
      _hadSomeone = true;
      _noAnswer?.cancel();
      _since = DateTime.now();
      _clock = Timer.periodic(const Duration(seconds: 1), (_) => _refresh());
    }
    if (mounted) setState(() => _stage = _Stage.live);
  }

  void _refresh() {
    if (mounted) setState(() {});
  }

  Future<void> _finish(String note, {bool tellServer = true}) async {
    if (_leaving) return;
    _leaving = true;
    FlutterRingtonePlayer().stop();
    _noAnswer?.cancel();
    _clock?.cancel();
    final id = _callId;
    if (tellServer && id != null) unawaited(_svc.leave(id).catchError((_) {}));
    final room = _room;
    _room = null;
    await _listener?.dispose();
    if (room != null) {
      await room.disconnect().catchError((_) {});
      await room.dispose().catchError((_) {});
    }
    if (_svc.activeCall == id) _svc.activeCall = null;
    if (!mounted) return;
    setState(() {
      _stage = _Stage.ended;
      _note = note;
    });
    await Future<void>.delayed(const Duration(milliseconds: 1200));
    if (mounted && context.canPop()) {
      context.pop();
    } else if (mounted) {
      context.go('/c/${widget.conversationId}');
    }
  }

  @override
  void dispose() {
    _events?.cancel();
    if (!_leaving) {
      // the screen closed some other way (back gesture): hang up properly
      final id = _callId;
      FlutterRingtonePlayer().stop();
      _noAnswer?.cancel();
      _clock?.cancel();
      if (id != null) unawaited(_svc.leave(id, decline: _stage == _Stage.ringingIn).catchError((_) {}));
      final room = _room;
      _listener?.dispose();
      if (room != null) unawaited(room.disconnect().then((_) => room.dispose()).catchError((_) {}));
      if (_svc.activeCall == id) _svc.activeCall = null;
    }
    super.dispose();
  }

  String get _status => switch (_stage) {
        _Stage.ringingIn => widget.video ? 'Incoming video call' : 'Incoming voice call',
        _Stage.starting => 'Calling…',
        _Stage.ringingOut => 'Ringing…',
        _Stage.connecting => 'Connecting…',
        _Stage.live => _since == null ? '' : _duration(DateTime.now().difference(_since!)),
        _Stage.ended => _note,
      };

  static String _duration(Duration d) {
    final h = d.inHours, m = d.inMinutes % 60, s = d.inSeconds % 60;
    String two(int n) => n.toString().padLeft(2, '0');
    return h > 0 ? '$h:${two(m)}:${two(s)}' : '${two(m)}:${two(s)}';
  }

  @override
  Widget build(BuildContext context) {
    final room = _room;
    final remotes = room?.remoteParticipants.values.toList() ?? const <RemoteParticipant>[];
    final localVideo = room?.localParticipant?.videoTrackPublications.where((p) => !p.muted).map((p) => p.track).whereType<VideoTrack>().firstOrNull;
    return PopScope(
      canPop: _stage == _Stage.ended,
      child: Scaffold(
        backgroundColor: const Color(0xFF1F2A24),
        body: SafeArea(
          child: Stack(children: [
            Positioned.fill(child: _remoteArea(remotes)),
            if (localVideo != null && _camera)
              Positioned(
                right: 12,
                top: 12,
                width: 110,
                height: 160,
                child: ClipRRect(borderRadius: BorderRadius.circular(10), child: VideoTrackRenderer(localVideo)),
              ),
            Positioned(
              left: 0,
              right: 0,
              top: 24,
              child: Column(children: [
                if (remotes.isEmpty || !_anyVideo(remotes)) ...[
                  Avatar(id: widget.conversationId, name: widget.title, size: 96, group: !widget.direct),
                  const SizedBox(height: 16),
                ],
                Text(widget.title.isEmpty ? 'Call' : widget.title,
                    textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                Text(_status, style: const TextStyle(color: Colors.white70, fontSize: 15)),
              ]),
            ),
            Positioned(left: 0, right: 0, bottom: 28, child: _controls()),
          ]),
        ),
      ),
    );
  }

  static bool _anyVideo(List<RemoteParticipant> rs) => rs.any((p) => p.videoTrackPublications.any((t) => t.subscribed && !t.muted && t.track != null));

  Widget _remoteArea(List<RemoteParticipant> remotes) {
    final tiles = <Widget>[];
    for (final p in remotes) {
      final v = p.videoTrackPublications.where((t) => t.subscribed && !t.muted).map((t) => t.track).whereType<VideoTrack>().firstOrNull;
      if (v != null) {
        tiles.add(Stack(children: [
          Positioned.fill(child: VideoTrackRenderer(v)),
          Positioned(left: 8, bottom: 8, child: Text(p.name.isEmpty ? p.identity : p.name, style: const TextStyle(color: Colors.white, shadows: [Shadow(blurRadius: 4)]))),
        ]));
      }
    }
    if (tiles.isEmpty) {
      if (remotes.length > 1 || (!widget.direct && remotes.isNotEmpty)) {
        return Padding(
          padding: const EdgeInsets.only(top: 220, bottom: 140),
          child: Wrap(alignment: WrapAlignment.center, spacing: 16, runSpacing: 16, children: [
            for (final p in remotes)
              Column(mainAxisSize: MainAxisSize.min, children: [
                Avatar(id: p.identity, name: p.name.isEmpty ? '?' : p.name, size: 56),
                const SizedBox(height: 4),
                Row(mainAxisSize: MainAxisSize.min, children: [
                  if (p.isMuted) const Icon(Icons.mic_off, size: 14, color: Colors.white54),
                  Text(p.name, style: const TextStyle(color: Colors.white70, fontSize: 12)),
                ]),
              ]),
          ]),
        );
      }
      return const SizedBox.shrink();
    }
    if (tiles.length == 1) return tiles.first;
    return GridView.count(crossAxisCount: 2, childAspectRatio: 0.75, children: tiles);
  }

  Widget _controls() {
    if (_stage == _Stage.ringingIn) {
      return Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
        _round(Icons.call_end, 'Decline', Colors.red, _decline),
        _round(widget.video ? Icons.videocam : Icons.call, 'Accept', Colors.green, _accept),
      ]);
    }
    if (_stage == _Stage.ended) return const SizedBox.shrink();
    final lp = _room?.localParticipant;
    return Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
      _round(_mic ? Icons.mic : Icons.mic_off, _mic ? 'Mute' : 'Unmute', Colors.white24, lp == null ? null : () async {
        _mic = !_mic;
        await lp.setMicrophoneEnabled(_mic);
        _refresh();
      }),
      _round(_speaker ? Icons.volume_up : Icons.hearing, _speaker ? 'Speaker' : 'Phone', Colors.white24, () async {
        _speaker = !_speaker;
        await Hardware.instance.setSpeakerphoneOn(_speaker);
        _refresh();
      }),
      _round(_camera ? Icons.videocam : Icons.videocam_off, 'Camera', Colors.white24, lp == null ? null : () async {
        _camera = !_camera;
        await lp.setCameraEnabled(_camera);
        _refresh();
      }),
      if (_camera)
        _round(Icons.cameraswitch_outlined, 'Flip', Colors.white24, () async {
          final t = lp?.videoTrackPublications.map((p) => p.track).whereType<LocalVideoTrack>().firstOrNull;
          if (t == null) return;
          _front = !_front;
          await t.restartTrack(CameraCaptureOptions(cameraPosition: _front ? CameraPosition.front : CameraPosition.back));
          _refresh();
        }),
      _round(Icons.call_end, 'End', Colors.red, () => _finish('Call ended')),
    ]);
  }

  Widget _round(IconData icon, String label, Color bg, VoidCallback? onTap) => Column(mainAxisSize: MainAxisSize.min, children: [
        Material(
          color: bg,
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onTap,
            child: Padding(padding: const EdgeInsets.all(16), child: Icon(icon, color: Colors.white, size: 28, semanticLabel: label)),
          ),
        ),
        const SizedBox(height: 6),
        Text(label, style: const TextStyle(color: Colors.white70, fontSize: 12)),
      ]);
}
