import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app/app.dart';
import 'app/env.dart';
import 'shared/supabase/client.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (!Env.ready) {
    runApp(const MaterialApp(home: Scaffold(body: Center(child: Padding(
      padding: EdgeInsets.all(24),
      child: Text('Build settings are missing. Run with --dart-define-from-file=env.json (see README).'),
    )))));
    return;
  }
  await initSupabase();
  runApp(const ProviderScope(child: HaarshaChatApp()));
}
