import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../shared/db/database.dart';
import '../../shared/models/models.dart';
import '../../shared/supabase/client.dart';
import '../../shared/supabase/rpc.dart';
import '../../shared/sync/outbox.dart';
import '../../shared/sync/sync_engine.dart';
import '../../shared/widgets/common.dart';
import '../calls/call_service.dart';
import '../conversations/conversations_providers.dart';
import '../notifications/push.dart';
import 'bubbles.dart';
import 'composer.dart';
import 'forward_and_star.dart';
import 'live_channel.dart';
import 'message_repository.dart';

final _messagesProvider = StreamProvider.family<List<MsgRow>, (String, int)>((ref, k) => ref.watch(dbProvider).watchMessages(k.$1, limit: k.$2));
final _outboxProvider = StreamProvider.family<List<OutRow>, String>((ref, c) => ref.watch(dbProvider).watchOutbox(c));
final _reactsProvider = StreamProvider.family<List<ReactRow>, String>((ref, c) => ref.watch(dbProvider).watchReactions(c));
final _attsProvider = StreamProvider.family<Map<String, AttRow>, String>(
    (ref, c) => ref.watch(dbProvider).watchAttachments(c).map((l) => {for (final a in l) a.id: a}));

class ChatScreen extends ConsumerStatefulWidget {
  const ChatScreen({super.key, required this.conversationId});
  final String conversationId;
  @override
  ConsumerState<ChatScreen> createState() => _ChatState();
}

class _ChatState extends ConsumerState<ChatScreen> with WidgetsBindingObserver {
  late final LiveChannel _live;
  late final PushService _push;
  final _scroll = ScrollController();
  final _typing = <String, DateTime>{};
  Timer? _typingSweep;
  int _limit = 60;
  bool _loadingOlder = false, _noOlder = false;
  MsgRow? _replyTo, _editing;
  String? _lastSeenText;

  String get _conv => widget.conversationId;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final sync = ref.read(syncProvider);
    _push = ref.read(pushProvider);
    _live = LiveChannel(ref.read(sbProvider), sync, _conv,
        onTyping: (u) => setState(() => _typing[u] = DateTime.now()), onChange: () => ref.read(outboxProvider).flush());
    () async {
      if (await ref.read(dbProvider).conversation(_conv) == null) await sync.syncConversations().catchError((_) {});
      await sync.syncConversation(_conv).catchError((_) => 0);
      await _live.open().catchError((_) {});
      unawaited(ref.read(outboxProvider).flush());
      unawaited(_loadLastSeen());
    }();
    _typingSweep = Timer.periodic(const Duration(seconds: 2), (_) {
      final before = _typing.length;
      _typing.removeWhere((_, t) => DateTime.now().difference(t) > const Duration(seconds: 6));
      if (before != _typing.length && mounted) setState(() {});
    });
    _scroll.addListener(() {
      if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 400) _older();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed) {
      ref.read(syncProvider).syncConversation(_conv).catchError((_) => 0);
      ref.read(outboxProvider).flush();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _typingSweep?.cancel();
    _live.close();
    if (_push.openChat == _conv) _push.openChat = null; // banners for this chat show again

    _scroll.dispose();
    super.dispose();
  }

  Future<void> _older() async {
    if (_loadingOlder || _noOlder) return;
    _loadingOlder = true;
    setState(() => _limit += 60);
    try {
      final shown = ref.read(_messagesProvider((_conv, _limit))).valueOrNull?.length ?? 0;
      if (shown < _limit) _noOlder = !await ref.read(syncProvider).loadOlder(_conv);
    } catch (_) {
    } finally {
      _loadingOlder = false;
    }
  }

  Future<void> _loadLastSeen() async {
    final c = await ref.read(dbProvider).conversation(_conv);
    if (c?.kind != 'direct') return;
    final me = ref.read(meProvider);
    final others = (ref.read(membersProvider(_conv)).valueOrNull ?? const []).where((m) => m.userId != me);
    if (others.isEmpty) return;
    final t = await ChatRpc(ref.read(sbProvider)).lastSeen(others.first.userId).catchError((_) => null);
    if (t != null && mounted) setState(() => _lastSeenText = 'last seen ${shortTime(t).toLowerCase()}');
  }

  @override
  Widget build(BuildContext context) {
    final conv = ref.watch(conversationProvider(_conv)).valueOrNull;
    final members = ref.watch(membersProvider(_conv)).valueOrNull ?? const [];
    final people = ref.watch(profilesProvider).valueOrNull ?? const {};
    final msgs = ref.watch(_messagesProvider((_conv, _limit))).valueOrNull ?? const [];
    final pending = ref.watch(_outboxProvider(_conv)).valueOrNull ?? const [];
    final reacts = ref.watch(_reactsProvider(_conv)).valueOrNull ?? const [];
    final atts = ref.watch(_attsProvider(_conv)).valueOrNull ?? const {};
    final me = ref.watch(meProvider) ?? '';
    final stars = ref.watch(starsProvider);
    final isGroup = conv != null && conv.kind != 'direct';
    final name = conv == null ? '' : conversationName(conv, members, people, me);
    final nameOf = {for (final p in people.values) p.id: p.deleted ? 'Deleted user' : p.displayName};
    final others = {for (final m in members) if (m.userId != me) m.userId: nameOf[m.userId] ?? ''};
    final studioOthers = {for (final m in members) if (m.userId != me && people[m.userId]?.kind == 'studio') m.userId: nameOf[m.userId] ?? ''};

    // receipts: the lowest read / delivered position among the other members
    final otherMembers = members.where((m) => m.userId != me).toList();
    final minRead = otherMembers.isEmpty ? 0 : otherMembers.map((m) => m.lastReadSeq).reduce((a, b) => a < b ? a : b);
    final minDelivered = otherMembers.isEmpty ? 0 : otherMembers.map((m) => m.lastDeliveredSeq).reduce((a, b) => a < b ? a : b);

    final byId = {for (final m in msgs) m.id: m};
    final reactsBy = <String, Map<String, int>>{};
    for (final r in reacts) {
      final x = reactsBy[r.messageId] ??= {};
      x[r.emoji] = (x[r.emoji] ?? 0) + 1;
    }
    final sentClientIds = {for (final m in msgs) m.clientId};

    if (msgs.isNotEmpty && msgs.first.seq > (conv?.myReadSeq ?? 0)) ref.read(messageRepoProvider).markRead(_conv, msgs.first.seq);

    // newest first, for a list that starts at the bottom. Waiting messages sit below the sent ones.
    final items = <Widget>[];
    for (final o in pending.reversed) {
      if (sentClientIds.contains(o.clientId)) continue;
      items.add(_PendingBubble(o: o, onRetry: () => ref.read(outboxProvider).retry(o.clientId), onDiscard: () => ref.read(outboxProvider).discard(o.clientId)));
    }
    for (var i = 0; i < msgs.length; i++) {
      final m = msgs[i];
      final older = i + 1 < msgs.length ? msgs[i + 1] : null;
      final mine = m.senderId == me;
      final reply = m.replyTo == null ? null : byId[m.replyTo];
      items.add(MessageBubble(
        key: ValueKey(m.id),
        names: nameOf,
        d: BubbleData(
          msg: m,
          mine: mine,
          senderName: nameOf[m.senderId] ?? '',
          showName: isGroup && (older == null || older.senderId != m.senderId),
          att: m.attachmentId == null ? null : atts[m.attachmentId],
          reply: reply,
          replyName: reply == null ? null : (reply.senderId == me ? 'You' : nameOf[reply.senderId]),
          reactions: reactsBy[m.id] ?? const {},
          receipt: !mine ? null : (m.seq <= minRead ? Receipt.read : m.seq <= minDelivered ? Receipt.delivered : Receipt.sent),
          starred: stars.contains(m.id),
          chatTitle: name,
          direct: !isGroup,
        ),
        onLongPress: () => _actions(m, mine, conv?.myRole == 'admin', m.attachmentId == null ? null : atts[m.attachmentId]),
        onReplyTap: (id) => showSnack(context, byId.containsKey(id) ? 'Scroll up to see the original' : 'The original is further back'),
      ));
      if (older == null || dayLabel(older.createdAt) != dayLabel(m.createdAt)) {
        items.add(Center(child: Padding(padding: const EdgeInsets.all(8), child: Chip(label: Text(dayLabel(m.createdAt)), visualDensity: VisualDensity.compact))));
      }
    }

    final typingNames = _typing.keys.map((u) => nameOf[u]).whereType<String>().toList();
    final subtitle = typingNames.isNotEmpty
        ? (isGroup ? '${typingNames.join(', ')} typing…' : 'typing…')
        : isGroup
            ? '${members.length} members'
            : (_lastSeenText ?? '');

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: InkWell(
          onTap: () => context.push('/c/$_conv/info'),
          child: Row(children: [
            Avatar(id: _conv, name: name, size: 36, group: isGroup, path: conv == null ? null : conversationPhoto(conv, members, people, me)),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(name, maxLines: 1, overflow: TextOverflow.ellipsis),
                if (subtitle.isNotEmpty) Text(subtitle, style: Theme.of(context).textTheme.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
              ]),
            ),
          ]),
        ),
        actions: [
          if (!(conv?.hasLeft ?? true)) ...[
            IconButton(
                tooltip: 'Video call',
                icon: const Icon(Icons.videocam_outlined),
                onPressed: () => context.push(callRoute(conv: _conv, video: true, title: name, direct: !isGroup))),
            IconButton(
                tooltip: 'Voice call',
                icon: const Icon(Icons.call_outlined),
                onPressed: () => context.push(callRoute(conv: _conv, video: false, title: name, direct: !isGroup))),
          ],
          PopupMenuButton<String>(
            tooltip: 'More',
            onSelected: (v) => context.push(v),
            itemBuilder: (_) => [
              PopupMenuItem(value: '/c/$_conv/search', child: const Text('Search')),
              if (conv?.kind == 'project') PopupMenuItem(value: '/c/$_conv/drawings', child: const Text('Drawings')),
              if (conv?.kind == 'project') PopupMenuItem(value: '/c/$_conv/checks', child: const Text('Site checkpoints')),
              if (isGroup) PopupMenuItem(value: '/c/$_conv/tickets', child: const Text('Tasks from @mentions')),
              PopupMenuItem(value: '/c/$_conv/info', child: Text(isGroup ? 'Group info' : 'Contact info')),
            ],
          ),
        ],
      ),
      body: Column(children: [
        Expanded(
          child: items.isEmpty
              ? const EmptyState(icon: Icons.chat_bubble_outline, title: 'No messages yet', body: 'Say hello, or share a drawing or a site photo.')
              : ListView(controller: _scroll, reverse: true, padding: const EdgeInsets.symmetric(vertical: 8), children: items),
        ),
        if (conv?.hasLeft ?? false)
          const Padding(padding: EdgeInsets.all(16), child: Text('You are no longer in this chat.'))
        else
          Composer(
            conv: _conv,
            isGroup: isGroup,
            people: others,
            studioPeople: studioOthers,
            onTyping: _live.typing,
            replyTo: _replyTo,
            replyName: _replyTo == null ? null : (_replyTo!.senderId == me ? 'You' : nameOf[_replyTo!.senderId]),
            editing: _editing,
            onClearReply: () => setState(() {
              _replyTo = null;
              _editing = null;
            }),
            onSaveEdit: (body) async {
              final m = _editing;
              if (m == null) return;
              try {
                await ref.read(messageRepoProvider).edit(m, body);
              } catch (e) {
                if (mounted) showSnack(context, friendlyError(e));
              }
            },
          ),
      ]),
    );
  }

  Future<void> _actions(MsgRow m, bool mine, bool admin, AttRow? att) async {
    if (m.kind == 'call') return;
    final starred = ref.read(starsProvider).contains(m.id);
    final repo = ref.read(messageRepoProvider);
    final me = ref.read(meProvider) ?? '';
    final action = await showModalBottomSheet<String>(
      context: context,
      builder: (s) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Padding(
            padding: const EdgeInsets.all(8),
            child: Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
              for (final e in const ['👍', '✅', '❤️', '🙏', '😂', '😮'])
                InkWell(onTap: () => Navigator.pop(s, 'react:$e'), child: Padding(padding: const EdgeInsets.all(6), child: Text(e, style: const TextStyle(fontSize: 26)))),
            ]),
          ),
          ListTile(leading: const Icon(Icons.reply), title: const Text('Reply'), onTap: () => Navigator.pop(s, 'reply')),
          if (canForward(m)) ListTile(leading: const Icon(Icons.shortcut), title: const Text('Forward'), onTap: () => Navigator.pop(s, 'forward')),
          ListTile(leading: Icon(starred ? Icons.star : Icons.star_border), title: Text(starred ? 'Unstar' : 'Star'), onTap: () => Navigator.pop(s, 'star')),
          if ((m.body ?? '').isNotEmpty) ListTile(leading: const Icon(Icons.copy), title: const Text('Copy'), onTap: () => Navigator.pop(s, 'copy')),
          if (MessageRepository.canEdit(m, me)) ListTile(leading: const Icon(Icons.edit_outlined), title: const Text('Edit'), onTap: () => Navigator.pop(s, 'edit')),
          if (mine || admin) ListTile(leading: const Icon(Icons.delete_outline), title: const Text('Delete for everyone'), onTap: () => Navigator.pop(s, 'delall')),
          ListTile(leading: const Icon(Icons.visibility_off_outlined), title: const Text('Delete for me'), onTap: () => Navigator.pop(s, 'delme')),
          if (!mine) ListTile(leading: const Icon(Icons.flag_outlined), title: const Text('Report'), onTap: () => Navigator.pop(s, 'report')),
        ]),
      ),
    );
    if (action == null || !mounted) return;
    try {
      if (action.startsWith('react:')) {
        await repo.toggleReaction(m, me, action.substring(6));
      } else if (action == 'reply') {
        setState(() => _replyTo = m);
      } else if (action == 'forward') {
        await forwardMessage(context, ref, m, att);
      } else if (action == 'star') {
        await ref.read(starsProvider.notifier).toggle(m.id);
      } else if (action == 'copy') {
        await Clipboard.setData(ClipboardData(text: m.body ?? ''));
      } else if (action == 'edit') {
        setState(() => _editing = m);
      } else if (action == 'delall') {
        if (await confirm(context, 'Delete for everyone?', 'Everyone in this chat will see “This message was deleted”.', action: 'Delete')) await repo.deleteForEveryone(m);
      } else if (action == 'delme') {
        await repo.deleteForMe(m);
      } else if (action == 'report') {
        final why = await askText(context, 'Report this message', hint: 'What is wrong with it?', max: 500);
        if (why != null) {
          await repo.report(messageId: m.id, reason: why);
          if (mounted) showSnack(context, 'Sent to the studio admin');
        }
      }
    } catch (e) {
      if (mounted) showSnack(context, friendlyError(e));
    }
  }
}

class _PendingBubble extends StatelessWidget {
  const _PendingBubble({required this.o, required this.onRetry, required this.onDiscard});
  final OutRow o;
  final VoidCallback onRetry, onDiscard;
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final failed = o.state == 'failed';
    return Align(
      alignment: Alignment.centerRight,
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        padding: const EdgeInsets.fromLTRB(10, 6, 10, 6),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
        decoration: BoxDecoration(color: cs.primaryContainer.withValues(alpha: 0.7), borderRadius: BorderRadius.circular(12)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(previewOf(o.kind, o.body, {'name': o.fileName ?? ''})),
          const SizedBox(height: 2),
          if (failed)
            Row(mainAxisSize: MainAxisSize.min, children: [
              Flexible(child: Text(o.error ?? 'Not sent', style: TextStyle(color: cs.error, fontSize: 12))),
              TextButton(onPressed: onRetry, child: const Text('Retry')),
              TextButton(onPressed: onDiscard, child: const Text('Remove')),
            ])
          else
            Row(mainAxisSize: MainAxisSize.min, children: [
              Text(o.attachmentId != null && !o.uploaded ? 'Uploading ' : '', style: TextStyle(fontSize: 11, color: cs.outline)),
              Icon(Icons.schedule, size: 14, color: cs.outline),
            ]),
        ]),
      ),
    );
  }
}
