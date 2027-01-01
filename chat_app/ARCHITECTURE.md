# Haarsha Studio chat app: architecture

Flutter app for iOS and Android: the studio, clients, contractors, consultants and vendors, one chat per project.
Voice and video calls go through LiveKit (features/calls); Supabase only decides who is on a call. Same Supabase project as Studio OS (`supabase/migrations/0011_chat_app.sql`), so project chats, drawings
shared, approvals, @mention tickets and site photos show up in the dashboard.

## Folders

```
chat_app/
├── pubspec.yaml
├── analysis_options.yaml
(Edge Functions live in the repo's supabase/functions/chat-* and _shared, next to the Studio OS ones)
│   ├── chat-redeem-invite/             invite code + email + password → account (public sign-ups stay off)
│   ├── chat-file-link/                 checks membership, records the download, returns a 10-minute signed link
│   ├── chat-push/                      reads chat_push_queue, sends FCM (APNs through FCM), skips muted and blocked
│   ├── chat-call-token/                a LiveKit ticket (2 h, that call's room only) for someone who has answered the call
│   └── chat-delete-account/            store requirement: removes the login, anonymises the profile, keeps the record
└── lib/
    ├── main.dart                       bootstrap: env, Supabase, Firebase, Drift, ProviderScope
    ├── app/
    │   ├── app.dart                    MaterialApp.router, theme, locale
    │   ├── router.dart                 GoRouter: auth redirect, deep links from notifications (/c/:id, /c/:id/m/:mid)
    │   ├── theme.dart
    │   └── env.dart                    SUPABASE_URL, SUPABASE_ANON_KEY via --dart-define (no service keys in the app)
    ├── shared/
    │   ├── db/
    │   │   ├── database.dart           Drift database, migrations
    │   │   ├── tables.dart             conversations, members, messages, attachments, reactions, outbox, sync_state
    │   │   └── daos/                   conversation_dao.dart, message_dao.dart, outbox_dao.dart
    │   ├── supabase/
    │   │   ├── client.dart             Supabase client, session in secure storage
    │   │   └── rpc.dart                typed wrappers for the chat_* functions
    │   ├── sync/
    │   │   ├── sync_engine.dart        pulls changes after change_seq per conversation, 200 at a time, into Drift
    │   │   └── outbox.dart             sends queued messages with client_id; a duplicate means it already went
    │   ├── models/                     Conversation, Member, Message (kind: text, image, file, voice, drawing,
    │   │                               approval, checkpoint, system), Attachment, Ticket, Profile
    │   └── widgets/                    avatar, empty and error states, network banner
    └── features/
        ├── auth/
        │   ├── data/auth_repository.dart          sign in, redeem invite, sign out, delete account
        │   ├── providers.dart
        │   └── ui/                                sign_in_screen, invite_screen, profile_screen (name, photo, about, last seen)
        ├── conversations/
        │   ├── data/conversation_repository.dart  list from Drift, refresh from Supabase, start 1:1, new group, members
        │   ├── providers.dart
        │   └── ui/                                conversation_list_screen, new_group_screen, group_info_screen, member_picker
        ├── chat/
        │   ├── data/
        │   │   ├── message_repository.dart        send, edit (15 min), delete for everyone, react, search
        │   │   ├── live_channel.dart              Realtime private channel conv:<id>, only while the screen is open;
        │   │   │                                  a broadcast triggers a sync; typing sent at most every 3 s
        │   │   └── receipts.dart                  chat_mark(read, delivered), batched
        │   ├── providers.dart
        │   └── ui/
        │       ├── chat_screen.dart               paged list from Drift, newest at the bottom
        │       ├── composer.dart                  text, @mention picker, reply, attach, hold-to-record
        │       ├── bubbles/                       text, image, file, voice, drawing (no., rev, purpose, who opened it),
        │       │                                  approval (OK to proceed: approve or decline), checkpoint photo, system
        │       ├── tickets_sheet.dart             my open @mention tickets: seen, done
        │       └── search_screen.dart
        ├── media/
        │   ├── compress.dart                      images to about 1080 px JPEG/WebP; size caps before upload
        │   ├── upload_service.dart                register the file (chat_attachments), then upload to chat-media
        │   ├── file_links.dart                    asks chat-file-link for a signed link; cache by attachment id
        │   ├── voice_recorder.dart                AAC in .m4a, mono, 24–32 kbps, up to 5 minutes
        │   └── voice_player.dart
        └── notifications/
            ├── push_service.dart                  FCM token to chat_device_tokens, refresh, remove on sign-out
            └── notification_router.dart           tap → open the chat at the message
```

## How messages move

- **Sending.** The app writes the message to the local outbox with a new `client_id`, shows it at once, and inserts it.
  The database sets `seq`, `change_seq` and the time. A retry after a lost reply hits the unique `(sender_id, client_id)`
  and counts as sent.
- **Receiving.** Each conversation keeps `last_change_seq` locally. Sync reads
  `chat_messages where conversation_id = ? and change_seq > ? order by change_seq limit 200` until empty. New messages,
  edits, deletions, reactions and approval decisions all arrive the same way.
- **Live.** Only the open chat screen joins its Realtime channel. The database announces `{id, seq, change_seq}` on it;
  the app then runs the sync above, so every row still passes the database rules. The chat list refreshes on opening,
  on resume and on a push.
- **Receipts.** `chat_mark` moves `last_delivered_seq` and `last_read_seq` forward, sent at most every few seconds.
  "Read by" = members whose `last_read_seq` ≥ the message's `seq`.
- **Files.** Register in `chat_attachments`, then upload to `chat-media/conv/<conversation>/<attachment>.<ext>`.
  Members cannot read the bucket directly: `chat-file-link` checks membership, records the download and signs a short link.
- **Calls** (migration 0015). `chat_start_call` checks the caller is in the chat (and not blocked, 1:1), joins a call already
  going instead of starting a second, writes the `call` line in the chat and rings each member on their private topic
  `user:<id>` (only that person can listen). `chat_join_call` / `chat_leave_call` track who is on it in `chat_call_joins`;
  when the last person leaves the call ends as ended, missed or declined, and the chat line gets its status and length.
  The voice and video go through LiveKit; the app gets a ticket from `chat-call-token`. Closed phones hear about the call
  through the notification for the call line (needs Firebase).
- **Forwarded** messages carry `{"forwarded": true}` in meta; the database keeps only that mark (two triggers around
  `chat_message_before`). Files are fetched once and sent as new files to each chat.
- **Stars** (`chat_stars`): one row per person and message; each person reads and changes only their own.
- **Photos**: profile and group photos in the private `chat-avatars` bucket, under the uploader's own folder, 512 px.

## Staying within Supabase limits

- Realtime only on the open chat screen, presence only there, typing throttled to one every 3 seconds.
- Images compressed before upload; voice notes in AAC at a low bitrate; 25 MB a file (enforced by the bucket too).
- Local cache first: lists and history come from Drift, so reopening the app costs no egress.
- Signed links cached by attachment id until they expire.

## Rules the database enforces (tested in `tests/security/db_chat.sh`, 62 checks; calls, forwarding and stars in `db_calls.sh`, 23; push wake-ups in `db_push.sh`, 15)

- People see only the chats they are in. The principal and admin also see every group and project chat, not 1:1 chats.
- Outside people get accounts only through a studio invite. They can message studio staff 1:1, not each other.
  Only the studio starts groups and project chats.
- Edits: the sender, text only, within 15 minutes; the old text is kept. Delete for everyone hides the message and its
  file from members; the original is kept for the principal. Nothing is hard-deleted from the app.
- @mentions in a group or project chat become tickets (open, seen, done) for the person tagged.
- "OK to proceed?" messages name a studio member, who alone can approve or decline, once.
- Drawings are shared only by the studio, with number, revision and purpose.
