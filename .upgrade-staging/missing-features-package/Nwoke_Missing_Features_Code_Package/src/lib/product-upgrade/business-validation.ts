import { z } from "zod";

const optionalDate = z.string().datetime().nullable().optional();
const money = z.string().regex(/^(0|[1-9]\d{0,15})(\.\d{1,2})?$/, "Use a non-negative amount with at most two decimal places.");

export const projectCreateSchema = z.object({
  workspaceId: z.string().cuid(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  objective: z.string().trim().max(10000).nullable().optional(),
  startDate: optionalDate,
  endDate: optionalDate,
  budget: money.nullable().optional(),
  ownerUserId: z.string().cuid().nullable().optional(),
}).strict().superRefine((value, ctx) => {
  if (value.startDate && value.endDate && new Date(value.endDate) < new Date(value.startDate)) {
    ctx.addIssue({ code: "custom", path: ["endDate"], message: "End date must be on or after start date." });
  }
});

export const taskCreateSchema = z.object({
  projectId: z.string().cuid(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(10000).nullable().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  assigneeId: z.string().cuid().nullable().optional(),
  dueDate: optionalDate,
}).strict();

export const taskUpdateSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(10000).nullable().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  assigneeId: z.string().cuid().nullable().optional(),
  dueDate: optionalDate,
  status: z.enum(["TODO", "IN_PROGRESS", "DONE", "BLOCKED"]).optional(),
}).strict();

export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;
export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
