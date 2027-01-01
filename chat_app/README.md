# Haarsha chat (iOS and Android)

The project chat for Haarsha Architects: the studio, clients, contractors, consultants and vendors.
Text, photos, documents and drawings, voice notes, replies, reactions, read ticks, @mention tasks and
"OK to proceed?" approvals; voice and video calls (1:1 and group), forwarding, starred messages, profile and group
photos. It uses the same Supabase project as Studio OS (tables named `chat_*`).

**Getting the app:** GitHub builds it (Actions > "Chat app (Android)"). Every push builds it and opens it on a virtual
Android phone; a new download is published only when the workflow is run by hand (Run workflow), under Releases:
`Haarsha-chat.apk` for almost every phone, `Haarsha-chat-older-phones.apk` for phones from before about 2017.

Read `ARCHITECTURE.md` for how it fits together.

## What has and has not been checked

| | Status |
|---|---|
| Database rules (`0011`, `0012`, `0014`, `0015`) | All live (31 Dec to 1 Jan). 62 + 26 + 23 + 15 checks pass on a local copy (`tests/security/db_chat.sh`, `db_chat_link.sh`, `db_calls.sh`, `db_push.sh`). Build the copy with `bash tests/local_db/setup.sh`, then run `bash tests/run_all.sh db`. |
| Edge Functions (`../supabase/functions/chat-*`) | Deployed; they answer and refuse as designed (49 checks in `tests/security/edge/edge_functions.py`). Notifications wait for `FCM_SERVICE_ACCOUNT`, calls for the LiveKit secrets. |
| Flutter app (`lib/`) | Compiles (`flutter analyze` on every GitHub build). On a virtual Android phone: installs, opens, invite screen and back work, a wrong sign-in reaches the server and is refused, no crash. **Not yet run on a real phone; no real call placed yet.** |

## 1. Make the app folders and add packages

You need Flutter 3.27 or newer.

```bash
cd chat_app
flutter create . --org in.haarsha --project-name haarsha_chat --platforms android,ios
# flutter create puts back a sample lib/main.dart and test/widget_test.dart: restore ours, remove the sample test
git checkout lib/main.dart && rm -f test/widget_test.dart
# the command in pubspec.yaml, which fills in versions:
flutter pub add supabase_flutter 'flutter_riverpod:^2.6.1' go_router drift drift_flutter firebase_core firebase_messaging \
  'flutter_local_notifications:^19.0.0' flutter_image_compress record just_audio image_picker 'file_picker:^10.0.0' path_provider \
  cached_network_image flutter_secure_storage url_launcher uuid intl
flutter pub add --dev drift_dev build_runner flutter_lints
dart run build_runner build --delete-conflicting-outputs   # makes lib/shared/db/database.g.dart
flutter analyze
```

Send me what `flutter analyze` prints and I will fix it.

## 2. Phone permissions

**Android** `android/app/src/main/AndroidManifest.xml`, inside `<manifest>`:

```xml
<uses-permission android:name="android.permission.INTERNET"/>
<uses-permission android:name="android.permission.RECORD_AUDIO"/>
<uses-permission android:name="android.permission.CAMERA"/>
<uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>
```

Set `minSdkVersion 23` in `android/app/build.gradle`.

**iOS** `ios/Runner/Info.plist`:

| Key | Text the person sees |
|---|---|
| `NSMicrophoneUsageDescription` | To record voice notes for your project chats. |
| `NSCameraUsageDescription` | To take site photos and send them in a chat. |
| `NSPhotoLibraryUsageDescription` | To send photos from your library. |

In Xcode, add **Push Notifications** and **Background Modes → Remote notifications** to the Runner target.

## 3. Push notifications (Firebase)

1. Make a Firebase project in the studio's Google account and add an Android and an iOS app (bundle id `com.haarsha.haarsha_chat`).
2. `dart pub global activate flutterfire_cli && flutterfire configure` (writes the Firebase files; they are kept out of git).
3. iOS: in Firebase > Project settings > Cloud Messaging, upload an APNs key from the Apple Developer account.
4. Firebase > Project settings > Service accounts > Generate new private key. Keep the JSON file safe; it goes into a Supabase secret below and nowhere else.

Without Firebase the app still works; it just shows no notifications.

Done for the studio on 1 Jan 2027: Firebase project `haarsha-studio`, Android app registered, its public identifiers in the
GitHub build. Step 4 (the private key into Supabase as `FCM_SERVICE_ACCOUNT`) is still to do.

## 3b. Calls (LiveKit)

1. Make a LiveKit Cloud account in the studio's name (livekit.io, free Build plan: a fixed monthly allowance of minutes that
   stops rather than charging) and create a project.
2. Project > Settings > API keys: create a key.
3. Supabase > Edge Functions > Secrets: `LIVEKIT_URL` (the `wss://...livekit.cloud` address), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.

No rebuild needed. Until then the call button says "Calls are not set up yet". The database decides who is on a call;
`chat-call-token` gives a LiveKit ticket (2 hours, that call's room only) to people who have answered.

## 4. Supabase

Only when you say go. Back up first, as with 0008–0010.

```bash
cd .. && supabase db push            # or paste 0011_chat_app.sql in the SQL editor
supabase functions deploy chat-redeem-invite --no-verify-jwt
supabase functions deploy chat-file-link
supabase functions deploy chat-delete-account
supabase functions deploy chat-push --no-verify-jwt
supabase secrets set CHAT_PUSH_SECRET="<a long random string>"
supabase secrets set FCM_SERVICE_ACCOUNT="$(cat path/to/service-account.json)"
```

Done by migration 0014 (no webhook to set up): each new queue row calls `chat-push` with a password kept in the database vault.
Old manual route, not needed: Database > Webhooks > Create: table `chat_push_queue`, event Insert, type Supabase Edge Function `chat-push`,
header `x-push-secret` = the same random string. (A once-a-minute cron calling the same function catches any missed ones; optional.)

Keep "Allow new users to sign up" **off** in Authentication settings: outsiders only get accounts through invite codes.

## 5. Run it

```bash
cp env.example.json env.json        # put the anon key in; env.json is not committed
flutter run --dart-define-from-file=env.json
```

Only the anon key goes in the app. The service role key and the Firebase service account stay in Supabase secrets.

## 6. Try it

1. Sign in as a studio member (their Studio OS login). Their chat profile is made on first sign-in.
2. New chat > Project, add people, then Invite someone: enter a contractor's email and send them the code.
3. On a second phone: "I have an invite code", same email, a password. They land in the project chat.
4. In Studio OS, open the project's Project chat tab: it is the same chat. Send an issued drawing from the Drawing
   register; when the contractor opens it on the phone, the register shows who opened it and when.
5. On the contractor's phone, open the project chat > Site checkpoints, take a photo for a check: Studio OS shows the
   check as received with the photo.
6. Check: a message with @name makes a task; "Ask for approval" shows OK / Not yet only to the named studio member;
   a document opened by the contractor shows up in `chat_downloads`; airplane mode then send: the message goes when back online, once.

## Stores

Apple Developer Program $99 a year; Google Play $25 once. Both stores require the in-app account deletion,
which is in Settings > Delete my account (outside accounts only; studio staff are removed by the studio admin).
