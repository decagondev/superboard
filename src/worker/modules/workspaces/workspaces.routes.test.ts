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

async function signUpUser(env: Bindings, name: string, email: string) {
  const res = await app.request(
    "http://localhost:5173/api/auth/sign-up/email",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:5173",
      },
      body: JSON.stringify({ name, email, password: "Password123!" }),
    },
    env
  );
  expect(res.status).toBe(200);
  return extractCookieHeader(res);
}

describe("Workspaces API & Membership Isolation (S05)", () => {
  it("auto-creates a default personal workspace on signup and supports creating new ones", async () => {
    const { d1 } = createMigratedTestDb();
    try {
      const env: Bindings = {
        DB: d1,
        BETTER_AUTH_SECRET: "test-secret-012345678901234567890123",
        BETTER_AUTH_URL: "http://localhost:5173",
      };

      const cookie = await signUpUser(env, "Ada Lovelace", "ada@example.com");

      const listRes = await app.request(
        "http://localhost:5173/api/workspaces",
        { headers: { cookie } },
        env
      );
      expect(listRes.status).toBe(200);
      const listBody = (await listRes.json()) as {
        workspaces: Array<{ id: string; name: string; role: string }>;
      };
      expect(listBody.workspaces).toHaveLength(1);
      expect(listBody.workspaces[0].name).toBe("Ada Lovelace's Workspace");
      expect(listBody.workspaces[0].role).toBe("admin");

      const createRes = await app.request(
        "http://localhost:5173/api/workspaces",
        {
          method: "POST",
          headers: { cookie, "content-type": "application/json" },
          body: JSON.stringify({ name: "Platform Team" }),
        },
        env
      );
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as {
        workspace: { id: string; name: string; role: string };
      };
      expect(created.workspace.name).toBe("Platform Team");
      expect(created.workspace.role).toBe("admin");

      const listAfter = await app.request(
        "http://localhost:5173/api/workspaces",
        { headers: { cookie } },
        env
      );
      const afterBody = (await listAfter.json()) as {
        workspaces: Array<{ id: string; name: string }>;
      };
      expect(afterBody.workspaces).toHaveLength(2);
    } finally {
      d1.close();
    }
  });

  it("blocks cross-workspace IDOR access on workspaces and boards (RISK-06 regression)", async () => {
    const { d1 } = createMigratedTestDb();
    try {
      const env: Bindings = {
        DB: d1,
        BETTER_AUTH_SECRET: "test-secret-012345678901234567890123",
        BETTER_AUTH_URL: "http://localhost:5173",
      };

      const cookieA = await signUpUser(env, "User A", "a@example.com");
      const cookieB = await signUpUser(env, "User B", "b@example.com");

      const wsARes = await app.request(
        "http://localhost:5173/api/workspaces",
        { headers: { cookie: cookieA } },
        env
      );
      const wsAId = ((await wsARes.json()) as { workspaces: Array<{ id: string }> })
        .workspaces[0].id;

      // User B cannot view User A's workspace
      const forbiddenGet = await app.request(
        `http://localhost:5173/api/workspaces/${wsAId}`,
        { headers: { cookie: cookieB } },
        env
      );
      expect(forbiddenGet.status).toBe(403);

      // User B cannot list or create boards in User A's workspace
      const forbiddenBoards = await app.request(
        `http://localhost:5173/api/boards?workspaceId=${wsAId}`,
        { headers: { cookie: cookieB } },
        env
      );
      expect(forbiddenBoards.status).toBe(403);

      const forbiddenCreateBoard = await app.request(
        "http://localhost:5173/api/boards",
        {
          method: "POST",
          headers: { cookie: cookieB, "content-type": "application/json" },
          body: JSON.stringify({ workspaceId: wsAId, name: "Hijack" }),
        },
        env
      );
      expect(forbiddenCreateBoard.status).toBe(403);
    } finally {
      d1.close();
    }
  });
});
