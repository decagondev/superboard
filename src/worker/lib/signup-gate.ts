import { and, gt, isNull, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import { getSetting } from "./settings";

type Db = DrizzleD1Database<typeof schema>;

export const SIGNUP_CLOSED_MESSAGE =
  "Sign-ups are closed. If you were invited to a workspace, sign up with the email address the invitation was sent to; otherwise ask the owner for access.";

/** An invitation for this email that has neither been accepted nor expired. */
export async function hasValidInvite(db: Db, email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const rows = await db
    .select({ id: schema.workspaceInvites.id })
    .from(schema.workspaceInvites)
    .where(
      and(
        sql`lower(${schema.workspaceInvites.email}) = ${normalized}`,
        isNull(schema.workspaceInvites.acceptedAt),
        gt(schema.workspaceInvites.expiresAt, new Date())
      )
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * May this email create an account right now? Yes when sign-ups are open, or when they are closed
 * but the email holds a valid workspace invitation. Accounts an admin creates (S38) do not go
 * through sign-up, so this gate never applies to them.
 */
export async function isSignupAllowed(db: Db, email: string): Promise<boolean> {
  if (await getSetting(db, "signupEnabled")) return true;
  return hasValidInvite(db, email);
}
