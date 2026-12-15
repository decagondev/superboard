import { z } from "zod";

/** Every app-wide setting, with its default. Add new settings here and nowhere else. */
export const SETTING_DEFAULTS = {
  /** Whether anyone may create an account. When off, only people with a valid workspace invite can. */
  signupEnabled: true,
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export const SETTING_KEYS = Object.keys(SETTING_DEFAULTS) as SettingKey[];

export const appSettingsSchema = z.object({
  signupEnabled: z.boolean(),
});
export type AppSettings = z.infer<typeof appSettingsSchema>;

/** A change request: only known keys, at least one, nothing else (a typo is an error, not a silent no-op). */
export const updateSettingsSchema = z
  .strictObject({ signupEnabled: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one setting to change");
export type UpdateSettings = z.infer<typeof updateSettingsSchema>;

/** What the public sign-in screen may learn: nothing but whether sign-up is open. */
export const publicConfigSchema = z.object({ signupEnabled: z.boolean() });
export type PublicConfig = z.infer<typeof publicConfigSchema>;
