import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../shared/supabase/client.dart';
import '../../shared/sync/outbox.dart';
import '../../shared/widgets/common.dart';
import '../media/compress.dart';

/// The project's open site checkpoints (set by the studio when a drawing is issued for construction).
/// The contractor or whoever is on site sends a photo against each; it reaches the studio's dashboard as "received"
/// for the project lead to approve or send back. Checkpoints come from chat_site_checks (0012), for members only.
final _checksProvider = FutureProvider.autoDispose.family<List<Map<String, dynamic>>, String>((ref, conv) async {
  final r = await ref.watch(sbProvider).rpc('chat_site_checks', params: {'p_conv': conv});
  return (r as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
});

class SiteChecksScreen extends ConsumerWidget {
  const SiteChecksScreen({super.key, required this.conversationId});
  final String conversationId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final checks = ref.watch(_checksProvider(conversationId));
    return Scaffold(
      appBar: AppBar(title: const Text('Site checkpoints')),
      body: checks.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(friendlyError(e)))),
        data: (list) {
          if (list.isEmpty) {
            return const EmptyState(icon: Icons.fact_check_outlined, title: 'Nothing to photograph right now',
                body: 'When the studio issues a drawing for construction, its checkpoints appear here: what to photograph, in order.');
          }
          final byDrawing = <String, List<Map<String, dynamic>>>{};
          for (final c in list) {
            (byDrawing['${c['no']} ${c['title']}'] ??= []).add(c);
          }
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(_checksProvider(conversationId)),
            child: ListView(children: [
              const Padding(
                padding: EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: Text('Send one clear photo for each step, in order. The studio approves it or tells you what to redo.'),
              ),
              for (final e in byDrawing.entries) ...[
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
                  child: Text('${e.key}  ·  ${e.value.first['rev'] ?? ''}', style: Theme.of(context).textTheme.titleSmall),
                ),
                for (final c in e.value) _CheckTile(conv: conversationId, c: c, onSent: () => ref.invalidate(_checksProvider(conversationId))),
              ],
            ]),
          );
        },
      ),
    );
  }
}

class _CheckTile extends ConsumerWidget {
  const _CheckTile({required this.conv, required this.c, required this.onSent});
  final String conv;
  final Map<String, dynamic> c;
  final VoidCallback onSent;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = c['status'] as String? ?? 'Waiting';
    final (label, color) = switch (status) {
      'Received' => ('Sent, waiting for the studio', Theme.of(context).colorScheme.outline),
      'Redo' => ('Do again', Theme.of(context).colorScheme.error),
      _ => ('Photo needed', Theme.of(context).colorScheme.primary),
    };
    final note = (c['note'] as String? ?? '');
    return ListTile(
      leading: CircleAvatar(child: Text('${c['k'] ?? ''}')),
      title: Text(c['t'] as String? ?? ''),
      subtitle: Text(status == 'Redo' && note.isNotEmpty ? '$label: $note' : label, style: TextStyle(color: color)),
      trailing: IconButton(
        tooltip: 'Send a photo',
        icon: const Icon(Icons.photo_camera_outlined),
        onPressed: () => _send(context, ref),
      ),
      onTap: () => _send(context, ref),
    );
  }

  Future<void> _send(BuildContext context, WidgetRef ref) async {
    final x = await ImagePicker().pickImage(source: ImageSource.camera);
    if (x == null) return;
    try {
      final small = await compressPhoto(File(x.path));
      if (!context.mounted) return;
      final caption = await askText(context, 'Add a note (optional)', hint: 'e.g. second coat done', action: 'Send', max: 300);
      await ref.read(outboxProvider).queueCheckpointPhoto(conv,
          file: small.file, sitecheckId: c['id'] as String, caption: caption, width: small.width, height: small.height);
      if (context.mounted) showSnack(context, 'Sent to the studio');
      onSent();
    } catch (e) {
      if (context.mounted) showSnack(context, e.toString().replaceFirst('Exception: ', ''));
    }
  }
}
