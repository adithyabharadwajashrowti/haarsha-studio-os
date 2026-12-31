import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../shared/db/database.dart';
import '../../shared/supabase/client.dart';
import '../../shared/supabase/rpc.dart';
import '../media/file_links.dart';

/// Sign-in by email and password only (no SMS). Outsiders get their account from an invite code the studio
/// sends them; studio staff use the account they already have for Studio OS. Public sign-up stays off.
class AuthRepository {
  AuthRepository(this.sb, this.db, this.links);
  final SupabaseClient sb;
  final AppDb db;
  final FileLinks links;

  Future<void> signIn(String email, String password) async {
    await sb.auth.signInWithPassword(email: email.trim().toLowerCase(), password: password);
    try {
      await ChatRpc(sb).ensureProfile(); // studio staff get their chat profile here; others already have one from the invite
    } catch (_) {
      await sb.auth.signOut(); // a login with no chat access is not kept on the phone
      rethrow;
    }
  }

  /// New person with an invite: the server makes the account for the invited email, then we sign in.
  /// Returns the chat they were invited to, if any.
  Future<String?> redeemNew({required String code, required String email, required String password, required String name}) async {
    final r = await sb.functions.invoke('chat-redeem-invite', body: {'code': code, 'email': email.trim().toLowerCase(), 'password': password, 'display_name': name.trim()});
    final conv = r.data is Map ? (r.data as Map)['conversation_id'] as String? : null;
    await signIn(email, password);
    return conv;
  }

  /// Someone already signed in who got another invite (a new project, say).
  Future<String?> redeemSignedIn(String code) async {
    final r = await sb.functions.invoke('chat-redeem-invite', body: {'code': code});
    return r.data is Map ? (r.data as Map)['conversation_id'] as String? : null;
  }

  Future<void> resetPassword(String email) => sb.auth.resetPasswordForEmail(email.trim().toLowerCase());

  Future<void> signOut() async {
    final me = sb.auth.currentUser?.id;
    final token = _lastToken;
    if (me != null && token != null) {
      await sb.from('chat_device_tokens').delete().eq('token', token).catchError((_) => null); // no pushes after sign-out
    }
    await sb.auth.signOut();
    await db.wipe();
    links.clear();
  }

  /// Removes the login (required by both app stores). Studio staff are refused: the studio admin removes those.
  Future<void> deleteAccount() async {
    await sb.functions.invoke('chat-delete-account', body: {'confirm': 'DELETE'});
    await sb.auth.signOut().catchError((_) {});
    await db.wipe();
    links.clear();
  }

  Future<void> updateProfile({String? name, String? about, bool? showLastSeen}) async {
    final me = sb.auth.currentUser!.id;
    await sb.from('chat_profiles').update({
      if (name != null) 'display_name': name.trim(),
      if (about != null) 'about': about.trim(),
      if (showLastSeen != null) 'show_last_seen': showLastSeen,
    }).eq('id', me);
  }

  static String? _lastToken;
  static set deviceToken(String? t) => _lastToken = t;
}

final authRepoProvider = Provider<AuthRepository>((ref) => AuthRepository(ref.watch(sbProvider), ref.watch(dbProvider), ref.watch(fileLinksProvider)));

/// My own profile row from the server (kind decides what the studio-only buttons show).
final myProfileProvider = FutureProvider<Map<String, dynamic>?>((ref) async {
  final me = ref.watch(meIdProvider);
  if (me == null) return null;
  return await ref.watch(sbProvider).from('chat_profiles').select('id, display_name, about, kind, company, avatar_path').eq('id', me).maybeSingle();
});
final isStudioProvider = Provider<bool>((ref) => ref.watch(myProfileProvider).valueOrNull?['kind'] == 'studio');
