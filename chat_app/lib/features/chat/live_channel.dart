import 'dart:async';

import 'package:supabase_flutter/supabase_flutter.dart';

import '../../app/env.dart';
import '../../shared/sync/sync_engine.dart';

/// The open chat's live line. The database announces "message <id> changed" on the private topic conv:<id>
/// (only members can listen); the app then fetches the change through the normal sync, so nothing that matters
/// depends on Realtime staying connected. Typing goes the other way, at most once every 3 seconds.
class LiveChannel {
  LiveChannel(this.sb, this.sync, this.conv, {required this.onTyping, required this.onChange});
  final SupabaseClient sb;
  final SyncEngine sync;
  final String conv;
  final void Function(String userId) onTyping;
  final void Function() onChange;

  RealtimeChannel? _ch;
  DateTime _lastTyping = DateTime.fromMillisecondsSinceEpoch(0);
  Timer? _debounce;

  Future<void> open() async {
    // the Supabase client keeps the Realtime connection's sign-in up to date itself
    final ch = sb.channel('conv:$conv', opts: const RealtimeChannelConfig(private: true, self: false));
    void changed(Map<String, dynamic> _) {
      // several changes in a burst become one fetch
      _debounce?.cancel();
      _debounce = Timer(const Duration(milliseconds: 250), () async {
        await sync.syncConversation(conv).catchError((_) => 0);
        onChange();
      });
    }

    ch
        .onBroadcast(event: 'insert', callback: changed)
        .onBroadcast(event: 'update', callback: changed)
        .onBroadcast(
          event: 'typing',
          callback: (p) {
            final u = p['payload'] is Map ? (p['payload'] as Map)['user_id'] : p['user_id'];
            if (u is String && u != sb.auth.currentUser?.id) onTyping(u);
          },
        )
        .subscribe((status, err) {
      // after a reconnect, catch up on anything announced while the line was down
      if (status == RealtimeSubscribeStatus.subscribed) changed(const {});
    });
    _ch = ch;
  }

  /// Called on every keystroke; sends at most one "typing" every 3 seconds.
  void typing() {
    final now = DateTime.now();
    if (now.difference(_lastTyping) < Env.typingEvery) return;
    _lastTyping = now;
    _ch?.sendBroadcastMessage(event: 'typing', payload: {'user_id': sb.auth.currentUser?.id});
  }

  Future<void> close() async {
    _debounce?.cancel();
    final ch = _ch;
    _ch = null;
    if (ch != null) await sb.removeChannel(ch);
  }
}
