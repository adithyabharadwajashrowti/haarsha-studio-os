// Supabase Edge Function: receives WhatsApp group messages (WhatsApp Cloud API, Groups API) and files them
// into Studio OS: every message goes to the project's WhatsApp feed, and AI turns it into a task, an open
// question, an answer, a site change or an approval for Harsha.
//
// Deploy:  supabase functions deploy whatsapp-webhook --no-verify-jwt
// Secrets: supabase secrets set WA_VERIFY_TOKEN=... WA_APP_SECRET=... WA_TOKEN=... ANTHROPIC_API_KEY=...
//          (optional) OPENAI_API_KEY=...  for voice-note transcription;  WA_AI_MODEL=claude-haiku-5-5
// Meta webhook URL: https://<project>.supabase.co/functions/v1/whatsapp-webhook  (subscribe to "messages")
//
// Each project group is mapped to a project by its WhatsApp group id, stored on the project's
// "groups" record (Project -> WhatsApp tab -> Link group). Messages from unmapped groups are kept in
// wa_inbox with error "unmapped group" so nothing is lost.

import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const GRAPH = "https://graph.facebook.com/v23.0";
const MODEL = env("WA_AI_MODEL", "claude-haiku-5-5");

// deno-lint-ignore no-explicit-any -- rows are database JSON; each field is checked where it is read
type Rec = Record<string, any>;
const nowISO = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 16); // IST, matches the app's "YYYY-MM-DDTHH:MM"
const todayISO = () => nowISO().slice(0, 10);

async function upsert(collection: string, id: string, data: Rec) {
  const { error } = await sb.from("records").upsert({ collection, id, data }, { onConflict: "collection,id" });
  if (error) throw new Error(`save ${collection}/${id}: ${error.message}`);
}
async function list(collection: string): Promise<Rec[]> {
  const { data, error } = await sb.from("records").select("data").eq("collection", collection);
  if (error) throw error;
  return (data ?? []).map((r: Rec) => r.data);
}
async function getRec(collection: string, id: string): Promise<Rec | null> {
  const { data } = await sb.from("records").select("data").eq("collection", collection).eq("id", id).maybeSingle();
  return data?.data ?? null;
}

// ---------- signature check ----------
async function validSignature(raw: string, header: string | null): Promise<boolean> {
  const secret = env("WA_APP_SECRET");
  if (!secret) return false; // not configured yet: refuse everything rather than accept unsigned messages
  if (!header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

// ---------- media ----------
async function fetchMedia(mediaId: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: string } | null> {
  const token = env("WA_TOKEN");
  if (!token) return null;
  const meta = await fetch(`${GRAPH}/${mediaId}`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
  if (!meta?.url) return null;
  const res = await fetch(meta.url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  return { bytes: new Uint8Array(await res.arrayBuffer()), mime: meta.mime_type || res.headers.get("content-type") || "application/octet-stream" };
}
async function transcribe(m: { bytes: Uint8Array<ArrayBuffer>; mime: string }): Promise<string> {
  const key = env("OPENAI_API_KEY");
  if (!key) return "";
  const fd = new FormData();
  fd.append("file", new Blob([m.bytes], { type: m.mime }), "voice.ogg");
  fd.append("model", "whisper-1");
  const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: fd });
  const j = await r.json().catch(() => ({}));
  return j.text ?? "";
}
const b64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

// ---------- AI classification ----------
type Verdict = {
  type: "question" | "answer" | "change" | "task" | "approval" | "update";
  summary?: string;
  answers_question_id?: string;
  task?: { title: string; assignee_team_id?: string; due?: string };
  change?: { desc: string; affects?: string[] };
  approval?: { title: string; detail?: string };
};
async function classify(ctx: { project: Rec; sender: string; text: string; image?: { data: string; mime: string }; open: Rec[]; team: Rec[] }): Promise<Verdict> {
  const key = env("ANTHROPIC_API_KEY");
  if (!key) return heuristics(ctx.text);
  const system = `You file WhatsApp messages from an architecture studio's project group into the studio's project system.
Return ONLY a JSON object, no prose. Fields:
type: one of "question" (someone asks something that needs a reply), "answer" (replies to one of the open questions), "change" (the client or site asks to change the design or add something: affects drawings), "task" (someone commits to or is asked to do a piece of work), "approval" (needs the principal architect's decision: money, design sign-off, variations), "update" (progress, photos, information, greetings).
summary: one short line in plain English (translate Kannada/Hindi if needed).
answers_question_id: for "answer", the id of the open question it answers.
task: for "task", {"title": short imperative, "assignee_team_id": id from the team list if clear, "due": "YYYY-MM-DD" if a date is mentioned}.
change: for "change", {"desc": what changes, "affects": subset of ["Architectural","Structural","Electrical","Plumbing","Automation","HVAC","Interior","Landscape"]}.
approval: for "approval", {"title": short, "detail": one sentence}.`;
  const user = `Project: ${ctx.project.name} (stage: ${ctx.project.stage})
Today: ${todayISO()}
Team: ${ctx.team.map((t) => `${t.id}=${t.name} (${t.role})`).join("; ")}
Open questions: ${ctx.open.length ? ctx.open.map((q) => `${q.id}: "${q.text}" asked by ${q.by}`).join(" | ") : "none"}
From: ${ctx.sender}
Message: ${ctx.text || "(no text)"}`;
  const content: Rec[] = [];
  if (ctx.image) content.push({ type: "image", source: { type: "base64", media_type: ctx.image.mime, data: ctx.image.data } });
  content.push({ type: "text", text: user });
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: 400, system, messages: [{ role: "user", content }] }),
  });
  const j = await r.json().catch(() => null);
  const txt: string = j?.content?.find((c: Rec) => c.type === "text")?.text ?? "";
  try {
    const v = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1));
    if (["question", "answer", "change", "task", "approval", "update"].includes(v.type)) return v;
  } catch (_) { /* fall through */ }
  return heuristics(ctx.text);
}
function heuristics(text: string): Verdict {
  const t = (text || "").trim();
  if (/\?\s*$/.test(t)) return { type: "question", summary: t };
  if (/\b(change|instead of|shift|move|add(itional)?|extra|deeper|wider)\b/i.test(t)) return { type: "change", summary: t, change: { desc: t } };
  return { type: "update", summary: t };
}

// ---------- filing ----------
async function handleMessage(msg: Rec, value: Rec) {
  const wamid: string = msg.id;
  const groupId: string = msg.group_id || msg.group?.id || "";
  const fromNum: string = msg.from || "";
  const { data: seen } = await sb.from("wa_inbox").select("processed").eq("id", wamid).maybeSingle();
  if (seen?.processed) return; // WhatsApp retries; don't file twice
  await sb.from("wa_inbox").upsert({ id: wamid, group_id: groupId, from_number: fromNum, payload: msg });

  const groups = await list("groups");
  const group = groups.find((g) => g.gid && g.gid === groupId);
  if (!group) { await sb.from("wa_inbox").update({ error: "unmapped group" }).eq("id", wamid); return; }
  const project = await getRec("projects", group.pid);
  if (!project) { await sb.from("wa_inbox").update({ error: "project not found" }).eq("id", wamid); return; }

  // who sent it: team member by phone, else a contact by phone, else the WhatsApp profile name
  const digits = (s: string) => (s || "").replace(/\D/g, "").slice(-10);
  const team = await list("team");
  const contacts = await list("contacts");
  const member = team.find((t) => t.phone && digits(t.phone) === digits(fromNum));
  const contact = contacts.find((c) => c.phone && digits(c.phone) === digits(fromNum));
  const profile = (value.contacts || []).find((c: Rec) => c.wa_id === fromNum)?.profile?.name;
  const sender = member?.name || (contact ? `${contact.name}` : profile || `+${fromNum}`);

  // the text, a voice transcript, or a photo
  let text = "", kind = "text", image: { data: string; mime: string } | undefined;
  if (msg.type === "text") text = msg.text?.body || "";
  else if (msg.type === "audio" || msg.type === "voice") {
    kind = "voice";
    const m = await fetchMedia(msg.audio?.id || msg.voice?.id);
    const tr = m ? await transcribe(m) : "";
    text = tr ? `Voice note: ${tr}` : "Voice note (not transcribed)";
  } else if (msg.type === "image") {
    kind = "photo"; text = msg.image?.caption ? `Photo: ${msg.image.caption}` : "Photo";
    const m = await fetchMedia(msg.image?.id);
    if (m && m.bytes.length < 4_500_000) image = { data: b64(m.bytes), mime: m.mime };
  } else if (msg.type === "document") { kind = "text"; text = `Document: ${msg.document?.filename || ""} ${msg.document?.caption || ""}`.trim(); }
  else text = `(${msg.type} message)`;

  const questions = (await list("questions")).filter((q) => q.pid === project.id);
  const open = questions.filter((q) => !q.answered);
  let verdict: Verdict;
  // a WhatsApp reply to a question message is an answer, no AI needed
  const repliedTo = msg.context?.id ? await getRec("messages", "wa-" + msg.context.id) : null;
  if (repliedTo?.tag === "question" && repliedTo.ref && open.some((q) => q.id === repliedTo.ref)) verdict = { type: "answer", answers_question_id: repliedTo.ref, summary: text };
  else verdict = await classify({ project, sender, text, image, open, team });

  const at = nowISO(), ref = { id: "" };
  const lead = (project.team || []).find((x: string) => x !== project.principal) || project.principal;
  if (verdict.type === "question") {
    ref.id = "q-" + wamid.slice(-12);
    await upsert("questions", ref.id, { id: ref.id, pid: project.id, at, by: sender, text: verdict.summary || text, source: "WhatsApp", answered: "", answer: "", answeredBy: "" });
  } else if (verdict.type === "answer" && verdict.answers_question_id) {
    const q = questions.find((x) => x.id === verdict.answers_question_id);
    if (q && !q.answered) { ref.id = q.id; await upsert("questions", q.id, { ...q, answered: at, answer: text, answeredBy: member?.id || sender }); }
  } else if (verdict.type === "change") {
    ref.id = "ch-" + wamid.slice(-12);
    await upsert("changes", ref.id, { id: ref.id, pid: project.id, date: todayISO(), source: "WhatsApp", raisedBy: sender, loggedBy: member?.id || lead, desc: verdict.change?.desc || text, affects: verdict.change?.affects || [], step: "Logged", confirmed: "", revised: "", verified: "", drawings: [], cost: "" });
  } else if (verdict.type === "task") {
    ref.id = "t-" + wamid.slice(-12);
    const due = verdict.task?.due && /^\d{4}-\d{2}-\d{2}$/.test(verdict.task.due) ? verdict.task.due : new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    await upsert("tasks", ref.id, { id: ref.id, title: verdict.task?.title || text, desc: `From WhatsApp (${sender}): ${text}`, pid: project.id, mid: "", who: verdict.task?.assignee_team_id || member?.id || lead, pri: "Medium", due, status: "To do", cat: "Client Coordination", subs: [], comments: [], archived: false, created: todayISO() });
  } else if (verdict.type === "approval") {
    ref.id = "ap-" + wamid.slice(-12);
    await upsert("approvals", ref.id, { id: ref.id, kind: "WhatsApp request", title: verdict.approval?.title || text, pid: project.id, by: member?.id || lead, created: todayISO(), due: todayISO(), detail: verdict.approval?.detail || `${sender} on WhatsApp: ${text}`, status: "Pending" });
  }
  await upsert("messages", "wa-" + wamid, { id: "wa-" + wamid, pid: project.id, at, from: sender, text, kind, tag: verdict.type, ref: ref.id });
  await upsert("activity", "ac-wa-" + wamid.slice(-12), { id: "ac-wa-" + wamid.slice(-12), d: at, type: verdict.type === "change" ? "drawing" : "task", t: `WhatsApp (${sender}): ${verdict.summary || text}`.slice(0, 200), pid: project.id, by: member?.id || "" });
  await sb.from("wa_inbox").update({ processed: true, result: verdict, error: null }).eq("id", wamid);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    if (url.searchParams.get("hub.mode") === "subscribe" && env("WA_VERIFY_TOKEN") !== "" && url.searchParams.get("hub.verify_token") === env("WA_VERIFY_TOKEN"))
      return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
    return new Response("forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (Number(req.headers.get("Content-Length") ?? "0") > 1_000_000) return new Response("too large", { status: 413 });
  const raw = await req.text();
  if (raw.length > 1_000_000) return new Response("too large", { status: 413 });
  if (!(await validSignature(raw, req.headers.get("x-hub-signature-256")))) return new Response("bad signature", { status: 401 });
  let body: Rec;
  try { body = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return new Response("bad payload", { status: 400 });
  const arr = (v: unknown): Rec[] => Array.isArray(v) ? v.filter((x) => x && typeof x === "object" && !Array.isArray(x)) as Rec[] : [];
  const jobs: Promise<void>[] = [];
  for (const entry of arr(body.entry)) for (const change of arr(entry.changes)) {
    const value = (change.value && typeof change.value === "object") ? change.value as Rec : {};
    for (const msg of arr(value.messages)) {
      if (typeof msg.id !== "string" || !/^[A-Za-z0-9_.:=+\/@-]{1,200}$/.test(msg.id)) continue;   // a message id the database accepts
      if (!msg.group_id && !msg.group) continue; // only group messages feed projects
      jobs.push(handleMessage(msg, value).catch(async (e) => { console.error(e); await sb.from("wa_inbox").update({ error: String(e?.message ?? e) }).eq("id", msg.id); }));
    }
  }
  // answer WhatsApp quickly; keep processing in the background
  // @ts-ignore EdgeRuntime is provided by Supabase
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(Promise.all(jobs)); else await Promise.all(jobs);
  return new Response("ok", { status: 200 });
});
