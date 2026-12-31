// chat-file-link: { attachment_id } → a 10-minute link to the file, for members of its chat only.
// Every link handed out is recorded (who, first and last time, how many times): proof that a drawing reached someone.
// Deploy: supabase functions deploy chat-file-link   (JWT verification on)
import { admin, asCaller, caller, isUuid, json, readBody, str } from "../_shared/util.ts";

Deno.serve(async (req) => {
  const me = await caller(req);
  if (!me) return json({ error: "Sign in first." }, 401);
  const b = await readBody(req, 512), id = str(b?.attachment_id, 36);
  if (!isUuid(id)) return json({ error: "Which file?" }, 400);
  // read it as the caller: the database rules decide whether they may see this file
  const { data: a } = await asCaller(req).from("chat_attachments").select("id, conversation_id, path, name, mime").eq("id", id).maybeSingle();
  if (!a) return json({ error: "This file is not available." }, 404);
  const db = admin(), now = new Date().toISOString();
  const { data: seen } = await db.from("chat_downloads").select("times").eq("attachment_id", id).eq("user_id", me.id).maybeSingle();
  if (seen) await db.from("chat_downloads").update({ last_at: now, times: (seen.times ?? 1) + 1 }).eq("attachment_id", id).eq("user_id", me.id);
  else await db.from("chat_downloads").insert({ attachment_id: id, user_id: me.id, conversation_id: a.conversation_id, first_at: now, last_at: now, times: 1 });
  const { data: s, error } = await db.storage.from("chat-media").createSignedUrl(a.path, 600, b?.download ? { download: a.name || true } : undefined);
  if (error || !s?.signedUrl) return json({ error: "The file could not be opened. Try again." }, 502);
  return json({ url: s.signedUrl, expires_in: 600, name: a.name, mime: a.mime });
});
