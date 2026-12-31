// Shared by the chat app's Edge Functions. Service keys come from the function's environment, never from the app.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";

export const env = (k: string, d = ""): string => Deno.env.get(k) ?? d;
export const admin = (): SupabaseClient => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
/** A client that acts as the caller, so the database rules apply to what it reads. */
export const asCaller = (req: Request): SupabaseClient =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });

/** Reads a small JSON body; anything else is refused before work starts. */
export async function readBody(req: Request, max = 4096): Promise<Record<string, unknown> | null> {
  if (req.method !== "POST") return null;
  if (Number(req.headers.get("Content-Length") ?? "0") > max) return null;
  const raw = await req.text();
  if (raw.length > max) return null;
  try { const v = JSON.parse(raw); return v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null; } catch { return null; }
}
export const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const isUuid = (v: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);

export async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** The signed-in caller, or null. */
export async function caller(req: Request): Promise<{ id: string; email: string } | null> {
  if (!(req.headers.get("Authorization") ?? "").startsWith("Bearer ")) return null;
  const { data } = await asCaller(req).auth.getUser();
  return data?.user?.id ? { id: data.user.id, email: (data.user.email ?? "").toLowerCase() } : null;
}
