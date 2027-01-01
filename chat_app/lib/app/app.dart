import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../features/calls/call_service.dart';
import '../features/chat/message_repository.dart';
import '../features/notifications/push.dart';
import '../shared/supabase/client.dart';
import '../shared/supabase/rpc.dart';
import '../shared/sync/outbox.dart';
import '../shared/sync/sync_engine.dart';
import 'router.dart';
import 'theme.dart';

class HaarshaChatApp extends ConsumerStatefulWidget {
  const HaarshaChatApp({super.key});
  @override
  ConsumerState<HaarshaChatApp> createState() => _AppState();
}

class _AppState extends ConsumerState<HaarshaChatApp> with WidgetsBindingObserver {
  StreamSubscription<AuthState>? _auth;
  StreamSubscription<String>? _taps;
  StreamSubscription<IncomingCall>? _ring;
  Timer? _seen;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final push = ref.read(pushProvider);
    push.init().then((_) => _taps = push.taps.listen(_openTap));
    _ring = ref.read(callServiceProvider).incoming.listen((c) {
      final calls = ref.read(callServiceProvider);
      if (calls.activeCall != null) return; // already on a call
      calls.activeCall = c.callId;
      ref.read(routerProvider).push(callRoute(callId: c.callId, conv: c.conversationId, video: c.video, title: c.title, incoming: true, direct: c.title == c.from));
    });
    _auth = ref.read(sbProvider).auth.onAuthStateChange.listen((s) {
      if (s.event == AuthChangeEvent.signedIn || (s.event == AuthChangeEvent.initialSession && s.session != null)) _onSignedIn();
      if (s.event == AuthChangeEvent.signedOut) ref.read(callServiceProvider).stop();
    });
  }

  /// A notification tap: a chat id, or call:<call id>:<chat id>:<1 if video> for a call.
  Future<void> _openTap(String p) async {
    final router = ref.read(routerProvider);
    if (!p.startsWith('call:')) {
      router.go('/c/$p');
      return;
    }
    final parts = p.split(':');
    if (parts.length < 4) return;
    final calls = ref.read(callServiceProvider);
    final call = await calls.call(parts[1]).catchError((_) => null);
    if (call == null || call['ended_at'] != null || calls.activeCall != null) {
      router.go('/c/${parts[2]}');
      return;
    }
    calls.activeCall = parts[1];
    router.go('/c/${parts[2]}');
    router.push(callRoute(callId: parts[1], conv: parts[2], video: parts[3] == '1', incoming: true));
  }

  Future<void> _onSignedIn() async {
    ref.read(callServiceProvider).listen();
    final sync = ref.read(syncProvider);
    await sync.syncConversations().catchError((_) {});
    unawaited(ref.read(messageRepoProvider).markDeliveredAll());
    unawaited(ref.read(outboxProvider).flush());
    unawaited(ref.read(pushProvider).register());
    _heartbeat();
  }

  /// "Last seen": at most one update every 2 minutes while the app is open.
  void _heartbeat() {
    _seen?.cancel();
    final rpc = ChatRpc(ref.read(sbProvider));
    rpc.seen().catchError((_) {});
    _seen = Timer.periodic(const Duration(minutes: 2), (_) => rpc.seen().catchError((_) {}));
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (ref.read(sbProvider).auth.currentSession == null) return;
    if (s == AppLifecycleState.resumed) {
      _onSignedIn();
    } else if (s == AppLifecycleState.paused) {
      _seen?.cancel();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _auth?.cancel();
    _taps?.cancel();
    _ring?.cancel();
    _seen?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp.router(
        title: 'Haarsha chat',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(Brightness.light),
        darkTheme: buildTheme(Brightness.dark),
        routerConfig: ref.watch(routerProvider),
      );
}
