import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import app from "../../index";
import { DISABLED_MESSAGE } from "../../lib/auth";
import { authMiddleware, requireSiteAdmin } from "../../middleware/auth";
import { dbMiddleware } from "../../middleware/db";
import { api, setupTwoUsers } from "../../test-utils/api";
import type { AppEnv, Bindings } from "../../types";

const ORIGIN = "http://localhost:5173";

// A stand-in for the real /api/admin/* routes (S38): a route group guarded the way they will be.
const probe = new Hono<AppEnv>()
  .use("*", dbMiddleware, authMiddleware)
  .use("/admin/*", requireSiteAdmin)
  .get("/admin/ping", (c) => c.json({ ok: true }))
  .get("/open", (c) => c.json({ ok: true }));
const ping = (env: Bindings, cookie: string, path = "/admin/ping") =>
  probe.request(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} }, env);

async function signIn(env: Bindings, email: string, password: string) {
  const res = await app.request(
    `${ORIGIN}/api/auth/sign-in/email`,
    { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ email, password }) },
    env
  );
  return { status: res.status, json: (await res.json().catch(() => ({}))) as { message?: string } };
}

type Db = Awaited<ReturnType<typeof setupTwoUsers>>["d1"];
const roleOf = (d1: Db, email: string) =>
  d1.sqlite.prepare("SELECT role, disabled FROM users WHERE email = ?").get(email) as { role: string; disabled: number };
const setRole = (d1: Db, email: string, role: string) => d1.sqlite.prepare("UPDATE users SET role = ? WHERE email = ?").run(role, email);

describe("Platform roles (S36)", () => {
  it("every new account is a normal user, and /api/me says so", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      expect(roleOf(d1, "admin@example.com")).toEqual({ role: "user", disabled: 0 });
      const me = await api(env, adminCookie, "/api/me");
      expect(me.json.user).toMatchObject({ email: "admin@example.com", role: "user" });
    } finally {
      d1.close();
    }
  });

  it("a sign-up cannot grant itself admin or pre-set its own flags (privilege escalation)", async () => {
    const { d1, env } = await setupTwoUsers();
    try {
      const res = await app.request(
        `${ORIGIN}/api/auth/sign-up/email`,
        {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name: "Mallory", email: "mallory@example.com", password: "Password123!", role: "admin", disabled: false }),
        },
        env
      );
      // either the extra fields are ignored (200) or the request is refused; in no case may the role stick
      expect([200, 400, 422]).toContain(res.status);
      if (res.status === 200) expect(roleOf(d1, "mallory@example.com").role).toBe("user");
    } finally {
      d1.close();
    }
  });

  it("a signed-in user cannot promote themselves through the profile-update endpoint", async () => {
    const { d1, env, guestCookie } = await setupTwoUsers();
    try {
      await app.request(
        `${ORIGIN}/api/auth/update-user`,
        { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, cookie: guestCookie }, body: JSON.stringify({ name: "Guest", role: "admin", disabled: true }) },
        env
      );
      expect(roleOf(d1, "guest@example.com")).toEqual({ role: "user", disabled: 0 });
    } finally {
      d1.close();
    }
  });

  it("a promoted user is an admin on their existing session, and demotion takes effect immediately", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      setRole(d1, "admin@example.com", "admin");
      expect((await api(env, adminCookie, "/api/me")).json.user.role).toBe("admin");
      setRole(d1, "admin@example.com", "user");
      expect((await api(env, adminCookie, "/api/me")).json.user.role).toBe("user");
    } finally {
      d1.close();
    }
  });

  it("an unknown role value in the database is treated as a normal user, never as an admin", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      setRole(d1, "admin@example.com", "superuser");
      expect((await api(env, adminCookie, "/api/me")).json.user.role).toBe("user");
      expect((await ping(env, adminCookie)).status).toBe(403);
    } finally {
      d1.close();
    }
  });
});

describe("requireSiteAdmin", () => {
  it("answers 401 when signed out, 403 to a normal user and lets an admin through", async () => {
    const { d1, env, adminCookie, guestCookie } = await setupTwoUsers();
    try {
      setRole(d1, "admin@example.com", "admin");
      expect((await ping(env, "")).status).toBe(401);
      expect((await ping(env, guestCookie)).status).toBe(403);
      const ok = await ping(env, adminCookie);
      expect(ok.status).toBe(200);
      expect(await ok.json()).toEqual({ ok: true });
      // routes outside the guarded group are unaffected
      expect((await ping(env, guestCookie, "/open")).status).toBe(200);
    } finally {
      d1.close();
    }
  });

  it("a workspace admin is not a platform admin: the two roles are independent", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      // the sign-up hook makes this user an admin of their own workspace...
      const m = d1.sqlite.prepare("SELECT m.role AS role FROM workspace_members m JOIN users u ON u.id = m.user_id WHERE u.email = 'admin@example.com'").get() as { role: string };
      expect(m.role).toBe("admin");
      // ...which grants no platform access
      expect((await ping(env, adminCookie)).status).toBe(403);
    } finally {
      d1.close();
    }
  });
});

describe("disabled users", () => {
  it("their existing session stops working at once and is deleted", async () => {
    const { d1, env, guestCookie } = await setupTwoUsers();
    try {
      expect((await api(env, guestCookie, "/api/me")).status).toBe(200);
      d1.sqlite.prepare("UPDATE users SET disabled = 1 WHERE email = 'guest@example.com'").run();
      expect((await api(env, guestCookie, "/api/me")).status).toBe(401);
      expect((await api(env, guestCookie, "/api/workspaces")).status).toBe(401);
      const left = d1.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = 'guest@example.com'").get() as { n: number };
      expect(left.n).toBe(0);
      // re-enabling does not resurrect the old session
      d1.sqlite.prepare("UPDATE users SET disabled = 0 WHERE email = 'guest@example.com'").run();
      expect((await api(env, guestCookie, "/api/me")).status).toBe(401);
    } finally {
      d1.close();
    }
  });

  it("cannot sign in: a clear message for the right password, the generic error for a wrong one", async () => {
    const { d1, env } = await setupTwoUsers();
    try {
      const sessionsOf = () => (d1.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = 'guest@example.com'").get() as { n: number }).n;
      d1.sqlite.prepare("UPDATE users SET disabled = 1 WHERE email = 'guest@example.com'").run();
      const before = sessionsOf(); // the one created at sign-up
      const right = await signIn(env, "guest@example.com", "Password123!");
      expect(right.status).toBe(403);
      expect(right.json.message).toBe(DISABLED_MESSAGE);
      const wrong = await signIn(env, "guest@example.com", "not-the-password");
      expect(wrong.status).toBe(401);
      expect(wrong.json.message).not.toBe(DISABLED_MESSAGE); // the disabled state is not revealed without the password
      expect(sessionsOf()).toBe(before); // neither attempt created a session
    } finally {
      d1.close();
    }
  });

  it("can sign in again once re-enabled, and other users are never affected", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      d1.sqlite.prepare("UPDATE users SET disabled = 1 WHERE email = 'guest@example.com'").run();
      expect((await api(env, adminCookie, "/api/me")).status).toBe(200);
      d1.sqlite.prepare("UPDATE users SET disabled = 0 WHERE email = 'guest@example.com'").run();
      expect((await signIn(env, "guest@example.com", "Password123!")).status).toBe(200);
    } finally {
      d1.close();
    }
  });
});
