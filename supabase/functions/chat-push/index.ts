// chat-push: sends phone notifications for new chat messages, from chat_push_queue (filled by the database).
// Called by a Database Webhook on chat_push_queue INSERT, and by a once-a-minute cron as a backstop; both send the
// header x-push-secret. Uses FCM HTTP v1 (iPhones through FCM's APNs link).
// Secrets: FCM_SERVICE_ACCOUNT (the Firebase service account JSON). The shared password is checked against the
// database vault ('chat_push_secret', migration 0014); CHAT_PUSH_SECRET, if set, is accepted too.
// Deploy: supabase functions deploy chat-push --no-verify-jwt
import { admin, env, json } from "../_shared/util.ts";

type Row = Record<string, any>;   // database rows; every field used is checked where it is read

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// ---- Google access token for FCM, from the service account (kept for 50 minutes)
let token: { value: string; until: number } | null = null;
const b64url = (s: string | Uint8Array) => btoa(typeof s === "string" ? s : String.fromCharCode(...s)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
async function accessToken(sa: Row): Promise<string> {
  if (token && token.until > Date.now()) return token.value;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const pem = String(sa.private_key).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claim}`)));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` }) });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error("FCM sign-in failed: " + (j.error_description ?? r.status));
  token = { value: j.access_token, until: Date.now() + 50 * 60 * 1000 };
  return token.value;
}

const preview = (m: Row, name: string): string => {
  const meta = m.meta && typeof m.meta === "object" ? m.meta : {};
  const t = ({ image: "Photo", voice: "Voice note", file: "Document", checkpoint: "Site photo",
    drawing: `Drawing ${meta.no ?? ""} ${meta.rev ?? ""}`.trim(), approval: `Asks for approval: ${m.body ?? ""}`, call: meta.video ? "Incoming video call" : "Incoming voice call" } as Record<string, string>)[m.kind] ?? String(m.body ?? "");
  return t.length > 140 ? t.slice(0, 139) + "…" : t || name;
};

Deno.serve(async (req) => {
  const given = req.headers.get("x-push-secret") ?? "";
  const db = admin();
  let ok = sameSecret(given, Deno.env.get("CHAT_PUSH_SECRET") ?? "");
  if (!ok && given.length === 64) {
    const { data } = await db.rpc("chat_push_secret_ok", { p: given });
    ok = data === true;
  }
  if (!ok) return json({ error: "forbidden" }, 403);
  let sa: Row;
  try { sa = JSON.parse(env("FCM_SERVICE_ACCOUNT")); } catch { return json({ error: "Push is not set up yet." }, 503); }
  const { data: queue } = await db.from("chat_push_queue").select("*").is("sent_at", null).lt("attempts", 5).order("id").limit(100);
  let sent = 0;
  for (const q of queue ?? []) {
    let err: string | null = null;
    try {
      const { data: m } = await db.from("chat_messages").select("id, conversation_id, sender_id, kind, body, meta, mentions, deleted_at").eq("id", q.message_id).maybeSingle();
      if (m && !m.deleted_at) {
        const [{ data: conv }, { data: who }, { data: mem }, { data: blocks }] = await Promise.all([
          db.from("chat_conversations").select("kind, title").eq("id", m.conversation_id).maybeSingle(),
          db.from("chat_profiles").select("display_name").eq("id", m.sender_id).maybeSingle(),
          db.from("chat_members").select("user_id, muted_until").eq("conversation_id", m.conversation_id).is("left_at", null).neq("user_id", m.sender_id),
          db.from("chat_blocks").select("blocker_id").eq("blocked_id", m.sender_id)]);
        const blocked = new Set((blocks ?? []).map((x: Row) => x.blocker_id)), mentioned = new Set(Array.isArray(m.mentions) ? m.mentions : []);
        const to = (mem ?? []).filter((x: Row) => !blocked.has(x.user_id) && (mentioned.has(x.user_id) || !x.muted_until || new Date(x.muted_until) < new Date())).map((x: Row) => x.user_id);
        if (to.length) {
          const { data: toks } = await db.from("chat_device_tokens").select("token, user_id").in("user_id", to);
          const name = who?.display_name ?? "Someone", group = conv && conv.kind !== "direct";
          const title = group ? String(conv.title ?? "Project chat") : name, body = (group ? `${name}: ` : "") + preview(m, name);
          const bearer = (toks ?? []).length ? await accessToken(sa) : "";
          for (const t of toks ?? []) {
            const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
              method: "POST", headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
              body: JSON.stringify({ message: { token: t.token, notification: { title, body }, data: { conversation_id: m.conversation_id, message_id: m.id, ...(m.kind === "call" ? { kind: "call", call_id: String(m.meta?.call_id ?? ""), video: m.meta?.video ? "1" : "0" } : {}) },
                android: { priority: "high", notification: { tag: m.conversation_id } }, apns: { payload: { aps: { sound: "default", "thread-id": m.conversation_id } } } } }) });
            if (r.ok) { sent++; continue; }
            const e = await r.json().catch(() => ({}));
            const code = JSON.stringify(e?.error?.details ?? e?.error?.status ?? "");
            if (r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(code)) await db.from("chat_device_tokens").delete().eq("token", t.token);   // phone gone or app removed
            else if (r.status >= 500 || r.status === 429) throw new Error("FCM busy " + r.status);
          }
        }
      }
    } catch (e) { err = String((e as Error).message ?? e).slice(0, 300); }
    await db.from("chat_push_queue").update(err ? { attempts: (q.attempts ?? 0) + 1, error: err } : { sent_at: new Date().toISOString(), error: null }).eq("id", q.id);
  }
  return json({ processed: (queue ?? []).length, sent });
});
