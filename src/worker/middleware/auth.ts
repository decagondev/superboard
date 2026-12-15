import { createMiddleware } from "hono/factory";
import { eq } from "drizzle-orm";
import { createAuth } from "../lib/auth";
import { sessions } from "../db/schema";
import type { AppEnv } from "../types";

/**
 * Resolves the Better Auth session from request cookies/headers per request.
 * Short-circuits when no Cookie header is present to keep public endpoints fast.
 */
export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const hasCookie = Boolean(c.req.header("cookie"));
  if (!hasCookie || c.req.path.startsWith("/api/auth/")) {
    c.set("userId", null);
    c.set("user", null);
    await next();
    return;
  }

  try {
    const auth = createAuth(c.env, c.get("db"));
    const session = await auth.api.getSession({
      headers: c.req.raw.headers,
    });
    const u = session?.user as (NonNullable<typeof session>["user"] & { role?: string; disabled?: boolean }) | undefined;
    if (u?.disabled) {
      // A disabled user's existing sessions stop working at once, and are removed so they cannot come back
      // if the account is re-enabled by mistake.
      await c.get("db").delete(sessions).where(eq(sessions.userId, u.id));
      c.set("userId", null);
      c.set("user", null);
    } else if (u) {
      c.set("userId", u.id);
      c.set("user", {
        id: u.id,
        name: u.name,
        email: u.email,
        image: u.image ?? null,
        role: u.role === "admin" ? "admin" : "user",
      });
    } else {
      c.set("userId", null);
      c.set("user", null);
    }
  } catch {
    c.set("userId", null);
    c.set("user", null);
  }

  await next();
});

/**
 * Rejects unauthenticated requests with 401 Unauthorized.
 */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const userId = c.get("userId");
  if (!userId) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  await next();
});

/**
 * Admin-only routes: 401 when signed out, 403 for a signed-in user who is not a platform admin.
 * Always mount it on a whole route group (`/api/admin/*`), so a new route cannot be left unguarded.
 */
export const requireSiteAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  if (user.role !== "admin") return c.json({ error: "Administrator access required" }, 403);
  await next();
});
