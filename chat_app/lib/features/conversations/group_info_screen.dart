import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../shared/models/models.dart';
import '../../shared/supabase/client.dart';
import '../../shared/supabase/rpc.dart';
import '../../shared/sync/sync_engine.dart';
import '../../shared/widgets/common.dart';
import '../auth/auth_repository.dart';
import '../chat/message_repository.dart';
import '../media/photo_upload.dart';
import 'conversations_providers.dart';

/// Members, admins, mute, leave; for 1:1 chats, block and report.
class GroupInfoScreen extends ConsumerWidget {
  const GroupInfoScreen({super.key, required this.conversationId});
  final String conversationId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = ref.watch(conversationProvider(conversationId)).valueOrNull;
    final members = ref.watch(membersProvider(conversationId)).valueOrNull ?? const [];
    final people = ref.watch(profilesProvider).valueOrNull ?? const {};
    final me = ref.watch(meProvider);
    final studio = ref.watch(isStudioProvider);
    if (c == null) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    final rpc = ChatRpc(ref.read(sbProvider));
    final admin = c.myRole == 'admin';
    final muted = c.mutedUntil != null && c.mutedUntil!.isAfter(DateTime.now());
    final name = conversationName(c, members, people, me);

    Future<void> run(Future<void> Function() f) async {
      try {
        await f();
        await ref.read(syncProvider).syncConversations();
      } catch (e) {
        if (context.mounted) showSnack(context, friendlyError(e));
      }
    }

    final other = c.kind == 'direct' ? members.where((m) => m.userId != me).firstOrNull : null;
    return Scaffold(
      appBar: AppBar(title: Text(c.kind == 'direct' ? 'Contact' : 'Chat info')),
      body: ListView(children: [
        const SizedBox(height: 16),
        Center(child: Avatar(id: c.id, name: name, size: 72, group: c.kind != 'direct', path: conversationPhoto(c, members, people, me))),
        if (c.kind != 'direct' && admin)
          TextButton.icon(
            icon: const Icon(Icons.photo_camera_outlined),
            label: const Text('Change group photo'),
            onPressed: () => run(() async {
              final path = await pickAndUploadPhoto(ref.read(sbProvider), label: 'group-${c.id}');
              if (path != null) await rpc.updateGroup(c.id, avatarPath: path);
            }),
          ),
        const SizedBox(height: 8),
        Center(child: Text(name, style: Theme.of(context).textTheme.titleLarge)),
        if (other != null && people[other.userId] != null)
          Center(child: Text([kindLabel[people[other.userId]!.kind] ?? '', people[other.userId]!.company].where((x) => x.isNotEmpty).join(' · '))),
        if (c.kind != 'direct' && admin)
          TextButton(
            onPressed: () async {
              final t = await askText(context, 'Rename chat', initial: c.title ?? '', max: 80, action: 'Save');
              if (t != null) await run(() => rpc.updateGroup(c.id, title: t));
            },
            child: const Text('Rename'),
          ),
        const Divider(),
        SwitchListTile(
          title: const Text('Mute notifications'),
          subtitle: const Text('You still get notified when someone @mentions you.'),
          value: muted,
          onChanged: (v) => run(() => rpc.mute(c.id, v ? DateTime.now().add(const Duration(days: 3650)) : null)),
        ),
        ListTile(leading: const Icon(Icons.assignment_outlined), title: const Text('Tasks from @mentions'), onTap: () => context.push('/c/${c.id}/tickets')),
        ListTile(leading: const Icon(Icons.search), title: const Text('Search this chat'), onTap: () => context.push('/c/${c.id}/search')),
        if (c.kind != 'direct') ...[
          const Divider(),
          ListTile(title: Text('${members.length} members', style: Theme.of(context).textTheme.titleSmall)),
          if (admin && studio)
            ListTile(leading: const Icon(Icons.person_add_alt), title: const Text('Add people'), onTap: () => _addPeople(context, ref, c.id, members.map((m) => m.userId).toSet())),
          if (admin && studio)
            ListTile(leading: const Icon(Icons.mail_outline), title: const Text('Invite someone new to this chat'), onTap: () => context.push('/invite-someone?c=${c.id}')),
          for (final m in members)
            ListTile(
              leading: Avatar(id: m.userId, name: people[m.userId]?.displayName ?? '?', path: people[m.userId]?.avatarPath),
              title: Text(m.userId == me ? 'You' : people[m.userId]?.displayName ?? '…'),
              subtitle: Text(kindLabel[people[m.userId]?.kind] ?? ''),
              trailing: m.role == 'admin' ? const Chip(label: Text('Admin')) : null,
              onLongPress: !admin || m.userId == me
                  ? null
                  : () => showModalBottomSheet(
                        context: context,
                        builder: (s) => SafeArea(
                          child: Wrap(children: [
                            ListTile(
                              title: Text(m.role == 'admin' ? 'Remove as admin' : 'Make admin'),
                              onTap: () {
                                Navigator.pop(s);
                                run(() => rpc.setRole(c.id, m.userId, m.role == 'admin' ? 'member' : 'admin'));
                              },
                            ),
                            ListTile(
                              title: const Text('Remove from chat'),
                              onTap: () {
                                Navigator.pop(s);
                                run(() => rpc.removeMember(c.id, m.userId));
                              },
                            ),
                          ]),
                        ),
                      ),
            ),
          const Divider(),
          ListTile(
            leading: Icon(Icons.logout, color: Theme.of(context).colorScheme.error),
            title: Text('Leave chat', style: TextStyle(color: Theme.of(context).colorScheme.error)),
            onTap: () async {
              if (!await confirm(context, 'Leave this chat?', 'You will stop getting its messages.', action: 'Leave')) return;
              await run(() => rpc.removeMember(c.id, me!));
              if (context.mounted) context.go('/');
            },
          ),
        ],
        if (other != null) ...[
          const Divider(),
          ListTile(
            leading: const Icon(Icons.block),
            title: const Text('Block'),
            subtitle: const Text('They cannot message you in this chat. Shared project chats stay, so the project record stays complete.'),
            onTap: () async {
              if (!await confirm(context, 'Block this person?', 'You can unblock them later from this screen.', action: 'Block')) return;
              await run(() => ref.read(messageRepoProvider).block(other.userId));
              if (context.mounted) showSnack(context, 'Blocked');
            },
          ),
          ListTile(leading: const Icon(Icons.lock_open), title: const Text('Unblock'), onTap: () => run(() => ref.read(messageRepoProvider).unblock(other.userId))),
          ListTile(
            leading: const Icon(Icons.flag_outlined),
            title: const Text('Report'),
            onTap: () async {
              final why = await askText(context, 'Report this person', hint: 'What happened?', max: 500);
              if (why != null) {
                await run(() => ref.read(messageRepoProvider).report(userId: other.userId, reason: why));
                if (context.mounted) showSnack(context, 'Sent to the studio admin');
              }
            },
          ),
        ],
      ]),
    );
  }

  Future<void> _addPeople(BuildContext context, WidgetRef ref, String conv, Set<String> already) async {
    final people = (ref.read(profilesProvider).valueOrNull ?? const {}).values.where((p) => !already.contains(p.id) && !p.deleted).toList();
    final picked = <String>{};
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => StatefulBuilder(
        builder: (d, set) => AlertDialog(
          title: const Text('Add people'),
          content: SizedBox(
            width: double.maxFinite,
            child: people.isEmpty
                ? const Text('Everyone you share chats with is already here. Use “Invite someone new” for others.')
                : ListView(shrinkWrap: true, children: [
                    for (final p in people)
                      CheckboxListTile(
                        value: picked.contains(p.id),
                        title: Text(p.displayName),
                        subtitle: Text(kindLabel[p.kind] ?? ''),
                        onChanged: (v) => set(() => v == true ? picked.add(p.id) : picked.remove(p.id)),
                      ),
                  ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(d, true), child: const Text('Add')),
          ],
        ),
      ),
    );
    if (ok != true || picked.isEmpty) return;
    try {
      await ChatRpc(ref.read(sbProvider)).addMembers(conv, picked.toList());
      await ref.read(syncProvider).syncConversations();
    } catch (e) {
      if (context.mounted) showSnack(context, friendlyError(e));
    }
  }
}
