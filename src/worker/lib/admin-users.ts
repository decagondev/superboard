import { and, asc, desc, eq, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { nanoid } from "nanoid";
import * as schema from "../db/schema";
import type { StoredFile } from "./attachments";

type Db = DrizzleD1Database<typeof schema>;
const { users } = schema;

// Drizzle renders a column inside a raw `sql` template unqualified (`"id"`) in a single-table select, which is
// ambiguous inside a correlated subquery over joined tables. These spell the outer column out.
const outerUserId = sql.raw('"users"."id"');
const outerWorkspaceId = sql.raw('"workspaces"."id"');

/** The columns the admin dashboard may see. Never `select()` the users table whole through an admin route. */
export const publicUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  disabled: users.disabled,
  emailVerified: users.emailVerified,
  createdAt: users.createdAt,
  workspaceCount: sql<number>`(SELECT COUNT(*) FROM workspace_members wm WHERE wm.user_id = ${outerUserId})`,
};

/** Escapes LIKE wildcards so a search for "50%" or "a_b" is literal. */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export type ListUsersFilter = { q?: string; role?: "user" | "admin"; status?: "active" | "disabled"; limit: number; offset: number };

export async function listUsers(db: Db, f: ListUsersFilter) {
  const conds: SQL[] = [];
  if (f.q) {
    const like = `%${escapeLike(f.q.toLowerCase())}%`;
    conds.push(or(sql`lower(${users.name}) LIKE ${like} ESCAPE '\\'`, sql`lower(${users.email}) LIKE ${like} ESCAPE '\\'`)!);
  }
  if (f.role) conds.push(eq(users.role, f.role));
  if (f.status) conds.push(eq(users.disabled, f.status === "disabled"));
  const where = conds.length ? and(...conds) : undefined;
  const rows = await db
    .select(publicUserColumns)
    .from(users)
    .where(where)
    // one-second timestamps tie often, so fall back to insertion order
    .orderBy(asc(users.createdAt), sql`${users}.rowid`)
    .limit(f.limit)
    .offset(f.offset);
  const [{ total }] = await db.select({ total: sql<number>`COUNT(*)` }).from(users).where(where);
  return { users: rows, total };
}

export async function getUser(db: Db, id: string) {
  const [row] = await db.select(publicUserColumns).from(users).where(eq(users.id, id)).limit(1);
  return row ?? null;
}

export async function findByEmail(db: Db, email: string) {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1);
  return row ?? null;
}

/**
 * "Another enabled admin exists." Used as part of the SQL of every change that could remove an
 * admin's powers, so the check and the change are one atomic statement: two admins demoting each
 * other at the same moment cannot leave the app with none.
 */
const anotherActiveAdmin = (id: string) =>
  sql`(SELECT COUNT(*) FROM users other WHERE other.role = 'admin' AND other.disabled = 0 AND other.id != ${id}) >= 1`;

/** Condition that is true unless the target is an admin whose removal would leave no admin. */
const safeToRemoveAdmin = (id: string) => or(ne(users.role, "admin"), anotherActiveAdmin(id))!;

/** Returns false (changing nothing) if this would remove the last enabled admin. */
export async function setRoleGuarded(db: Db, id: string, role: "user" | "admin"): Promise<boolean> {
  const where = role === "admin" ? eq(users.id, id) : and(eq(users.id, id), safeToRemoveAdmin(id));
  const done = await db.update(users).set({ role, updatedAt: new Date() }).where(where).returning({ id: users.id });
  return done.length > 0;
}

/** Disabling also revokes every session. Returns false if it would remove the last enabled admin. */
export async function setDisabledGuarded(db: Db, id: string, disabled: boolean): Promise<boolean> {
  const where = disabled ? and(eq(users.id, id), safeToRemoveAdmin(id)) : eq(users.id, id);
  const done = await db.update(users).set({ disabled, updatedAt: new Date() }).where(where).returning({ id: users.id });
  if (done.length > 0 && disabled) await db.delete(schema.sessions).where(eq(schema.sessions.userId, id));
  return done.length > 0;
}

export async function deleteUserGuarded(db: Db, id: string): Promise<boolean> {
  const done = await db.delete(users).where(and(eq(users.id, id), safeToRemoveAdmin(id))).returning({ id: users.id });
  return done.length > 0;
}

/** Everything that is deleted with a user, so the admin sees the cost before confirming. */
export async function userImpact(db: Db, id: string) {
  const owned = await db
    .select({
      id: schema.workspaces.id,
      name: schema.workspaces.name,
      otherMembers: sql<number>`(SELECT COUNT(*) FROM workspace_members wm WHERE wm.workspace_id = ${outerWorkspaceId} AND wm.user_id != ${id})`,
      boards: sql<number>`(SELECT COUNT(*) FROM boards b WHERE b.workspace_id = ${outerWorkspaceId})`,
      tasks: sql<number>`(SELECT COUNT(*) FROM tasks t JOIN boards b ON b.id = t.board_id WHERE b.workspace_id = ${outerWorkspaceId})`,
    })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, id))
    .orderBy(asc(schema.workspaces.createdAt), sql`${schema.workspaces}.rowid`);

  const ownedIds = owned.map((w) => w.id);
  const notOwned = ownedIds.length ? sql`AND wm.workspace_id NOT IN (${sql.join(ownedIds.map((w) => sql`${w}`), sql`, `)})` : sql``;
  const [{ memberOf }] = await db.select({ memberOf: sql<number>`COUNT(*)` }).from(sql`workspace_members wm`).where(sql`wm.user_id = ${id} ${notOwned}`);

  const [{ assigned }] = await db.select({ assigned: sql<number>`COUNT(*)` }).from(schema.tasks).where(eq(schema.tasks.assigneeId, id));
  const [{ comments }] = await db.select({ comments: sql<number>`COUNT(*)` }).from(schema.comments).where(eq(schema.comments.authorId, id));
  const [files] = await db
    .select({ count: sql<number>`COUNT(*)`, bytes: sql<number>`COALESCE(SUM(${schema.attachments.size}), 0)` })
    .from(schema.attachments)
    .where(eq(schema.attachments.uploaderId, id));
  const [{ sessions }] = await db.select({ sessions: sql<number>`COUNT(*)` }).from(schema.sessions).where(eq(schema.sessions.userId, id));
  return {
    ownedWorkspaces: owned,
    /** Workspaces they belong to but do not own: they just leave these. */
    otherMemberships: memberOf,
    /** Tasks assigned to them elsewhere become unassigned. */
    tasksAssigned: assigned,
    commentsAuthored: comments,
    filesUploaded: { count: files.count, bytes: files.bytes },
    sessions,
  };
}

/** Storage keys of every file that disappears with this user: their own uploads, and everything in workspaces they own. */
export async function attachmentKeysForUser(db: Db, id: string): Promise<StoredFile[]> {
  const inOwned = db
    .select({ id: schema.tasks.id })
    .from(schema.tasks)
    .innerJoin(schema.boards, eq(schema.boards.id, schema.tasks.boardId))
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.boards.workspaceId))
    .where(eq(schema.workspaces.ownerId, id));
  return db
    .select({ key: schema.attachments.r2Key, storage: schema.attachments.storage })
    .from(schema.attachments)
    .where(or(eq(schema.attachments.uploaderId, id), inArray(schema.attachments.taskId, inOwned))!);
}

export async function recordAudit(
  db: Db,
  entry: { actor: { id: string; email: string }; action: string; target?: { id: string; email: string } | null; details?: Record<string, unknown> }
) {
  await db.insert(schema.adminAuditLog).values({
    id: nanoid(),
    createdAt: new Date(),
    actorId: entry.actor.id,
    actorEmail: entry.actor.email,
    action: entry.action,
    targetId: entry.target?.id ?? null,
    targetEmail: entry.target?.email ?? null,
    details: entry.details ? JSON.stringify(entry.details) : null,
  });
}

export async function listAudit(db: Db, limit: number, offset: number) {
  const rows = await db
    .select()
    .from(schema.adminAuditLog)
    .orderBy(desc(schema.adminAuditLog.createdAt), sql`${schema.adminAuditLog}.rowid DESC`)
    .limit(limit)
    .offset(offset);
  const [{ total }] = await db.select({ total: sql<number>`COUNT(*)` }).from(schema.adminAuditLog);
  return { entries: rows.map((r) => ({ ...r, details: r.details ? (JSON.parse(r.details) as Record<string, unknown>) : null })), total };
}

/** Headline numbers for the admin dashboard. */
export async function overview(db: Db) {
  const [row] = await db
    .select({
      users: sql<number>`(SELECT COUNT(*) FROM users)`,
      admins: sql<number>`(SELECT COUNT(*) FROM users WHERE role = 'admin')`,
      disabled: sql<number>`(SELECT COUNT(*) FROM users WHERE disabled = 1)`,
      workspaces: sql<number>`(SELECT COUNT(*) FROM workspaces)`,
      boards: sql<number>`(SELECT COUNT(*) FROM boards)`,
      tasks: sql<number>`(SELECT COUNT(*) FROM tasks)`,
      attachments: sql<number>`(SELECT COUNT(*) FROM attachments)`,
      attachmentBytes: sql<number>`(SELECT COALESCE(SUM(size), 0) FROM attachments)`,
    })
    .from(sql`(SELECT 1)`);
  return row;
}
