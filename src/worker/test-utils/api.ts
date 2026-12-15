import { expect } from "vitest";
import app from "../index";
import { createMigratedTestDb } from "./migrations";
import { createTestBoardRooms } from "./board-room-mock";
import { createTestR2 } from "./r2-mock";
import type { Bindings } from "../types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;

const ORIGIN = "http://localhost:5173";

function extractCookieHeader(res: Response): string {
  const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const raw =
    typeof getSetCookie === "function"
      ? getSetCookie.call(res.headers)
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")!]
        : [];
  return raw
    .map((c) => c.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

export async function signUpUser(env: Bindings, name: string, email: string) {
  const res = await app.request(
    `${ORIGIN}/api/auth/sign-up/email`,
    {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ name, email, password: "Password123!" }),
    },
    env
  );
  expect(res.status).toBe(200);
  return extractCookieHeader(res);
}

export async function api(
  env: Bindings,
  cookie: string,
  path: string,
  method = "GET",
  body?: unknown
) {
  const res = await app.request(
    `${ORIGIN}${path}`,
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

/** Fresh migrated DB + env with two signed-up users (admin owns a personal workspace). */
export async function setupTwoUsers(options: { storage?: "d1" | "r2" } = {}) {
  const { d1 } = createMigratedTestDb();
  const r2 = createTestR2();
  const rooms = createTestBoardRooms();
  const env: Bindings = {
    DB: d1,
    ATTACHMENTS: r2.bucket,
    ATTACHMENT_STORAGE: options.storage,
    BOARD_ROOM: rooms.namespace,
    BETTER_AUTH_SECRET: "test-secret-012345678901234567890123",
    BETTER_AUTH_URL: ORIGIN,
  };
  const adminCookie = await signUpUser(env, "Admin User", "admin@example.com");
  const guestCookie = await signUpUser(env, "Guest User", "guest@example.com");
  const ws = await api(env, adminCookie, "/api/workspaces");
  const workspaceId = ws.json.workspaces[0].id as string;
  return { d1, env, r2, rooms, adminCookie, guestCookie, workspaceId };
}

/** Adds the guest to the admin's workspace through the real invite flow. */
export async function addGuestAsMember(
  env: Bindings,
  adminCookie: string,
  guestCookie: string,
  workspaceId: string,
  role: "admin" | "member" = "member"
) {
  const inv = await api(env, adminCookie, `/api/workspaces/${workspaceId}/invites`, "POST", {
    email: "guest@example.com",
    role,
  });
  expect(inv.status).toBe(201);
  const acc = await api(env, guestCookie, `/api/workspaces/invites/${inv.json.invite.token}/accept`, "POST");
  expect(acc.status).toBe(200);
}
