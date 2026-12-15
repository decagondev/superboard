import { z } from "zod";

export const createListSchema = z.object({
  boardId: z.string().min(1),
  title: z.string().trim().min(1, "List title is required").max(100),
  /** Optional: when omitted the server appends the list to the end of the board. */
  position: z.number().finite().optional(),
});

export const updateListSchema = z
  .object({
    title: z.string().trim().min(1, "List title is required").max(100),
    position: z.number().finite(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one field is required",
  });
