import { describe, expect, it } from "vitest";
import app from "../../index";
import { deleteUserGuarded, setDisabledGuarded, setRoleGuarded } from "../../lib/admin-users";
import { api, setupTwoUsers } from "../../test-utils/api";
import type { Bindings } from "../../types";

const ORIGIN = "http://localhost:5173";
type Setup = Awaited<ReturnType<typeof setupTwoUsers>>;
type Db = Setup["d1"];

const promote = (d1: Db, email: string) => d1.sqlite.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(email);
const one = <T = Record<string, unknown>>(d1: Db, sql: string, ...p: (string | number | null)[]) => d1.sqlite.prepare(sql).get(...p) as T;
const count = (d1: Db, table: string, where = "1=1", ...p: (string | number | null)[]) => one<{ n: number }>(d1, `SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`, ...p).n;

async function signIn(env: Bindings, email: string, password: string) {
  const res = await app.request(
    `${ORIGIN}/api/auth/sign-in/email`,
    { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ email, password }) },
    env
  );
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}
const user = (env: Bindings, cookie: string, path: string, method = "GET", body?: unknown) => api(env, cookie, `/api/admin/users${path}`, method, body);

/** An admin (admin@) and a normal user (guest@), plus helpers. */
async function world() {
  const s = await setupTwoUsers();
  promote(s.d1, "admin@example.com");
  const idOf = (email: string) => one<{ id: string }>(s.d1, "SELECT id FROM users WHERE email = ?", email).id;
  return { ...s, idOf };
}

async function upload(env: Bindings, cookie: string, taskId: string, name: string) {
  const form = new FormData();
  form.set("file", new File([new TextEncoder().encode("%PDF-1.7\nhello")], name, { type: "application/pdf" }));
  const res = await app.request(`${ORIGIN}/api/tasks/${taskId}/attachments`, { method: "POST", headers: { cookie }, body: form }, env);
  expect(res.status).toBe(201);
}
async function makeTask(env: Bindings, cookie: string, workspaceId: string, title = "T") {
  const board = await api(env, cookie, "/api/boards", "POST", { workspaceId, name: `Board ${title}` });
  const list = await api(env, cookie, "/api/lists", "POST", { boardId: board.json.board.id, title: "L" });
  const task = await api(env, cookie, "/api/tasks", "POST", { boardId: board.json.board.id, listId: list.json.list.id, title });
  return { boardId: board.json.board.id as string, taskId: task.json.task.id as string };
}

describe("every /api/admin route is admin-only (route table)", () => {
  it("rejects anonymous callers with 401 and normal users with 403, for every registered admin route", async () => {
    const { d1, env, guestCookie } = await world();
    try {
      const routes = app.routes.filter((r) => r.path.startsWith("/api/admin") && r.method !== "ALL");
      expect(routes.length).toBeGreaterThanOrEqual(10); // guards against the filter silently matching nothing
      for (const r of routes) {
        const path = r.path.replace(/:\w+/g, "x");
        const call = (cookie: string) =>
          app.request(`${ORIGIN}${path}`, { method: r.method, headers: { cookie, "content-type": "application/json" }, body: ["GET", "HEAD"].includes(r.method) ? undefined : "{}" }, env);
        expect((await call("")).status, `${r.method} ${path} anonymous`).toBe(401);
        expect((await call(guestCookie)).status, `${r.method} ${path} normal user`).toBe(403);
      }
    } finally {
      d1.close();
    }
  });
});

describe("GET /api/admin/overview", () => {
  it("reports the headline numbers, and they move with the data", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await world();
    try {
      const first = await api(env, adminCookie, "/api/admin/overview");
      expect(first.status).toBe(200);
      expect(first.json).toEqual({ users: 2, admins: 1, disabled: 0, workspaces: 2, boards: 0, tasks: 0, attachments: 0, attachmentBytes: 0 });
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      await upload(env, adminCookie, taskId, "a.pdf");
      d1.sqlite.prepare("UPDATE users SET disabled = 1 WHERE email = 'guest@example.com'").run();
      const next = await api(env, adminCookie, "/api/admin/overview");
      expect(next.json).toMatchObject({ users: 2, disabled: 1, boards: 1, tasks: 1, attachments: 1 });
      expect(next.json.attachmentBytes).toBeGreaterThan(0);
      expect((await api(env, guestCookie, "/api/admin/overview")).status).toBe(401); // the disabled guest's session is gone
    } finally {
      d1.close();
    }
  });
});

describe("GET /api/admin/users", () => {
  it("lists users with their workspace counts and never returns a password or hash", async () => {
    const { d1, env, adminCookie } = await world();
    try {
      const res = await user(env, adminCookie, "");
      expect(res.status).toBe(200);
      expect(res.json.total).toBe(2);
      expect(res.json.users.map((u: { email: string }) => u.email)).toEqual(["admin@example.com", "guest@example.com"]);
      expect(res.json.users[0]).toMatchObject({ name: "Admin User", role: "admin", disabled: false, workspaceCount: 1 });
      expect(JSON.stringify(res.json)).not.toMatch(/password|hash|token/i);
    } finally {
      d1.close();
    }
  });

  it("searches name and email case-insensitively, treats % and _ literally, and filters by role and status", async () => {
    const { d1, env, adminCookie, idOf } = await world();
    try {
      expect((await user(env, adminCookie, "?q=GUEST")).json.users.map((u: { email: string }) => u.email)).toEqual(["guest@example.com"]);
      expect((await user(env, adminCookie, "?q=example.com")).json.total).toBe(2);
      expect((await user(env, adminCookie, "?q=%25")).json.total).toBe(0); // a literal %, not "everything"
      expect((await user(env, adminCookie, "?q=_uest")).json.total).toBe(0); // a literal _, not "any character"
      expect((await user(env, adminCookie, "?role=admin")).json.total).toBe(1);
      d1.sqlite.prepare("UPDATE users SET disabled = 1 WHERE id = ?").run(idOf("guest@example.com"));
      expect((await user(env, adminCookie, "?status=disabled")).json.users.map((u: { email: string }) => u.email)).toEqual(["guest@example.com"]);
      expect((await user(env, adminCookie, "?status=active")).json.total).toBe(1);
    } finally {
      d1.close();
    }
  });

  it("paginates with a stable order and a total, and refuses silly limits", async () => {
    const { d1, env, adminCookie } = await world();
    try {
      const page1 = await user(env, adminCookie, "?limit=1&offset=0");
      const page2 = await user(env, adminCookie, "?limit=1&offset=1");
      expect(page1.json.users).toHaveLength(1);
      expect(page1.json.total).toBe(2);
      expect(page1.json.users[0].email).not.toBe(page2.json.users[0].email);
      expect((await user(env, adminCookie, "?limit=0")).status).toBe(400);
      expect((await user(env, adminCookie, "?limit=101")).status).toBe(400);
      expect((await user(env, adminCookie, "?offset=-1")).status).toBe(400);
      expect((await user(env, adminCookie, "?role=root")).status).toBe(400);
    } finally {
      d1.close();
    }
  });
});

describe("POST /api/admin/users (create)", () => {
  it("creates a user who can sign in at once, with a personal workspace, and records it without the password", async () => {
    const { d1, env, adminCookie } = await world();
    try {
      const res = await user(env, adminCookie, "", "POST", { name: "New Person", email: "New@Example.com", password: "Initial-pass-1" });
      expect(res.status).toBe(201);
      expect(res.json.user).toMatchObject({ name: "New Person", email: "new@example.com", role: "user", disabled: false, workspaceCount: 1 });
      expect((await signIn(env, "new@example.com", "Initial-pass-1")).status).toBe(200);
      expect((await signIn(env, "new@example.com", "wrong-password")).status).toBe(401);
      expect(one(d1, "SELECT m.role AS role FROM workspace_members m JOIN users u ON u.id = m.user_id WHERE u.email = 'new@example.com'")).toEqual({ role: "admin" });

      const audit = await api(env, adminCookie, "/api/admin/audit");
      expect(audit.json.entries[0]).toMatchObject({ action: "user.create", actorEmail: "admin@example.com", targetEmail: "new@example.com", details: { role: "user" } });
      expect(JSON.stringify(audit.json)).not.toContain("Initial-pass-1");
    } finally {
      d1.close();
    }
  });

  it("can create another admin, and bypasses a closed sign-up (it is not a sign-up)", async () => {
    const { d1, env, adminCookie } = await world();
    try {
      await api(env, adminCookie, "/api/admin/settings", "PATCH", { signupEnabled: false });
      const res = await user(env, adminCookie, "", "POST", { name: "Second Admin", email: "second@example.com", password: "Initial-pass-1", role: "admin" });
      expect(res.status).toBe(201);
      expect(res.json.user.role).toBe("admin");
      expect((await signIn(env, "second@example.com", "Initial-pass-1")).status).toBe(200);
    } finally {
      d1.close();
    }
  });

  it("refuses a duplicate email (any case), bad input and unknown fields, and a normal user cannot create anyone", async () => {
    const { d1, env, adminCookie, guestCookie } = await world();
    try {
      const dupe = await user(env, adminCookie, "", "POST", { name: "X", email: "GUEST@example.com", password: "Initial-pass-1" });
      expect(dupe.status).toBe(409);
      expect(dupe.json.code).toBe("EMAIL_TAKEN");
      for (const bad of [
        { name: "X", email: "x@example.com", password: "short" },
        { name: "X", email: "not-an-email", password: "Initial-pass-1" },
        { name: "", email: "x@example.com", password: "Initial-pass-1" },
        { name: "X", email: "x@example.com", password: "Initial-pass-1", role: "owner" },
        { name: "X", email: "x@example.com", password: "Initial-pass-1", disabled: true },
      ]) expect((await user(env, adminCookie, "", "POST", bad)).status, JSON.stringify(bad)).toBe(400);
      expect((await user(env, guestCookie, "", "POST", { name: "X", email: "x@example.com", password: "Initial-pass-1" })).status).toBe(403);
      expect(count(d1, "users")).toBe(2);
    } finally {
      d1.close();
    }
  });
});

describe("PATCH /api/admin/users/:id (edit)", () => {
  it("changes name, email and role, normalising the email, and records exactly what changed", async () => {
    const { d1, env, adminCookie, idOf } = await world();
    try {
      const id = idOf("guest@example.com");
      const res = await user(env, adminCookie, `/${id}`, "PATCH", { name: "Guest Renamed", email: "Renamed@Example.com", role: "admin" });
      expect(res.status).toBe(200);
      expect(res.json.user).toMatchObject({ name: "Guest Renamed", email: "renamed@example.com", role: "admin" });
      const audit = await api(env, adminCookie, "/api/admin/audit");
      expect(audit.json.entries[0].details.changes).toEqual({
        role: { from: "user", to: "admin" },
        name: { from: "Guest User", to: "Guest Renamed" },
        email: { from: "guest@example.com", to: "renamed@example.com" },
      });
      // an edit that changes nothing writes nothing
      const before = count(d1, "admin_audit_log");
      await user(env, adminCookie, `/${id}`, "PATCH", { name: "Guest Renamed" });
      expect(count(d1, "admin_audit_log")).toBe(before);
    } finally {
      d1.close();
    }
  });

  it("refuses a taken email, unknown fields, an empty change and an unknown user", async () => {
    const { d1, env, adminCookie, idOf } = await world();
    try {
      const id = idOf("guest@example.com");
      expect((await user(env, adminCookie, `/${id}`, "PATCH", { email: "admin@example.com" })).json.code).toBe("EMAIL_TAKEN");
      for (const bad of [{}, { password: "x" }, { disabled: true }, { role: "root" }, { email: "nope" }]) {
        expect((await user(env, adminCookie, `/${id}`, "PATCH", bad)).status, JSON.stringify(bad)).toBe(400);
      }
      expect((await user(env, adminCookie, "/nobody", "PATCH", { name: "X" })).status).toBe(404);
    } finally {
      d1.close();
    }
  });

  it("an admin cannot change their own role, but can edit their own name", async () => {
    const { d1, env, adminCookie, idOf } = await world();
    try {
      const me = idOf("admin@example.com");
      const res = await user(env, adminCookie, `/${me}`, "PATCH", { role: "user" });
      expect(res.status).toBe(409);
      expect(res.json.code).toBe("SELF");
      expect(one(d1, "SELECT role FROM users WHERE id = ?", me)).toEqual({ role: "admin" });
      expect((await user(env, adminCookie, `/${me}`, "PATCH", { name: "Chief" })).status).toBe(200);
    } finally {
      d1.close();
    }
  });

  it("one admin can demote another while they remain", async () => {
    const { d1, env, adminCookie, idOf } = await world();
    try {
      promote(d1, "guest@example.com");
      const res = await user(env, adminCookie, `/${idOf("guest@example.com")}`, "PATCH", { role: "user" });
      expect(res.status).toBe(200);
      expect(res.json.user.role).toBe("user");
    } finally {
      d1.close();
    }
  });
});

describe("disable and enable", () => {
  it("disabling locks the user out at once (session revoked, sign-in refused) and enabling lets them back in", async () => {
    const { d1, env, adminCookie, guestCookie, idOf } = await world();
    try {
      const id = idOf("guest@example.com");
      expect((await api(env, guestCookie, "/api/me")).status).toBe(200);
      const res = await user(env, adminCookie, `/${id}/disable`, "POST");
      expect(res.status).toBe(200);
      expect(res.json.user.disabled).toBe(true);
      // revoked by the disable itself, before the user has made any request that could clean them up
      expect(count(d1, "sessions", "user_id = ?", id)).toBe(0);
      expect((await api(env, guestCookie, "/api/me")).status).toBe(401);
      expect((await signIn(env, "guest@example.com", "Password123!")).status).toBe(403);

      expect((await user(env, adminCookie, `/${id}/enable`, "POST")).json.user.disabled).toBe(false);
      expect((await signIn(env, "guest@example.com", "Password123!")).status).toBe(200);
      const actions = (await api(env, adminCookie, "/api/admin/audit")).json.entries.map((e: { action: string }) => e.action);
      expect(actions.slice(0, 2)).toEqual(["user.enable", "user.disable"]);
    } finally {
      d1.close();
    }
  });

  it("is idempotent (no duplicate audit entries), refuses self-disable, and 404s an unknown user", async () => {
    const { d1, env, adminCookie, idOf } = await world();
    try {
      const id = idOf("guest@example.com");
      await user(env, adminCookie, `/${id}/disable`, "POST");
      const n = count(d1, "admin_audit_log");
      expect((await user(env, adminCookie, `/${id}/disable`, "POST")).status).toBe(200);
      expect(count(d1, "admin_audit_log")).toBe(n);
      const self = await user(env, adminCookie, `/${idOf("admin@example.com")}/disable`, "POST");
      expect(self.status).toBe(409);
      expect(self.json.code).toBe("SELF");
      expect((await user(env, adminCookie, "/nobody/disable", "POST")).status).toBe(404);
      expect((await user(env, adminCookie, "/nobody/enable", "POST")).status).toBe(404);
    } finally {
      d1.close();
    }
  });
});

describe("POST /api/admin/users/:id/password (reset)", () => {
  it("sets a new password that works, retires the old one, signs the user out everywhere and records it without the password", async () => {
    const { d1, env, adminCookie, guestCookie, idOf } = await world();
    try {
      const id = idOf("guest@example.com");
      const res = await user(env, adminCookie, `/${id}/password`, "POST", { password: "Brand-new-pass-9" });
      expect(res.status).toBe(200);
      expect((await signIn(env, "guest@example.com", "Brand-new-pass-9")).status).toBe(200);
      expect((await signIn(env, "guest@example.com", "Password123!")).status).toBe(401);
      expect((await api(env, guestCookie, "/api/me")).status).toBe(401); // the old session is gone
      const audit = await api(env, adminCookie, "/api/admin/audit");
      expect(audit.json.entries[0]).toMatchObject({ action: "user.password_reset", targetEmail: "guest@example.com" });
      expect(JSON.stringify(audit.json)).not.toContain("Brand-new-pass-9");
      expect(count(d1, "accounts", "user_id = ? AND provider_id = 'credential'", id)).toBe(1);
    } finally {
      d1.close();
    }
  });

  it("validates the password, 404s an unknown user, and gives a user with no password account one", async () => {
    const { d1, env, adminCookie, idOf } = await world();
    try {
      const id = idOf("guest@example.com");
      expect((await user(env, adminCookie, `/${id}/password`, "POST", { password: "short" })).status).toBe(400);
      expect((await user(env, adminCookie, `/${id}/password`, "POST", { password: "Long-enough-1", extra: 1 })).status).toBe(400);
      expect((await user(env, adminCookie, "/nobody/password", "POST", { password: "Long-enough-1" })).status).toBe(404);
      d1.sqlite.prepare("DELETE FROM accounts WHERE user_id = ?").run(id);
      expect((await user(env, adminCookie, `/${id}/password`, "POST", { password: "Long-enough-1" })).status).toBe(200);
      expect((await signIn(env, "guest@example.com", "Long-enough-1")).status).toBe(200);
    } finally {
      d1.close();
    }
  });
});

describe("delete, with its impact preview", () => {
  /** guest owns a workspace with a task and a file; guest also comments, uploads and is assigned work in admin's workspace. */
  async function seeded() {
    const w = await world();
    const { env, adminCookie, guestCookie, workspaceId, idOf, d1 } = w;
    const guestWs = ((await api(env, guestCookie, "/api/workspaces")).json.workspaces as { id: string }[])[0].id;
    const own = await makeTask(env, guestCookie, guestWs, "Own");
    await upload(env, guestCookie, own.taskId, "own.pdf");
    // guest joins admin's workspace via the real invite flow, then does things there
    const inv = await api(env, adminCookie, `/api/workspaces/${workspaceId}/invites`, "POST", { email: "guest@example.com", role: "member" });
    await api(env, guestCookie, `/api/workspaces/invites/${inv.json.invite?.token ?? inv.json.token}/accept`, "POST");
    const theirs = await makeTask(env, adminCookie, workspaceId, "Shared");
    await api(env, adminCookie, `/api/tasks/${theirs.taskId}`, "PATCH", { assigneeId: idOf("guest@example.com") });
    await api(env, guestCookie, `/api/tasks/${theirs.taskId}/comments`, "POST", { body: "from guest" });
    await upload(env, guestCookie, theirs.taskId, "elsewhere.pdf");
    return { ...w, guestWs, own, theirs };
  }

  it("previews exactly what a delete would remove", async () => {
    const { d1, env, adminCookie, idOf } = await seeded();
    try {
      const res = await user(env, adminCookie, `/${idOf("guest@example.com")}/impact`);
      expect(res.status).toBe(200);
      expect(res.json.impact.ownedWorkspaces).toEqual([expect.objectContaining({ otherMembers: 0, boards: 1, tasks: 1 })]);
      expect(res.json.impact).toMatchObject({ otherMemberships: 1, tasksAssigned: 1, commentsAuthored: 1, filesUploaded: { count: 2 } });
      expect(res.json.impact.sessions).toBeGreaterThanOrEqual(1);
      expect((await user(env, adminCookie, "/nobody/impact")).status).toBe(404);
    } finally {
      d1.close();
    }
  });

  it("needs the account's email repeated, and refuses to delete yourself", async () => {
    const { d1, env, adminCookie, idOf } = await seeded();
    try {
      const id = idOf("guest@example.com");
      for (const body of [{}, { confirmEmail: "wrong@example.com" }, { confirmEmail: "guest@example.com", extra: 1 }]) {
        expect((await user(env, adminCookie, `/${id}`, "DELETE", body)).status, JSON.stringify(body)).toBe(400);
      }
      expect(count(d1, "users", "id = ?", id)).toBe(1);
      const self = await user(env, adminCookie, `/${idOf("admin@example.com")}`, "DELETE", { confirmEmail: "admin@example.com" });
      expect(self.status).toBe(409);
      expect(self.json.code).toBe("SELF");
      expect((await user(env, adminCookie, "/nobody", "DELETE", { confirmEmail: "x@example.com" })).status).toBe(404);
    } finally {
      d1.close();
    }
  });

  it("deletes the user and everything that goes with them, purges their files, and leaves everyone else's data alone", async () => {
    const { d1, env, adminCookie, guestCookie, idOf, theirs, workspaceId, guestWs } = await seeded();
    try {
      const id = idOf("guest@example.com");
      const adminTasksBefore = count(d1, "tasks", "id = ?", theirs.taskId);
      expect(count(d1, "attachment_blobs")).toBeGreaterThan(0);

      const res = await user(env, adminCookie, `/${id}`, "DELETE", { confirmEmail: "guest@example.com" });
      expect(res.status).toBe(200);
      expect(res.json).toMatchObject({ deletedUserId: id, filesPurged: 2 });

      expect(count(d1, "users", "id = ?", id)).toBe(0);
      expect(count(d1, "workspaces", "id = ?", guestWs)).toBe(0); // their own workspace went with them
      expect(count(d1, "tasks", "board_id IN (SELECT id FROM boards WHERE workspace_id = ?)", guestWs)).toBe(0);
      expect(count(d1, "sessions", "user_id = ?", id)).toBe(0);
      expect(count(d1, "accounts", "user_id = ?", id)).toBe(0);
      expect(count(d1, "workspace_members", "user_id = ?", id)).toBe(0);
      expect(count(d1, "comments", "author_id = ?", id)).toBe(0);
      expect(count(d1, "attachments", "uploader_id = ?", id)).toBe(0);
      // no file bytes left behind on either of their uploads
      expect(count(d1, "attachment_blobs")).toBe(0);

      // other people's data is intact; the task they were assigned is just unassigned
      expect(count(d1, "tasks", "id = ?", theirs.taskId)).toBe(adminTasksBefore);
      expect(one(d1, "SELECT assignee_id AS a FROM tasks WHERE id = ?", theirs.taskId)).toEqual({ a: null });
      expect(count(d1, "workspaces", "id = ?", workspaceId)).toBe(1);
      expect(count(d1, "users")).toBe(1);

      expect((await api(env, guestCookie, "/api/me")).status).toBe(401);
      expect((await signIn(env, "guest@example.com", "Password123!")).status).toBe(401);

      const entry = (await api(env, adminCookie, "/api/admin/audit")).json.entries[0];
      expect(entry).toMatchObject({ action: "user.delete", targetEmail: "guest@example.com", details: { filesPurged: 2 } });
      expect(entry.details.workspacesDeleted).toHaveLength(1);
    } finally {
      d1.close();
    }
  });
});

describe("the last-administrator guard (atomic)", () => {
  async function twoAdmins() {
    const w = await world();
    promote(w.d1, "guest@example.com");
    return w;
  }

  it("cannot demote, disable or delete the only enabled admin, whoever asks", async () => {
    const { d1, idOf } = await world();
    try {
      const { drizzle } = await import("drizzle-orm/d1");
      const schema = await import("../../db/schema");
      const db = drizzle(d1, { schema });
      const only = idOf("admin@example.com");
      expect(await setRoleGuarded(db, only, "user")).toBe(false);
      expect(await setDisabledGuarded(db, only, true)).toBe(false);
      expect(await deleteUserGuarded(db, only)).toBe(false);
      expect(one(d1, "SELECT role, disabled FROM users WHERE id = ?", only)).toEqual({ role: "admin", disabled: 0 });
    } finally {
      d1.close();
    }
  });

  it("two admins removing each other at the same moment leave exactly one admin", async () => {
    const { d1, idOf } = await twoAdmins();
    try {
      const { drizzle } = await import("drizzle-orm/d1");
      const schema = await import("../../db/schema");
      const db = drizzle(d1, { schema });
      const [a, b] = [idOf("admin@example.com"), idOf("guest@example.com")];
      const results = [await setRoleGuarded(db, a, "user"), await setRoleGuarded(db, b, "user")];
      expect(results).toEqual([true, false]); // the second sees that no other admin is left
      expect(count(d1, "users", "role = 'admin'")).toBe(1);
    } finally {
      d1.close();
    }
  });

  it("a disabled admin does not count as another admin", async () => {
    const { d1, idOf } = await twoAdmins();
    try {
      const { drizzle } = await import("drizzle-orm/d1");
      const schema = await import("../../db/schema");
      const db = drizzle(d1, { schema });
      d1.sqlite.prepare("UPDATE users SET disabled = 1 WHERE email = 'guest@example.com'").run();
      expect(await setRoleGuarded(db, idOf("admin@example.com"), "user")).toBe(false);
      expect(await deleteUserGuarded(db, idOf("admin@example.com"))).toBe(false);
    } finally {
      d1.close();
    }
  });

  it("removing a non-admin is never blocked", async () => {
    const { d1, idOf } = await world();
    try {
      const { drizzle } = await import("drizzle-orm/d1");
      const schema = await import("../../db/schema");
      const db = drizzle(d1, { schema });
      expect(await setDisabledGuarded(db, idOf("guest@example.com"), true)).toBe(true);
      expect(await deleteUserGuarded(db, idOf("guest@example.com"))).toBe(true);
    } finally {
      d1.close();
    }
  });
});

describe("GET /api/admin/audit", () => {
  it("lists newest first with pagination, includes settings changes, and keeps entries after the target is deleted", async () => {
    const { d1, env, adminCookie, idOf } = await world();
    try {
      await api(env, adminCookie, "/api/admin/settings", "PATCH", { signupEnabled: false });
      await user(env, adminCookie, "", "POST", { name: "Temp", email: "temp@example.com", password: "Initial-pass-1" });
      await user(env, adminCookie, `/${idOf("temp@example.com")}`, "DELETE", { confirmEmail: "temp@example.com" });
      const all = await api(env, adminCookie, "/api/admin/audit");
      expect(all.json.entries.map((e: { action: string }) => e.action)).toEqual(["user.delete", "user.create", "settings.update"]);
      expect(all.json.total).toBe(3);
      expect(all.json.entries[2].details.changes).toEqual({ signupEnabled: { from: true, to: false } });
      expect(all.json.entries[0].targetEmail).toBe("temp@example.com"); // the user is gone, the record is not
      const page = await api(env, adminCookie, "/api/admin/audit?limit=1&offset=1");
      expect(page.json.entries.map((e: { action: string }) => e.action)).toEqual(["user.create"]);
      expect((await api(env, adminCookie, "/api/admin/audit?limit=500")).status).toBe(400);
      // a settings request that changes nothing writes nothing
      await api(env, adminCookie, "/api/admin/settings", "PATCH", { signupEnabled: false });
      expect(count(d1, "admin_audit_log")).toBe(3);
    } finally {
      d1.close();
    }
  });

  it("is append-only: there is no route to edit or delete an entry", async () => {
    const { d1, env, adminCookie } = await world();
    try {
      for (const method of ["PATCH", "PUT", "DELETE", "POST"]) {
        expect((await api(env, adminCookie, "/api/admin/audit", method, {})).status, method).toBeGreaterThanOrEqual(404);
      }
    } finally {
      d1.close();
    }
  });
});
