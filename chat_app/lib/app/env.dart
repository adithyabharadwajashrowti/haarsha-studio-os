/// Build settings, passed with --dart-define (see README). Only the public anon key is ever in the app.
class Env {
  static const supabaseUrl = String.fromEnvironment('SUPABASE_URL');
  static const supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY');
  // Firebase (push). Public identifiers, the same ones every installed copy carries; empty = push off.
  static const firebaseApiKey = String.fromEnvironment('FIREBASE_API_KEY');
  static const firebaseAppId = String.fromEnvironment('FIREBASE_APP_ID');
  static const firebaseSenderId = String.fromEnvironment('FIREBASE_SENDER_ID');
  static const firebaseProjectId = String.fromEnvironment('FIREBASE_PROJECT_ID');
  static bool get pushReady => firebaseApiKey.isNotEmpty && firebaseAppId.isNotEmpty && firebaseSenderId.isNotEmpty && firebaseProjectId.isNotEmpty;
  static bool get ready => supabaseUrl.startsWith('https://') && supabaseAnonKey.isNotEmpty;

  // limits that keep storage and data use small (Supabase Free in beta, Pro at launch)
  static const maxImageSide = 1080;
  static const imageQuality = 75;
  static const maxFileBytes = 25 * 1024 * 1024; // same as the chat-media bucket
  static const maxImageBytes = 5 * 1024 * 1024; // after compression
  static const maxVoice = Duration(minutes: 5);
  static const typingEvery = Duration(seconds: 3);
  static const syncPage = 200;
}
