import 'dart:async';

import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../app/env.dart';
import '../db/database.dart';
import '../models/models.dart';
import '../supabase/client.dart';

/// Keeps the phone's copy in step with the server without re-downloading history.
///
/// * The chat list: one small read of my memberships and their conversations (on open, resume, pull, push).
/// * A chat: pages of messages whose change_seq is past what this phone has, 200 at a time. Edits, deletions and
///   reactions move change_seq too, so one cursor catches everything. Realtime only says "something changed".
class SyncEngine {
  SyncEngine(this.sb, this.db);
  final SupabaseClient sb;
  final AppDb db;
  final _busy = <String, Future<void>>{};

  String? get _me => sb.auth.currentUser?.id;

  /// My chats, their members, and everyone I share a chat with.
  Future<void> syncConversations() => _once('list', () async {
        final me = _me;
        if (me == null) return;
        final mine = await sb
            .from('chat_members')
            .select('conversation_id, role, left_at, muted_until, last_read_seq, '
                'chat_conversations(id, kind, project_id, title, avatar_path, last_seq, change_seq, last_message_at)')
            .eq('user_id', me);
        final ids = <String>[];
        await db.batch((b) {
          for (final r in mine) {
            final c = r['chat_conversations'];
            if (c is! Map) continue;
            ids.add(c['id'] as String);
            b.insert(
              db.convs,
              ConvsCompanion.insert(
                id: c['id'] as String,
                kind: c['kind'] as String,
                projectId: Value(c['project_id'] as String?),
                title: Value(c['title'] as String?),
                avatarPath: Value(c['avatar_path'] as String?),
                lastSeq: Value(asInt(c['last_seq'])),
                changeSeq: Value(asInt(c['change_seq'])),
                lastMessageAt: Value(ts(c['last_message_at'])),
                myRole: Value(r['role'] as String? ?? 'member'),
                myReadSeq: Value(asInt(r['last_read_seq'])),
                mutedUntil: Value(ts(r['muted_until'])),
                hasLeft: Value(r['left_at'] != null),
              ),
              onConflict: DoUpdate.withExcluded((old, ex) => ConvsCompanion.custom(
                    kind: ex.kind, projectId: ex.projectId, title: ex.title, avatarPath: ex.avatarPath,
                    lastSeq: ex.lastSeq, changeSeq: ex.changeSeq, lastMessageAt: ex.lastMessageAt,
                    myRole: ex.myRole, myReadSeq: ex.myReadSeq, mutedUntil: ex.mutedUntil, hasLeft: ex.hasLeft,
                    // syncedChangeSeq and preview are this phone's own: kept
                  )),
            );
          }
        });
        if (ids.isEmpty) return;
        for (final chunk in _chunks(ids, 100)) {
          final mem = await sb
              .from('chat_members')
              .select('conversation_id, user_id, role, left_at, last_read_seq, last_delivered_seq')
              .inFilter('conversation_id', chunk);
          final people = <String>{for (final m in mem) m['user_id'] as String};
          await db.batch((b) {
            for (final m in mem) {
              b.insert(
                db.members,
                MembersCompanion.insert(
                  conversationId: m['conversation_id'] as String,
                  userId: m['user_id'] as String,
                  role: Value(m['role'] as String? ?? 'member'),
                  lastReadSeq: Value(asInt(m['last_read_seq'])),
                  lastDeliveredSeq: Value(asInt(m['last_delivered_seq'])),
                  leftAt: Value(ts(m['left_at'])),
                ),
                mode: InsertMode.insertOrReplace,
              );
            }
          });
          await syncProfiles(people.toList());
        }
      });

  Future<void> syncProfiles(List<String> ids) async {
    for (final chunk in _chunks(ids, 100)) {
      final rows = await sb.from('chat_profiles').select('id, display_name, about, avatar_path, kind, company, deleted_at').inFilter('id', chunk);
      await db.batch((b) {
        for (final p in rows) {
          b.insert(
            db.profiles,
            ProfilesCompanion.insert(
              id: p['id'] as String,
              displayName: p['display_name'] as String? ?? '',
              kind: p['kind'] as String? ?? 'client',
              company: Value(p['company'] as String? ?? ''),
              about: Value(p['about'] as String? ?? ''),
              avatarPath: Value(p['avatar_path'] as String?),
              deleted: Value(p['deleted_at'] != null),
            ),
            mode: InsertMode.insertOrReplace,
          );
        }
      });
    }
  }

  /// Everything new or changed in one chat since this phone last looked. Returns how many rows came in.
  Future<int> syncConversation(String conv) async {
    var total = 0;
    await _once('c:$conv', () async {
      final first = await db.conversation(conv);
      if ((first?.syncedChangeSeq ?? 0) == 0) {
        // first open on this phone: only the latest page; older history comes as the person scrolls up
        final rows = await _select(conv).order('seq', ascending: false).limit(Env.syncPage);
        if (rows.isEmpty) return;
        final sorted = [...rows]..sort((a, b) => asInt(a['change_seq']).compareTo(asInt(b['change_seq'])));
        await _store(conv, sorted);
        final oldest = rows.map((r) => asInt(r['seq'])).reduce((a, b) => a < b ? a : b);
        await (db.update(db.convs)..where((t) => t.id.equals(conv))).write(ConvsCompanion(loadedFromSeq: Value(oldest)));
        total += rows.length;
      }
      while (true) {
        final c = await db.conversation(conv);
        final from = c?.syncedChangeSeq ?? 0;
        final rows = await _select(conv).gt('change_seq', from).order('change_seq').limit(Env.syncPage);
        if (rows.isEmpty) break;
        // changes to messages older than what this phone holds are skipped (they arrive when scrolled to), but the cursor moves on
        final keep = rows.where((r) => asInt(r['seq']) >= (c?.loadedFromSeq ?? 1)).toList();
        await _store(conv, keep, cursor: asInt(rows.last['change_seq']));
        total += keep.length;
        if (rows.length < Env.syncPage) break;
      }
    });
    return total;
  }

  PostgrestFilterBuilder<List<Map<String, dynamic>>> _select(String conv) => sb
      .from('chat_messages')
      .select('id, conversation_id, seq, change_seq, sender_id, client_id, kind, body, reply_to, mentions, attachment_id, meta, created_at, edited_at, deleted_at')
      .eq('conversation_id', conv);

  /// Older history, when the person scrolls up past what this phone holds. Returns false at the first message.
  Future<bool> loadOlder(String conv) async {
    final c = await db.conversation(conv);
    final from = c?.loadedFromSeq ?? 1;
    if (from <= 1) return false;
    final rows = await _select(conv).lt('seq', from).order('seq', ascending: false).limit(100);
    if (rows.isEmpty) {
      await (db.update(db.convs)..where((t) => t.id.equals(conv))).write(const ConvsCompanion(loadedFromSeq: Value(1)));
      return false;
    }
    await _store(conv, rows, cursor: null);
    final oldest = rows.map((r) => asInt(r['seq'])).reduce((a, b) => a < b ? a : b);
    await (db.update(db.convs)..where((t) => t.id.equals(conv))).write(ConvsCompanion(loadedFromSeq: Value(oldest)));
    return oldest > 1;
  }

  /// [cursor]: the change_seq this phone has now read up to; null leaves it (older pages don't move it).
  Future<void> _store(String conv, List<Map<String, dynamic>> rows, {int? cursor = -1}) async {
    if (rows.isEmpty) {
      if (cursor != null && cursor > 0) {
        await (db.update(db.convs)..where((t) => t.id.equals(conv))).write(ConvsCompanion(syncedChangeSeq: Value(cursor)));
      }
      return;
    }
    final msgIds = [for (final r in rows) r['id'] as String];
    final attIds = [for (final r in rows) if (r['attachment_id'] != null) r['attachment_id'] as String];
    final reacts = <Map<String, dynamic>>[];
    for (final chunk in _chunks(msgIds, 100)) {
      reacts.addAll(await sb.from('chat_reactions').select('message_id, user_id, emoji').inFilter('message_id', chunk));
    }
    final atts = <Map<String, dynamic>>[];
    for (final chunk in _chunks(attIds, 100)) {
      atts.addAll(await sb
          .from('chat_attachments')
          .select('id, conversation_id, uploader_id, path, mime, bytes, name, width, height, duration_ms')
          .inFilter('id', chunk));
    }
    final senders = {for (final r in rows) r['sender_id'] as String};
    final known = (await (db.select(db.profiles)..where((p) => p.id.isIn(senders))).get()).map((p) => p.id).toSet();
    if (senders.difference(known).isNotEmpty) await syncProfiles(senders.difference(known).toList());

    final last = rows.last;
    final newest = rows.reduce((a, b) => asInt(a['seq']) >= asInt(b['seq']) ? a : b);
    await db.transaction(() async {
      await db.batch((b) {
        for (final r in rows) {
          b.insert(
            db.msgs,
            MsgsCompanion.insert(
              id: r['id'] as String,
              conversationId: conv,
              seq: asInt(r['seq']),
              changeSeq: asInt(r['change_seq']),
              senderId: r['sender_id'] as String,
              clientId: r['client_id'] as String,
              kind: r['kind'] as String,
              body: Value(r['body'] as String?),
              replyTo: Value(r['reply_to'] as String?),
              mentions: Value(jsonList(r['mentions'])),
              attachmentId: Value(r['attachment_id'] as String?),
              meta: Value(jsonObj(r['meta'])),
              createdAt: ts(r['created_at']) ?? DateTime.now(),
              editedAt: Value(ts(r['edited_at'])),
              deletedAt: Value(ts(r['deleted_at'])),
            ),
            mode: InsertMode.insertOrReplace,
          );
        }
        b.deleteWhere(db.reacts, (t) => t.messageId.isIn(msgIds));
        for (final x in reacts) {
          b.insert(db.reacts, ReactsCompanion.insert(messageId: x['message_id'] as String, userId: x['user_id'] as String, emoji: x['emoji'] as String),
              mode: InsertMode.insertOrIgnore);
        }
        for (final a in atts) {
          b.insert(
            db.atts,
            AttsCompanion.insert(
              id: a['id'] as String,
              conversationId: a['conversation_id'] as String,
              uploaderId: a['uploader_id'] as String,
              path: a['path'] as String,
              mime: a['mime'] as String,
              bytes: asInt(a['bytes']),
              name: Value(a['name'] as String? ?? ''),
              width: Value(a['width'] as int?),
              height: Value(a['height'] as int?),
              durationMs: Value(a['duration_ms'] as int?),
            ),
            onConflict: DoUpdate((old) => AttsCompanion(name: Value(a['name'] as String? ?? ''))), // keeps localPath
          );
        }
        // a message that reached the server is no longer waiting in the outbox
        b.deleteWhere(db.outbox, (o) => o.clientId.isIn([for (final r in rows) if (r['sender_id'] == _me) r['client_id'] as String]));
      });
      final c = await db.conversation(conv);
      final isNewer = c == null || asInt(newest['seq']) >= c.lastSeq;
      final moveTo = cursor == -1 ? asInt(last['change_seq']) : cursor;
      await (db.update(db.convs)..where((t) => t.id.equals(conv))).write(ConvsCompanion(
        syncedChangeSeq: moveTo != null && moveTo > (c?.syncedChangeSeq ?? 0) ? Value(moveTo) : const Value.absent(),
        lastSeq: isNewer ? Value(asInt(newest['seq'])) : const Value.absent(),
        lastMessageAt: isNewer ? Value(ts(newest['created_at'])) : const Value.absent(),
        preview: isNewer
            ? Value(previewOf(newest['kind'] as String, newest['body'] as String?, Map<String, dynamic>.from(newest['meta'] as Map? ?? {}),
                deleted: newest['deleted_at'] != null))
            : const Value.absent(),
      ));
    });
  }

  /// Only one run of each kind at a time; a second caller waits for the first.
  Future<void> _once(String key, Future<void> Function() run) {
    final running = _busy[key];
    if (running != null) return running;
    final f = run().whenComplete(() => _busy.remove(key));
    _busy[key] = f;
    return f;
  }

  static Iterable<List<String>> _chunks(List<String> xs, int n) sync* {
    for (var i = 0; i < xs.length; i += n) {
      yield xs.sublist(i, i + n > xs.length ? xs.length : i + n);
    }
  }
}

final syncProvider = Provider<SyncEngine>((ref) => SyncEngine(ref.watch(sbProvider), ref.watch(dbProvider)));
