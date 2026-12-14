import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types";

/**
 * Placeholder auth middleware for Wave 0 S01.
 * Replace in S04 with Better Auth session resolution (`auth.api.getSession`).
 */
export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  c.set("userId", null);
  await next();
});
