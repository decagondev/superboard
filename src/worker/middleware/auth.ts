import { createMiddleware } from "hono/factory";
import { createAuth } from "../lib/auth";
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
    if (session?.user) {
      c.set("userId", session.user.id);
      c.set("user", {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        image: session.user.image ?? null,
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
