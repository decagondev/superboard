import { z } from "zod";

const email = z.string().trim().toLowerCase().email("Valid email is required").max(254);
const name = z.string().trim().min(1, "Name is required").max(80);
const password = z.string().min(8, "Password must be at least 8 characters").max(128);
const role = z.enum(["user", "admin"]);

export const createUserSchema = z.strictObject({ name, email, role: role.default("user"), password });
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .strictObject({ name, email, role })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field to change");
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const resetPasswordSchema = z.strictObject({ password });

/** Deleting a user is destructive, so the request must repeat the account's email. */
export const deleteUserSchema = z.strictObject({ confirmEmail: email });

export const listUsersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  role: role.optional(),
  status: z.enum(["active", "disabled"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const listAuditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
