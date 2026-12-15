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


type Json = Record<string, any>;

async function api(env: Bindings, cookie: string, path: string, method = "GET", body?: unknown) {
  const res = await app.request(
    `http://localhost:5173${path}`,
    {
      method,
      headers: {
        cookie,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    },
    env
  );
  const json = (await res.json().catch(() => ({}))) as Json;
  return { status: res.status, json };
}

async function setup() {
  const { d1 } = createMigratedTestDb();
  const env: Bindings = {
    DB: d1,
    BETTER_AUTH_SECRET: "test-secret-012345678901234567890123",
    BETTER_AUTH_URL: "http://localhost:5173",
  };
  const adminCookie = await signUpUser(env, "Admin User", "admin@example.com");
  const guestCookie = await signUpUser(env, "Guest User", "guest@example.com");
  const ws = await api(env, adminCookie, "/api/workspaces");
  const workspaceId = ws.json.workspaces[0].id as string;
  const guestMe = await api(env, guestCookie, "/api/me");
  return { d1, env, adminCookie, guestCookie, workspaceId, guestMe };
}

describe("Workspace invites & roles (S06)", () => {
  it("admin invites by email, invitee accepts and becomes a member (smoke)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setup();
    try {
      const inv = await api(env, adminCookie, `/api/workspaces/${workspaceId}/invites`, "POST", {
        email: "  Guest@Example.com ",
        role: "member",
      });
      expect(inv.status).toBe(201);
      expect(inv.json.invite.email).toBe("guest@example.com");

      const pending = await api(env, guestCookie, "/api/workspaces/invites/pending");
      expect(pending.status).toBe(200);
      expect(pending.json.invites).toHaveLength(1);
      const token = pending.json.invites[0].token as string;

      const accept = await api(env, guestCookie, `/api/workspaces/invites/${token}/accept`, "POST");
      expect(accept.status).toBe(200);
      expect(accept.json.workspaceId).toBe(workspaceId);

      const guestWs = await api(env, guestCookie, "/api/workspaces");
      expect(guestWs.json.workspaces.some((w: Json) => w.id === workspaceId && w.role === "member")).toBe(true);

      const members = await api(env, adminCookie, `/api/workspaces/${workspaceId}/members`);
      expect(members.json.members).toHaveLength(2);
      expect(members.json.invites).toHaveLength(0);

      const again = await api(env, guestCookie, `/api/workspaces/invites/${token}/accept`, "POST");
      expect(again.status).toBe(400);
    } finally {
      d1.close();
    }
  });

  it("rejects invites for the wrong email, unknown tokens and expired tokens", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setup();
    try {
      const other = await api(env, adminCookie, `/api/workspaces/${workspaceId}/invites`, "POST", {
        email: "someone-else@example.com",
      });
      const wrongToken = other.json.invite.token as string;
      const wrong = await api(env, guestCookie, `/api/workspaces/invites/${wrongToken}/accept`, "POST");
      expect(wrong.status).toBe(403);

      const unknown = await api(env, guestCookie, "/api/workspaces/invites/does-not-exist/accept", "POST");
      expect(unknown.status).toBe(404);

      const mine = await api(env, adminCookie, `/api/workspaces/${workspaceId}/invites`, "POST", {
        email: "guest@example.com",
      });
      const token = mine.json.invite.token as string;
      d1.sqlite
        .prepare("UPDATE workspace_invites SET expires_at = ? WHERE token = ?")
        .run(Math.floor((Date.now() - 60_000) / 1000), token);

      const expired = await api(env, guestCookie, `/api/workspaces/invites/${token}/accept`, "POST");
      expect(expired.status).toBe(400);
      const pending = await api(env, guestCookie, "/api/workspaces/invites/pending");
      expect(pending.json.invites).toHaveLength(0);
    } finally {
      d1.close();
    }
  });

  it("enforces admin-only role middleware for members (regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setup();
    try {
      const inv = await api(env, adminCookie, `/api/workspaces/${workspaceId}/invites`, "POST", {
        email: "guest@example.com",
        role: "member",
      });
      await api(env, guestCookie, `/api/workspaces/invites/${inv.json.invite.token}/accept`, "POST");
      const members = await api(env, adminCookie, `/api/workspaces/${workspaceId}/members`);
      const adminId = members.json.ownerId as string;
      const guestId = members.json.members.find((m: Json) => m.userId !== adminId).userId as string;

      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}/invites`, "POST", { email: "x@example.com" })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}`, "PATCH", { name: "Hacked" })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}/members/${adminId}`, "PATCH", { role: "member" })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}/members/${adminId}`, "DELETE")).status).toBe(403);

      const memberView = await api(env, guestCookie, `/api/workspaces/${workspaceId}/members`);
      expect(memberView.status).toBe(200);
      expect(memberView.json.invites).toEqual([]);

      const rename = await api(env, adminCookie, `/api/workspaces/${workspaceId}`, "PATCH", { name: "Renamed" });
      expect(rename.status).toBe(200);
      expect(rename.json.workspace.name).toBe("Renamed");

      const promote = await api(env, adminCookie, `/api/workspaces/${workspaceId}/members/${guestId}`, "PATCH", { role: "admin" });
      expect(promote.status).toBe(200);
      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}`, "PATCH", { name: "Co-admin rename" })).status).toBe(200);
    } finally {
      d1.close();
    }
  });

  it("protects the owner, supports member removal and revokes access afterwards", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setup();
    try {
      const inv = await api(env, adminCookie, `/api/workspaces/${workspaceId}/invites`, "POST", {
        email: "guest@example.com",
        role: "admin",
      });
      await api(env, guestCookie, `/api/workspaces/invites/${inv.json.invite.token}/accept`, "POST");
      const members = await api(env, adminCookie, `/api/workspaces/${workspaceId}/members`);
      const ownerId = members.json.ownerId as string;
      const guestId = members.json.members.find((m: Json) => m.userId !== ownerId).userId as string;

      // a co-admin may not remove or demote the owner
      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}/members/${ownerId}`, "DELETE")).status).toBe(400);
      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}/members/${ownerId}`, "PATCH", { role: "member" })).status).toBe(400);

      expect((await api(env, adminCookie, `/api/workspaces/${workspaceId}/members/missing-user`, "DELETE")).status).toBe(404);

      const removed = await api(env, adminCookie, `/api/workspaces/${workspaceId}/members/${guestId}`, "DELETE");
      expect(removed.status).toBe(200);
      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}`)).status).toBe(403);
      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}/members`)).status).toBe(403);
    } finally {
      d1.close();
    }
  });

  it("validates invite payloads and blocks non-members from inviting", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setup();
    try {
      expect((await api(env, adminCookie, `/api/workspaces/${workspaceId}/invites`, "POST", { email: "not-an-email" })).status).toBe(400);
      expect((await api(env, adminCookie, `/api/workspaces/${workspaceId}/invites`, "POST", { email: "a@b.co", role: "owner" })).status).toBe(400);
      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}/invites`, "POST", { email: "a@b.co" })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/workspaces/${workspaceId}/members`)).status).toBe(403);
    } finally {
      d1.close();
    }
  });
});
