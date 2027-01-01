import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:just_audio/just_audio.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../shared/db/database.dart';
import '../../shared/models/models.dart';
import '../../shared/supabase/client.dart';
import '../calls/call_service.dart';
import '../media/file_links.dart';
import '../media/voice.dart';
import 'message_repository.dart';

/// What one bubble needs, gathered by the chat screen so each bubble does no lookups of its own.
class BubbleData {
  BubbleData(
      {required this.msg,
      required this.mine,
      required this.senderName,
      this.att,
      this.reply,
      this.replyName,
      this.reactions = const {},
      this.receipt,
      this.showName = false,
      this.starred = false,
      this.chatTitle = '',
      this.direct = false});
  final MsgRow msg;
  final bool mine, showName, starred, direct;
  final String chatTitle;
  final String senderName;
  final AttRow? att;
  final MsgRow? reply;
  final String? replyName;
  final Map<String, int> reactions; // emoji -> count
  final Receipt? receipt;
}

class MessageBubble extends ConsumerWidget {
  const MessageBubble({super.key, required this.d, required this.onLongPress, required this.onReplyTap, required this.names});
  final BubbleData d;
  final VoidCallback onLongPress;
  final void Function(String messageId) onReplyTap;
  final Map<String, String> names; // for @mentions

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final m = d.msg, cs = Theme.of(context).colorScheme;
    if (m.kind == 'system') {
      return Center(child: Padding(padding: const EdgeInsets.all(8), child: Text(m.body ?? '', style: Theme.of(context).textTheme.bodySmall)));
    }
    if (m.kind == 'call') return _CallLine(d: d);
    final bg = d.mine ? cs.primaryContainer : cs.surfaceContainerHighest;
    final deleted = m.deletedAt != null;
    final content = <Widget>[
      if (d.showName && !d.mine) Text(d.senderName, style: TextStyle(fontWeight: FontWeight.w600, color: cs.primary, fontSize: 13)),
      if (!deleted && decodeMeta(m.meta)['forwarded'] == true)
        Padding(
          padding: const EdgeInsets.only(bottom: 2),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(Icons.shortcut, size: 14, color: cs.outline),
            const SizedBox(width: 3),
            Text('Forwarded', style: TextStyle(fontSize: 12, fontStyle: FontStyle.italic, color: cs.outline)),
          ]),
        ),
      if (d.reply != null)
        GestureDetector(
          onTap: () => onReplyTap(d.reply!.id),
          child: Container(
            margin: const EdgeInsets.only(bottom: 4),
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(color: cs.surface.withValues(alpha: 0.6), border: Border(left: BorderSide(color: cs.primary, width: 3))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(d.replyName ?? '', style: TextStyle(fontSize: 12, color: cs.primary)),
              Text(previewOf(d.reply!.kind, d.reply!.body, decodeMeta(d.reply!.meta), deleted: d.reply!.deletedAt != null), maxLines: 2, overflow: TextOverflow.ellipsis),
            ]),
          ),
        ),
      if (deleted)
        Text('This message was deleted', style: TextStyle(fontStyle: FontStyle.italic, color: cs.outline))
      else
        ..._body(context, ref),
      const SizedBox(height: 2),
      Row(mainAxisSize: MainAxisSize.min, children: [
        if (d.starred && !deleted) Padding(padding: const EdgeInsets.only(right: 4), child: Icon(Icons.star, size: 12, color: cs.outline, semanticLabel: 'Starred')),
        if (m.editedAt != null && !deleted) Text('edited  ', style: TextStyle(fontSize: 11, color: cs.outline)),
        Text(DateFormat.jm().format(m.createdAt), style: TextStyle(fontSize: 11, color: cs.outline)),
        if (d.mine && d.receipt != null) ...[const SizedBox(width: 4), _tick(d.receipt!, cs)],
      ]),
    ];
    return Align(
      alignment: d.mine ? Alignment.centerRight : Alignment.centerLeft,
      child: GestureDetector(
        onLongPress: deleted ? null : onLongPress,
        child: Column(crossAxisAlignment: d.mine ? CrossAxisAlignment.end : CrossAxisAlignment.start, children: [
          Container(
            constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
            margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
            padding: const EdgeInsets.fromLTRB(10, 6, 10, 6),
            decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: content),
          ),
          if (d.reactions.isNotEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              child: Wrap(spacing: 4, children: [
                for (final e in d.reactions.entries)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                    decoration: BoxDecoration(color: cs.surface, borderRadius: BorderRadius.circular(10), border: Border.all(color: cs.outlineVariant)),
                    child: Text(e.value > 1 ? '${e.key} ${e.value}' : e.key, style: const TextStyle(fontSize: 13)),
                  ),
              ]),
            ),
        ]),
      ),
    );
  }

  List<Widget> _body(BuildContext context, WidgetRef ref) {
    final m = d.msg, meta = decodeMeta(m.meta);
    switch (m.kind) {
      case 'image':
      case 'checkpoint':
        return [
          if (m.kind == 'checkpoint') const Padding(padding: EdgeInsets.only(bottom: 4), child: Text('Site photo for a checkpoint', style: TextStyle(fontSize: 12))),
          if (d.att != null) _Photo(att: d.att!),
          if ((m.body ?? '').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: _MentionText(m.body!, names)),
        ];
      case 'voice':
        return [if (d.att != null) _Voice(att: d.att!)];
      case 'file':
      case 'drawing':
        return [
          if (m.kind == 'drawing')
            Text('Drawing ${meta['no'] ?? ''}  ${meta['rev'] ?? ''}${meta['purpose'] != null ? '  ·  ${meta['purpose']}' : ''}', style: const TextStyle(fontWeight: FontWeight.w600)),
          if (d.att != null) _FileTile(att: d.att!),
          if ((m.body ?? '').isNotEmpty) _MentionText(m.body!, names),
        ];
      case 'approval':
        return [_Approval(d: d)];
      default:
        return [_MentionText(m.body ?? '', names)];
    }
  }

  Widget _tick(Receipt r, ColorScheme cs) => switch (r) {
        Receipt.pending => Icon(Icons.schedule, size: 14, color: cs.outline, semanticLabel: 'Sending'),
        Receipt.failed => Icon(Icons.error_outline, size: 14, color: cs.error, semanticLabel: 'Not sent'),
        Receipt.sent => Icon(Icons.done, size: 14, color: cs.outline, semanticLabel: 'Sent'),
        Receipt.delivered => Icon(Icons.done_all, size: 14, color: cs.outline, semanticLabel: 'Delivered'),
        Receipt.read => const Icon(Icons.done_all, size: 14, color: Colors.lightBlue, semanticLabel: 'Read'),
      };
}

/// Text with @Name shown in bold. Mentions are stored as user ids; the composer writes "@Name" in the text.
class _MentionText extends StatelessWidget {
  const _MentionText(this.text, this.names);
  final String text;
  final Map<String, String> names;
  @override
  Widget build(BuildContext context) {
    final known = names.values.where((n) => n.isNotEmpty).map(RegExp.escape).toList()..sort((a, b) => b.length - a.length);
    if (known.isEmpty) return SelectableText(text);
    final re = RegExp('@(${known.join('|')})');
    final spans = <TextSpan>[];
    var at = 0;
    for (final x in re.allMatches(text)) {
      spans.add(TextSpan(text: text.substring(at, x.start)));
      spans.add(TextSpan(text: x[0], style: TextStyle(fontWeight: FontWeight.w700, color: Theme.of(context).colorScheme.primary)));
      at = x.end;
    }
    spans.add(TextSpan(text: text.substring(at)));
    return SelectableText.rich(TextSpan(style: DefaultTextStyle.of(context).style, children: spans));
  }
}

class _Photo extends ConsumerWidget {
  const _Photo({required this.att});
  final AttRow att;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final ratio = (att.width != null && att.height != null && att.height! > 0) ? att.width! / att.height! : 4 / 3;
    final local = att.localPath != null && File(att.localPath!).existsSync() ? File(att.localPath!) : null;
    Widget img;
    if (local != null) {
      img = Image.file(local, fit: BoxFit.cover);
    } else {
      img = FutureBuilder<String>(
        future: ref.read(fileLinksProvider).url(att.id),
        builder: (_, s) => s.hasData
            ? CachedNetworkImage(imageUrl: s.data!, cacheKey: 'att:${att.id}', fit: BoxFit.cover) // cached by id, not by the expiring link
            : s.hasError
                ? const Center(child: Text('Photo not available'))
                : const Center(child: CircularProgressIndicator(strokeWidth: 2)),
      );
    }
    return GestureDetector(
      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => _PhotoView(att: att, local: local))),
      child: ClipRRect(borderRadius: BorderRadius.circular(8), child: AspectRatio(aspectRatio: ratio.clamp(0.5, 2.0), child: img)),
    );
  }
}

class _PhotoView extends ConsumerWidget {
  const _PhotoView({required this.att, this.local});
  final AttRow att;
  final File? local;
  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        backgroundColor: Colors.black,
        appBar: AppBar(backgroundColor: Colors.black, foregroundColor: Colors.white),
        body: InteractiveViewer(
          maxScale: 6,
          child: Center(
            child: local != null
                ? Image.file(local!)
                : FutureBuilder<String>(
                    future: ref.read(fileLinksProvider).url(att.id),
                    builder: (_, s) => s.hasData ? CachedNetworkImage(imageUrl: s.data!, cacheKey: 'att:${att.id}') : const CircularProgressIndicator(),
                  ),
          ),
        ),
      );
}

class _FileTile extends ConsumerWidget {
  const _FileTile({required this.att});
  final AttRow att;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final kb = att.bytes / 1024;
    return InkWell(
      onTap: () async {
        try {
          final u = await ref.read(fileLinksProvider).url(att.id, download: true); // the studio sees who opened it, and when
          await launchUrl(Uri.parse(u), mode: LaunchMode.externalApplication);
        } catch (e) {
          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(friendlyError(e))));
        }
      },
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.insert_drive_file_outlined, size: 32),
          const SizedBox(width: 8),
          Flexible(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(att.name.isEmpty ? 'Document' : att.name, maxLines: 2, overflow: TextOverflow.ellipsis),
              Text(kb > 1024 ? '${(kb / 1024).toStringAsFixed(1)} MB' : '${kb.round()} KB', style: const TextStyle(fontSize: 12)),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _Voice extends ConsumerStatefulWidget {
  const _Voice({required this.att});
  final AttRow att;
  @override
  ConsumerState<_Voice> createState() => _VoiceState();
}

class _VoiceState extends ConsumerState<_Voice> {
  final p = VoicePlayer.instance;
  @override
  Widget build(BuildContext context) => StreamBuilder<PlayerState>(
        stream: p.player.playerStateStream,
        builder: (_, s) {
          final mine = p.playing == widget.att.id;
          final playing = mine && (s.data?.playing ?? false) && s.data?.processingState != ProcessingState.completed;
          final total = Duration(milliseconds: widget.att.durationMs ?? 0);
          return Row(mainAxisSize: MainAxisSize.min, children: [
            IconButton(
              tooltip: playing ? 'Pause voice note' : 'Play voice note',
              icon: Icon(playing ? Icons.pause : Icons.play_arrow),
              onPressed: () async {
                try {
                  final local = widget.att.localPath;
                  final url = local != null && File(local).existsSync() ? Uri.file(local).toString() : await ref.read(fileLinksProvider).url(widget.att.id);
                  if (mine && s.data?.processingState == ProcessingState.completed) await p.player.seek(Duration.zero);
                  await p.play(widget.att.id, url);
                  if (mounted) setState(() {});
                } catch (e) {
                  if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(friendlyError(e))));
                }
              },
            ),
            SizedBox(
              width: 120,
              child: StreamBuilder<Duration>(
                stream: p.player.positionStream,
                builder: (_, pos) => LinearProgressIndicator(
                    value: mine && total.inMilliseconds > 0 ? (pos.data ?? Duration.zero).inMilliseconds / total.inMilliseconds : 0),
              ),
            ),
            const SizedBox(width: 8),
            Text('${total.inMinutes}:${(total.inSeconds % 60).toString().padLeft(2, '0')}', style: const TextStyle(fontSize: 12)),
          ]);
        },
      );
}

/// "OK to proceed?" Only the studio member it names can answer; everyone sees the answer and when it was given.
class _Approval extends ConsumerWidget {
  const _Approval({required this.d});
  final BubbleData d;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final meta = decodeMeta(d.msg.meta);
    final status = meta['status'] as String? ?? 'pending';
    final me = ref.watch(meIdProvider);
    final cs = Theme.of(context).colorScheme;
    final decided = ts(meta['decided_at']);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [Icon(Icons.task_alt, size: 18, color: cs.primary), const SizedBox(width: 6), const Text('Approval needed', style: TextStyle(fontWeight: FontWeight.w600))]),
      const SizedBox(height: 4),
      Text(d.msg.body ?? ''),
      const SizedBox(height: 6),
      if (status == 'pending' && meta['approver'] == me)
        Row(mainAxisSize: MainAxisSize.min, children: [
          FilledButton(onPressed: () => _decide(context, ref, true), child: const Text('OK, proceed')),
          const SizedBox(width: 8),
          OutlinedButton(onPressed: () => _decide(context, ref, false), child: const Text('Not yet')),
        ])
      else if (status == 'pending')
        Text('Waiting for an answer', style: TextStyle(color: cs.outline))
      else
        Text(
          '${status == 'approved' ? 'Approved' : 'Not approved'}${decided != null ? ' on ${DateFormat.yMMMd().add_jm().format(decided)}' : ''}'
          '${(meta['note'] as String? ?? '').isNotEmpty ? '\n“${meta['note']}”' : ''}',
          style: TextStyle(fontWeight: FontWeight.w600, color: status == 'approved' ? Colors.green.shade700 : cs.error),
        ),
    ]);
  }

  Future<void> _decide(BuildContext context, WidgetRef ref, bool ok) async {
    String? note;
    if (!ok) {
      note = await showDialog<String>(context: context, builder: (c) {
        final t = TextEditingController();
        return AlertDialog(
          title: const Text('What needs to change?'),
          content: TextField(controller: t, maxLength: 300, autofocus: true),
          actions: [TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, t.text), child: const Text('Send'))],
        );
      });
      if (note == null) return;
    }
    try {
      await ref.read(messageRepoProvider).decide(d.msg, ok, note);
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(friendlyError(e))));
    }
  }
}


/// A call's line in the chat: "Voice call · 4:05", "Missed video call", or a Join button while it is going.
class _CallLine extends StatelessWidget {
  const _CallLine({required this.d});
  final BubbleData d;
  @override
  Widget build(BuildContext context) {
    final m = d.msg, meta = decodeMeta(m.meta), cs = Theme.of(context).colorScheme;
    final video = meta['video'] == true, status = '${meta['status'] ?? 'ended'}';
    final secs = meta['seconds'] is int ? meta['seconds'] as int : null;
    final going = status == 'ringing' || status == 'live';
    final what = video ? 'Video call' : 'Voice call';
    final text = switch (status) {
      'missed' => d.mine ? 'No answer · $what' : 'Missed ${what.toLowerCase()}',
      'declined' => d.mine ? 'Declined · $what' : 'You declined · $what',
      'ringing' || 'live' => '$what · ongoing',
      _ => secs == null ? what : '$what · ${secs ~/ 60}:${(secs % 60).toString().padLeft(2, '0')}',
    };
    final missed = status == 'missed' && !d.mine;
    final callId = meta['call_id'] as String?;
    return Align(
      alignment: d.mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        padding: const EdgeInsets.fromLTRB(10, 6, 10, 6),
        decoration: BoxDecoration(color: d.mine ? cs.primaryContainer : cs.surfaceContainerHighest, borderRadius: BorderRadius.circular(12)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(video ? Icons.videocam_outlined : (d.mine ? Icons.call_made : (missed ? Icons.call_missed : Icons.call_received)), size: 18, color: missed ? cs.error : cs.primary),
          const SizedBox(width: 8),
          Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            if (d.showName && !d.mine) Text(d.senderName, style: TextStyle(fontWeight: FontWeight.w600, color: cs.primary, fontSize: 13)),
            Text(text, style: TextStyle(color: missed ? cs.error : null)),
            Text(DateFormat.jm().format(m.createdAt), style: TextStyle(fontSize: 11, color: cs.outline)),
          ]),
          if (going && callId != null) ...[
            const SizedBox(width: 12),
            FilledButton.tonal(
              onPressed: () => context.push(callRoute(callId: callId, conv: m.conversationId, video: video, title: d.chatTitle, join: true, direct: d.direct)),
              child: const Text('Join'),
            ),
          ],
        ]),
      ),
    );
  }
}
