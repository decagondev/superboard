import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { nanoid } from "nanoid";
import * as schema from "../db/schema";
import type { Bindings } from "../types";

/**
 * Creates a per-request Better Auth instance bound to the request's D1 Drizzle DB.
 * Avoids module-level DB singletons in Cloudflare Workers (RISK-01).
 */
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
    trustedOrigins: [
      baseURL,
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost",
    ],
    databaseHooks: {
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
