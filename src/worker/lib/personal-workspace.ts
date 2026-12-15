import { nanoid } from "nanoid";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "../db/schema";

type Db = DrizzleD1Database<typeof schema>;

/**
 * The two inserts that give a new account its personal workspace with themselves as workspace admin.
 * Shared by sign-up (the Better Auth hook) and by the admin's Create user, so both behave the same.
 */
export function personalWorkspaceStatements(db: Db, user: { id: string; name?: string | null }, now = new Date()) {
  const workspaceId = nanoid();
  const label = user.name?.trim() ? `${user.name.trim()}'s Workspace` : "Personal Workspace";
  return [
    db.insert(schema.workspaces).values({ id: workspaceId, name: label, ownerId: user.id, createdAt: now }),
    db.insert(schema.workspaceMembers).values({ workspaceId, userId: user.id, role: "admin", joinedAt: now }),
  ] as const;
}
