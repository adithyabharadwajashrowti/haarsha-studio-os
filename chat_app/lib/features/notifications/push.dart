import 'dart:async';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../app/env.dart';
import '../../shared/supabase/client.dart';
import '../../shared/sync/sync_engine.dart';
import '../auth/auth_repository.dart';

/// Push: the phone's FCM token is stored in chat_device_tokens (only the owner can see it); the chat-push Edge Function
/// sends to it. A tap opens the chat. While the app is open, a small banner shows unless that chat is on screen.
const firebaseOptions = FirebaseOptions(
  apiKey: Env.firebaseApiKey,
  appId: Env.firebaseAppId,
  messagingSenderId: Env.firebaseSenderId,
  projectId: Env.firebaseProjectId,
);

@pragma('vm:entry-point')
Future<void> firebaseBackgroundHandler(RemoteMessage m) async {
  // nothing to do: the system shows the notification; the app syncs when opened
}

class PushService {
  PushService(this.sb, this.sync);
  final SupabaseClient sb;
  final SyncEngine sync;
  final _local = FlutterLocalNotificationsPlugin();
  final _taps = StreamController<String>.broadcast();
  String? openChat; // set by the chat screen's route
  StreamSubscription<String>? _refresh;

  Stream<String> get taps => _taps.stream;

  Future<void> init() async {
    try {
      if (!Env.pushReady) throw StateError('no Firebase settings in this build');
      await Firebase.initializeApp(options: firebaseOptions);
    } catch (e) {
      debugPrint('Push is off: Firebase is not configured ($e)');
      return;
    }
    FirebaseMessaging.onBackgroundMessage(firebaseBackgroundHandler);
    await _local.initialize(
      const InitializationSettings(android: AndroidInitializationSettings('@mipmap/ic_launcher'), iOS: DarwinInitializationSettings()),
      onDidReceiveNotificationResponse: (r) {
        final p = r.payload;
        if (p != null) _taps.add(p);
      },
    );
    await _local
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
        ?.createNotificationChannel(const AndroidNotificationChannel('chat', 'Messages', importance: Importance.high));

    FirebaseMessaging.onMessage.listen((m) {
      final conv = m.data['conversation_id'] as String?;
      if (m.data['kind'] == 'call') return; // the open app rings by itself
      if (conv != null) {
        sync.syncConversations().catchError((_) {});
        sync.syncConversation(conv).catchError((_) => 0);
      }
      if (conv == openChat || m.notification == null) return;
      _local.show(
        conv.hashCode,
        m.notification!.title,
        m.notification!.body,
        const NotificationDetails(android: AndroidNotificationDetails('chat', 'Messages', importance: Importance.high, priority: Priority.high), iOS: DarwinNotificationDetails()),
        payload: conv,
      );
    });
    FirebaseMessaging.onMessageOpenedApp.listen((m) {
      final t = _tapOf(m.data);
      if (t != null) _taps.add(t);
    });
    final initial = await FirebaseMessaging.instance.getInitialMessage();
    final t = initial == null ? null : _tapOf(initial.data);
    if (t != null) Future.microtask(() => _taps.add(t));
  }

  static String? _tapOf(Map<String, dynamic> d) {
    final c = d['conversation_id'] as String?;
    if (c == null) return null;
    if (d['kind'] == 'call' && d['call_id'] is String && (d['call_id'] as String).isNotEmpty) return 'call:${d['call_id']}:$c:${d['video'] == '1' ? 1 : 0}';
    return c;
  }

  /// After sign-in: ask permission once and store this phone's token for the signed-in person.
  Future<void> register() async {
    if (Firebase.apps.isEmpty || sb.auth.currentUser == null) return;
    final fm = FirebaseMessaging.instance;
    final perm = await fm.requestPermission(alert: true, badge: true, sound: true);
    if (perm.authorizationStatus == AuthorizationStatus.denied) return;
    if (Platform.isIOS) await fm.getAPNSToken();
    final token = await fm.getToken();
    if (token != null) await _save(token);
    _refresh ??= fm.onTokenRefresh.listen(_save);
  }

  Future<void> _save(String token) async {
    final me = sb.auth.currentUser?.id;
    if (me == null) return;
    AuthRepository.deviceToken = token;
    await sb.from('chat_device_tokens').upsert({'token': token, 'user_id': me, 'platform': Platform.isIOS ? 'ios' : 'android', 'updated_at': DateTime.now().toUtc().toIso8601String()}).catchError((_) => null);
  }
}

final pushProvider = Provider<PushService>((ref) => PushService(ref.watch(sbProvider), ref.watch(syncProvider)));
