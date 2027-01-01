import 'dart:async';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../app/env.dart';
import '../../shared/db/database.dart';
import '../../shared/models/models.dart';
import '../../shared/sync/outbox.dart';
import '../../shared/widgets/common.dart';
import '../media/compress.dart';
import '../media/voice.dart';

/// The typing bar: text with @mentions, reply, edit, attachments, and hold-to-record voice notes.
class Composer extends ConsumerStatefulWidget {
  const Composer({
    super.key,
    required this.conv,
    required this.isGroup,
    required this.people, // userId -> name, for members other than me
    required this.studioPeople, // members from the studio, for approvals
    required this.onTyping,
    this.replyTo,
    this.replyName,
    this.editing,
    required this.onClearReply,
    required this.onSaveEdit,
  });
  final String conv;
  final bool isGroup;
  final Map<String, String> people, studioPeople;
  final VoidCallback onTyping, onClearReply;
  final MsgRow? replyTo, editing;
  final String? replyName;
  final Future<void> Function(String body) onSaveEdit;

  @override
  ConsumerState<Composer> createState() => _ComposerState();
}

class _ComposerState extends ConsumerState<Composer> {
  final _text = TextEditingController();
  final _focus = FocusNode();
  final _rec = VoiceRecorder();
  bool _recording = false;
  Timer? _tick;
  String? _mentionQuery;

  @override
  void didUpdateWidget(Composer old) {
    super.didUpdateWidget(old);
    if (widget.editing != null && widget.editing?.id != old.editing?.id) {
      _text.text = widget.editing!.body ?? '';
      _focus.requestFocus();
    }
    if (widget.replyTo != null && widget.replyTo?.id != old.replyTo?.id) _focus.requestFocus();
  }

  @override
  void dispose() {
    _tick?.cancel();
    _rec.dispose();
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _changed(String v) {
    widget.onTyping();
    if (!widget.isGroup) return setState(() {}); // the send / microphone button follows the text
    final caret = _text.selection.baseOffset < 0 ? v.length : _text.selection.baseOffset;
    final before = v.substring(0, caret.clamp(0, v.length));
    final m = RegExp(r'(^|\s)@([^\s@]{0,30})$').firstMatch(before);
    setState(() => _mentionQuery = m?.group(2));
  }

  void _pickMention(String name) {
    final v = _text.text, caret = _text.selection.baseOffset < 0 ? v.length : _text.selection.baseOffset;
    final start = v.substring(0, caret).lastIndexOf('@');
    final next = '${v.substring(0, start)}@$name ${v.substring(caret)}';
    _text.value = TextEditingValue(text: next, selection: TextSelection.collapsed(offset: start + name.length + 2));
    setState(() => _mentionQuery = null);
  }

  /// The ids of people whose "@Name" is in the text (at most 20, as the database allows).
  List<String> _mentions(String body) =>
      [for (final e in widget.people.entries) if (e.value.isNotEmpty && body.contains('@${e.value}')) e.key].take(20).toList();

  Future<void> _send() async {
    final body = _text.text.trim();
    if (body.isEmpty) return;
    if (body.length > 4000) return showSnack(context, 'That is too long for one message (4,000 characters).');
    if (widget.editing != null) {
      await widget.onSaveEdit(body);
    } else {
      await ref.read(outboxProvider).queueText(widget.conv, body, replyTo: widget.replyTo?.id, mentions: widget.isGroup ? _mentions(body) : const []);
    }
    _text.clear();
    widget.onClearReply();
    setState(() => _mentionQuery = null);
  }

  Future<void> _attach() async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      builder: (s) => SafeArea(
        child: Wrap(children: [
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: const Text('Camera'), onTap: () => Navigator.pop(s, 'camera')),
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: const Text('Photos'), onTap: () => Navigator.pop(s, 'gallery')),
          ListTile(leading: const Icon(Icons.description_outlined), title: const Text('Document or drawing (PDF, DWG, Office)'), onTap: () => Navigator.pop(s, 'file')),
          if (widget.studioPeople.isNotEmpty)
            ListTile(leading: const Icon(Icons.task_alt), title: const Text('Ask for approval'), onTap: () => Navigator.pop(s, 'approval')),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    final out = ref.read(outboxProvider);
    try {
      if (choice == 'camera' || choice == 'gallery') {
        final picker = ImagePicker();
        final files = choice == 'camera'
            ? [if (await picker.pickImage(source: ImageSource.camera) case final x?) x]
            : await picker.pickMultiImage(limit: 10);
        for (final x in files) {
          final c = await compressPhoto(File(x.path));
          await out.queueFile(widget.conv, kind: 'image', file: c.file, mime: 'image/jpeg', name: 'photo.jpg', width: c.width, height: c.height, replyTo: widget.replyTo?.id);
        }
      } else if (choice == 'file') {
        final r = await FilePicker.platform.pickFiles(withData: false);
        final f = r?.files.single;
        if (f == null || f.path == null) return;
        final mime = mimeForName(f.name);
        if (mime == null) {
          if (mounted) showSnack(context, f.name.toLowerCase().endsWith('.skp') ? 'SketchUp files are not shared here. Share a link to the file instead.' : 'This type of file cannot be sent.');
          return;
        }
        if (f.size > Env.maxFileBytes) {
          if (mounted) showSnack(context, 'Files can be up to 25 MB. Share a link for larger ones.');
          return;
        }
        await out.queueFile(widget.conv, kind: 'file', file: File(f.path!), mime: mime, name: f.name, replyTo: widget.replyTo?.id);
      } else if (choice == 'approval') {
        await _askApproval();
      }
      widget.onClearReply();
    } catch (e) {
      if (mounted) showSnack(context, e.toString().replaceFirst('Exception: ', ''));
    }
  }

  Future<void> _askApproval() async {
    String? who = widget.studioPeople.keys.length == 1 ? widget.studioPeople.keys.first : null;
    final q = TextEditingController(text: _text.text.trim());
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => StatefulBuilder(
        builder: (d, set) => AlertDialog(
          title: const Text('Ask for approval'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: q, maxLength: 4000, maxLines: null, decoration: const InputDecoration(labelText: 'What should go ahead?', hintText: 'e.g. Start ceiling framing as per drawing C-03 R2')),
            DropdownButtonFormField<String>(
              value: who,
              decoration: const InputDecoration(labelText: 'Who decides'),
              items: [for (final e in widget.studioPeople.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
              onChanged: (v) => set(() => who = v),
            ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(d, true), child: const Text('Send')),
          ],
        ),
      ),
    );
    if (ok != true) return;
    if (q.text.trim().isEmpty || who == null) {
      if (mounted) showSnack(context, 'Say what needs approving and who decides.');
      return;
    }
    await ref.read(outboxProvider).queueApproval(widget.conv, q.text.trim(), approverId: who!);
    _text.clear();
  }

  Future<void> _startRecording() async {
    final ok = await _rec.start(onLimit: _stopRecording);
    if (!ok) {
      if (mounted) showSnack(context, 'Allow the microphone in Settings to send voice notes.');
      return;
    }
    setState(() => _recording = true);
    _tick = Timer.periodic(const Duration(milliseconds: 500), (_) {
      if (mounted) setState(() {});
    });
  }

  Future<void> _stopRecording({bool cancel = false}) async {
    _tick?.cancel();
    if (!_recording) return;
    setState(() => _recording = false);
    if (cancel) return _rec.cancel();
    final r = await _rec.stop();
    if (r == null) {
      if (mounted) showSnack(context, 'Hold to record a voice note.');
      return;
    }
    await ref.read(outboxProvider).queueFile(widget.conv, kind: 'voice', file: r.$1, mime: 'audio/mp4', name: 'voice.m4a', durationMs: r.$2, replyTo: widget.replyTo?.id);
    widget.onClearReply();
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final suggestions = _mentionQuery == null
        ? const <MapEntry<String, String>>[]
        : widget.people.entries.where((e) => e.value.toLowerCase().contains(_mentionQuery!.toLowerCase())).take(6).toList();
    final hasText = _text.text.trim().isNotEmpty;
    return SafeArea(
      top: false,
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        if (suggestions.isNotEmpty)
          Material(
            elevation: 2,
            child: Column(children: [
              for (final s in suggestions)
                ListTile(dense: true, leading: Avatar(id: s.key, name: s.value, size: 28), title: Text(s.value), subtitle: const Text('Gets a task for this message'), onTap: () => _pickMention(s.value)),
            ]),
          ),
        if (widget.replyTo != null || widget.editing != null)
          Container(
            color: cs.surfaceContainerHigh,
            padding: const EdgeInsets.fromLTRB(12, 6, 4, 6),
            child: Row(children: [
              Icon(widget.editing != null ? Icons.edit_outlined : Icons.reply, size: 18),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  widget.editing != null
                      ? 'Editing message'
                      : '${widget.replyName ?? ''}: ${previewOf(widget.replyTo!.kind, widget.replyTo!.body, decodeMeta(widget.replyTo!.meta))}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              IconButton(tooltip: widget.editing != null ? 'Cancel editing' : 'Cancel reply', icon: const Icon(Icons.close), onPressed: () {
                if (widget.editing != null) _text.clear();
                widget.onClearReply();
              }),
            ]),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 4, 4, 6),
          child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            if (!_recording && widget.editing == null) IconButton(tooltip: 'Attach', icon: const Icon(Icons.add_circle_outline), onPressed: _attach),
            Expanded(
              child: _recording
                  ? Padding(
                      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
                      child: Row(children: [
                        Icon(Icons.fiber_manual_record, color: cs.error, size: 14),
                        const SizedBox(width: 8),
                        Text('${_rec.elapsed.inMinutes}:${(_rec.elapsed.inSeconds % 60).toString().padLeft(2, '0')}   Release to send, slide away to cancel'),
                      ]),
                    )
                  : TextField(
                      controller: _text,
                      focusNode: _focus,
                      minLines: 1,
                      maxLines: 6,
                      textCapitalization: TextCapitalization.sentences,
                      decoration: InputDecoration(hintText: widget.isGroup ? 'Message  (type @ to give someone a task)' : 'Message', border: const OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(24))), isDense: true),
                      onChanged: _changed,
                    ),
            ),
            if (hasText || widget.editing != null)
              IconButton(tooltip: widget.editing != null ? 'Save' : 'Send', icon: Icon(widget.editing != null ? Icons.check : Icons.send), onPressed: _send)
            else
              Semantics(
                button: true,
                label: _recording ? 'Recording a voice note' : 'Voice note, press and hold to record',
                child: GestureDetector(
                  onLongPressStart: (_) => _startRecording(),
                  onLongPressEnd: (e) => _stopRecording(cancel: e.localPosition.dx < -60),
                  child: Padding(padding: const EdgeInsets.all(12), child: Icon(_recording ? Icons.mic : Icons.mic_none, color: _recording ? cs.error : null)),
                ),
              ),
          ]),
        ),
      ]),
    );
  }
}
