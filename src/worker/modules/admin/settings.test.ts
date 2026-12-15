import { describe, expect, it } from "vitest";
import app from "../../index";
import { SIGNUP_CLOSED_MESSAGE } from "../../lib/signup-gate";
import { getSettings, updateSettings } from "../../lib/settings";
import { api, setupTwoUsers } from "../../test-utils/api";
import { createMigratedTestDb } from "../../test-utils/migrations";
import type { Bindings } from "../../types";

const ORIGIN = "http://localhost:5173";
type Setup = Awaited<ReturnType<typeof setupTwoUsers>>;

const makeAdmin = (d1: Setup["d1"], email = "admin@example.com") => d1.sqlite.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(email);
const userCount = (d1: Setup["d1"]) => (d1.sqlite.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;

async function signUp(env: Bindings, email: string, name = "Newcomer") {
  const res = await app.request(
    `${ORIGIN}/api/auth/sign-up/email`,
    { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ name, email, password: "Password123!" }) },
    env
  );
  return { status: res.status, json: (await res.json().catch(() => ({}))) as { message?: string; code?: string } };
}

const closeSignups = (env: Bindings, adminCookie: string) => api(env, adminCookie, "/api/admin/settings", "PATCH", { signupEnabled: false });
const invite = (env: Bindings, cookie: string, workspaceId: string, email: string) =>
  api(env, cookie, `/api/workspaces/${workspaceId}/invites`, "POST", { email, role: "member" });

describe("GET /api/config (public)", () => {
  it("tells anyone, signed in or not, whether sign-up is open, and nothing else", async () => {
    const { d1, env } = await setupTwoUsers();
    try {
      const res = await app.request(`${ORIGIN}/api/config`, {}, env);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ signupEnabled: true });
      expect(res.headers.get("cache-control")).toBe("no-store");
    } finally {
      d1.close();
    }
  });

  it("reflects a change made by the admin at once", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      makeAdmin(d1);
      await closeSignups(env, adminCookie);
      const res = await app.request(`${ORIGIN}/api/config`, {}, env);
      expect(await res.json()).toEqual({ signupEnabled: false });
    } finally {
      d1.close();
    }
  });
});

describe("/api/admin/settings", () => {
  it("is for admins only: 401 signed out, 403 to a normal user, and a refused change changes nothing", async () => {
    const { d1, env, guestCookie } = await setupTwoUsers();
    try {
      expect((await api(env, "", "/api/admin/settings")).status).toBe(401);
      expect((await api(env, guestCookie, "/api/admin/settings")).status).toBe(403);
      expect((await api(env, "", "/api/admin/settings", "PATCH", { signupEnabled: false })).status).toBe(401);
      const refused = await api(env, guestCookie, "/api/admin/settings", "PATCH", { signupEnabled: false });
      expect(refused.status).toBe(403);
      expect(await (await app.request(`${ORIGIN}/api/config`, {}, env)).json()).toEqual({ signupEnabled: true });
      expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM app_settings").get()).toEqual({ n: 0 });
    } finally {
      d1.close();
    }
  });

  it("lets an admin read and change settings, recording who changed what and when", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      makeAdmin(d1);
      const before = await api(env, adminCookie, "/api/admin/settings");
      expect(before.status).toBe(200);
      expect(before.json.settings).toEqual({ signupEnabled: true });
      expect(before.json.meta).toEqual({});

      const changed = await api(env, adminCookie, "/api/admin/settings", "PATCH", { signupEnabled: false });
      expect(changed.status).toBe(200);
      expect(changed.json.settings).toEqual({ signupEnabled: false });
      expect(changed.json.meta.signupEnabled.updatedByName).toBe("Admin User");

      const reopened = await api(env, adminCookie, "/api/admin/settings", "PATCH", { signupEnabled: true });
      expect(reopened.json.settings.signupEnabled).toBe(true);
      expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM app_settings").get()).toEqual({ n: 1 }); // updated in place
    } finally {
      d1.close();
    }
  });

  it("rejects an unknown setting, an empty change and a wrong type instead of ignoring them", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      makeAdmin(d1);
      for (const body of [{}, { signupEnable: false }, { signupEnabled: "no" }, { signupEnabled: false, extra: 1 }, { signupEnabled: null }]) {
        expect((await api(env, adminCookie, "/api/admin/settings", "PATCH", body)).status, JSON.stringify(body)).toBe(400);
      }
      expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM app_settings").get()).toEqual({ n: 0 });
    } finally {
      d1.close();
    }
  });
});

describe("the sign-up gate", () => {
  it("while open, anyone can sign up", async () => {
    const { d1, env } = await setupTwoUsers();
    try {
      expect((await signUp(env, "open@example.com")).status).toBe(200);
    } finally {
      d1.close();
    }
  });

  it("while closed, a stranger is refused with a clear message and no account is created", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      makeAdmin(d1);
      await closeSignups(env, adminCookie);
      const before = userCount(d1);
      const res = await signUp(env, "stranger@example.com");
      expect(res.status).toBe(403);
      expect(res.json.code).toBe("SIGNUP_CLOSED");
      expect(res.json.message).toBe(SIGNUP_CLOSED_MESSAGE);
      expect(userCount(d1)).toBe(before);
      // a missing or malformed email is refused too, not waved through
      expect((await signUp(env, "")).status).not.toBe(200);
      expect(userCount(d1)).toBe(before);
    } finally {
      d1.close();
    }
  });

  it("while closed, an email with a valid invitation can still sign up (matched case-insensitively), then join the workspace", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      makeAdmin(d1);
      await closeSignups(env, adminCookie);
      expect((await invite(env, adminCookie, workspaceId, "Friend@Example.com")).status).toBeLessThan(300);
      const res = await signUp(env, "friend@example.com", "Friend");
      expect(res.status).toBe(200);
      expect(userCount(d1)).toBe(3);
    } finally {
      d1.close();
    }
  });

  it("an invitation for a different email does not open the door for this one", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      makeAdmin(d1);
      await closeSignups(env, adminCookie);
      await invite(env, adminCookie, workspaceId, "friend@example.com");
      expect((await signUp(env, "someone-else@example.com")).status).toBe(403);
      expect((await signUp(env, "friend@example.com.evil.com")).status).toBe(403);
      // and a longer invited address must not admit a shorter one that is merely its prefix
      await invite(env, adminCookie, workspaceId, "longer@example.com.au");
      expect((await signUp(env, "longer@example.com")).status).toBe(403);
      expect((await signUp(env, "long@example.com.au")).status).toBe(403);
    } finally {
      d1.close();
    }
  });

  it("an expired invitation, and one already accepted, do not count", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      makeAdmin(d1);
      await closeSignups(env, adminCookie);
      await invite(env, adminCookie, workspaceId, "late@example.com");
      d1.sqlite.prepare("UPDATE workspace_invites SET expires_at = 1 WHERE email = 'late@example.com'").run();
      expect((await signUp(env, "late@example.com")).status).toBe(403);

      await invite(env, adminCookie, workspaceId, "used@example.com");
      d1.sqlite.prepare("UPDATE workspace_invites SET accepted_at = 1 WHERE email = 'used@example.com'").run();
      expect((await signUp(env, "used@example.com")).status).toBe(403);
    } finally {
      d1.close();
    }
  });

  it("closing sign-ups does not touch existing accounts: people can still sign in and work", async () => {
    const { d1, env, adminCookie, guestCookie } = await setupTwoUsers();
    try {
      makeAdmin(d1);
      await closeSignups(env, adminCookie);
      expect((await api(env, guestCookie, "/api/workspaces")).status).toBe(200);
      const signIn = await app.request(
        `${ORIGIN}/api/auth/sign-in/email`,
        { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ email: "guest@example.com", password: "Password123!" }) },
        env
      );
      expect(signIn.status).toBe(200);
    } finally {
      d1.close();
    }
  });

  it("re-opening restores public sign-up", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      makeAdmin(d1);
      await closeSignups(env, adminCookie);
      expect((await signUp(env, "a@example.com")).status).toBe(403);
      await api(env, adminCookie, "/api/admin/settings", "PATCH", { signupEnabled: true });
      expect((await signUp(env, "a@example.com")).status).toBe(200);
    } finally {
      d1.close();
    }
  });
});

describe("the settings service", () => {
  it("falls back to the default for a missing, corrupt or wrongly typed value, and ignores unknown keys", async () => {
    const fresh = createMigratedTestDb();
    try {
      expect(await getSettings(fresh.db)).toEqual({ signupEnabled: true });
      const put = (k: string, v: string) => fresh.d1.sqlite.prepare("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, 1)").run(k, v);
      put("signupEnabled", "{not json");
      expect(await getSettings(fresh.db)).toEqual({ signupEnabled: true });
      put("signupEnabled", '"false"');
      expect(await getSettings(fresh.db)).toEqual({ signupEnabled: true });
      put("somethingElse", "1");
      expect(await getSettings(fresh.db)).toEqual({ signupEnabled: true });
      put("signupEnabled", "false");
      expect(await getSettings(fresh.db)).toEqual({ signupEnabled: false });
    } finally {
      fresh.d1.close();
    }
  });

  it("updateSettings upserts and returns the full set", async () => {
    const fresh = createMigratedTestDb();
    try {
      expect(await updateSettings(fresh.db, { signupEnabled: false }, "u1")).toEqual({ signupEnabled: false });
      expect(await updateSettings(fresh.db, {}, "u1")).toEqual({ signupEnabled: false }); // nothing to change leaves it alone
      expect(await updateSettings(fresh.db, { signupEnabled: true }, "u2")).toEqual({ signupEnabled: true });
      expect(fresh.d1.sqlite.prepare("SELECT updated_by FROM app_settings WHERE key = 'signupEnabled'").get()).toEqual({ updated_by: "u2" });
    } finally {
      fresh.d1.close();
    }
  });
});
