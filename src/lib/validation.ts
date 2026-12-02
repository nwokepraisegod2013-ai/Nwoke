import { z } from "zod";

export const noteInput = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  content: z.record(z.string(), z.unknown()),
  plainText: z.string().max(500_000).optional(),
  folderId: z.string().nullable().optional(),
});
