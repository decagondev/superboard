import { describe, it, expect } from "vitest";
import app from "../../index";
import { createMigratedTestDb } from "../../test-utils/migrations";
import type { Bindings } from "../../types";

function extractCookieHeader(res: Response): string {
  const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const rawCookies = typeof getSetCookie === "function"
    ? getSetCookie.call(res.headers)
    : res.headers.get("set-cookie")
      ? [res.headers.get("set-cookie")!]
      : [];

  return rawCookies
    .map((c) => c.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

describe("Better Auth + D1 Session Middleware (S04)", () => {
  it("rejects unauthenticated requests to protected API routes with 401", async () => {
    const { d1 } = createMigratedTestDb();
    try {
      const env: Bindings = {
        DB: d1,
        BETTER_AUTH_SECRET: "test-secret-012345678901234567890123",
        BETTER_AUTH_URL: "http://localhost:5173",
      };

      const meRes = await app.request("/api/me", {}, env);
      expect(meRes.status).toBe(401);

      const boardsRes = await app.request("/api/boards", {}, env);
      expect(boardsRes.status).toBe(401);

      const tasksRes = await app.request(
        "/api/tasks",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            boardId: "b1",
            listId: "l1",
            title: "Blocked",
            position: 1024,
          }),
        },
        env
      );
      expect(tasksRes.status).toBe(401);

      // Health endpoint stays public
      const healthRes = await app.request("/api/health", {}, env);
      expect(healthRes.status).toBe(200);
    } finally {
      d1.close();
    }
  });

  it("supports signup, session persistence, signout, and signin end-to-end against D1", async () => {
    const { d1 } = createMigratedTestDb();
    try {
      const env: Bindings = {
        DB: d1,
        BETTER_AUTH_SECRET: "test-secret-012345678901234567890123",
        BETTER_AUTH_URL: "http://localhost:5173",
      };

      // 1. Sign up via Better Auth
      const signUpRes = await app.request(
        "http://localhost:5173/api/auth/sign-up/email",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:5173",
          },
          body: JSON.stringify({
            name: "Ada Lovelace",
            email: "ada@example.com",
            password: "Password123!",
          }),
        },
        env
      );
      expect(signUpRes.status).toBe(200);
      const cookie = extractCookieHeader(signUpRes);
      expect(cookie).toContain("better-auth.session_token=");

      // 2. Protected route works with session cookie
      const meRes = await app.request(
        "http://localhost:5173/api/me",
        { headers: { cookie } },
        env
      );
      expect(meRes.status).toBe(200);
      const meBody = (await meRes.json()) as {
        user: { email: string; name: string };
      };
      expect(meBody.user.email).toBe("ada@example.com");
      expect(meBody.user.name).toBe("Ada Lovelace");

      // 3. Sign out invalidates session
      const signOutRes = await app.request(
        "http://localhost:5173/api/auth/sign-out",
        {
          method: "POST",
          headers: {
            cookie,
            origin: "http://localhost:5173",
          },
        },
        env
      );
      expect(signOutRes.status).toBe(200);

      const meAfterSignOut = await app.request(
        "http://localhost:5173/api/me",
        { headers: { cookie } },
        env
      );
      expect(meAfterSignOut.status).toBe(401);

      // 4. Invalid password rejected
      const badSignInRes = await app.request(
        "http://localhost:5173/api/auth/sign-in/email",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:5173",
          },
          body: JSON.stringify({
            email: "ada@example.com",
            password: "WrongPassword!",
          }),
        },
        env
      );
      expect(badSignInRes.status).toBe(401);

      // 5. Valid sign-in restores session
      const goodSignInRes = await app.request(
        "http://localhost:5173/api/auth/sign-in/email",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:5173",
          },
          body: JSON.stringify({
            email: "ada@example.com",
            password: "Password123!",
          }),
        },
        env
      );
      expect(goodSignInRes.status).toBe(200);
      const nextCookie = extractCookieHeader(goodSignInRes);
      const meRestored = await app.request(
        "http://localhost:5173/api/me",
        { headers: { cookie: nextCookie } },
        env
      );
      expect(meRestored.status).toBe(200);
    } finally {
      d1.close();
    }
  });
});
