import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/auth/auth_screens.dart';
import '../features/calls/call_screen.dart';
import '../features/chat/chat_screen.dart';
import '../features/chat/drawings_screen.dart';
import '../features/chat/forward_and_star.dart';
import '../features/chat/site_checks_screen.dart';
import '../features/chat/tickets_and_search.dart';
import '../features/conversations/conversations_screen.dart';
import '../features/conversations/group_info_screen.dart';
import '../features/notifications/push.dart';
import '../shared/supabase/client.dart';

/// Links: /c/<id> opens a chat (from a notification), /invite?code=XXXX opens the invite form filled in.
final routerProvider = Provider<GoRouter>((ref) {
  final sb = ref.watch(sbProvider);
  final refresh = ValueNotifier(0);
  final sub = sb.auth.onAuthStateChange.listen((_) => refresh.value++);
  ref.onDispose(() {
    sub.cancel();
    refresh.dispose();
  });
  final uuid = RegExp(r'^[0-9a-f-]{36}$');
  return GoRouter(
    refreshListenable: refresh,
    redirect: (context, s) {
      final signedIn = sb.auth.currentSession != null;
      final open = s.matchedLocation == '/sign-in' || s.matchedLocation == '/invite';
      if (!signedIn && !open) return '/sign-in';
      if (signedIn && s.matchedLocation == '/sign-in') return '/';
      return null;
    },
    routes: [
      GoRoute(path: '/', builder: (_, __) => const ConversationsScreen()),
      GoRoute(path: '/sign-in', builder: (_, __) => const SignInScreen()),
      GoRoute(path: '/invite', builder: (_, s) => InviteScreen(code: s.uri.queryParameters['code'])),
      GoRoute(path: '/settings', builder: (_, __) => const SettingsScreen()),
      GoRoute(path: '/starred', builder: (_, __) => const StarredScreen()),
      GoRoute(
        path: '/call',
        redirect: (_, s) => uuid.hasMatch(s.uri.queryParameters['c'] ?? '') ? null : '/',
        builder: (_, s) {
          final q = s.uri.queryParameters;
          final id = q['id'];
          return CallScreen(
            callId: id != null && uuid.hasMatch(id) ? id : null,
            conversationId: q['c']!,
            video: q['v'] == '1',
            title: q['t'] ?? '',
            incoming: q['in'] == '1' && id != null,
            join: q['join'] == '1' && id != null,
            direct: q['d'] == '1',
          );
        },
      ),
      GoRoute(path: '/new', builder: (_, __) => const NewChatScreen()),
      GoRoute(path: '/invite-someone', builder: (_, s) => InviteSomeoneScreen(conversationId: s.uri.queryParameters['c'])),
      GoRoute(
        path: '/c/:id',
        redirect: (_, s) => uuid.hasMatch(s.pathParameters['id'] ?? '') ? null : '/',
        builder: (_, s) {
          ref.read(pushProvider).openChat = s.pathParameters['id'];
          return ChatScreen(key: ValueKey(s.pathParameters['id']), conversationId: s.pathParameters['id']!);
        },
        routes: [
          GoRoute(path: 'info', builder: (_, s) => GroupInfoScreen(conversationId: s.pathParameters['id']!)),
          GoRoute(path: 'tickets', builder: (_, s) => TicketsScreen(conversationId: s.pathParameters['id']!)),
          GoRoute(path: 'search', builder: (_, s) => SearchScreen(conversationId: s.pathParameters['id']!)),
          GoRoute(path: 'drawings', builder: (_, s) => DrawingsScreen(conversationId: s.pathParameters['id']!)),
          GoRoute(path: 'checks', builder: (_, s) => SiteChecksScreen(conversationId: s.pathParameters['id']!)),
        ],
      ),
    ],
  );
});
