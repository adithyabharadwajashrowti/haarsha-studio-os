import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../shared/db/database.dart';
import '../../shared/supabase/client.dart';

final conversationsProvider = StreamProvider<List<ConvRow>>((ref) => ref.watch(dbProvider).watchConversations());
final profilesProvider = StreamProvider<Map<String, ProfileRow>>(
    (ref) => ref.watch(dbProvider).watchProfiles().map((l) => {for (final p in l) p.id: p}));
final membersProvider = StreamProvider.family<List<MemberRow>, String>((ref, conv) => ref.watch(dbProvider).watchMembers(conv));
final conversationProvider = StreamProvider.family<ConvRow?, String>((ref, id) => ref.watch(dbProvider).watchConversation(id));

/// The name shown for a chat: the group's title, or the other person's name in a 1:1.
String conversationName(ConvRow c, List<MemberRow> members, Map<String, ProfileRow> people, String? me) {
  if (c.kind != 'direct') return c.title ?? 'Project chat';
  final other = members.where((m) => m.userId != me).map((m) => people[m.userId]).whereType<ProfileRow>().firstOrNull;
  return other?.displayName ?? 'Chat';
}

/// All members of all my chats, for names in the list without one query per row.
final allMembersProvider = StreamProvider<Map<String, List<MemberRow>>>((ref) {
  final db = ref.watch(dbProvider);
  return db.select(db.members).watch().map((rows) {
    final out = <String, List<MemberRow>>{};
    for (final m in rows) {
      if (m.leftAt == null) (out[m.conversationId] ??= []).add(m);
    }
    return out;
  });
});

final unreadProvider = Provider.family<int, ConvRow>((ref, c) => (c.lastSeq - c.myReadSeq).clamp(0, 999));
final meProvider = Provider<String?>((ref) => ref.watch(meIdProvider));


/// The photo shown for a chat: a group's own photo, or the other person's profile photo in a 1:1 chat.
String? conversationPhoto(ConvRow c, List<MemberRow> members, Map<String, ProfileRow> people, String? me) {
  if (c.kind != 'direct') return c.avatarPath;
  for (final m in members) {
    if (m.userId != me) return people[m.userId]?.avatarPath;
  }
  return null;
}
