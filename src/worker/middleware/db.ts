import { createMiddleware } from "hono/factory";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import type { AppEnv } from "../types";

/**
 * Per-request Drizzle D1 middleware.
 * Avoids module-level DB singletons in Cloudflare Workers (see RISK-01).
 */
export const dbMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const db = drizzle(c.env.DB, { schema });
  c.set("db", db);
  await next();
});
