import { Hono } from "hono";
import { sql } from "drizzle-orm";
import type { AppEnv } from "../../types";

export const healthRoutes = new Hono<AppEnv>().get("/", async (c) => {
  const db = c.get("db");
  try {
    await db.run(sql`SELECT 1`);
    return c.json({
      status: "ok" as const,
      db: "connected" as const,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return c.json(
      {
        status: "error" as const,
        db: "disconnected" as const,
        message: err instanceof Error ? err.message : "Unknown D1 error",
      },
      500
    );
  }
});
