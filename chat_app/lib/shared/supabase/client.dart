import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../app/env.dart';

/// Keeps the sign-in session in the phone's secure storage (Keychain / Keystore), not in plain preferences.
class SecureSessionStorage extends LocalStorage {
  SecureSessionStorage();
  static const _key = 'haarsha_chat_session';
  final _store = const FlutterSecureStorage();

  @override
  Future<void> initialize() async {}
  @override
  Future<bool> hasAccessToken() async => (await _store.read(key: _key)) != null;
  @override
  Future<String?> accessToken() => _store.read(key: _key);
  @override
  Future<void> persistSession(String persistSessionString) => _store.write(key: _key, value: persistSessionString);
  @override
  Future<void> removePersistedSession() => _store.delete(key: _key);
}

Future<void> initSupabase() => Supabase.initialize(
      url: Env.supabaseUrl,
      anonKey: Env.supabaseAnonKey,
      authOptions: FlutterAuthClientOptions(localStorage: SecureSessionStorage()),
    );

final sbProvider = Provider<SupabaseClient>((ref) => Supabase.instance.client);

/// Rebuilds whatever watches it when someone signs in or out.
final authStateProvider = StreamProvider<AuthState>((ref) => ref.watch(sbProvider).auth.onAuthStateChange);
final meIdProvider = Provider<String?>((ref) {
  ref.watch(authStateProvider);
  return ref.watch(sbProvider).auth.currentUser?.id;
});

/// A short message for the person, from a database or network error.
String friendlyError(Object e) {
  if (e is PostgrestException) {
    if (e.code == '42501' || e.code == '23514' || e.code == '23503') return e.message; // the database's own words
    return 'Something went wrong. Try again.';
  }
  if (e is FunctionException) {
    final d = e.details;
    if (d is Map && d['error'] is String) return d['error'] as String;
    return 'Something went wrong. Try again.';
  }
  if (e is AuthException) return e.message;
  final s = e.toString();
  if (s.contains('SocketException') || s.contains('ClientException') || s.contains('Failed host lookup')) return 'No connection. It will be sent when you are back online.';
  return 'Something went wrong. Try again.';
}

bool isOffline(Object e) {
  final s = e.toString();
  return s.contains('SocketException') || s.contains('ClientException') || s.contains('Failed host lookup') || s.contains('TimeoutException');
}
