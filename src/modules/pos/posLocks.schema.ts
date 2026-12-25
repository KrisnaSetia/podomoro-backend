import { z } from "zod";

export const posLockBranchSchema = z.object({
  branchId: z.string().uuid(),
});

export const releasePosLockSchema = z.object({
  branchId: z.string().uuid().optional(),
});
