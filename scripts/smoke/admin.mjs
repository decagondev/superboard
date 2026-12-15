/**
 * End-to-end smoke test for roles, the admin API and the sign-up gate (epic E11) against a RUNNING
 * Worker, local or deployed. It uses the real runtime (workerd's real D1, real Better Auth sessions).
 *
 *   pnpm exec wrangler dev --local --port 8787 --persist-to .wrangler/state-smoke --var BETTER_AUTH_URL:http://127.0.0.1:8787
 *   node scripts/smoke/admin.mjs http://127.0.0.1:8787 --promote local:.wrangler/state-smoke
 *
 * An admin is needed and nobody can become one through the app, so the test needs one of:
 *   --admin <email>:<password>    an existing admin account (for example your own)
 *   --promote local:<dir>         sign up a throwaway account and promote it in the local database kept in <dir>
 *   --promote remote              the same, in the LIVE database (needs `wrangler login`)
 *
 * It creates only throwaway @example.com accounts, restores the sign-up setting to what it found, and
 * deletes what it created through the admin API. A throwaway admin it signed up itself cannot delete
 * itself (the app forbids it), so on a live database remove `smoke-admin-*@example.com` afterwards.
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const positional = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) i++; // every flag here takes a value
  else positional.push(argv[i]);
}
const BASE = (positional[0] ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const ORIGIN = new URL(BASE).origin;
const run = Date.now().toString(36);
const PASSWORD = "Password123!";
let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  -> ${detail}`}`);
  if (!ok) failed++;
};

const cookieFrom = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
async function call(cookie, path, method = "GET", body) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { origin: ORIGIN, cookie, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})), res: r };
}
async function signUp(email, name = "Smoke") {
  const r = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ name, email, password: PASSWORD }),
  });
  return { status: r.status, cookie: r.status === 200 ? cookieFrom(r) : "", json: await r.json().catch(() => ({})) };
}
async function signIn(email, password = PASSWORD) {
  const r = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password }),
  });
  return { status: r.status, cookie: r.status === 200 ? cookieFrom(r) : "", json: await r.json().catch(() => ({})) };
}

function promote(email, how) {
  const args = ["scripts/admin/promote.mjs", email];
  if (how === "remote") args.push("--remote");
  else args.push("--persist-to", how.slice("local:".length));
  const r = spawnSync(process.execPath, args, { cwd: resolve(import.meta.dirname, "../.."), encoding: "utf8" });
  if (r.status !== 0) throw new Error(`promote failed: ${r.stderr || r.stdout}`);
}

const created = []; // user ids this run made, removed at the end
let adminCookie = "";
let originalSignup = null;

try {
  // ---- an admin to work with ----
  const given = flag("--admin");
  const promoteHow = flag("--promote");
  let adminEmail;
  if (given) {
    const [email, ...rest] = given.split(":");
    const s = await signIn(email, rest.join(":"));
    if (s.status !== 200) throw new Error(`could not sign in as the given admin (${s.status})`);
    adminEmail = email;
    adminCookie = s.cookie;
  } else if (promoteHow) {
    adminEmail = `smoke-admin-${run}@example.com`;
    const s = await signUp(adminEmail, "Smoke Admin");
    if (s.status !== 200) throw new Error(`could not sign up the throwaway admin (${s.status}: ${JSON.stringify(s.json)}); are sign-ups open?`);
    promote(adminEmail, promoteHow);
    adminCookie = (await signIn(adminEmail)).cookie;
  } else {
    throw new Error("Give --admin <email>:<password> or --promote local:<dir> | remote (see the top of this file)");
  }
  const me = await call(adminCookie, "/api/me");
  check("the admin is an admin", me.json.user?.role === "admin", JSON.stringify(me.json));
  const adminId = me.json.user?.id;

  // ---- who may reach the admin API ----
  const normal = await signUp(`smoke-user-${run}@example.com`, "Smoke User");
  const normalId = (await call(normal.cookie, "/api/me")).json.user?.id;
  if (normalId) created.push(normalId);
  check("anonymous callers get 401 from the admin API", (await call("", "/api/admin/users")).status === 401);
  check("a normal user gets 403 from the admin API", (await call(normal.cookie, "/api/admin/users")).status === 403);
  check("a normal user cannot change settings", (await call(normal.cookie, "/api/admin/settings", "PATCH", { signupEnabled: false })).status === 403);
  check("the admin can read the overview", (await call(adminCookie, "/api/admin/overview")).status === 200);
  const patchSelf = await call(normal.cookie, "/api/auth/update-user", "POST", { name: "Smoke User", role: "admin" });
  check("a user cannot promote themselves through the profile endpoint", (await call(normal.cookie, "/api/admin/users")).status === 403, `update-user -> ${patchSelf.status}`);

  // ---- create, sign in, disable, enable, reset ----
  const email = `smoke-made-${run}@example.com`;
  const made = await call(adminCookie, "/api/admin/users", "POST", { name: "Made By Admin", email, password: PASSWORD });
  check("create a user -> 201", made.status === 201, JSON.stringify(made.json));
  const id = made.json.user?.id;
  if (id) created.push(id);
  let session = await signIn(email);
  check("the created user can sign in with the password given", session.status === 200);
  check("a duplicate email is refused (409)", (await call(adminCookie, "/api/admin/users", "POST", { name: "Dup", email: email.toUpperCase(), password: PASSWORD })).status === 409);

  const impact = await call(adminCookie, `/api/admin/users/${id}/impact`);
  check("the delete preview lists what would go", impact.status === 200 && Array.isArray(impact.json.impact?.ownedWorkspaces) && impact.json.impact.ownedWorkspaces.length === 1);

  check("disable -> 200", (await call(adminCookie, `/api/admin/users/${id}/disable`, "POST")).status === 200);
  check("a disabled user's session stops working at once", (await call(session.cookie, "/api/me")).status === 401);
  const blocked = await signIn(email);
  check("a disabled user cannot sign in (403)", blocked.status === 403, blocked.json.message);
  check("enable -> 200", (await call(adminCookie, `/api/admin/users/${id}/enable`, "POST")).status === 200);
  check("an enabled user can sign in again", (await signIn(email)).status === 200);

  session = await signIn(email);
  check("reset password -> 200", (await call(adminCookie, `/api/admin/users/${id}/password`, "POST", { password: "Reset-pass-9" })).status === 200);
  check("the old session is signed out by the reset", (await call(session.cookie, "/api/me")).status === 401);
  check("the old password no longer works", (await signIn(email)).status === 401);
  check("the new password works", (await signIn(email, "Reset-pass-9")).status === 200);

  check("edit name and email", (await call(adminCookie, `/api/admin/users/${id}`, "PATCH", { name: "Renamed" })).json.user?.name === "Renamed");

  // ---- the sign-up gate ----
  originalSignup = (await call(adminCookie, "/api/admin/settings")).json.settings?.signupEnabled;
  check("the public config says whether sign-up is open", (await call("", "/api/config")).json.signupEnabled === originalSignup);
  check("close sign-ups", (await call(adminCookie, "/api/admin/settings", "PATCH", { signupEnabled: false })).json.settings?.signupEnabled === false);
  check("the public config now says closed", (await call("", "/api/config")).json.signupEnabled === false);
  const stranger = await signUp(`smoke-stranger-${run}@example.com`);
  check("a stranger cannot sign up while closed (403, SIGNUP_CLOSED)", stranger.status === 403 && stranger.json.code === "SIGNUP_CLOSED", `${stranger.status} ${JSON.stringify(stranger.json)}`);

  const ws = (await call(adminCookie, "/api/workspaces")).json.workspaces?.[0]?.id;
  const invitedEmail = `smoke-invited-${run}@example.com`;
  const inv = await call(adminCookie, `/api/workspaces/${ws}/invites`, "POST", { email: invitedEmail, role: "member" });
  check("an invitation can be sent", inv.status < 300, `${inv.status}`);
  const invited = await signUp(invitedEmail, "Invited");
  check("an invited email can still sign up while closed", invited.status === 200, `${invited.status} ${JSON.stringify(invited.json)}`);
  const invitedId = (await call(invited.cookie, "/api/me")).json.user?.id;
  if (invitedId) created.push(invitedId);
  check("existing users can still sign in while closed", (await signIn(email, "Reset-pass-9")).status === 200);
  check("re-open sign-ups", (await call(adminCookie, "/api/admin/settings", "PATCH", { signupEnabled: true })).json.settings?.signupEnabled === true);
  const open = await signUp(`smoke-open-${run}@example.com`);
  check("anyone can sign up again once open", open.status === 200);
  const openId = (await call(open.cookie, "/api/me")).json.user?.id;
  if (openId) created.push(openId);

  // ---- protections ----
  const selfDelete = await call(adminCookie, `/api/admin/users/${adminId}`, "DELETE", { confirmEmail: adminEmail });
  check("an admin cannot delete themselves (409, SELF)", selfDelete.status === 409 && selfDelete.json.code === "SELF");
  check("an admin cannot disable themselves (409)", (await call(adminCookie, `/api/admin/users/${adminId}/disable`, "POST")).status === 409);
  check("an admin cannot demote themselves (409)", (await call(adminCookie, `/api/admin/users/${adminId}`, "PATCH", { role: "user" })).status === 409);
  check("deleting needs the email repeated (400)", (await call(adminCookie, `/api/admin/users/${id}`, "DELETE", { confirmEmail: "wrong@example.com" })).status === 400);

  // ---- delete, audit ----
  const del = await call(adminCookie, `/api/admin/users/${id}`, "DELETE", { confirmEmail: email });
  check("delete -> 200", del.status === 200, JSON.stringify(del.json));
  created.splice(created.indexOf(id), 1);
  check("a deleted user cannot sign in", (await signIn(email, "Reset-pass-9")).status === 401);
  check("a deleted user no longer appears in the list", !(await call(adminCookie, `/api/admin/users?q=${encodeURIComponent(email)}`)).json.users?.some((u) => u.id === id));

  const audit = (await call(adminCookie, "/api/admin/audit?limit=100")).json;
  const actions = new Set((audit.entries ?? []).filter((e) => e.targetEmail === email || e.action === "settings.update").map((e) => e.action));
  for (const a of ["user.create", "user.update", "user.disable", "user.enable", "user.password_reset", "user.delete", "settings.update"]) {
    check(`the audit log recorded ${a}`, actions.has(a), [...actions].join(","));
  }
  check("the audit log never contains a password", !JSON.stringify(audit).includes("Reset-pass-9") && !JSON.stringify(audit).includes(PASSWORD));
} catch (err) {
  console.error("FAIL  smoke test crashed:", err);
  failed++;
} finally {
  // leave the deployment as we found it: sign-up setting restored, throwaway users removed
  try {
    if (adminCookie && originalSignup !== null) await call(adminCookie, "/api/admin/settings", "PATCH", { signupEnabled: originalSignup });
    for (const uid of created) {
      const u = (await call(adminCookie, `/api/admin/users/${uid}`)).json.user;
      if (u) await call(adminCookie, `/api/admin/users/${uid}`, "DELETE", { confirmEmail: u.email });
    }
  } catch (e) {
    console.error("cleanup failed:", e.message);
    failed++;
  }
}
console.log(failed === 0 ? "\nALL ADMIN SMOKE CHECKS PASSED" : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
