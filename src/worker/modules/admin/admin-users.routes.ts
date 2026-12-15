import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import * as schema from "../../db/schema";
import { createAuth } from "../../lib/auth";
import { purgeObjects } from "../../lib/attachments";
import { personalWorkspaceStatements } from "../../lib/personal-workspace";
import {
  attachmentKeysForUser,
  deleteUserGuarded,
  findByEmail,
  getUser,
  listUsers,
  recordAudit,
  setDisabledGuarded,
  setRoleGuarded,
  userImpact,
} from "../../lib/admin-users";
import { createUserSchema, deleteUserSchema, listUsersQuerySchema, resetPasswordSchema, updateUserSchema } from "@shared/validators/admin";
import type { AppEnv } from "../../types";

const SELF = (what: string) => ({ error: `You cannot ${what} your own account. Ask another administrator.`, code: "SELF" as const });
const LAST_ADMIN = { error: "That would leave the app with no enabled administrator.", code: "LAST_ADMIN" as const };
const NOT_FOUND = { error: "User not found" };

/**
 * User management. Mounted inside the admin group, so the `requireSiteAdmin` guard applies before
 * any of these run. Rules that protect the app from its own admin: you cannot delete, demote or
 * disable yourself, nor the last enabled administrator (checked atomically in SQL); deleting needs
 * the account's email repeated; passwords and hashes are never returned or logged.
 */
export const adminUsersRoutes = new Hono<AppEnv>()
  .get("/", zValidator("query", listUsersQuerySchema), async (c) => {
    const q = c.req.valid("query");
    return c.json(await listUsers(c.get("db"), q));
  })
  .post("/", zValidator("json", createUserSchema), async (c) => {
    const db = c.get("db");
    const actor = c.get("user")!;
    const body = c.req.valid("json");
    if (await findByEmail(db, body.email)) {
      return c.json({ error: "A user with that email already exists", code: "EMAIL_TAKEN" as const }, 409);
    }
    // Hash with Better Auth's own hasher, so the new user can sign in with the password at once.
    const hash = await (await createAuth(c.env, db).$context).password.hash(body.password);
    const id = nanoid();
    const now = new Date();
    await db.batch([
      db.insert(schema.users).values({ id, name: body.name, email: body.email, emailVerified: false, role: body.role, disabled: false, createdAt: now, updatedAt: now }),
      db.insert(schema.accounts).values({ id: nanoid(), accountId: id, providerId: "credential", userId: id, password: hash, createdAt: now, updatedAt: now }),
      ...personalWorkspaceStatements(db, { id, name: body.name }, now),
    ]);
    await recordAudit(db, { actor, action: "user.create", target: { id, email: body.email }, details: { role: body.role } });
    return c.json({ user: await getUser(db, id) }, 201);
  })
  .get("/:id", async (c) => {
    const user = await getUser(c.get("db"), c.req.param("id"));
    return user ? c.json({ user }) : c.json(NOT_FOUND, 404);
  })
  .patch("/:id", zValidator("json", updateUserSchema), async (c) => {
    const db = c.get("db");
    const actor = c.get("user")!;
    const id = c.req.param("id");
    const body = c.req.valid("json");
    const before = await getUser(db, id);
    if (!before) return c.json(NOT_FOUND, 404);

    if (body.role !== undefined && body.role !== before.role && id === actor.id) return c.json(SELF("change the role of"), 409);
    if (body.email !== undefined && body.email !== before.email) {
      const taken = await findByEmail(db, body.email);
      if (taken && taken.id !== id) return c.json({ error: "A user with that email already exists", code: "EMAIL_TAKEN" as const }, 409);
    }

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    // The role first: it is the one change that can be refused, and nothing else is written if it is.
    if (body.role !== undefined && body.role !== before.role) {
      if (!(await setRoleGuarded(db, id, body.role))) return c.json(LAST_ADMIN, 409);
      changes.role = { from: before.role, to: body.role };
    }
    const profile: { name?: string; email?: string } = {};
    if (body.name !== undefined && body.name !== before.name) {
      profile.name = body.name;
      changes.name = { from: before.name, to: body.name };
    }
    if (body.email !== undefined && body.email !== before.email) {
      profile.email = body.email;
      changes.email = { from: before.email, to: body.email };
    }
    if (Object.keys(profile).length) await db.update(schema.users).set({ ...profile, updatedAt: new Date() }).where(eq(schema.users.id, id));
    if (Object.keys(changes).length) {
      await recordAudit(db, { actor, action: "user.update", target: { id, email: body.email ?? before.email }, details: { changes } });
    }
    return c.json({ user: await getUser(db, id) });
  })
  .post("/:id/disable", async (c) => {
    const db = c.get("db");
    const actor = c.get("user")!;
    const id = c.req.param("id");
    const target = await getUser(db, id);
    if (!target) return c.json(NOT_FOUND, 404);
    if (id === actor.id) return c.json(SELF("disable"), 409);
    if (!target.disabled) {
      if (!(await setDisabledGuarded(db, id, true))) return c.json(LAST_ADMIN, 409);
      await recordAudit(db, { actor, action: "user.disable", target: { id, email: target.email } });
    }
    return c.json({ user: await getUser(db, id) });
  })
  .post("/:id/enable", async (c) => {
    const db = c.get("db");
    const actor = c.get("user")!;
    const id = c.req.param("id");
    const target = await getUser(db, id);
    if (!target) return c.json(NOT_FOUND, 404);
    if (target.disabled) {
      await setDisabledGuarded(db, id, false);
      await recordAudit(db, { actor, action: "user.enable", target: { id, email: target.email } });
    }
    return c.json({ user: await getUser(db, id) });
  })
  .post("/:id/password", zValidator("json", resetPasswordSchema), async (c) => {
    const db = c.get("db");
    const actor = c.get("user")!;
    const id = c.req.param("id");
    const target = await getUser(db, id);
    if (!target) return c.json(NOT_FOUND, 404);
    const hash = await (await createAuth(c.env, db).$context).password.hash(c.req.valid("json").password);
    const now = new Date();
    const updated = await db
      .update(schema.accounts)
      .set({ password: hash, updatedAt: now })
      .where(and(eq(schema.accounts.userId, id), eq(schema.accounts.providerId, "credential")))
      .returning({ id: schema.accounts.id });
    if (updated.length === 0) {
      await db.insert(schema.accounts).values({ id: nanoid(), accountId: id, providerId: "credential", userId: id, password: hash, createdAt: now, updatedAt: now });
    }
    // A reset signs the person out everywhere: whoever knew the old password loses access.
    await db.delete(schema.sessions).where(eq(schema.sessions.userId, id));
    await recordAudit(db, { actor, action: "user.password_reset", target: { id, email: target.email } });
    return c.json({ ok: true });
  })
  .get("/:id/impact", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const user = await getUser(db, id);
    if (!user) return c.json(NOT_FOUND, 404);
    return c.json({ user, impact: await userImpact(db, id) });
  })
  .delete("/:id", zValidator("json", deleteUserSchema), async (c) => {
    const db = c.get("db");
    const actor = c.get("user")!;
    const id = c.req.param("id");
    const target = await getUser(db, id);
    if (!target) return c.json(NOT_FOUND, 404);
    if (id === actor.id) return c.json(SELF("delete"), 409);
    if (c.req.valid("json").confirmEmail !== target.email) {
      return c.json({ error: "The email you typed does not match this account.", code: "CONFIRM_MISMATCH" as const }, 400);
    }
    // Collect what must be cleaned up before the rows (and the way to find it) are gone.
    const files = await attachmentKeysForUser(db, id);
    const impact = await userImpact(db, id);
    if (!(await deleteUserGuarded(db, id))) return c.json(LAST_ADMIN, 409);
    await purgeObjects(c.env, files);
    await recordAudit(db, {
      actor,
      action: "user.delete",
      target: { id, email: target.email },
      details: { workspacesDeleted: impact.ownedWorkspaces.map((w) => w.name), filesPurged: files.length },
    });
    return c.json({ deletedUserId: id, filesPurged: files.length });
  });
