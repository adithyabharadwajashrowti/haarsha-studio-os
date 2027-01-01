import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../shared/supabase/client.dart';
import '../../shared/supabase/rpc.dart';
import '../../shared/sync/sync_engine.dart';
import '../../shared/widgets/common.dart';
import '../auth/auth_repository.dart';
import 'conversations_providers.dart';

class ConversationsScreen extends ConsumerStatefulWidget {
  const ConversationsScreen({super.key});
  @override
  ConsumerState<ConversationsScreen> createState() => _ConversationsState();
}

class _ConversationsState extends ConsumerState<ConversationsScreen> with WidgetsBindingObserver {
  Timer? _poll;
  String _q = '';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _refresh();
    // new chats are rare; a light check every minute while the list is on screen is enough
    _poll = Timer.periodic(const Duration(seconds: 60), (_) => _refresh());
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed) _refresh();
  }

  Future<void> _refresh() => ref.read(syncProvider).syncConversations().catchError((_) {});

  @override
  void dispose() {
    _poll?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final convs = ref.watch(conversationsProvider).valueOrNull ?? const [];
    final members = ref.watch(allMembersProvider).valueOrNull ?? const {};
    final people = ref.watch(profilesProvider).valueOrNull ?? const {};
    final me = ref.watch(meProvider);
    final studio = ref.watch(isStudioProvider);
    final shown = convs.where((c) {
      if (_q.isEmpty) return true;
      return conversationName(c, members[c.id] ?? const [], people, me).toLowerCase().contains(_q.toLowerCase());
    }).toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Chats'),
        actions: [
          IconButton(tooltip: 'Starred messages', icon: const Icon(Icons.star_border), onPressed: () => context.push('/starred')),
          IconButton(tooltip: 'Settings', icon: const Icon(Icons.settings_outlined), onPressed: () => context.push('/settings')),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(56),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
            child: TextField(
              decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search chats', isDense: true),
              onChanged: (v) => setState(() => _q = v.trim()),
            ),
          ),
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.edit_outlined),
        label: Text(studio ? 'New chat' : 'Message the studio'),
        onPressed: () => context.push('/new'),
      ),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: shown.isEmpty
            ? ListView(children: [
                const SizedBox(height: 80),
                EmptyState(
                  icon: Icons.forum_outlined,
                  title: _q.isEmpty ? 'No chats yet' : 'No chat matches “$_q”',
                  body: _q.isEmpty ? (studio ? 'Start a project chat or message someone you work with.' : 'When the studio adds you to a project, its chat appears here.') : 'Try another name.',
                ),
              ])
            : ListView.separated(
                itemCount: shown.length,
                separatorBuilder: (_, __) => const Divider(height: 1, indent: 72),
                itemBuilder: (_, i) {
                  final c = shown[i];
                  final unread = ref.watch(unreadProvider(c));
                  final name = conversationName(c, members[c.id] ?? const [], people, me);
                  final muted = c.mutedUntil != null && c.mutedUntil!.isAfter(DateTime.now());
                  return ListTile(
                    leading: Avatar(id: c.id, name: name, group: c.kind != 'direct', path: conversationPhoto(c, members[c.id] ?? const [], people, me)),
                    title: Row(children: [
                      if (c.kind == 'project') const Padding(padding: EdgeInsets.only(right: 4), child: Icon(Icons.architecture, size: 16)),
                      Expanded(child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis)),
                    ]),
                    subtitle: Text(c.preview, maxLines: 1, overflow: TextOverflow.ellipsis),
                    trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Text(shortTime(c.lastMessageAt), style: Theme.of(context).textTheme.bodySmall),
                      const SizedBox(height: 4),
                      if (unread > 0)
                        Badge(label: Text('$unread'), backgroundColor: muted ? Theme.of(context).colorScheme.outline : null)
                      else if (muted)
                        const Icon(Icons.notifications_off_outlined, size: 16),
                    ]),
                    onTap: () => context.push('/c/${c.id}'),
                  );
                },
              ),
      ),
    );
  }
}

/// Start a chat. Studio staff: a 1:1, a group or a project chat, and invites for outside people.
/// Clients and contractors: a 1:1 with someone they already share a chat with (the database checks this).
class NewChatScreen extends ConsumerStatefulWidget {
  const NewChatScreen({super.key});
  @override
  ConsumerState<NewChatScreen> createState() => _NewChatState();
}

class _NewChatState extends ConsumerState<NewChatScreen> {
  final _picked = <String>{};
  final _title = TextEditingController(), _project = TextEditingController();
  String _kind = 'direct';
  bool _busy = false;

  Future<void> _create() async {
    final rpc = ChatRpc(ref.read(sbProvider));
    setState(() => _busy = true);
    try {
      final String id;
      if (_kind == 'direct') {
        if (_picked.length != 1) return showSnack(context, 'Choose one person.');
        id = await rpc.startDirect(_picked.first);
      } else {
        if (_title.text.trim().isEmpty) return showSnack(context, 'Give the chat a name.');
        if (_kind == 'project' && _project.text.trim().isEmpty) return showSnack(context, 'Enter the Studio OS project id.');
        id = await rpc.createGroup(kind: _kind, title: _title.text, projectId: _kind == 'project' ? _project.text.trim() : null, members: _picked.toList());
      }
      await ref.read(syncProvider).syncConversations();
      if (mounted) context.pushReplacement('/c/$id');
    } catch (e) {
      if (mounted) showSnack(context, friendlyError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final studio = ref.watch(isStudioProvider);
    final me = ref.watch(meProvider);
    final people = (ref.watch(profilesProvider).valueOrNull ?? const {}).values.where((p) => p.id != me && !p.deleted).toList()
      ..sort((a, b) => a.displayName.compareTo(b.displayName));
    return Scaffold(
      appBar: AppBar(title: const Text('New chat'), actions: [
        if (studio) TextButton(onPressed: () => context.push('/invite-someone'), child: const Text('Invite someone')),
      ]),
      body: Column(children: [
        if (studio)
          Padding(
            padding: const EdgeInsets.all(12),
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'direct', label: Text('One person')),
                ButtonSegment(value: 'group', label: Text('Group')),
                ButtonSegment(value: 'project', label: Text('Project')),
              ],
              selected: {_kind},
              onSelectionChanged: (s) => setState(() {
                _kind = s.first;
                if (_kind == 'direct' && _picked.length > 1) _picked.clear();
              }),
            ),
          ),
        if (_kind != 'direct')
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Column(children: [
              TextField(controller: _title, maxLength: 80, decoration: const InputDecoration(labelText: 'Chat name, e.g. Sandeep Reddy residence – site')),
              if (_kind == 'project') TextField(controller: _project, decoration: const InputDecoration(labelText: 'Studio OS project id')),
            ]),
          ),
        Expanded(
          child: people.isEmpty
              ? const EmptyState(icon: Icons.person_search_outlined, title: 'Nobody here yet', body: 'People appear once you share a chat with them.')
              : ListView(children: [
                  for (final p in people)
                    CheckboxListTile(
                      value: _picked.contains(p.id),
                      secondary: Avatar(id: p.id, name: p.displayName, path: p.avatarPath),
                      title: Text(p.displayName),
                      subtitle: Text([p.company, p.kind == 'studio' ? 'Studio' : p.kind].where((x) => x.isNotEmpty).join(', ')),
                      onChanged: (v) => setState(() {
                        if (_kind == 'direct') _picked.clear();
                        v == true ? _picked.add(p.id) : _picked.remove(p.id);
                      }),
                    ),
                ]),
        ),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: SizedBox(width: double.infinity, child: FilledButton(onPressed: _busy ? null : _create, child: Text(_kind == 'direct' ? 'Open chat' : 'Create chat'))),
          ),
        ),
      ]),
    );
  }
}

/// Studio only: a one-time code for one email. The code is shown once; the database keeps only its hash.
class InviteSomeoneScreen extends ConsumerStatefulWidget {
  const InviteSomeoneScreen({super.key, this.conversationId});
  final String? conversationId;
  @override
  ConsumerState<InviteSomeoneScreen> createState() => _InviteSomeoneState();
}

class _InviteSomeoneState extends ConsumerState<InviteSomeoneScreen> {
  final _email = TextEditingController(), _company = TextEditingController();
  String _kind = 'client';
  String? _code;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Invite someone')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          DropdownButtonFormField<String>(
            value: _kind,
            decoration: const InputDecoration(labelText: 'They are a'),
            items: const [
              DropdownMenuItem(value: 'client', child: Text('Client')),
              DropdownMenuItem(value: 'contractor', child: Text('Contractor')),
              DropdownMenuItem(value: 'consultant', child: Text('Consultant')),
              DropdownMenuItem(value: 'vendor', child: Text('Vendor')),
            ],
            onChanged: (v) => setState(() => _kind = v ?? 'client'),
          ),
          TextField(controller: _email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Their email (the invite works only for this address)')),
          TextField(controller: _company, maxLength: 80, decoration: const InputDecoration(labelText: 'Company (optional)')),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: () async {
              try {
                final code = await ChatRpc(ref.read(sbProvider)).createInvite(conv: widget.conversationId, kind: _kind, email: _email.text, company: _company.text);
                setState(() => _code = code);
              } catch (e) {
                if (context.mounted) showSnack(context, friendlyError(e));
              }
            },
            child: const Text('Make invite code'),
          ),
          if (_code != null) ...[
            const SizedBox(height: 24),
            SelectableText(_code!, textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineMedium?.copyWith(letterSpacing: 4)),
            const SizedBox(height: 8),
            const Text('Send this code to them by email or WhatsApp. It works once, for 7 days, and only for the email above. '
                'It is not shown again: if it is lost, make a new one.', textAlign: TextAlign.center),
          ],
        ]),
      );
}
