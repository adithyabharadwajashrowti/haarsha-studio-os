// send-mail: email from the studio's own address (handover emails), through Resend. Off until the studio sets it up:
//   secrets RESEND_API_KEY (an account in the studio's name) and MAIL_FROM ("Haarsha Architects <studio@haarshaarchitects.com>",
//   on a domain verified in Resend). Without them every call answers "not set up" and the app opens the mail app instead.
// Who can send: active Studio OS members only. To whom: only an email address the studio already has on record
// (a contact, a team member, or someone invited to a chat), so the function cannot be used to email strangers.
// Limits: 40 emails a person a day, text only, no attachments. Every send is logged in mail_log.
// Deploy: supabase functions deploy send-mail   (JWT verification on)
import { admin, caller, env, json, readBody, str } from "../_shared/util.ts";

const PER_DAY = Number(env("MAIL_PER_DAY", "40"));
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

Deno.serve(async (req) => {
  const key = env("RESEND_API_KEY"), from = env("MAIL_FROM");
  const me = await caller(req);
  if (!me) return json({ error: "Sign in first." }, 401);
  const db = admin();
  const { data: m } = await db.from("members").select("email, name, active").eq("email", me.email).eq("active", true).maybeSingle();
  if (!m) return json({ error: "Only the studio team can send email." }, 403);
  const b = await readBody(req, 24000);
  if (!b) return json({ error: "Send { to, subject, text }." }, 400);
  if (b.check === true) return json({ ready: !!(key && from), from: from ? from.replace(/^.*<|>.*$/g, "") : "" });
  if (!key || !from) return json({ error: "Studio email is not set up yet." }, 503);

  const to = str(b.to, 200).toLowerCase(), subject = str(b.subject, 200).replace(/[\r\n]+/g, " "), text = str(b.text, 20000), pid = str(b.pid, 200);
  if (!EMAIL.test(to)) return json({ error: "That email address does not look right." }, 400);
  if (!subject || !text) return json({ error: "Add a subject and a message." }, 400);

  // only addresses the studio already has on record
  const [contact, member, invite] = await Promise.all([
    db.from("records").select("id").eq("collection", "contacts").ilike("data->>email", to).limit(1),
    db.from("members").select("email").eq("email", to).limit(1),
    db.from("chat_invites").select("id").eq("email", to).limit(1)]);
  if (!(contact.data?.length || member.data?.length || invite.data?.length)) return json({ error: "Add this person as a contact in the CRM first, then send." }, 403);

  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await db.from("mail_log").select("id", { count: "exact", head: true }).eq("by_email", me.email).gte("at", since);
  if ((count ?? 0) >= PER_DAY) return json({ error: `You have sent ${PER_DAY} emails today. Try again tomorrow.` }, 429);

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text, reply_to: me.email }),
  });
  const j = await r.json().catch(() => ({}));
  const ok = r.ok && typeof j?.id === "string";
  await db.from("mail_log").insert({ by_email: me.email, to_email: to, subject, pid: pid || null, status: ok ? "sent" : "failed", provider_id: ok ? j.id : null, error: ok ? null : String(j?.message ?? r.status).slice(0, 300) });
  if (!ok) return json({ error: "The email service did not accept it. Try again, or send it by WhatsApp." }, 502);
  return json({ id: j.id });
});
