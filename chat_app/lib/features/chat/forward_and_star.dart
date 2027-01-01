import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:path_provider/path_provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../shared/db/database.dart';
import '../../shared/models/models.dart';
import '../../shared/supabase/client.dart';
import '../../shared/sync/outbox.dart';
import '../../shared/widgets/common.dart';
import '../conversations/conversations_providers.dart';
import '../media/file_links.dart';

/// Starred messages are this person's own bookmarks (chat_stars: nobody else sees them).
class StarsNotifier extends StateNotifier<Set<String>> {
  StarsNotifier(this.sb) : super(const {}) {
    load();
  }
  final SupabaseClient sb;

  Future<void> load() async {
    if (sb.auth.currentUser == null) return;
    try {
      final rows = await sb.from('chat_stars').select('message_id').limit(2000);
      state = {for (final r in rows) r['message_id'] as String};
    } catch (_) {
      // offline: stars show again once connected
    }
  }

  Future<void> toggle(String messageId) async {
    if (state.contains(messageId)) {
      state = {...state}..remove(messageId);
      await sb.from('chat_stars').delete().eq('message_id', messageId);
    } else {
      state = {...state, messageId};
      await sb.from('chat_stars').insert({'message_id': messageId});
    }
  }
}

final starsProvider = StateNotifierProvider<StarsNotifier, Set<String>>((ref) {
  ref.watch(meIdProvider); // reload for whoever is signed in
  return StarsNotifier(ref.watch(sbProvider));
});

/// Which messages can be forwarded: text, photos, documents and voice notes (not drawings, approvals, site photos or calls,
/// which belong to their project).
bool canForward(MsgRow m) => m.deletedAt == null && const {'text', 'image', 'file', 'voice'}.contains(m.kind);

/// Forward a message to one or more chats. Files are fetched once and sent as new files to each chat, marked "Forwarded".
Future<void> forwardMessage(BuildContext context, WidgetRef ref, MsgRow m, AttRow? att) async {
  final targets = await showModalBottomSheet<List<String>>(
    context: context,
    isScrollControlled: true,
    builder: (_) => FractionallySizedBox(heightFactor: 0.8, child: _PickChats(exclude: m.conversationId)),
  );
  if (targets == null || targets.isEmpty) return;
  final out = ref.read(outboxProvider);
  try {
    if (m.kind == 'text') {
      for (final c in targets) {
        await out.queueText(c, m.body ?? '', meta: const {'forwarded': true});
      }
    } else {
      if (att == null) throw Exception('This file is not on this phone yet. Open the chat once, then try again.');
      File? file;
      if (att.localPath != null && File(att.localPath!).existsSync()) {
        file = File(att.localPath!);
      } else {
        final url = await ref.read(fileLinksProvider).url(att.id, download: true);
        final dir = await getTemporaryDirectory();
        final ext = att.path.contains('.') ? att.path.substring(att.path.lastIndexOf('.')) : '';
        file = File('${dir.path}/fwd-${att.id}$ext');
        final req = await HttpClient().getUrl(Uri.parse(url));
        final res = await req.close();
        if (res.statusCode != 200) throw Exception('Could not fetch the file to forward.');
        await res.pipe(file.openWrite());
      }
      for (final c in targets) {
        await out.queueFile(c,
            kind: m.kind,
            file: file,
            mime: att.mime,
            name: att.name.isEmpty ? 'file' : att.name,
            caption: m.kind == 'voice' ? null : m.body,
            width: att.width,
            height: att.height,
            durationMs: att.durationMs,
            meta: const {'forwarded': true});
      }
    }
    if (context.mounted) showSnack(context, targets.length == 1 ? 'Forwarded' : 'Forwarded to ${targets.length} chats');
  } catch (e) {
    if (context.mounted) showSnack(context, friendlyError(e));
  }
}

class _PickChats extends ConsumerStatefulWidget {
  const _PickChats({required this.exclude});
  final String exclude;
  @override
  ConsumerState<_PickChats> createState() => _PickChatsState();
}

class _PickChatsState extends ConsumerState<_PickChats> {
  final _picked = <String>{};
  String _q = '';
  @override
  Widget build(BuildContext context) {
    final convs = (ref.watch(conversationsProvider).valueOrNull ?? const []).where((c) => !c.hasLeft).toList();
    final people = ref.watch(profilesProvider).valueOrNull ?? const {};
    final members = ref.watch(allMembersProvider).valueOrNull ?? const {};
    final me = ref.watch(meProvider);
    final rows = [
      for (final c in convs)
        (c, conversationName(c, members[c.id] ?? const [], people, me)),
    ].where((r) => _q.isEmpty || r.$2.toLowerCase().contains(_q.toLowerCase())).toList();
    return SafeArea(
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: Row(children: [
            Expanded(child: Text('Forward to', style: Theme.of(context).textTheme.titleLarge)),
            FilledButton(onPressed: _picked.isEmpty ? null : () => Navigator.pop(context, _picked.toList()), child: Text(_picked.length > 1 ? 'Send (${_picked.length})' : 'Send')),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: TextField(decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search chats'), onChanged: (v) => setState(() => _q = v)),
        ),
        Expanded(
          child: ListView(children: [
            for (final r in rows)
              CheckboxListTile(
                value: _picked.contains(r.$1.id),
                onChanged: _picked.length >= 5 && !_picked.contains(r.$1.id)
                    ? null
                    : (v) => setState(() => v == true ? _picked.add(r.$1.id) : _picked.remove(r.$1.id)),
                secondary: Avatar(id: r.$1.id, name: r.$2, group: r.$1.kind != 'direct', path: r.$1.avatarPath),
                title: Text(r.$2, maxLines: 1, overflow: TextOverflow.ellipsis),
                subtitle: r.$1.id == widget.exclude ? const Text('This chat') : null,
              ),
          ]),
        ),
        const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('Up to 5 chats at a time', style: TextStyle(fontSize: 12))),
      ]),
    );
  }
}

/// Every message this person starred, newest first; tap to open its chat.
class StarredScreen extends ConsumerWidget {
  const StarredScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(starsProvider);
    final sb = ref.watch(sbProvider);
    final people = ref.watch(profilesProvider).valueOrNull ?? const {};
    final convs = {for (final c in ref.watch(conversationsProvider).valueOrNull ?? const <ConvRow>[]) c.id: c};
    final members = ref.watch(allMembersProvider).valueOrNull ?? const {};
    final me = ref.watch(meProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Starred messages')),
      body: FutureBuilder(
        future: sb
            .from('chat_stars')
            .select('created_at, chat_messages(id, conversation_id, sender_id, kind, body, meta, created_at, deleted_at)')
            .order('created_at', ascending: false)
            .limit(200),
        builder: (context, snap) {
          if (snap.hasError) return EmptyState(icon: Icons.cloud_off, title: 'Could not load', body: friendlyError(snap.error!));
          if (!snap.hasData) return const Center(child: CircularProgressIndicator());
          final rows = [for (final r in snap.data!) if (r['chat_messages'] is Map) Map<String, dynamic>.from(r['chat_messages'] as Map)];
          if (rows.isEmpty) return const EmptyState(icon: Icons.star_border, title: 'No starred messages', body: 'Press and hold a message, then tap Star to keep it here.');
          return ListView.separated(
            itemCount: rows.length,
            separatorBuilder: (_, __) => const Divider(height: 1),
            itemBuilder: (_, i) {
              final m = rows[i];
              final c = convs[m['conversation_id']];
              final chat = c == null ? 'Chat' : conversationName(c, members[c.id] ?? const [], people, me);
              final who = m['sender_id'] == me ? 'You' : (people[m['sender_id']]?.displayName ?? '');
              final meta = m['meta'] is Map ? Map<String, dynamic>.from(m['meta'] as Map) : <String, dynamic>{};
              return ListTile(
                leading: const Icon(Icons.star),
                title: Text(previewOf('${m['kind']}', m['body'] as String?, meta, deleted: m['deleted_at'] != null), maxLines: 3, overflow: TextOverflow.ellipsis),
                subtitle: Text('$who · $chat · ${shortTime(DateTime.tryParse('${m['created_at']}')?.toLocal())}'),
                onTap: () => context.push('/c/${m['conversation_id']}'),
              );
            },
          );
        },
      ),
    );
  }
}
