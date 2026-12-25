import { z } from "zod";

export const accountLoginSchema = z.object({
  username: z.string().trim().min(1, "Username wajib diisi"),
  pin: z.string().regex(/^\d{4,6}$/, "PIN harus 4-6 digit angka"),
});

export const verifyPinSchema = z.object({
  pin: z.string().regex(/^\d{4,6}$/, "PIN harus 4-6 digit angka"),
  branchId: z.string().uuid().optional(),
});

export type AccountLoginInput = z.infer<typeof accountLoginSchema>;
export type VerifyPinInput = z.infer<typeof verifyPinSchema>;
