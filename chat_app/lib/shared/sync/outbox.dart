import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:uuid/uuid.dart';

import '../db/database.dart';
import '../supabase/client.dart';
import 'sync_engine.dart';

const _uuid = Uuid();

/// Sends what the person wrote, in order, and keeps trying when the phone is offline.
/// A message gets its client id the moment it is written; the database refuses a second copy with the same id,
/// so "sent but the reply was lost" followed by a retry never shows the message twice.
class Outbox {
  Outbox(this.sb, this.db, this.sync);
  final SupabaseClient sb;
  final AppDb db;
  final SyncEngine sync;
  bool _running = false;
  Timer? _retry;

  Future<String> queueText(String conv, String body, {String? replyTo, List<String> mentions = const [], Map<String, dynamic> meta = const {}}) =>
      _queue(OutboxCompanion.insert(
        clientId: _uuid.v4(),
        conversationId: conv,
        kind: 'text',
        body: Value(body),
        replyTo: Value(replyTo),
        mentions: Value(jsonEncode(mentions)),
        meta: Value(jsonEncode(meta)),
        createdAt: DateTime.now(),
      ));

  /// A photo, voice note or document already on the phone (compressed first, for photos).
  Future<String> queueFile(String conv,
      {required String kind, required File file, required String mime, required String name, String? caption, String? replyTo, int? width, int? height, int? durationMs, Map<String, dynamic> meta = const {}}) async {
    final bytes = await file.length();
    return _queue(OutboxCompanion.insert(
      clientId: _uuid.v4(),
      conversationId: conv,
      kind: kind,
      body: Value(caption),
      replyTo: Value(replyTo),
      attachmentId: Value(_uuid.v4()),
      localPath: Value(file.path),
      mime: Value(mime),
      fileName: Value(name),
      bytes: Value(bytes),
      width: Value(width),
      height: Value(height),
      durationMs: Value(durationMs),
      meta: Value(jsonEncode({...meta, if (kind == 'file') 'name': name})),
      createdAt: DateTime.now(),
    ));
  }

  /// "OK to proceed?" to one named studio member; only they can answer (chat_decide records who and when).
  Future<String> queueApproval(String conv, String question, {required String approverId}) => _queue(OutboxCompanion.insert(
        clientId: _uuid.v4(), conversationId: conv, kind: 'approval', body: Value(question),
        meta: Value(jsonEncode({'approver': approverId})), createdAt: DateTime.now()));

  /// A site photo against a Studio OS site checkpoint (the photo goes as an attachment).
  Future<String> queueCheckpointPhoto(String conv, {required File file, required String sitecheckId, String? caption, int? width, int? height}) =>
      queueFile(conv, kind: 'checkpoint', file: file, mime: 'image/jpeg', name: 'site-photo.jpg', caption: caption, width: width, height: height, meta: {'sitecheck_id': sitecheckId});

  Future<String> _queue(OutboxCompanion row) async {
    await db.into(db.outbox).insert(row);
    unawaited(flush());
    return row.clientId.value;
  }

  Future<void> retry(String clientId) async {
    await (db.update(db.outbox)..where((o) => o.clientId.equals(clientId))).write(const OutboxCompanion(state: Value('pending'), error: Value(null)));
    unawaited(flush());
  }

  Future<void> discard(String clientId) => (db.delete(db.outbox)..where((o) => o.clientId.equals(clientId))).go();

  /// Sends everything waiting. Safe to call often (on resume, on connection back, after each new message).
  Future<void> flush() async {
    if (_running || sb.auth.currentUser == null) return;
    _running = true;
    _retry?.cancel();
    final touched = <String>{};
    try {
      for (final o in await db.pendingOutbox()) {
        try {
          await _send(o);
          touched.add(o.conversationId);
        } catch (e) {
          if (isOffline(e)) {
            _retry = Timer(const Duration(seconds: 20), flush); // try again soon; nothing else is lost
            break;
          }
          final attempts = o.attempts + 1;
          await (db.update(db.outbox)..where((x) => x.clientId.equals(o.clientId))).write(OutboxCompanion(
            attempts: Value(attempts),
            state: Value(attempts >= 3 ? 'failed' : 'pending'),
            error: Value(friendlyError(e)),
          ));
        }
      }
    } finally {
      _running = false;
    }
    for (final c in touched) {
      unawaited(sync.syncConversation(c).catchError((_) => 0));
    }
  }

  Future<void> _send(OutRow o) async {
    final me = sb.auth.currentUser!.id;
    if (o.attachmentId != null && !o.uploaded) {
      final ext = _ext(o.mime ?? '', o.fileName ?? '');
      final path = 'conv/${o.conversationId}/${o.attachmentId}.$ext';
      try {
        await sb.from('chat_attachments').insert({
          'id': o.attachmentId, 'conversation_id': o.conversationId, 'uploader_id': me, 'path': path, 'mime': o.mime,
          'bytes': o.bytes, 'name': (o.fileName ?? '').characters200, 'width': o.width, 'height': o.height, 'duration_ms': o.durationMs,
        });
      } on PostgrestException catch (e) {
        if (e.code != '23505') rethrow; // already registered by an earlier try
      }
      final f = File(o.localPath!);
      if (!await f.exists()) throw PostgrestException(message: 'The file is no longer on this phone.', code: '23514');
      await sb.storage.from('chat-media').upload(path, f, fileOptions: FileOptions(contentType: o.mime, upsert: true));
      await (db.update(db.outbox)..where((x) => x.clientId.equals(o.clientId))).write(const OutboxCompanion(uploaded: Value(true)));
      await db.into(db.atts).insertOnConflictUpdate(AttsCompanion.insert(
            id: o.attachmentId!, conversationId: o.conversationId, uploaderId: me, path: path, mime: o.mime!, bytes: o.bytes ?? 0,
            name: Value(o.fileName ?? ''), width: Value(o.width), height: Value(o.height), durationMs: Value(o.durationMs), localPath: Value(o.localPath)));
    }
    try {
      await sb.from('chat_messages').insert({
        'conversation_id': o.conversationId, 'sender_id': me, 'client_id': o.clientId, 'kind': o.kind, 'body': o.body,
        'reply_to': o.replyTo, 'mentions': jsonDecode(o.mentions), 'attachment_id': o.attachmentId, 'meta': jsonDecode(o.meta),
      });
    } on PostgrestException catch (e) {
      if (e.code != '23505') rethrow; // the same client id is already on the server: it was sent
    }
    // stays in the outbox until the sync brings back the stored copy, so the bubble never blinks out
  }

  static String _ext(String mime, String name) {
    const byMime = {'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/opus': 'opus', 'application/pdf': 'pdf'};
    final m = byMime[mime];
    if (m != null) return m;
    final dot = name.lastIndexOf('.');
    final e = dot >= 0 ? name.substring(dot + 1).toLowerCase() : '';
    return RegExp(r'^[a-z0-9]{1,8}$').hasMatch(e) ? e : 'bin';
  }
}

extension on String {
  String get characters200 => length > 200 ? substring(0, 200) : this;
}

final outboxProvider = Provider<Outbox>((ref) => Outbox(ref.watch(sbProvider), ref.watch(dbProvider), ref.watch(syncProvider)));
