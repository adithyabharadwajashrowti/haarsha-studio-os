// chat-delete-account: removes the caller's login (App Store and Play Store rule). The project record stays:
// their messages remain under "Deleted user", their name, photo and phone tokens are removed, and they leave every chat.
// Studio staff are refused here: their account also signs them in to Studio OS, so the studio admin removes it.
// Deploy: supabase functions deploy chat-delete-account   (JWT verification on)
import { admin, caller, json, readBody } from "../_shared/util.ts";

Deno.serve(async (req) => {
  const me = await caller(req);
  if (!me) return json({ error: "Sign in first." }, 401);
  const b = await readBody(req, 256);
  if (b?.confirm !== "DELETE") return json({ error: "Confirm by sending DELETE." }, 400);
  const db = admin();
  const { data: p } = await db.from("chat_profiles").select("kind, avatar_path, deleted_at").eq("id", me.id).maybeSingle();
  if (p?.kind === "studio") return json({ error: "Studio accounts are removed by the studio admin." }, 403);
  const now = new Date().toISOString();
  if (p && !p.deleted_at) {
    await db.from("chat_profiles").update({ display_name: "Deleted user", about: "", company: "", avatar_path: null, show_last_seen: false, last_seen_at: null, deleted_at: now }).eq("id", me.id);
    await db.from("chat_members").update({ left_at: now, role: "member" }).eq("user_id", me.id).is("left_at", null);
    await db.from("chat_device_tokens").delete().eq("user_id", me.id);
    await db.from("chat_blocks").delete().eq("blocker_id", me.id);
    if (p.avatar_path) await db.storage.from("chat-avatars").remove([p.avatar_path]);
  }
  const { error } = await db.auth.admin.deleteUser(me.id);
  if (error) return json({ error: "The account could not be deleted. Try again." }, 500);
  return json({ ok: true });
});
