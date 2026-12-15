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
  title: z.string().trim().min(1).max(200),
  /** Optional: when omitted the server appends the task to the end of the list. */
  position: z.number().finite().optional(),
});

export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** Calendar date as `YYYY-MM-DD` (what `<input type="date">` produces); must be a real date. */
export const dueDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Due date must be YYYY-MM-DD")
  .refine((v) => {
    const d = new Date(`${v}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Due date is not a real calendar date");

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1, "Task title is required").max(200),
    isCompleted: z.boolean(),
    /** Markdown. Empty / whitespace-only is stored as null. */
    description: z.string().max(10_000).nullable(),
    priority: z.enum(TASK_PRIORITIES),
    dueDate: dueDateSchema.nullable(),
    /** Workspace member user id, or null to unassign. */
    assigneeId: z.string().min(1).nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one field is required",
  });

export const moveTaskSchema = z
  .object({
    targetListId: z.string().min(1),
    prevPosition: z.number().finite().nullable().optional(),
    nextPosition: z.number().finite().nullable().optional(),
  })
  .refine(
    (v) =>
      v.prevPosition == null ||
      v.nextPosition == null ||
      v.prevPosition <= v.nextPosition,
    { message: "prevPosition cannot exceed nextPosition", path: ["prevPosition"] }
  );
