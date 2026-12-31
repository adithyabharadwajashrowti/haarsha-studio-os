import 'package:supabase_flutter/supabase_flutter.dart';

/// Typed calls to the chat_* database functions (0011_chat_app.sql). Tables are read-only except through these
/// and plain message inserts, so every rule is checked in the database.
class ChatRpc {
  ChatRpc(this.sb);
  final SupabaseClient sb;

  Future<Map<String, dynamic>> ensureProfile([String? name]) async =>
      Map<String, dynamic>.from(await sb.rpc('chat_ensure_profile', params: {'p_display_name': name}) as Map);
  Future<String> startDirect(String other) async => await sb.rpc('chat_start_direct', params: {'p_other': other}) as String;
  Future<String> createGroup({required String kind, required String title, String? projectId, required List<String> members}) async =>
      await sb.rpc('chat_create_group', params: {'p_kind': kind, 'p_title': title, 'p_project_id': projectId, 'p_members': members}) as String;
  Future<void> addMembers(String conv, List<String> users) => sb.rpc('chat_add_members', params: {'p_conv': conv, 'p_users': users});
  Future<void> removeMember(String conv, String user) => sb.rpc('chat_remove_member', params: {'p_conv': conv, 'p_user': user});
  Future<void> setRole(String conv, String user, String role) => sb.rpc('chat_set_role', params: {'p_conv': conv, 'p_user': user, 'p_role': role});
  Future<void> updateGroup(String conv, {String? title, String? avatarPath}) =>
      sb.rpc('chat_update_group', params: {'p_conv': conv, 'p_title': title, 'p_avatar_path': avatarPath});
  Future<void> mark(String conv, {int read = 0, int delivered = 0}) =>
      sb.rpc('chat_mark', params: {'p_conv': conv, 'p_read_seq': read, 'p_delivered_seq': delivered});
  Future<void> mute(String conv, DateTime? until) => sb.rpc('chat_mute', params: {'p_conv': conv, 'p_until': until?.toUtc().toIso8601String()});
  Future<void> seen({bool? showLastSeen}) => sb.rpc('chat_seen', params: {'p_show': showLastSeen});
  Future<DateTime?> lastSeen(String user) async {
    final v = await sb.rpc('chat_last_seen', params: {'p_user': user});
    return v is String ? DateTime.tryParse(v)?.toLocal() : null;
  }

  Future<void> ticket(String id, String status) => sb.rpc('chat_ticket_set', params: {'p_ticket': id, 'p_status': status});
  Future<void> decide(String message, String decision, [String? note]) =>
      sb.rpc('chat_decide', params: {'p_message': message, 'p_decision': decision, 'p_note': note});
  Future<String> createInvite({String? conv, required String kind, required String email, String company = '', int days = 7, int uses = 1}) async =>
      await sb.rpc('chat_create_invite', params: {'p_conv': conv, 'p_kind': kind, 'p_email': email, 'p_company': company, 'p_days': days, 'p_uses': uses}) as String;
}
