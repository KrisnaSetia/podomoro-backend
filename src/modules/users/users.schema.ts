import { z } from "zod";

const pinSchema = z.string().regex(/^\d{4,6}$/, "PIN harus 4-6 digit angka");

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  username: z.string().trim().min(3).max(60),
  role: z.enum(["admin", "kasir"]),
  branchId: z.string().uuid().nullable().optional(),
  pin: pinSchema,
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  role: z.enum(["admin", "kasir"]).optional(),
  branchId: z.string().uuid().nullable().optional(),
  pin: pinSchema.optional(),
});
