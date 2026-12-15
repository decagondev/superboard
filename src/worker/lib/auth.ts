import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { eq } from "drizzle-orm";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { nanoid } from "nanoid";
import * as schema from "../db/schema";
import { SIGNUP_CLOSED_MESSAGE, isSignupAllowed } from "./signup-gate";
import type { Bindings } from "../types";

/**
 * Creates a per-request Better Auth instance bound to the request's D1 Drizzle DB.
 * Avoids module-level DB singletons in Cloudflare Workers (RISK-01).
 */
/** Shown to a disabled user who signs in with the right password. */
export const DISABLED_MESSAGE = "This account has been disabled. Ask an administrator.";

export function createAuth(
  env: Bindings,
  db: DrizzleD1Database<typeof schema>
) {
  const baseURL = env.BETTER_AUTH_URL || "http://localhost:5173";
  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL,
    basePath: "/api/auth",
    emailAndPassword: {
      enabled: true,
    },
    hooks: {
      // The sign-up gate: when the admin has closed sign-ups, only an email with a valid workspace
      // invitation may create an account. It runs before anything is written.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return;
        const body = ctx.body as { email?: unknown } | undefined;
        const email = typeof body?.email === "string" ? body.email : "";
        if (!(await isSignupAllowed(db, email))) {
          throw new APIError("FORBIDDEN", { message: SIGNUP_CLOSED_MESSAGE, code: "SIGNUP_CLOSED" });
        }
      }),
    },
    user: {
      additionalFields: {
        // `input: false` means a sign-up or profile-update request can never set these: only server code
        // and the admin tools can. Without it a caller could sign up with `{ "role": "admin" }`.
        role: { type: "string", defaultValue: "user", input: false },
        disabled: { type: "boolean", defaultValue: false, input: false },
      },
    },
    trustedOrigins: [
      baseURL,
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost",
    ],
    databaseHooks: {
      session: {
        create: {
          // Runs after the password has been verified, so a wrong password still gets the generic error
          // and the disabled state is not revealed to someone who does not know the credentials.
          before: async (session) => {
            const [row] = await db
              .select({ disabled: schema.users.disabled })
              .from(schema.users)
              .where(eq(schema.users.id, session.userId))
              .limit(1);
            if (row?.disabled) throw new APIError("FORBIDDEN", { message: DISABLED_MESSAGE });
          },
        },
      },
      user: {
        create: {
          after: async (user) => {
            const workspaceId = nanoid();
            const now = new Date();
            const label = user.name?.trim()
              ? `${user.name.trim()}'s Workspace`
              : "Personal Workspace";
            await db.batch([
              db.insert(schema.workspaces).values({
                id: workspaceId,
                name: label,
                ownerId: user.id,
                createdAt: now,
              }),
              db.insert(schema.workspaceMembers).values({
                workspaceId,
                userId: user.id,
                role: "admin",
                joinedAt: now,
              }),
            ]);
          },
        },
      },
    },
  });
}
