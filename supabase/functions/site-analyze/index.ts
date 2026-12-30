// Supabase Edge Function: Site Intelligence AI.
//   kind "inspection": reads the frames and photos of a submitted inspection, compares them with the project's
//                      workflow (tasks, completion criteria, dependencies), the approved drawing contents and the
//                      previous findings, and writes structured findings for human review.
//   kind "drawing":    reads an uploaded drawing (PDF or image) and drafts the rooms and items it shows.
//   kind "document":   reads a photographed delivery challan or invoice (OCR) and lists the materials and quantities.
//
// Deploy:  supabase functions deploy site-analyze            (JWT verification ON: only signed-in Studio OS users)
// Secret:  ANTHROPIC_API_KEY   (optional SITE_AI_MODEL, default claude-sonnet-5-5)
//
// Rules the AI output is held to, whatever the model says:
//   * the AI can never mark work "Verified complete"; only a person approving a finding can
//   * concealed work (electrical, plumbing, HVAC, waterproofing) is never accepted as complete without close-up evidence
//   * a task with no evidence is "Not observed", never "Incomplete"
//   * every finding must point at evidence that exists in this inspection
//   * dependency order is checked in code, not left to the model

import { createClient } from "npm:@supabase/supabase-js@2.119.2";   // pinned, same version as the app

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const URL_ = env("SUPABASE_URL"), SERVICE = env("SUPABASE_SERVICE_ROLE_KEY"), ANON = env("SUPABASE_ANON_KEY");
const sb = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const MODEL = env("SITE_AI_MODEL", "claude-sonnet-5-5");
const BUCKET = "site-evidence";
const PM = ["Principal Architect", "Studio Administrator", "Senior Architect", "Project Architect"];
// practice-manual roles share an existing role's rights (same table as role_tier() in 0009 and HA.TIER in the app)
const TIER: Record<string, string> = { "Intern": "Junior Architect", "Associate Architect": "Senior Architect", "Project Coordinator": "Senior Architect", "Site Architect": "Project Architect", "BIM / CAD Team": "Drafting Team", "3D Visualiser": "Drafting Team" };
const tier = (r: string) => TIER[r] ?? r;
const STATUSES = ["Appears complete", "Partially complete", "Incomplete", "Not observed", "Requires human verification", "Potential defect"];
const CONCEALED = ["Electrical", "Plumbing", "HVAC", "Waterproofing"];
// Only the studio's own app may call this from a browser (ALLOWED_ORIGINS: comma-separated, optional).
const ORIGINS = env("ALLOWED_ORIGINS", "https://adithyabharadwajashrowti.github.io").split(",").map((o) => o.trim()).filter(Boolean);
const corsFor = (req: Request): Record<string, string> => {
  const o = req.headers.get("Origin") ?? "";
  const h: Record<string, string> = { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
  if (ORIGINS.includes(o)) h["Access-Control-Allow-Origin"] = o;
  return h;
};
const SAFE_ID = /^[A-Za-z0-9_.:=+\/@-]{1,200}$/;
const MAX_JOBS_PER_HOUR = Number(env("SITE_AI_MAX_JOBS_PER_HOUR", "20"));

// deno-lint-ignore no-explicit-any -- rows are database JSON; each field is checked where it is read
type Rec = Record<string, any>;
const ist = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 16);
const json = (b: unknown, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: s, headers: { ...h, "Content-Type": "application/json", "X-Content-Type-Options": "nosniff" } });

async function rec(collection: string, id: string): Promise<Rec | null> {
  const { data } = await sb.from("records").select("data").eq("collection", collection).eq("id", id).maybeSingle();
  return data?.data ?? null;
}
async function list(collection: string, pid: string): Promise<Rec[]> {
  const { data, error } = await sb.from("records").select("data").eq("collection", collection).eq("data->>pid", pid);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: Rec) => r.data);
}
async function save(collection: string, data: Rec) {
  const { error } = await sb.from("records").upsert({ collection, id: data.id, data }, { onConflict: "collection,id" });
  if (error) throw new Error(`save ${collection}/${data.id}: ${error.message}`);
}
async function fileB64(path: string): Promise<{ b64: string; type: string } | null> {
  const { data, error } = await sb.storage.from(BUCKET).download(path);
  if (error || !data) return null;
  const buf = new Uint8Array(await data.arrayBuffer());
  let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { b64: btoa(s), type: data.type || (path.endsWith(".pdf") ? "application/pdf" : "image/jpeg") };
}

// one call to Claude with a forced tool, so the answer is always structured
async function claude(content: unknown[], tool: Rec, system: string, maxTokens = 8000): Promise<Rec> {
  const key = env("ANTHROPIC_API_KEY");
  if (!key) throw new Error("The AI key is not set. Add ANTHROPIC_API_KEY under Supabase → Edge Functions → Secrets.");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, tools: [tool], tool_choice: { type: "tool", name: tool.name }, messages: [{ role: "user", content }] }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`AI request failed (${r.status}): ${j?.error?.message ?? JSON.stringify(j).slice(0, 200)}`);
  const use = (j.content ?? []).find((c: Rec) => c.type === "tool_use");
  if (!use) throw new Error("The AI did not return structured findings.");
  return use.input;
}

// ---------- inspection ----------
const FIND_TOOL = {
  name: "record_findings",
  description: "Record what the site evidence shows for each expected task.",
  input_schema: {
    type: "object",
    properties: {
      summary: { type: "string", description: "3-5 plain sentences for the studio principal: what progressed, what is wrong, what could not be checked." },
      findings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            task_id: { type: ["string", "null"], description: "Id of the expected task this is about, or null for a defect or observation not tied to one task." },
            room_id: { type: ["string", "null"] },
            status: { type: "string", enum: STATUSES },
            kind: { type: "string", enum: ["progress", "defect", "material"] },
            observed: { type: "string", description: "Only what is literally visible in the cited images. No inference." },
            expected: { type: "string", description: "What the workflow or drawing says should be there." },
            inference: { type: "string", description: "Your conclusion, worded as appearance (\"appears\", \"looks\"), never as certification." },
            confidence: { type: "number", minimum: 0, maximum: 1 },
            uncertain: { type: "string", description: "What cannot be confirmed from these images (hidden, out of frame, not measurable)." },
            action: { type: "string", description: "What a person should do next, or \"None\"." },
            evidence: { type: "array", items: { type: "object", properties: { ref: { type: "string", description: "The [E…] label of an image you saw." } }, required: ["ref"] } },
          },
          required: ["status", "kind", "observed", "inference", "confidence", "evidence"],
        },
      },
    },
    required: ["summary", "findings"],
  },
};
const INSPECT_SYSTEM = `You are a careful site inspection assistant for an architecture and interior design studio in India.
You compare photos and video frames from a site visit with the expected work for each room.
Rules:
- Report only what the images show. Separate observation (what is visible) from inference (your conclusion).
- Never say work is verified or certified; the most you can say is "Appears complete".
- If a task is not visible in any image, do not report it as incomplete. Leave it out; the system marks it "Not observed".
- Concealed work (wiring, pipes, ducts, waterproofing) cannot be confirmed once covered. If it is covered and there are no close-up photos from before covering, use "Requires human verification".
- Use "Potential defect" only for something visibly wrong (misalignment, cracks, damage, water marks, missing parts, unsafe exposed wiring). Say it is possible, not certain.
- Visual estimates are not measurements. Never give precise dimensions or quantities as fact.
- Every finding must cite at least one image label like [E3] that supports it.
- Confidence: 0.9+ only when the evidence is clear and complete; 0.5-0.7 when partly visible; below 0.5 means "Requires human verification".`;

async function analyseInspection(id: string, job: number) {
  const insp = await rec("siinsp", id); if (!insp) throw new Error("Inspection not found");
  const pid = insp.pid;
  const [project, rooms, tasks, finds, evs] = await Promise.all([rec("projects", pid), list("sirooms", pid), list("sitasks", pid), list("sifind", pid), list("sievid", pid)]);
  await save("siinsp", { ...insp, status: "Analysing", aiError: "" });
  const E = evs.filter((e) => e.insp === id && !e.discarded);
  if (!E.length) throw new Error("No evidence was uploaded for this inspection yet.");
  const inRooms = new Set(insp.rooms ?? []);
  const R = rooms.filter((r) => inRooms.has(r.id)), T = tasks.filter((t) => inRooms.has(t.room));
  const cpOf = (e: Rec) => (insp.checkpoints ?? []).find((c: Rec) => c.id === e.cp);
  const latest = (t: Rec) => finds.filter((f) => f.task === t.id && f.kind !== "sequence" && f.review?.state !== "rejected").sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))[0];
  const statusOf = (t: Rec) => { const f = latest(t); return f ? (f.review?.state === "approved" || f.review?.state === "corrected" ? (f.review.status || f.status) : f.status) : "Not inspected"; };

  // pick the images: photos whole, videos as their frames (spread), at most 48
  const pics: { ref: string; ev: string; t: number; path: string; label: string }[] = [];
  for (const e of E) {
    const c = cpOf(e), room = rooms.find((r) => r.id === e.room)?.name ?? "Site";
    const L = e.kind === "photo" ? [{ path: e.path, t: 0 }] : (e.frames ?? []).filter((_: Rec, k: number, a: Rec[]) => a.length <= 4 || k % Math.ceil(a.length / 4) === 0);
    for (const f of L) pics.push({ ref: "E" + (pics.length + 1), ev: e.id, t: f.t ?? 0, path: f.path, label: `${room} · ${c?.title ?? e.kind}${e.kind === "video" ? ` · ${f.t ?? 0}s` : ""}${e.q && e.q.ok === false ? " · low quality" : ""}` });
  }
  const chosen = pics.slice(0, 48);
  const content: unknown[] = [];
  const brief = {
    project: project ? { name: project.name, category: project.cat, site: project.site } : { id: pid },
    inspection: { date: insp.date, rooms: R.map((r) => r.name) },
    rooms: R.map((r) => ({
      room_id: r.id, name: r.name, floor: r.floor,
      from_approved_drawings: (r.items ?? []).map((i: Rec) => `${i.type}: ${i.label}${i.count ? " x" + i.count : ""}`),
      expected_tasks: T.filter((t) => t.room === r.id).sort((a, b) => a.k - b.k).map((t) => ({
        task_id: t.id, order: t.k + 1, task: t.name, category: t.cat, concealed_once_covered: !!t.concealed || CONCEALED.includes(t.cat),
        completion_criteria: t.criteria, must_come_after: (t.deps ?? []).map((d: string) => T.find((x) => x.id === d)?.name).filter(Boolean),
        planned: `${t.start ?? ""} to ${t.end ?? ""}`, status_before_this_visit: statusOf(t),
      })),
    })),
    skipped_checkpoints: (insp.checkpoints ?? []).filter((c: Rec) => c.skipped).map((c: Rec) => `${c.title}: ${c.skipped}`),
  };
  content.push({ type: "text", text: `Expected work and context (JSON):\n${JSON.stringify(brief, null, 1)}\n\nImages follow, each preceded by its label.` });
  let loaded = 0;
  for (const p of chosen) {
    const f = await fileB64(p.path); if (!f) continue;
    const mt = /png/.test(f.type) ? "image/png" : /webp/.test(f.type) ? "image/webp" : "image/jpeg";
    content.push({ type: "text", text: `[${p.ref}] ${p.label}` }, { type: "image", source: { type: "base64", media_type: mt, data: f.b64 } });
    loaded++;
  }
  if (!loaded) throw new Error("The evidence files could not be read from storage. They may still be uploading from the inspector's phone.");
  content.push({ type: "text", text: "Record your findings now. One finding per task you can see evidence for, plus any potential defects." });
  const out = await claude(content, FIND_TOOL, INSPECT_SYSTEM);

  // enforce the rules and write the findings
  const at = ist(), ref = new Map(chosen.map((p) => [p.ref, p]));
  const written: Rec[] = [];
  let n = 0;
  for (const f of out.findings ?? []) {
    const t = T.find((x) => x.id === f.task_id) ?? null;
    let status = STATUSES.includes(f.status) ? f.status : "Requires human verification";
    const ev = (f.evidence ?? []).map((x: Rec) => ref.get(String(x.ref).replace(/[\[\]]/g, ""))).filter(Boolean).map((p: Rec) => ({ ev: p.ev, t: p.t }));
    const notes: string[] = [];
    if (!ev.length) { status = "Requires human verification"; notes.push("No valid image was cited."); }
    if (t && (t.concealed || CONCEALED.includes(t.cat)) && status === "Appears complete") {
      const closeUp = ev.some((x: Rec) => { const e = E.find((y) => y.id === x.ev); return e?.kind === "photo"; });
      if (!closeUp) { status = "Requires human verification"; notes.push("Concealed work needs close-up photos before it is accepted."); }
    }
    const conf = Math.max(0, Math.min(1, Number(f.confidence) || 0));
    if (conf < 0.5 && ["Appears complete", "Incomplete", "Partially complete"].includes(status)) status = "Requires human verification";
    const room = t?.room ?? (R.find((r) => r.id === f.room_id)?.id) ?? (ev[0] ? E.find((e) => e.id === ev[0].ev)?.room : "") ?? "";
    const d = { id: `sf-${id}-${++n}`, pid, insp: id, room, task: t?.id ?? "", status, kind: f.kind === "defect" ? "defect" : f.kind === "material" ? "material" : "progress",
      obs: f.observed ?? "", exp: f.expected || t?.criteria || "", inference: f.inference ?? "", conf: +conf.toFixed(2), uncertain: [f.uncertain, ...notes].filter(Boolean).join(" "),
      action: f.action ?? "", evidence: ev, at, ai: { status: f.status, model: MODEL, job }, review: { state: "pending" } };
    written.push(d);
  }
  // tasks in the inspected rooms the AI said nothing about: "Not observed", never "Incomplete"
  const covered = new Set(written.map((f) => f.task).filter(Boolean));
  for (const t of T) {
    if (covered.has(t.id) || ["Appears complete", "Verified complete"].includes(statusOf(t))) continue;
    const blocked = (t.deps ?? []).some((d: string) => { const x = T.find((y) => y.id === d); return x && !["Appears complete", "Verified complete"].includes(statusOf(x)); });
    if (blocked && statusOf(t) === "Not inspected") continue;   // not due yet: no need to report it
    written.push({ id: `sf-${id}-${++n}`, pid, insp: id, room: t.room, task: t.id, status: "Not observed", kind: "coverage", obs: "This task was not visible in any recording from this inspection.", exp: t.criteria ?? "", inference: "Progress unknown.", conf: 1, uncertain: "", action: "Include it in the next inspection.", evidence: [], at, ai: { status: "Not observed", model: "rule" }, review: { state: "pending" } });
  }
  // out of sequence, checked in code
  for (const f of written.filter((x) => x.task && ["Appears complete", "Partially complete"].includes(x.status))) {
    const t = T.find((x) => x.id === f.task)!;
    const open = (t.deps ?? []).map((d: string) => T.find((x) => x.id === d)).filter((x: Rec | undefined) => x && !["Appears complete", "Verified complete"].includes(written.find((w) => w.task === x.id)?.status ?? statusOf(x)));
    if (open.length) written.push({ id: `sf-${id}-${++n}`, pid, insp: id, room: t.room, task: t.id, status: f.status, kind: "sequence", obs: `${t.name} ${f.status.toLowerCase()} while ${open.map((x: Rec) => x.name).join(" and ")} ${open.length > 1 ? "are" : "is"} not done or not recorded.`, exp: `${open.map((x: Rec) => x.name).join(" and ")} before ${t.name}.`, inference: "Work appears to be happening out of sequence.", conf: f.conf, uncertain: "The earlier step may be done but not recorded.", action: "Check at site and record the earlier step before this work continues.", evidence: f.evidence, at, ai: { status: f.status, model: "rule" }, review: { state: "pending" } });
  }
  // replace this inspection's earlier unreviewed AI findings, keep reviewed ones
  const old = finds.filter((f) => f.insp === id && (f.review?.state ?? "pending") === "pending");
  if (old.length) await sb.from("records").delete().eq("collection", "sifind").in("id", old.map((f) => f.id));
  for (const d of written) await save("sifind", d);
  const fresh = await rec("siinsp", id);
  await save("siinsp", { ...(fresh ?? insp), status: "Analysed", summary: out.summary ?? "", analysedAt: at, aiModel: MODEL, aiError: "", aiImages: loaded });
}

// ---------- drawing ----------
const DRAW_TOOL = {
  name: "record_drawing",
  description: "Record the rooms and the items the drawing shows in each room.",
  input_schema: {
    type: "object",
    properties: {
      notes: { type: "string", description: "Anything unclear, unreadable or assumed." },
      rooms: { type: "array", items: { type: "object", properties: {
        name: { type: "string" }, floor: { type: "string" },
        items: { type: "array", items: { type: "object", properties: { type: { type: "string", description: "Electrical, Plumbing, HVAC, Lighting, Joinery, Structural, Architectural…" }, label: { type: "string", description: "e.g. switch board, 6A socket, junction box, distribution board, light point, wash basin, wardrobe" }, count: { type: "number" }, location: { type: "string" } }, required: ["type", "label"] } },
      }, required: ["name", "items"] } },
    },
    required: ["rooms"],
  },
};
async function analyseDrawing(id: string, job: number) {
  const d = await rec("sidraw", id); if (!d?.path) throw new Error("Drawing file not found");
  const f = await fileB64(d.path); if (!f) throw new Error("Could not read the drawing file");
  const block = /pdf/.test(f.type) || d.path.endsWith(".pdf") ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: f.b64 } } : { type: "image", source: { type: "base64", media_type: /png/.test(f.type) ? "image/png" : /webp/.test(f.type) ? "image/webp" : "image/jpeg", data: f.b64 } };
  const out = await claude([block, { type: "text", text: `This is "${d.title}" (${d.disc}, ${d.floor ?? ""}). List each room or zone and the items this drawing places in it, with counts where the symbols can be counted. Do not guess what is not drawn.` }], DRAW_TOOL,
    "You read architectural, electrical, plumbing, HVAC and interior drawings. Report only what is drawn and legible. Counts are your reading of the symbols and will be checked by an architect.", 6000);
  await save("sidraw", { ...d, extract: { state: "draft", at: ist(), model: MODEL, job, rooms: (out.rooms ?? []).map((r: Rec) => ({ name: r.name, floor: r.floor || d.floor || "", items: (r.items ?? []).map((i: Rec) => ({ type: i.type, label: i.label + (i.location ? ` (${i.location})` : ""), count: Number(i.count) || 0 })) })), notes: out.notes ?? "" } });
}

// ---------- delivery challan / invoice ----------
const DOC_TOOL = {
  name: "record_document",
  description: "Record what the delivery challan or invoice says.",
  input_schema: { type: "object", properties: {
    doc_type: { type: "string" }, supplier: { type: "string" }, number: { type: "string" }, date: { type: "string" },
    lines: { type: "array", items: { type: "object", properties: { material: { type: "string" }, qty: { type: "number" }, unit: { type: "string" } }, required: ["material"] } },
    unreadable: { type: "string" },
  }, required: ["lines"] },
};
async function analyseDocument(id: string, job: number) {
  const e = await rec("sievid", id); if (!e) throw new Error("Photo not found");
  const f = await fileB64(e.path); if (!f) throw new Error("Could not read the photo");
  const out = await claude([{ type: "image", source: { type: "base64", media_type: /png/.test(f.type) ? "image/png" : "image/jpeg", data: f.b64 } }, { type: "text", text: "If this is a delivery challan, invoice or bill, read it. If it is a photo of stored materials instead, return no lines and say so in unreadable." }], DOC_TOOL,
    "You read Indian delivery challans and GST invoices for building materials. Copy only what is printed or clearly handwritten. Leave out anything you cannot read and say so.", 3000);
  await save("sievid", { ...e, ocr: { ...out, at: ist(), model: MODEL, job } });
}

// ---------- HTTP ----------
Deno.serve(async (req) => {
  const H = corsFor(req), J = (b: unknown, st = 200) => json(b, st, H);
  const origin = req.headers.get("Origin");
  if (origin && !ORIGINS.includes(origin)) return J({ error: "Not allowed from this website." }, 403);   // browsers on other sites: refused outright
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "POST") return J({ error: "POST only" }, 405);
  if (!env("ANTHROPIC_API_KEY")) return J({ error: "Site analysis is not switched on yet." }, 503);   // nothing is recorded until it is
  try {
    // who is asking: a signed-in Studio OS member
    const auth = req.headers.get("Authorization") ?? "";
    const user = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u } = await user.auth.getUser();
    const email = (u?.user?.email ?? "").toLowerCase();
    if (!email) return J({ error: "Sign in to Studio OS first." }, 401);
    if (!u?.user?.email_confirmed_at) return J({ error: "Confirm your email address first." }, 403);
    const { data: m } = await sb.from("members").select("*").eq("email", email).eq("active", true).maybeSingle();
    if (!m) return J({ error: "Not on the studio team list." }, 403);
    if (Number(req.headers.get("Content-Length") ?? "0") > 2048) return J({ error: "Request too large." }, 413);
    const raw = await req.text();
    if (raw.length > 2048) return J({ error: "Request too large." }, 413);                     // also when no length was declared
    let body: { kind?: unknown; id?: unknown } | null = null;
    try { body = JSON.parse(raw); } catch { body = null; }
    const kind = typeof body?.kind === "string" ? body.kind : "", id = typeof body?.id === "string" ? body.id : "";
    if (!["inspection", "drawing", "document"].includes(kind) || !SAFE_ID.test(id)) return J({ error: "Send { kind, id }." }, 400);
    let pid = "";
    if (kind === "inspection") {
      const i = await rec("siinsp", id); if (!i) return J({ error: "Inspection not found" }, 404);
      if (!PM.includes(tier(m.role)) && i.inspector !== m.team_id) return J({ error: "Only the inspector or a project architect can run this." }, 403);
      if (!["Submitted", "Analysed", "Reviewed", "Analysing"].includes(i.status)) return J({ error: "The inspection has not been submitted yet." }, 409);
      pid = i.pid;
    } else {
      if (!PM.includes(tier(m.role))) return J({ error: "Only a project architect or the principal can run this." }, 403);
      const r = await rec(kind === "drawing" ? "sidraw" : "sievid", id); if (!r) return J({ error: "Not found" }, 404); pid = r.pid;
    }
    // abuse limits: one analysis at a time per item, and a cap per person per hour (each run calls a paid AI service)
    const since = new Date(Date.now() - 3600e3).toISOString();
    const { count: running } = await sb.from("si_jobs").select("id", { count: "exact", head: true }).eq("ref", id).eq("status", "running").gte("created_at", new Date(Date.now() - 600e3).toISOString());
    if ((running ?? 0) > 0) return J({ error: "This is already being analysed. Wait for it to finish." }, 409);
    const { count: mine } = await sb.from("si_jobs").select("id", { count: "exact", head: true }).eq("by_email", email).gte("created_at", since);
    if ((mine ?? 0) >= MAX_JOBS_PER_HOUR) return J({ error: "Too many analyses in the last hour. Try again later." }, 429);
    const { data: jobRow, error } = await sb.from("si_jobs").insert({ kind, ref: id, pid, status: "running", by_email: email }).select("id").single();
    if (error) throw new Error(error.message);
    const job = jobRow.id;
    const work = (async () => {
      try {
        if (kind === "inspection") await analyseInspection(id, job);
        else if (kind === "drawing") await analyseDrawing(id, job);
        else await analyseDocument(id, job);
        await sb.from("si_jobs").update({ status: "done", finished_at: new Date().toISOString() }).eq("id", job);
      } catch (e) {
        const msg = String((e as Error).message ?? e).slice(0, 300);
        console.error(kind, id, msg);
        await sb.from("si_jobs").update({ status: "failed", error: msg, finished_at: new Date().toISOString() }).eq("id", job);
        if (kind === "inspection") { const i = await rec("siinsp", id); if (i) await save("siinsp", { ...i, status: i.status === "Analysing" ? "Submitted" : i.status, aiError: msg }); }
        if (kind === "drawing") { const d = await rec("sidraw", id); if (d) await save("sidraw", { ...d, extract: { ...(d.extract ?? {}), state: d.extract?.state === "approved" ? "approved" : "failed", error: msg } }); }
      }
    })();
    // answer straight away; the analysis keeps running in the background
    // @ts-ignore EdgeRuntime exists on Supabase
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work); else await work;
    return J({ job });
  } catch (e) {
    console.error("site-analyze", e);                                  // details stay in the function logs
    return J({ error: "The analysis could not be started. Try again later." }, 500);
  }
});
