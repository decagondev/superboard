import { Hono } from "hono";
import { getSettings } from "../../lib/settings";
import type { AppEnv } from "../../types";

/**
 * Public, unauthenticated: what the sign-in screen needs to know before anyone is signed in.
 * Deliberately tiny, so nothing private can leak through it, and never cached so a change by the
 * admin is seen at once.
 */
export const configRoutes = new Hono<AppEnv>().get("/", async (c) => {
  const { signupEnabled } = await getSettings(c.get("db"));
  c.header("Cache-Control", "no-store");
  return c.json({ signupEnabled });
});
