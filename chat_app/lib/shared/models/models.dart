import 'dart:convert';

/// Small helpers for reading server rows. Rows from Supabase are Map<String, dynamic>.
DateTime? ts(Object? v) => v is String ? DateTime.tryParse(v)?.toLocal() : null;
int asInt(Object? v) => v is int ? v : (v is num ? v.toInt() : int.tryParse('$v') ?? 0);
String jsonList(Object? v) => jsonEncode(v is List ? v : const []);
String jsonObj(Object? v) => jsonEncode(v is Map ? v : const {});
List<String> decodeIds(String s) {
  try {
    final v = jsonDecode(s);
    return v is List ? v.whereType<String>().toList() : const [];
  } catch (_) {
    return const [];
  }
}

Map<String, dynamic> decodeMeta(String s) {
  try {
    final v = jsonDecode(s);
    return v is Map<String, dynamic> ? v : const {};
  } catch (_) {
    return const {};
  }
}

/// Labels the person sees for each kind of account.
const kindLabel = {
  'studio': 'Haarsha Architects',
  'client': 'Client',
  'contractor': 'Contractor',
  'consultant': 'Consultant',
  'vendor': 'Vendor',
};

/// One line for the chat list and notifications.
String previewOf(String kind, String? body, Map<String, dynamic> meta, {bool deleted = false}) {
  if (deleted) return 'This message was deleted';
  switch (kind) {
    case 'image':
      return (body?.isNotEmpty ?? false) ? 'Photo: $body' : 'Photo';
    case 'voice':
      return 'Voice note';
    case 'file':
      return 'Document${(meta['name'] ?? '') != '' ? ': ${meta['name']}' : ''}';
    case 'drawing':
      return 'Drawing ${meta['no'] ?? ''} ${meta['rev'] ?? ''}'.trim();
    case 'approval':
      return 'Approval: ${body ?? ''}';
    case 'call':
      final what = meta['video'] == true ? 'Video call' : 'Voice call';
      return switch (meta['status']) { 'missed' => 'Missed ${what.toLowerCase()}', 'declined' => 'Declined ${what.toLowerCase()}', 'ringing' || 'live' => '$what · ongoing', _ => what };
    case 'checkpoint':
      return 'Site photo${(meta['check'] ?? '') != '' ? ': ${meta['check']}' : ''}';
    default:
      return body ?? '';
  }
}

/// Status a sent message shows: one tick sent, two delivered, two blue read.
enum Receipt { pending, failed, sent, delivered, read }
