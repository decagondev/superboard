import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { requireSiteAdmin } from "../../middleware/auth";
import { getSettings, settingsMeta, updateSettings } from "../../lib/settings";
import { listAudit, overview, recordAudit } from "../../lib/admin-users";
import { adminUsersRoutes } from "./admin-users.routes";
import { updateSettingsSchema } from "@shared/validators/settings";
import { listAuditQuerySchema } from "@shared/validators/admin";
import type { AppEnv } from "../../types";

/**
 * Everything under /api/admin. The guard is applied to the whole group before any route is
 * declared, so a route added here later is admin-only by construction.
 */
export const adminRoutes = new Hono<AppEnv>()
  .use("*", requireSiteAdmin)
  .get("/overview", async (c) => c.json(await overview(c.get("db"))))
  .get("/settings", async (c) => {
    const db = c.get("db");
    return c.json({ settings: await getSettings(db), meta: await settingsMeta(db) });
  })
  .patch("/settings", zValidator("json", updateSettingsSchema), async (c) => {
    const db = c.get("db");
    const changes = c.req.valid("json");
    const before = await getSettings(db);
    const settings = await updateSettings(db, changes, c.get("userId")!);
    const changed = Object.fromEntries(
      Object.entries(changes)
        .filter(([k, v]) => before[k as keyof typeof before] !== v)
        .map(([k, v]) => [k, { from: before[k as keyof typeof before], to: v }])
    );
    if (Object.keys(changed).length) await recordAudit(db, { actor: c.get("user")!, action: "settings.update", details: { changes: changed } });
    return c.json({ settings, meta: await settingsMeta(db) });
  })
  .route("/users", adminUsersRoutes)
  .get("/audit", zValidator("query", listAuditQuerySchema), async (c) => {
    const { limit, offset } = c.req.valid("query");
    return c.json(await listAudit(c.get("db"), limit, offset));
  });
