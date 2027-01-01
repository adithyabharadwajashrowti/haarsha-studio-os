import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../shared/supabase/client.dart';

/// Someone is calling this phone (heard on the private topic user:<my id> while the app is open).
class IncomingCall {
  IncomingCall({required this.callId, required this.conversationId, required this.title, required this.from, required this.video});
  final String callId, conversationId, title, from;
  final bool video;
}

/// Calls: the database decides who may start, join and end a call (chat_start_call, chat_join_call,
/// chat_leave_call) and writes the call's line in the chat. The chat-call-token function then gives a LiveKit ticket
/// to someone who is on the call; the voice and video travel through LiveKit, not through Supabase.
class CallService {
  CallService(this.sb);
  final SupabaseClient sb;
  RealtimeChannel? _ch;
  final _incoming = StreamController<IncomingCall>.broadcast();
  final _events = StreamController<(String, String)>.broadcast(); // ('answered' | 'ended', call id)

  Stream<IncomingCall> get incoming => _incoming.stream;
  Stream<(String, String)> get events => _events.stream;

  /// The call this phone is on, or ringing for; a second call rings as busy (not shown).
  String? activeCall;

  static Map<String, dynamic> _body(Map<String, dynamic> p) => p['payload'] is Map ? Map<String, dynamic>.from(p['payload'] as Map) : p;

  void listen() {
    final me = sb.auth.currentUser?.id;
    if (me == null || _ch != null) return;
    final ch = sb.channel('user:$me', opts: const RealtimeChannelConfig(private: true));
    ch
        .onBroadcast(
          event: 'ring',
          callback: (p) {
            final b = _body(p);
            final id = b['call_id'], conv = b['conversation_id'];
            if (id is! String || conv is! String) return;
            _incoming.add(IncomingCall(
              callId: id,
              conversationId: conv,
              title: (b['title'] ?? b['from'] ?? 'Call').toString(),
              from: (b['from'] ?? '').toString(),
              video: b['video'] == true,
            ));
          },
        )
        .onBroadcast(event: 'answered', callback: (p) => _events.add(('answered', '${_body(p)['call_id']}')))
        .onBroadcast(event: 'ended', callback: (p) => _events.add(('ended', '${_body(p)['call_id']}')))
        .subscribe();
    _ch = ch;
  }

  Future<void> stop() async {
    final ch = _ch;
    _ch = null;
    if (ch != null) await sb.removeChannel(ch);
  }

  /// Starts a call in a chat, or joins the one already going there. Returns the call's id.
  Future<String> start(String conv, {required bool video}) async {
    final r = await sb.rpc('chat_start_call', params: {'p_conv': conv, 'p_video': video});
    return r as String;
  }

  Future<void> join(String callId) async {
    await sb.rpc('chat_join_call', params: {'p_call': callId});
  }

  Future<void> leave(String callId, {bool decline = false}) async {
    await sb.rpc('chat_leave_call', params: {'p_call': callId, 'p_decline': decline});
  }

  /// A LiveKit ticket for a call this person has joined.
  Future<({String url, String token, bool video})> ticket(String callId) async {
    final r = await sb.functions.invoke('chat-call-token', body: {'call_id': callId});
    final d = r.data;
    if (d is! Map || d['token'] is! String || d['url'] is! String) throw Exception('Calls are not available right now.');
    return (url: d['url'] as String, token: d['token'] as String, video: d['video'] == true);
  }

  /// Is this call still going? (a notification can be tapped after the call ended)
  Future<Map<String, dynamic>?> call(String id) =>
      sb.from('chat_calls').select('id, conversation_id, video, started_by, answered_at, ended_at').eq('id', id).maybeSingle();
}

final callServiceProvider = Provider<CallService>((ref) => CallService(ref.watch(sbProvider)));

/// The route for the call screen. [incoming]: ring with Accept / Decline. [join]: go straight in (a "Join" tap).
String callRoute({String? callId, required String conv, required bool video, String title = '', bool incoming = false, bool join = false, bool direct = false}) =>
    Uri(path: '/call', queryParameters: {
      if (callId != null) 'id': callId,
      'c': conv,
      'v': video ? '1' : '0',
      if (title.isNotEmpty) 't': title,
      if (incoming) 'in': '1',
      if (join) 'join': '1',
      if (direct) 'd': '1',
    }).toString();
