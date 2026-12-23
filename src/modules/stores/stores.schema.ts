import { z } from "zod";

export const registerStoreSchema = z.object({
  username: z.string().trim().min(3, "Username minimal 3 karakter").max(60),
  pin: z.string().regex(/^\d{4,6}$/, "PIN harus 4-6 digit angka"),
  ownerName: z.string().trim().min(2).max(120),
  ownerEmail: z.string().trim().email(),
  ownerPhone: z.string().trim().max(30).optional(),
  storeName: z.string().trim().min(2).max(120),
  logoUrl: z.string().url().optional(),
  deviceType: z
    .enum(["owner_personal", "branch_pos"])
    .default("owner_personal"),
  deviceName: z.string().trim().min(1).max(120).optional(),
  branches: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(120),
        code: z.string().trim().min(1).max(16).optional(),
        address: z.string().trim().min(2),
        phone: z.string().trim().max(30).optional(),
      }),
    )
    .min(1, "Minimal 1 cabang wajib diisi"),
});

export const updateStoreSchema = z.object({
  storeName: z.string().trim().min(2).max(120).optional(),
  logoUrl: z.string().url().nullable().optional(),
  ownerName: z.string().trim().min(2).max(120).optional(),
  ownerEmail: z.string().trim().email().optional(),
  ownerPhone: z.string().trim().max(30).nullable().optional(),
});

export const createBranchSchema = z.object({
  code: z.string().trim().min(1).max(16).optional(),
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().max(80).optional(),
  address: z.string().trim().min(2),
  phone: z.string().trim().max(30).optional(),
  isMainBranch: z.boolean().optional(),
});

export const updateBranchSchema = createBranchSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const updateBranchSettingsSchema = z.object({
  receiptPaperSize: z.enum(["58mm", "80mm"]).optional(),
  receiptHeaderNote: z.string().trim().max(300).nullable().optional(),
  receiptFooterNote: z.string().trim().max(300).optional(),
});

export type RegisterStoreInput = z.infer<typeof registerStoreSchema>;
