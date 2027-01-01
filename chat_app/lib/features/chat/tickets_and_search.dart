import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../shared/db/database.dart';
import '../../shared/models/models.dart';
import '../../shared/supabase/client.dart';
import '../../shared/supabase/rpc.dart';
import '../../shared/widgets/common.dart';
import '../conversations/conversations_providers.dart';
import 'message_repository.dart';

/// Tasks raised by @mentions in this chat. Each starts "open", becomes "seen" when the person opens it,
/// and "done" when they say so. The studio follows these up in the morning review.
final _ticketsProvider = FutureProvider.autoDispose.family<List<Map<String, dynamic>>, String>((ref, conv) async =>
    await ref.watch(sbProvider).from('chat_tickets').select('id, message_id, assignee_id, status, created_at, seen_at, done_at').eq('conversation_id', conv).order('created_at', ascending: false).limit(200));

class TicketsScreen extends ConsumerWidget {
  const TicketsScreen({super.key, required this.conversationId});
  final String conversationId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tickets = ref.watch(_ticketsProvider(conversationId));
    final people = ref.watch(profilesProvider).valueOrNull ?? const {};
    final me = ref.watch(meProvider);
    final rpc = ChatRpc(ref.read(sbProvider));
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(title: const Text('Tasks from @mentions'), bottom: const TabBar(tabs: [Tab(text: 'Open'), Tab(text: 'Done')])),
        body: tickets.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => Center(child: Text(friendlyError(e))),
          data: (all) {
            Widget list(bool done) {
              final xs = all.where((t) => (t['status'] == 'done') == done).toList();
              if (xs.isEmpty) return EmptyState(icon: Icons.assignment_turned_in_outlined, title: done ? 'Nothing finished yet' : 'No open tasks', body: 'Type @ and a name in a message to give someone a task.');
              return RefreshIndicator(
                onRefresh: () async => ref.invalidate(_ticketsProvider(conversationId)),
                child: ListView(children: [
                  for (final t in xs)
                    FutureBuilder<MsgRow?>(
                      future: ref.read(dbProvider).message(t['message_id'] as String),
                      builder: (_, s) {
                        final m = s.data;
                        final mineToDo = t['assignee_id'] == me;
                        return ListTile(
                          leading: Avatar(id: t['assignee_id'] as String, name: people[t['assignee_id']]?.displayName ?? '?', size: 32),
                          title: Text(m == null ? 'Message' : previewOf(m.kind, m.body, decodeMeta(m.meta), deleted: m.deletedAt != null), maxLines: 2, overflow: TextOverflow.ellipsis),
                          subtitle: Text('${people[t['assignee_id']]?.displayName ?? ''} · ${t['status']} · ${shortTime(ts(t['created_at']))}'),
                          trailing: mineToDo && t['status'] != 'done'
                              ? TextButton(
                                  onPressed: () async {
                                    try {
                                      await rpc.ticket(t['id'] as String, 'done');
                                      ref.invalidate(_ticketsProvider(conversationId));
                                    } catch (e) {
                                      if (context.mounted) showSnack(context, friendlyError(e));
                                    }
                                  },
                                  child: const Text('Mark done'),
                                )
                              : null,
                          onTap: () async {
                            if (mineToDo && t['status'] == 'open') {
                              await rpc.ticket(t['id'] as String, 'seen').catchError((_) {});
                              ref.invalidate(_ticketsProvider(conversationId));
                            }
                          },
                        );
                      },
                    ),
                ]),
              );
            }

            return TabBarView(children: [list(false), list(true)]);
          },
        ),
      ),
    );
  }
}

class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen({super.key, required this.conversationId});
  final String conversationId;
  @override
  ConsumerState<SearchScreen> createState() => _SearchState();
}

class _SearchState extends ConsumerState<SearchScreen> {
  List<({String body, String sender, DateTime? at})> _results = const [];
  bool _busy = false, _searchedServer = false;
  String _searched = ''; // the words the results on screen are for ('' = nothing searched yet)
  int _runNo = 0; // only the latest search may fill the screen, so a slow earlier one cannot overwrite it

  Future<void> _run(String q) async {
    q = q.trim();
    final no = ++_runNo;
    if (q.length < 2) {
      return setState(() {
        _results = const [];
        _searched = '';
        _busy = false;
      });
    }
    final people = ref.read(profilesProvider).valueOrNull ?? const {};
    setState(() => _busy = true);
    final local = await ref.read(dbProvider).searchLocal(widget.conversationId, q);
    var out = [for (final m in local) (body: m.body ?? '', sender: people[m.senderId]?.displayName ?? '', at: m.createdAt as DateTime?)];
    var server = false;
    if (local.length < 20) {
      // older messages may not be on this phone yet
      try {
        final remote = await ref.read(messageRepoProvider).searchServer(widget.conversationId, q);
        final seen = {for (final m in local) m.id};
        out = [
          ...out,
          for (final r in remote)
            if (!seen.contains(r['id'])) (body: r['body'] as String? ?? '', sender: people[r['sender_id']]?.displayName ?? '', at: ts(r['created_at'])),
        ];
        server = true;
      } catch (_) {}
    }
    if (mounted && no == _runNo) {
      setState(() {
        _results = out;
        _searched = q;
        _searchedServer = server;
        _busy = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: TextField(autofocus: true, decoration: const InputDecoration(hintText: 'Search messages', border: InputBorder.none), onSubmitted: _run, onChanged: (v) => v.trim().length >= 3 || v.trim().isEmpty ? _run(v) : null)),
        body: _busy
            ? const Center(child: CircularProgressIndicator())
            : _results.isEmpty && _searched.isEmpty
                ? const EmptyState(icon: Icons.search, title: 'Search this chat', body: 'Type at least two letters.')
                : _results.isEmpty
                    ? EmptyState(
                        icon: Icons.search_off,
                        title: 'No messages match “$_searched”',
                        body: _searchedServer ? 'Try other words.' : 'Only messages on this phone were searched; older ones need a connection.')
                : ListView(children: [
                    for (final r in _results) ListTile(title: Text(r.body, maxLines: 3, overflow: TextOverflow.ellipsis), subtitle: Text('${r.sender} · ${shortTime(r.at)}')),
                    if (!_searchedServer) const Padding(padding: EdgeInsets.all(16), child: Text('Showing messages on this phone.', textAlign: TextAlign.center)),
                  ]),
      );
}
