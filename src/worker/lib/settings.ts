import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import {
  SETTING_DEFAULTS,
  SETTING_KEYS,
  appSettingsSchema,
  type AppSettings,
  type SettingKey,
  type UpdateSettings,
} from "@shared/validators/settings";

type Db = DrizzleD1Database<typeof schema>;

/**
 * All settings, always complete and valid: a missing row, malformed JSON or a value of the wrong type
 * falls back to that setting's default, so a bad row can never break sign-in or the dashboard.
 */
export async function getSettings(db: Db): Promise<AppSettings> {
  const rows = await db.select().from(schema.appSettings);
  const merged: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const row of rows) {
    if (!(SETTING_KEYS as string[]).includes(row.key)) continue;
    try {
      const candidate = { ...merged, [row.key]: JSON.parse(row.value) };
      if (appSettingsSchema.safeParse(candidate).success) merged[row.key] = candidate[row.key];
    } catch {
      /* corrupt JSON: keep the default */
    }
  }
  return merged as AppSettings;
}

export async function getSetting<K extends SettingKey>(db: Db, key: K): Promise<AppSettings[K]> {
  return (await getSettings(db))[key];
}

/** Saves the given settings (already validated by the route) and returns the full set. */
export async function updateSettings(db: Db, changes: UpdateSettings, adminId: string): Promise<AppSettings> {
  const now = new Date();
  for (const key of SETTING_KEYS) {
    if (changes[key] === undefined) continue;
    await db
      .insert(schema.appSettings)
      .values({ key, value: JSON.stringify(changes[key]), updatedAt: now, updatedBy: adminId })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: { value: JSON.stringify(changes[key]), updatedAt: now, updatedBy: adminId },
      });
  }
  return getSettings(db);
}

/** When and by whom each setting was last changed, for the dashboard. */
export async function settingsMeta(db: Db) {
  const rows = await db
    .select({ key: schema.appSettings.key, updatedAt: schema.appSettings.updatedAt, updatedBy: schema.appSettings.updatedBy, updatedByName: schema.users.name })
    .from(schema.appSettings)
    .leftJoin(schema.users, eq(schema.users.id, schema.appSettings.updatedBy));
  return Object.fromEntries(rows.map((r) => [r.key, { updatedAt: r.updatedAt, updatedBy: r.updatedBy, updatedByName: r.updatedByName }]));
}
