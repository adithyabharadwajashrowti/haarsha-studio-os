import 'dart:async';
import 'dart:io';

import 'package:just_audio/just_audio.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';
import 'package:uuid/uuid.dart';

import '../../app/env.dart';

/// Voice notes: AAC in .m4a at 32 kbps mono (about 240 KB a minute), stopped at 5 minutes.
class VoiceRecorder {
  final _rec = AudioRecorder();
  DateTime? _started;
  Timer? _limit;
  String? _path;

  Future<bool> start({void Function()? onLimit}) async {
    if (!await _rec.hasPermission()) return false;
    final dir = await getTemporaryDirectory();
    _path = '${dir.path}/${const Uuid().v4()}.m4a';
    await _rec.start(const RecordConfig(encoder: AudioEncoder.aacLc, bitRate: 32000, sampleRate: 22050, numChannels: 1), path: _path!);
    _started = DateTime.now();
    _limit = Timer(Env.maxVoice, () => onLimit?.call());
    return true;
  }

  Duration get elapsed => _started == null ? Duration.zero : DateTime.now().difference(_started!);

  /// The finished note, or null when it was under a second (an accidental tap).
  Future<(File, int)?> stop() async {
    _limit?.cancel();
    final p = await _rec.stop();
    final ms = elapsed.inMilliseconds;
    _started = null;
    if (p == null) return null;
    final f = File(p);
    if (ms < 1000) {
      await f.delete().catchError((_) => f);
      return null;
    }
    return (f, ms > Env.maxVoice.inMilliseconds ? Env.maxVoice.inMilliseconds : ms);
  }

  Future<void> cancel() async {
    _limit?.cancel();
    _started = null;
    final p = await _rec.stop();
    if (p != null) await File(p).delete().catchError((_) => File(p));
  }

  Future<void> dispose() => _rec.dispose();
}

/// One player for the whole app, so starting a voice note stops the one before.
class VoicePlayer {
  VoicePlayer._();
  static final instance = VoicePlayer._();
  final player = AudioPlayer();
  String? playing;

  Future<void> play(String attachmentId, String url) async {
    if (playing == attachmentId && player.playing) {
      await player.pause();
      return;
    }
    if (playing != attachmentId) {
      playing = attachmentId;
      await player.setUrl(url);
    }
    await player.play();
  }
}
