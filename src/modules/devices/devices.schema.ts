import { z } from "zod";

export const bindOwnerDeviceSchema = z.object({
  branchId: z.string().uuid(),
  deviceType: z.enum(["owner_personal", "branch_pos"]).default("branch_pos"),
  deviceName: z.string().trim().min(1).max(120).optional(),
});

export const activateDeviceSchema = z.object({
  code: z.string().trim().min(4).max(16),
  deviceName: z.string().trim().min(1).max(120).optional(),
});

export const createActivationCodeSchema = z.object({
  branchId: z.string().uuid(),
  deviceLabel: z.string().trim().min(1).max(120).optional(),
});

export const listDevicesQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  deviceType: z.enum(["owner_personal", "branch_pos"]).optional(),
});

export type BindOwnerDeviceInput = z.infer<typeof bindOwnerDeviceSchema>;
export type ActivateDeviceInput = z.infer<typeof activateDeviceSchema>;
export type CreateActivationCodeInput = z.infer<
  typeof createActivationCodeSchema
>;
export type ListDevicesQuery = z.infer<typeof listDevicesQuerySchema>;
