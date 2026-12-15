import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { requireSiteAdmin } from "../../middleware/auth";
import { getSettings, settingsMeta, updateSettings } from "../../lib/settings";
import { updateSettingsSchema } from "@shared/validators/settings";
import type { AppEnv } from "../../types";

/**
 * Everything under /api/admin. The guard is applied to the whole group before any route is
 * declared, so a route added here later is admin-only by construction.
 */
export const adminRoutes = new Hono<AppEnv>()
  .use("*", requireSiteAdmin)
  .get("/settings", async (c) => {
    const db = c.get("db");
    return c.json({ settings: await getSettings(db), meta: await settingsMeta(db) });
  })
  .patch("/settings", zValidator("json", updateSettingsSchema), async (c) => {
    const db = c.get("db");
    const settings = await updateSettings(db, c.req.valid("json"), c.get("userId")!);
    return c.json({ settings, meta: await settingsMeta(db) });
  });
