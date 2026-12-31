import 'dart:io';

import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:path_provider/path_provider.dart';
import 'package:uuid/uuid.dart';

import '../../app/env.dart';

class Compressed {
  Compressed(this.file, this.width, this.height);
  final File file;
  final int? width, height;
}

/// Photos go out as JPEG at most 1080 px on the long side (about 150–400 KB), with location data removed.
/// Drawings and documents are sent as they are: they must stay readable.
Future<Compressed> compressPhoto(File src) async {
  final dir = await getTemporaryDirectory();
  final out = '${dir.path}/${const Uuid().v4()}.jpg';
  final r = await FlutterImageCompress.compressAndGetFile(
    src.path,
    out,
    minWidth: Env.maxImageSide,
    minHeight: Env.maxImageSide,
    quality: Env.imageQuality,
    format: CompressFormat.jpeg,
    keepExif: false,
  );
  if (r == null) throw Exception('This photo could not be prepared.');
  final f = File(r.path);
  if (await f.length() > Env.maxImageBytes) throw Exception('This photo is too large even after shrinking.');
  final decoded = await decodeImageSize(f);
  return Compressed(f, decoded?.$1, decoded?.$2);
}

/// Width and height from the JPEG header, so the bubble keeps its shape before the photo loads.
Future<(int, int)?> decodeImageSize(File f) async {
  final b = await f.openRead(0, 64 * 1024).fold<List<int>>([], (a, x) => a..addAll(x));
  var i = 2;
  while (i + 9 < b.length) {
    if (b[i] != 0xFF) return null;
    final m = b[i + 1], len = (b[i + 2] << 8) + b[i + 3];
    if (m >= 0xC0 && m <= 0xC3) return ((b[i + 7] << 8) + b[i + 8], (b[i + 5] << 8) + b[i + 6]);
    i += 2 + len;
  }
  return null;
}

/// The type the server accepts for a document, from its file name; null means it cannot be sent.
String? mimeForName(String name) {
  final e = name.contains('.') ? name.split('.').last.toLowerCase() : '';
  const map = {
    'pdf': 'application/pdf', 'zip': 'application/zip', 'txt': 'text/plain', 'csv': 'text/csv',
    'doc': 'application/msword', 'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'xls': 'application/vnd.ms-excel', 'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'ppt': 'application/vnd.ms-powerpoint', 'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'dwg': 'image/vnd.dwg', 'dxf': 'image/vnd.dxf', 'mp4': 'video/mp4',
    'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'webp': 'image/webp',
  };
  return map[e]; // SketchUp (.skp) is not accepted: share a link to it instead
}
