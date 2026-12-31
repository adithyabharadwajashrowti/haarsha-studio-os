import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../shared/supabase/client.dart';

/// Files are never public: each view asks chat-file-link for a 10-minute link, and the server records who opened it.
/// Links are kept here until shortly before they expire, so scrolling a chat does not ask again for every photo.
class FileLinks {
  FileLinks(this.sb);
  final SupabaseClient sb;
  final _cache = <String, (String, DateTime)>{};
  final _inflight = <String, Future<String>>{};

  Future<String> url(String attachmentId, {bool download = false}) {
    final hit = _cache[attachmentId];
    if (!download && hit != null && hit.$2.isAfter(DateTime.now())) return Future.value(hit.$1);
    final key = '$attachmentId:$download';
    return _inflight[key] ??= () async {
      try {
        final r = await sb.functions.invoke('chat-file-link', body: {'attachment_id': attachmentId, if (download) 'download': true});
        final data = r.data;
        if (data is! Map || data['url'] is! String) throw Exception('This file is not available.');
        final u = data['url'] as String;
        if (!download) _cache[attachmentId] = (u, DateTime.now().add(const Duration(minutes: 8)));
        return u;
      } finally {
        _inflight.remove(key);
      }
    }();
  }

  void clear() => _cache.clear();
}

final fileLinksProvider = Provider<FileLinks>((ref) => FileLinks(ref.watch(sbProvider)));
