import { z } from "zod";

export const createDiscountPresetSchema = z
  .object({
    label: z.string().trim().min(1).max(100),
    type: z.enum(["amount", "percent"]),
    value: z.coerce.number().positive(),
    isActive: z.boolean().optional().default(true),
  })
  .refine((data) => (data.type === "percent" ? data.value <= 100 : true), {
    message: "Nilai diskon persen tidak boleh lebih dari 100%.",
    path: ["value"],
  });

export const updateDiscountPresetSchema = z.object({
  label: z.string().trim().min(1).max(100).optional(),
  type: z.enum(["amount", "percent"]).optional(),
  value: z.coerce.number().positive().optional(),
  isActive: z.boolean().optional(),
});

export const maxCustomAmountSchema = z.object({
  amount: z.coerce.number().min(0),
});

export const reviewFlagsQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  resolved: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});
