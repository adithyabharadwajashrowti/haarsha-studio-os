import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../shared/supabase/client.dart';
import '../../shared/sync/sync_engine.dart';
import '../../shared/widgets/common.dart';
import '../media/photo_upload.dart';
import 'auth_repository.dart';

class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key});
  @override
  ConsumerState<SignInScreen> createState() => _SignInState();
}

class _SignInState extends ConsumerState<SignInScreen> {
  final _email = TextEditingController(), _pass = TextEditingController();
  bool _busy = false;

  Future<void> _go() async {
    if (_email.text.trim().isEmpty || _pass.text.isEmpty) return showSnack(context, 'Enter your email and password.');
    setState(() => _busy = true);
    try {
      await ref.read(authRepoProvider).signIn(_email.text, _pass.text);
      if (mounted) context.go('/');
    } catch (e) {
      if (mounted) showSnack(context, friendlyError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: ListView(padding: const EdgeInsets.all(24), children: [
            const SizedBox(height: 40),
            Text('Haarsha Architects', style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 4),
            Text('Project chat', style: Theme.of(context).textTheme.bodyLarge),
            const SizedBox(height: 32),
            TextField(controller: _email, keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.email], decoration: const InputDecoration(labelText: 'Email')),
            const SizedBox(height: 12),
            TextField(controller: _pass, obscureText: true, autofillHints: const [AutofillHints.password], decoration: const InputDecoration(labelText: 'Password'), onSubmitted: (_) => _go()),
            const SizedBox(height: 20),
            FilledButton(onPressed: _busy ? null : _go, child: Text(_busy ? 'Signing in…' : 'Sign in')),
            TextButton(
              onPressed: () async {
                if (_email.text.trim().isEmpty) return showSnack(context, 'Enter your email first.');
                await ref.read(authRepoProvider).resetPassword(_email.text).catchError((_) {});
                if (context.mounted) showSnack(context, 'If that email has an account, a reset link is on its way.');
              },
              child: const Text('Forgot password'),
            ),
            const Divider(height: 40),
            OutlinedButton(onPressed: () => context.push('/invite'), child: const Text('I have an invite code')),
          ]),
        ),
      );
}

class InviteScreen extends ConsumerStatefulWidget {
  const InviteScreen({super.key, this.code});
  final String? code;
  @override
  ConsumerState<InviteScreen> createState() => _InviteState();
}

class _InviteState extends ConsumerState<InviteScreen> {
  late final _code = TextEditingController(text: widget.code ?? '');
  final _name = TextEditingController(), _email = TextEditingController(), _pass = TextEditingController();
  bool _busy = false;

  Future<void> _go() async {
    final signedIn = ref.read(meIdProvider) != null;
    if (_code.text.trim().length < 10) return showSnack(context, 'Enter the 10-character code from the studio.');
    if (!signedIn && (_name.text.trim().isEmpty || _email.text.trim().isEmpty)) return showSnack(context, 'Enter your name and the email the studio invited.');
    if (!signedIn && _pass.text.length < 8) return showSnack(context, 'Choose a password of at least 8 characters.');
    setState(() => _busy = true);
    try {
      final repo = ref.read(authRepoProvider);
      final conv = signedIn
          ? await repo.redeemSignedIn(_code.text)
          : await repo.redeemNew(code: _code.text, email: _email.text, password: _pass.text, name: _name.text);
      if (mounted) context.go(conv != null ? '/c/$conv' : '/');
    } catch (e) {
      if (mounted) showSnack(context, friendlyError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = ref.watch(meIdProvider) != null;
    return Scaffold(
      appBar: AppBar(title: const Text('Join with an invite')),
      body: ListView(padding: const EdgeInsets.all(24), children: [
        const Text('The studio sends you a code by email or WhatsApp. It works once, for the email it was sent to.'),
        const SizedBox(height: 20),
        TextField(controller: _code, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Invite code')),
        if (!signedIn) ...[
          const SizedBox(height: 12),
          TextField(controller: _name, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Your name')),
          const SizedBox(height: 12),
          TextField(controller: _email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email the studio invited')),
          const SizedBox(height: 12),
          TextField(controller: _pass, obscureText: true, autofillHints: const [AutofillHints.newPassword], decoration: const InputDecoration(labelText: 'Choose a password (8 or more characters)')),
        ],
        const SizedBox(height: 20),
        FilledButton(onPressed: _busy ? null : _go, child: Text(_busy ? 'Joining…' : 'Join')),
        if (!signedIn) TextButton(onPressed: () => context.canPop() ? context.pop() : context.go('/sign-in'), child: const Text('I already have an account')),
      ]),
    );
  }
}

/// Name, about, last-seen privacy, sign out, delete account.
class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});
  @override
  ConsumerState<SettingsScreen> createState() => _SettingsState();
}

class _SettingsState extends ConsumerState<SettingsScreen> {
  final _name = TextEditingController(), _about = TextEditingController();
  bool _loaded = false, _showLastSeen = true, _touched = false; // the server keeps the setting; only sent when changed here

  @override
  Widget build(BuildContext context) {
    final p = ref.watch(myProfileProvider).valueOrNull;
    if (p != null && !_loaded) {
      _loaded = true;
      _name.text = p['display_name'] as String? ?? '';
      _about.text = p['about'] as String? ?? '';
    }
    final studio = p?['kind'] == 'studio';
    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Center(
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: () async {
              try {
                final sb = ref.read(sbProvider);
                final path = await pickAndUploadPhoto(sb, label: 'me');
                if (path == null) return;
                await sb.from('chat_profiles').update({'avatar_path': path}).eq('id', sb.auth.currentUser!.id);
                ref.invalidate(myProfileProvider);
                await ref.read(syncProvider).syncProfiles([sb.auth.currentUser!.id]).catchError((_) {});
                if (context.mounted) showSnack(context, 'Photo updated');
              } catch (e) {
                if (context.mounted) showSnack(context, friendlyError(e));
              }
            },
            child: Stack(children: [
              Avatar(id: ref.read(sbProvider).auth.currentUser?.id ?? '', name: p?['display_name'] as String? ?? '', size: 96, path: p?['avatar_path'] as String?),
              const Positioned(right: 0, bottom: 0, child: CircleAvatar(radius: 16, child: Icon(Icons.photo_camera_outlined, size: 18))),
            ]),
          ),
        ),
        const Center(child: Padding(padding: EdgeInsets.only(top: 6, bottom: 8), child: Text('Tap to change your photo', style: TextStyle(fontSize: 12)))),
        TextField(controller: _name, maxLength: 60, decoration: const InputDecoration(labelText: 'Name')),
        TextField(controller: _about, maxLength: 140, decoration: const InputDecoration(labelText: 'About (company, role)')),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Show when I was last online'),
          subtitle: Text(_touched ? 'Off: you will not see others’ either.' : 'Unchanged unless you switch it here. Off: you will not see others’ either.'),
          value: _showLastSeen,
          onChanged: (v) => setState(() {
            _showLastSeen = v;
            _touched = true;
          }),
        ),
        FilledButton(
          onPressed: () async {
            try {
              await ref.read(authRepoProvider).updateProfile(name: _name.text, about: _about.text, showLastSeen: _touched ? _showLastSeen : null);
              ref.invalidate(myProfileProvider);
              if (context.mounted) showSnack(context, 'Saved');
            } catch (e) {
              if (context.mounted) showSnack(context, friendlyError(e));
            }
          },
          child: const Text('Save'),
        ),
        const Divider(height: 40),
        ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.vpn_key_outlined), title: const Text('Enter another invite code'), onTap: () => context.push('/invite')),
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.logout),
          title: const Text('Sign out'),
          onTap: () async {
            await ref.read(authRepoProvider).signOut();
            if (context.mounted) context.go('/sign-in');
          },
        ),
        if (!studio)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.delete_forever_outlined, color: Theme.of(context).colorScheme.error),
            title: Text('Delete my account', style: TextStyle(color: Theme.of(context).colorScheme.error)),
            subtitle: const Text('Your login, name and photo are removed. Messages you sent stay in the project record as “Deleted user”.'),
            onTap: () async {
              final ok = await confirm(context, 'Delete your account?', 'This cannot be undone. You will leave every chat.', action: 'Delete account');
              if (!ok) return;
              try {
                await ref.read(authRepoProvider).deleteAccount();
                if (context.mounted) context.go('/sign-in');
              } catch (e) {
                if (context.mounted) showSnack(context, friendlyError(e));
              }
            },
          ),
      ]),
    );
  }
}
