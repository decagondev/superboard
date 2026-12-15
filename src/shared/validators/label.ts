import { z } from "zod";

const labelName = z.string().trim().min(1, "Label name is required").max(30);
const labelColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color must be a #rrggbb hex value");

export const createLabelSchema = z.object({
  boardId: z.string().min(1),
  name: labelName,
  color: labelColor.default("#3b82f6"),
});

export const updateLabelSchema = z
  .object({ name: labelName, color: labelColor })
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one field is required",
  });

export const setTaskLabelsSchema = z.object({
  labelIds: z.array(z.string().min(1)).max(50),
});
