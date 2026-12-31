import 'package:drift/drift.dart' hide Column;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../shared/db/database.dart';
import '../../shared/models/models.dart';
import '../../shared/supabase/client.dart';
import '../../shared/widgets/common.dart';
import '../media/file_links.dart';

/// Every drawing the studio has sent to this chat, newest revision first: what the client and the site build from.
/// Advance copies say so (they carry a "not for construction" stamp). Opening one is recorded for the studio.
final _drawingsProvider = StreamProvider.family<List<MsgRow>, String>((ref, conv) {
  final db = ref.watch(dbProvider);
  return (db.select(db.msgs)
        ..where((m) => m.conversationId.equals(conv) & m.kind.equals('drawing') & m.deletedAt.isNull())
        ..orderBy([(m) => OrderingTerm.desc(m.seq)]))
      .watch();
});

class DrawingsScreen extends ConsumerWidget {
  const DrawingsScreen({super.key, required this.conversationId});
  final String conversationId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final list = ref.watch(_drawingsProvider(conversationId)).valueOrNull ?? const [];
    // one line per drawing: its latest revision, with the earlier ones listed under it
    final latest = <String, MsgRow>{}, older = <String, List<MsgRow>>{};
    for (final m in list) {
      final no = decodeMeta(m.meta)['no'] as String? ?? m.id;
      if (!latest.containsKey(no)) {
        latest[no] = m;
      } else {
        (older[no] ??= []).add(m);
      }
    }
    return Scaffold(
      appBar: AppBar(title: const Text('Drawings')),
      body: latest.isEmpty
          ? const EmptyState(icon: Icons.architecture, title: 'No drawings yet', body: 'Drawings the studio sends to this chat are listed here, latest revision first.')
          : ListView(children: [
              for (final e in latest.entries) _DrawingTile(m: e.value, older: older[e.key] ?? const []),
            ]),
    );
  }
}

class _DrawingTile extends ConsumerWidget {
  const _DrawingTile({required this.m, required this.older});
  final MsgRow m;
  final List<MsgRow> older;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final meta = decodeMeta(m.meta);
    final purpose = meta['purpose'] as String? ?? '';
    final advance = purpose != 'GFC';
    return ExpansionTile(
      leading: Icon(advance ? Icons.description_outlined : Icons.verified_outlined, color: advance ? Theme.of(context).colorScheme.outline : Colors.green.shade700),
      title: Text('${meta['no'] ?? ''}  ${meta['rev'] ?? ''}'),
      subtitle: Text(advance ? 'Advance copy, not for construction · ${shortTime(m.createdAt)}' : 'For construction · ${shortTime(m.createdAt)}'),
      trailing: IconButton(icon: const Icon(Icons.open_in_new), tooltip: 'Open', onPressed: () => _open(context, ref, m)),
      children: [
        if ((m.body ?? '').isNotEmpty) ListTile(title: Text(m.body!)),
        for (final o in older)
          ListTile(
            dense: true,
            title: Text('Earlier: ${decodeMeta(o.meta)['rev'] ?? ''}'),
            subtitle: Text('Replaced by ${meta['rev'] ?? 'a newer revision'}. Do not build from this one.'),
            onTap: () => _open(context, ref, o),
          ),
      ],
    );
  }

  Future<void> _open(BuildContext context, WidgetRef ref, MsgRow m) async {
    if (m.attachmentId == null) return;
    try {
      final u = await ref.read(fileLinksProvider).url(m.attachmentId!, download: true);
      await launchUrl(Uri.parse(u), mode: LaunchMode.externalApplication);
    } catch (e) {
      if (context.mounted) showSnack(context, friendlyError(e));
    }
  }
}
