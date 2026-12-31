import 'dart:async';

import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../shared/db/database.dart';
import '../../shared/supabase/client.dart';
import '../../shared/supabase/rpc.dart';
import '../../shared/sync/sync_engine.dart';

/// Changes to messages that are already sent. Every rule (who may edit, the 15-minute limit, admins deleting in
/// groups) is checked by the database; the app only offers what is likely to be allowed.
class MessageRepository {
  MessageRepository(this.sb, this.db, this.sync) : rpc = ChatRpc(sb);
  final SupabaseClient sb;
  final AppDb db;
  final SyncEngine sync;
  final ChatRpc rpc;
  final _marks = <String, Timer>{};

  static bool canEdit(MsgRow m, String me) =>
      m.senderId == me && m.kind == 'text' && m.deletedAt == null && DateTime.now().difference(m.createdAt) < const Duration(minutes: 15);

  Future<void> edit(MsgRow m, String body) async {
    await sb.from('chat_messages').update({'body': body.trim()}).eq('id', m.id);
    await sync.syncConversation(m.conversationId);
  }

  /// Delete for everyone. The words are removed for everyone; the studio keeps its record of what was said.
  Future<void> deleteForEveryone(MsgRow m) async {
    await sb.from('chat_messages').update({'deleted_at': DateTime.now().toUtc().toIso8601String()}).eq('id', m.id);
    await sync.syncConversation(m.conversationId);
  }

  /// Delete for me: hidden on this phone only.
  Future<void> deleteForMe(MsgRow m) => (db.delete(db.msgs)..where((x) => x.id.equals(m.id))).go();

  Future<void> toggleReaction(MsgRow m, String me, String emoji) async {
    final mine = await (db.select(db.reacts)..where((r) => r.messageId.equals(m.id) & r.userId.equals(me) & r.emoji.equals(emoji))).getSingleOrNull();
    if (mine != null) {
      await sb.from('chat_reactions').delete().match({'message_id': m.id, 'user_id': me, 'emoji': emoji});
    } else {
      await sb.from('chat_reactions').insert({'message_id': m.id, 'user_id': me, 'emoji': emoji});
    }
    await sync.syncConversation(m.conversationId);
  }

  Future<void> decide(MsgRow m, bool approve, [String? note]) async {
    await rpc.decide(m.id, approve ? 'approved' : 'declined', note);
    await sync.syncConversation(m.conversationId);
  }

  Future<void> report({String? messageId, String? userId, required String reason}) =>
      sb.from('chat_reports').insert({'reporter_id': sb.auth.currentUser!.id, 'message_id': messageId, 'user_id': userId, 'reason': reason});

  /// Read receipts: sent once the screen settles, not for every message that scrolls past.
  void markRead(String conv, int seq) {
    _marks[conv]?.cancel();
    _marks[conv] = Timer(const Duration(milliseconds: 800), () async {
      try {
        await rpc.mark(conv, read: seq, delivered: seq);
        await (db.update(db.convs)..where((c) => c.id.equals(conv) & c.myReadSeq.isSmallerThanValue(seq))).write(ConvsCompanion(myReadSeq: Value(seq)));
      } catch (_) {/* tried again next time the chat opens */}
    });
  }

  /// Delivered (two grey ticks) for every chat with something newer than this phone has acknowledged.
  Future<void> markDeliveredAll() async {
    for (final c in await db.select(db.convs).get()) {
      if (c.lastSeq > 0) {
        try {
          await rpc.mark(c.id, delivered: c.lastSeq);
        } catch (_) {}
      }
    }
  }

  /// Search the server, for messages older than what this phone holds. Only chats I can read are searched.
  Future<List<Map<String, dynamic>>> searchServer(String conv, String q) async {
    final clean = q.replaceAll(RegExp(r'[%_,()]'), ' ').trim();
    if (clean.length < 2) return const [];
    return await sb
        .from('chat_messages')
        .select('id, seq, sender_id, kind, body, created_at')
        .eq('conversation_id', conv)
        .isFilter('deleted_at', null)
        .ilike('body', '%$clean%')
        .order('seq', ascending: false)
        .limit(50);
  }

  Future<void> block(String userId) => sb.from('chat_blocks').insert({'blocker_id': sb.auth.currentUser!.id, 'blocked_id': userId});
  Future<void> unblock(String userId) => sb.from('chat_blocks').delete().match({'blocker_id': sb.auth.currentUser!.id, 'blocked_id': userId});
}

final messageRepoProvider = Provider<MessageRepository>((ref) => MessageRepository(ref.watch(sbProvider), ref.watch(dbProvider), ref.watch(syncProvider)));
