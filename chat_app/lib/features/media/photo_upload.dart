import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:image_picker/image_picker.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// A profile or group photo: picked from the gallery (or taken), made small (512 px, well under the 1 MB limit), stored in
/// the private chat-avatars bucket under this person's own folder. Returns the stored path, or null if nothing was picked.
Future<String?> pickAndUploadPhoto(SupabaseClient sb, {required String label, ImageSource source = ImageSource.gallery}) async {
  final me = sb.auth.currentUser?.id;
  if (me == null) return null;
  final x = await ImagePicker().pickImage(source: source, maxWidth: 1600, maxHeight: 1600);
  if (x == null) return null;
  final bytes = await FlutterImageCompress.compressWithFile(x.path, minWidth: 512, minHeight: 512, quality: 80, format: CompressFormat.jpeg, keepExif: false);
  if (bytes == null || bytes.isEmpty) throw Exception('This photo could not be prepared.');
  final path = '$me/$label-${DateTime.now().millisecondsSinceEpoch}.jpg';
  await sb.storage.from('chat-avatars').uploadBinary(path, bytes, fileOptions: const FileOptions(contentType: 'image/jpeg'));
  return path;
}
