import 'package:drift/drift.dart';
import 'package:drift_flutter/drift_flutter.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'tables.dart';

part 'database.g.dart'; // made by: dart run build_runner build

@DriftDatabase(tables: [Convs, Members, Profiles, Msgs, Reacts, Atts, Outbox])
class AppDb extends _$AppDb {
  AppDb() : super(driftDatabase(name: 'haarsha_chat'));
  AppDb.forTesting(super.e);

  @override
  int get schemaVersion => 1;

  // ---- conversations
  Stream<List<ConvRow>> watchConversations() => (select(convs)
        ..where((c) => c.hasLeft.equals(false))
        ..orderBy([(c) => OrderingTerm(expression: c.lastMessageAt, mode: OrderingMode.desc, nulls: NullsOrder.last)]))
      .watch();
  Stream<ConvRow?> watchConversation(String id) => (select(convs)..where((c) => c.id.equals(id))).watchSingleOrNull();
  Future<ConvRow?> conversation(String id) => (select(convs)..where((c) => c.id.equals(id))).getSingleOrNull();

  // ---- members and people
  Stream<List<MemberRow>> watchMembers(String conv) =>
      (select(members)..where((m) => m.conversationId.equals(conv) & m.leftAt.isNull())).watch();
  Stream<List<ProfileRow>> watchProfiles() => select(profiles).watch();

  // ---- messages: newest first for a reversed list, in pages
  Stream<List<MsgRow>> watchMessages(String conv, {int limit = 60}) => (select(msgs)
        ..where((m) => m.conversationId.equals(conv))
        ..orderBy([(m) => OrderingTerm.desc(m.seq)])
        ..limit(limit))
      .watch();
  Future<MsgRow?> message(String id) => (select(msgs)..where((m) => m.id.equals(id))).getSingleOrNull();
  Stream<List<ReactRow>> watchReactions(String conv) => customSelect(
        'SELECT r.* FROM reacts r JOIN msgs m ON m.id = r.message_id WHERE m.conversation_id = ?',
        variables: [Variable.withString(conv)],
        readsFrom: {reacts, msgs},
      ).watch().map((rows) => rows.map((r) => reacts.map(r.data)).toList());
  Stream<List<AttRow>> watchAttachments(String conv) => (select(atts)..where((a) => a.conversationId.equals(conv))).watch();
  Future<List<MsgRow>> searchLocal(String conv, String q) => (select(msgs)
        ..where((m) => m.conversationId.equals(conv) & m.deletedAt.isNull() & m.body.like('%${q.replaceAll('%', '').replaceAll('_', '')}%'))
        ..orderBy([(m) => OrderingTerm.desc(m.seq)])
        ..limit(100))
      .get();

  // ---- outbox
  Stream<List<OutRow>> watchOutbox(String conv) =>
      (select(outbox)..where((o) => o.conversationId.equals(conv))..orderBy([(o) => OrderingTerm.asc(o.createdAt)])).watch();
  Future<List<OutRow>> pendingOutbox() =>
      (select(outbox)..where((o) => o.state.equals('pending'))..orderBy([(o) => OrderingTerm.asc(o.createdAt)])).get();

  /// Everything goes on sign-out: the next person on this phone starts clean.
  Future<void> wipe() => transaction(() async {
        for (final t in allTables) {
          await delete(t).go();
        }
      });
}

final dbProvider = Provider<AppDb>((ref) {
  final db = AppDb();
  ref.onDispose(db.close);
  return db;
});
