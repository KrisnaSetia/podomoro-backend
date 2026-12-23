export type UserRole = "owner" | "admin" | "kasir";
export type DeviceType = "owner_personal" | "branch_pos";

export interface SupabaseUserContext {
  authUserId: string;
  email?: string;
  aal: string;
}

export interface DeviceAuthContext {
  deviceId: string;
  storeId: string;
  branchId: string;
  deviceType: DeviceType;
  deviceName: string;
}

export interface AppAuthContext {
  userId: string;
  storeId: string;
  role: UserRole;
  branchId: string;
  deviceId: string;
  deviceType: DeviceType;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      supabaseUser?: SupabaseUserContext;
      deviceAuth?: DeviceAuthContext;
      auth?: AppAuthContext;
    }
  }
}
