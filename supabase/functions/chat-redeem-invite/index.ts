// chat-redeem-invite: an invite code from the studio becomes an account (public sign-ups stay off).
//   Not signed in: { code, email, password, display_name } → creates the account for the invited email, adds them to the chat.
//   Signed in:     { code } → adds the caller to the invite's chat (someone who already has an account).
// Deploy: supabase functions deploy chat-redeem-invite --no-verify-jwt   (it checks the caller itself when there is one)
import { admin, caller, json, readBody, sha256Hex, str } from "../_shared/util.ts";

const fail = (msg: string, status = 400) => json({ error: msg }, status);
const NOT_VALID = "This invite code is not valid or has expired. Ask the studio for a new one.";

Deno.serve(async (req) => {
  const b = await readBody(req);
  if (!b) return fail("Send the invite code.");
  const code = str(b.code, 20).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 10) return fail(NOT_VALID);
  const db = admin();
  const { data: inv } = await db.from("chat_invites").select("*").eq("code_hash", await sha256Hex(code)).maybeSingle();
  await new Promise((r) => setTimeout(r, 300 + Math.random() * 300));   // the same slow answer whether or not the code exists
  if (!inv || inv.revoked_at || new Date(inv.expires_at) < new Date() || inv.uses >= inv.max_uses) return fail(NOT_VALID);

  const me = await caller(req);
  let uid: string;
  if (me) {                                                            // already has an account: the invite must be for them
    if (me.email !== inv.email) return fail("This invite is for a different email address.", 403);
    uid = me.id;
    const { data: p } = await db.from("chat_profiles").select("id, deleted_at").eq("id", uid).maybeSingle();
    if (p?.deleted_at) return fail("This account was deleted.", 403);
    if (!p) await db.from("chat_profiles").insert({ id: uid, display_name: str(b.display_name, 60) || me.email.split("@")[0], kind: inv.kind, company: inv.company });
  } else {
    const email = str(b.email, 200).toLowerCase(), password = typeof b.password === "string" ? b.password : "", name = str(b.display_name, 60);
    if (email !== inv.email) return fail("Use the email address the studio invited.");
    if (password.length < 8 || password.length > 72) return fail("Choose a password of at least 8 characters.");
    if (!name) return fail("Enter your name.");
    const { data: made, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { invited_as: inv.kind } });
    if (error || !made?.user) return fail(/already|registered|exists/i.test(error?.message ?? "") ? "An account with this email already exists. Sign in, then enter the code." : "The account could not be created. Try again.", 409);
    uid = made.user.id;
    const { error: pe } = await db.from("chat_profiles").insert({ id: uid, display_name: name, kind: inv.kind, company: inv.company });
    if (pe) { await db.auth.admin.deleteUser(uid); return fail("The account could not be created. Try again.", 500); }
  }

  // take one use of the invite only if it is still available (two people cannot both use the last one)
  const { data: took } = await db.from("chat_invites").update({ uses: inv.uses + 1 }).eq("id", inv.id).eq("uses", inv.uses).select("id");
  if (!took?.length) return fail(NOT_VALID, 409);
  if (inv.conversation_id) {
    const { data: was } = await db.from("chat_members").select("user_id").eq("conversation_id", inv.conversation_id).eq("user_id", uid).maybeSingle();
    if (was) await db.from("chat_members").update({ left_at: null }).eq("conversation_id", inv.conversation_id).eq("user_id", uid);   // keeps their role
    else await db.from("chat_members").insert({ conversation_id: inv.conversation_id, user_id: uid, role: "member" });
  }
  return json({ ok: true, conversation_id: inv.conversation_id ?? null, signed_in: !!me });
});
