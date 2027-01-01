// chat-call-token: a LiveKit ticket for one person on one call. The database decides who is on the call
// (chat_start_call / chat_join_call); this only signs a ticket for someone who is on an active call in a chat they are in.
// Secrets: LIVEKIT_URL (wss://<project>.livekit.cloud), LIVEKIT_API_KEY, LIVEKIT_API_SECRET, from the studio's LiveKit
// account. The ticket lasts 2 hours and lets its holder into that call's room only.
// Deploy: supabase functions deploy chat-call-token  (JWT checked by Supabase: signed-in people only)
import { admin, caller, env, isUuid, json, readBody, str } from "../_shared/util.ts";

const b64url = (b: Uint8Array | string) =>
  btoa(typeof b === "string" ? unescape(encodeURIComponent(b)) : String.fromCharCode(...b)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

async function sign(key: string, secret: string, claims: Record<string, unknown>): Promise<string> {
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ iss: key, ...claims }));
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

Deno.serve(async (req) => {
  const me = await caller(req);
  if (!me) return json({ error: "Sign in first." }, 401);
  const b = await readBody(req);
  const callId = str(b?.call_id, 40);
  if (!isUuid(callId)) return json({ error: "Which call?" }, 400);
  const url = env("LIVEKIT_URL"), key = env("LIVEKIT_API_KEY"), secret = env("LIVEKIT_API_SECRET");
  if (!url.startsWith("wss://") || !key || secret.length < 32) return json({ error: "Calls are not set up yet." }, 503);
  const db = admin();
  const { data: call } = await db.from("chat_calls").select("id, conversation_id, video, ended_at").eq("id", callId).maybeSingle();
  if (!call || call.ended_at) return json({ error: "This call has ended." }, 410);
  const [{ data: mem }, { data: join }, { data: prof }] = await Promise.all([
    db.from("chat_members").select("user_id").eq("conversation_id", call.conversation_id).eq("user_id", me.id).is("left_at", null).maybeSingle(),
    db.from("chat_call_joins").select("user_id").eq("call_id", callId).eq("user_id", me.id).is("left_at", null).maybeSingle(),
    db.from("chat_profiles").select("display_name, deleted_at").eq("id", me.id).maybeSingle()]);
  if (!mem || !prof || prof.deleted_at) return json({ error: "Only people in this chat can join." }, 403);
  if (!join) return json({ error: "Answer the call first." }, 409);
  const now = Math.floor(Date.now() / 1000);
  const token = await sign(key, secret, {
    sub: me.id, name: String(prof.display_name ?? "").slice(0, 60), nbf: now - 10, exp: now + 2 * 3600,
    video: { room: `call-${callId}`, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false, canUpdateOwnMetadata: false },
  });
  return json({ url, token, room: `call-${callId}`, video: !!call.video });
});
