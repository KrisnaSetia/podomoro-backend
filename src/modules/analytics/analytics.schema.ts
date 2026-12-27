import { z } from "zod";

export const analyticsSummaryQuerySchema = z.object({
  metric: z.enum(["qty", "omzet"]).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  branchId: z.string().uuid().optional(),
});
