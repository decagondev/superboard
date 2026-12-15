import { z } from "zod";

export const createBoardSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#3b82f6"),
});

export const updateBoardSchema = z
  .object({
    name: z.string().trim().min(1, "Board name is required").max(100),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    isFavorite: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one field is required",
  });

export const createTaskSchema = z.object({
  id: z.string().min(1).optional(), // Optional client-generated NanoID for optimistic UI
  boardId: z.string().min(1),
  listId: z.string().min(1),
  parentTaskId: z.string().min(1).nullable().optional(),
  title: z.string().min(1).max(200),
  position: z.number(),
});

export const moveTaskSchema = z.object({
  targetListId: z.string().min(1),
  prevPosition: z.number().nullable().optional(),
  nextPosition: z.number().nullable().optional(),
});
