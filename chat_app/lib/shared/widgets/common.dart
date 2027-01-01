import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

void showSnack(BuildContext context, String text) =>
    ScaffoldMessenger.of(context)..hideCurrentSnackBar()..showSnackBar(SnackBar(content: Text(text)));

Future<bool> confirm(BuildContext context, String title, String body, {String action = 'OK'}) async =>
    await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(action)),
        ],
      ),
    ) ??
    false;

Future<String?> askText(BuildContext context, String title, {String hint = '', String initial = '', int max = 300, String action = 'Send'}) {
  final c = TextEditingController(text: initial);
  return showDialog<String>(
    context: context,
    builder: (d) => AlertDialog(
      title: Text(title),
      content: TextField(controller: c, autofocus: true, maxLength: max, maxLines: null, decoration: InputDecoration(hintText: hint)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.pop(d, c.text.trim().isEmpty ? null : c.text.trim()), child: Text(action)),
      ],
    ),
  );
}

/// A profile or group photo when there is one (from the private chat-avatars bucket, by a link that lasts an hour),
/// otherwise initials in a coloured circle; the colour comes from the id, so a person keeps theirs everywhere.
class Avatar extends StatelessWidget {
  const Avatar({super.key, required this.id, required this.name, this.size = 40, this.group = false, this.path});
  final String id, name;
  final String? path;
  final double size;
  final bool group;

  static final _links = <String, (String, DateTime)>{};
  static final _asking = <String, Future<String?>>{};
  static Future<String?> link(String path) {
    final hit = _links[path];
    if (hit != null && hit.$2.isAfter(DateTime.now())) return Future.value(hit.$1);
    return _asking[path] ??= () async {
      try {
        final u = await Supabase.instance.client.storage.from('chat-avatars').createSignedUrl(path, 3600);
        _links[path] = (u, DateTime.now().add(const Duration(minutes: 50)));
        return u;
      } catch (_) {
        return null;
      } finally {
        _asking.remove(path);
      }
    }();
  }

  @override
  Widget build(BuildContext context) {
    final hue = (id.codeUnits.fold<int>(0, (a, b) => a * 31 + b) % 360).toDouble();
    final words = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
    final initials = words.isEmpty ? '?' : (words.first[0] + (words.length > 1 ? words.last[0] : '')).toUpperCase();
    Widget plain() => CircleAvatar(
          radius: size / 2,
          backgroundColor: HSLColor.fromAHSL(1, hue, 0.35, 0.82).toColor(),
          foregroundColor: HSLColor.fromAHSL(1, hue, 0.45, 0.25).toColor(),
          child: group ? Icon(Icons.groups_2_outlined, size: size * 0.5) : Text(initials, style: TextStyle(fontSize: size * 0.36, fontWeight: FontWeight.w600)),
        );
    final p = path;
    if (p == null || p.isEmpty) return plain();
    return FutureBuilder<String?>(
      future: link(p),
      builder: (_, s) => s.data == null
          ? plain()
          : CircleAvatar(radius: size / 2, backgroundImage: CachedNetworkImageProvider(s.data!, cacheKey: 'avatar:$p')),
    );
  }
}

String shortTime(DateTime? t) {
  if (t == null) return '';
  final now = DateTime.now();
  if (t.year == now.year && t.month == now.month && t.day == now.day) return DateFormat.jm().format(t);
  if (now.difference(t).inDays < 7) return DateFormat.E().format(t);
  return DateFormat.yMd().format(t);
}

String dayLabel(DateTime t) {
  final now = DateTime.now(), d = DateTime(t.year, t.month, t.day), today = DateTime(now.year, now.month, now.day);
  if (d == today) return 'Today';
  if (d == today.subtract(const Duration(days: 1))) return 'Yesterday';
  return DateFormat.yMMMd().format(t);
}

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.title, required this.body, this.action});
  final IconData icon;
  final String title, body;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Icon(icon, size: 48, color: Theme.of(context).colorScheme.outline),
            const SizedBox(height: 12),
            Text(title, style: Theme.of(context).textTheme.titleMedium, textAlign: TextAlign.center),
            const SizedBox(height: 6),
            Text(body, textAlign: TextAlign.center),
            if (action != null) ...[const SizedBox(height: 16), action!],
          ]),
        ),
      );
}
