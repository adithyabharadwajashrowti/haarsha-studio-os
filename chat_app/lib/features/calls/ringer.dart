import 'dart:typed_data';

import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// Rings with the phone's own ringtone while a call is coming in: a high-priority call notification that keeps
/// sounding until it is answered, declined or the caller gives up (Android's "insistent" flag), and shows on the lock screen.
class Ringer {
  static final _n = FlutterLocalNotificationsPlugin();
  static const _id = 7001;
  static bool _ready = false;

  static Future<void> _init() async {
    if (_ready) return;
    await _n.initialize(const InitializationSettings(android: AndroidInitializationSettings('@mipmap/ic_launcher'), iOS: DarwinInitializationSettings()));
    await _n.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()?.createNotificationChannel(const AndroidNotificationChannel(
          'calls',
          'Calls',
          description: 'Incoming voice and video calls',
          importance: Importance.max,
          sound: UriAndroidNotificationSound('content://settings/system/ringtone'),
          audioAttributesUsage: AudioAttributesUsage.notificationRingtone,
        ));
    _ready = true;
  }

  static Future<void> start(String title, {required bool video}) async {
    try {
      await _init();
      await _n.show(
        _id,
        title,
        video ? 'Incoming video call' : 'Incoming voice call',
        NotificationDetails(
          android: AndroidNotificationDetails('calls', 'Calls',
              importance: Importance.max,
              priority: Priority.max,
              category: AndroidNotificationCategory.call,
              fullScreenIntent: true,
              ongoing: true,
              autoCancel: false,
              sound: const UriAndroidNotificationSound('content://settings/system/ringtone'),
              audioAttributesUsage: AudioAttributesUsage.notificationRingtone,
              additionalFlags: Int32List.fromList(<int>[4])), // FLAG_INSISTENT: keep ringing
          iOS: const DarwinNotificationDetails(presentSound: true),
        ),
      );
    } catch (_) {
      // no ringing is better than a crash; the call screen still shows
    }
  }

  static Future<void> stop() async {
    try {
      await _n.cancel(_id);
    } catch (_) {}
  }
}
