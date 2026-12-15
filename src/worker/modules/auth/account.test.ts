import { describe, expect, it } from "vitest";
import app from "../../index";
import { api, setupTwoUsers } from "../../test-utils/api";
import type { Bindings } from "../../types";

const ORIGIN = "http://localhost:5173";

async function auth(env: Bindings, cookie: string, path: string, method = "POST", body?: unknown) {
  const res = await app.request(
    `${ORIGIN}/api/auth${path}`,
    { method, headers: { origin: ORIGIN, cookie, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined },
    env
  );
  return { status: res.status, json: (await res.json().catch(() => null)) as Record<string, unknown> | unknown[] | null, res };
}
async function signIn(env: Bindings, email: string, password: string) {
  const res = await app.request(
    `${ORIGIN}/api/auth/sign-in/email`,
    { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ email, password }) },
    env
  );
  const raw = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
  return { status: res.status, cookie: raw.map((c) => c.split(";")[0]).join("; ") };
}
type Db = Awaited<ReturnType<typeof setupTwoUsers>>["d1"];
const one = <T>(d1: Db, sql: string, ...p: (string | number | null)[]) => d1.sqlite.prepare(sql).get(...p) as T;

describe("Account self-service through Better Auth (S40)", () => {
  it("a user can change their own display name, and /api/me shows it", async () => {
    const { d1, env, guestCookie } = await setupTwoUsers();
    try {
      expect((await auth(env, guestCookie, "/update-user", "POST", { name: "Guest Renamed" })).status).toBe(200);
      expect((await api(env, guestCookie, "/api/me")).json.user.name).toBe("Guest Renamed");
    } finally {
      d1.close();
    }
  });

  it("cannot change their email, role or disabled flag through the profile endpoint", async () => {
    const { d1, env, guestCookie } = await setupTwoUsers();
    try {
      // either the extra fields are ignored or the request is refused; in no case may they take effect
      const res = await auth(env, guestCookie, "/update-user", "POST", { name: "G", email: "someone-else@example.com", role: "admin", disabled: true, emailVerified: true });
      expect([200, 400, 422]).toContain(res.status);
      expect(one(d1, "SELECT email, role, disabled, email_verified AS v FROM users WHERE email = 'guest@example.com'")).toEqual({ email: "guest@example.com", role: "user", disabled: 0, v: 0 });
      expect(one(d1, "SELECT COUNT(*) AS n FROM users WHERE email = 'someone-else@example.com'")).toEqual({ n: 0 });
      // the dedicated change-email route is not enabled either
      expect((await auth(env, guestCookie, "/change-email", "POST", { newEmail: "x@example.com" })).status).toBeGreaterThanOrEqual(400);
      expect(one(d1, "SELECT COUNT(*) AS n FROM users WHERE email = 'x@example.com'")).toEqual({ n: 0 });
    } finally {
      d1.close();
    }
  });

  it("changing the password needs the current one, works with the new one, and signs out the other sessions", async () => {
    const { d1, env, guestCookie } = await setupTwoUsers();
    try {
      const other = await signIn(env, "guest@example.com", "Password123!"); // a second device
      expect(other.status).toBe(200);
      const wrong = await auth(env, guestCookie, "/change-password", "POST", { currentPassword: "not-it", newPassword: "Another-pass-9", revokeOtherSessions: true });
      expect(wrong.status).toBeGreaterThanOrEqual(400);
      expect((await signIn(env, "guest@example.com", "Another-pass-9")).status).toBe(401); // unchanged

      const ok = await auth(env, guestCookie, "/change-password", "POST", { currentPassword: "Password123!", newPassword: "Another-pass-9", revokeOtherSessions: true });
      expect(ok.status).toBe(200);
      expect((await signIn(env, "guest@example.com", "Another-pass-9")).status).toBe(200);
      expect((await signIn(env, "guest@example.com", "Password123!")).status).toBe(401);
      expect((await api(env, other.cookie, "/api/me")).status).toBe(401); // the other device was signed out
    } finally {
      d1.close();
    }
  });

  it("lists only the caller's own sessions, can end the others, and cannot touch someone else's", async () => {
    const { d1, env, adminCookie, guestCookie } = await setupTwoUsers();
    try {
      const second = await signIn(env, "guest@example.com", "Password123!");
      const mine = (await auth(env, guestCookie, "/list-sessions", "GET")).json as { id: string; token: string; userId: string }[];
      expect(mine).toHaveLength(2);
      const guestId = one<{ id: string }>(d1, "SELECT id FROM users WHERE email = 'guest@example.com'").id;
      expect(mine.every((s) => s.userId === guestId)).toBe(true);

      // an attacker with their own session cannot revoke a victim's session token
      const victim = mine.find((s) => s.token)!;
      await auth(env, adminCookie, "/revoke-session", "POST", { token: victim.token });
      expect((await api(env, second.cookie, "/api/me")).status).toBe(200);
      expect(one<{ n: number }>(d1, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", guestId).n).toBe(2);

      // the owner can end all the other sessions but stays signed in themselves
      expect((await auth(env, guestCookie, "/revoke-other-sessions", "POST", {})).status).toBe(200);
      expect((await api(env, guestCookie, "/api/me")).status).toBe(200);
      expect((await api(env, second.cookie, "/api/me")).status).toBe(401);
    } finally {
      d1.close();
    }
  });

  it("a signed-out caller cannot use any of it", async () => {
    const { d1, env } = await setupTwoUsers();
    try {
      for (const [path, method, body] of [["/update-user", "POST", { name: "x" }], ["/change-password", "POST", { currentPassword: "a", newPassword: "b" }], ["/list-sessions", "GET", undefined], ["/revoke-other-sessions", "POST", {}]] as const) {
        expect((await auth(env, "", path, method, body)).status, path).toBe(401);
      }
    } finally {
      d1.close();
    }
  });
});
