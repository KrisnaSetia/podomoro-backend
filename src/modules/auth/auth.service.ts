import bcrypt from "bcryptjs";
import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "../../config/db";
import {
  boundDevices,
  branches,
  posBranchLocks,
  stores,
  users,
} from "../../db/schema";
import type {
  AppAuthContext,
  DeviceAuthContext,
  UserRole,
} from "../../types/express";
import { AppError } from "../../utils/appError";
import { signAppToken } from "../../utils/token";
import type { AccountLoginInput, VerifyPinInput } from "./auth.schema";

export const OWNER_PERSONAL_DEVICE_LIMIT = 2;

export async function getOwnerContext(authUserId: string) {
  const [owner] = await db
    .select()
    .from(users)
    .where(and(eq(users.authUserId, authUserId), eq(users.role, "owner")))
    .limit(1);

  if (!owner) {
    throw new AppError(
      404,
      "NOT_FOUND",
      "Toko untuk akun Owner ini belum terdaftar.",
    );
  }

  const [[store], storeBranches, [quota]] = await Promise.all([
    db.select().from(stores).where(eq(stores.id, owner.storeId)).limit(1),
    db.select().from(branches).where(eq(branches.storeId, owner.storeId)),
    db
      .select({ total: count() })
      .from(boundDevices)
      .where(
        and(
          eq(boundDevices.storeId, owner.storeId),
          eq(boundDevices.deviceType, "owner_personal"),
          isNull(boundDevices.revokedAt),
        ),
      ),
  ]);

  const { pinHash: _p, ...safeOwner } = owner;

  return {
    store,
    branches: storeBranches,
    owner: safeOwner,
    ownerPersonalDevicesActive: Number(quota?.total ?? 0),
    ownerPersonalDevicesLimit: OWNER_PERSONAL_DEVICE_LIMIT,
  };
}

export async function accountLogin(
  deviceAuth: DeviceAuthContext,
  input: AccountLoginInput,
) {
  const [user] = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.storeId, deviceAuth.storeId),
        eq(users.username, input.username),
      ),
    )
    .limit(1);

  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "Username atau PIN salah.");
  }
  if (!user.isActive) {
    throw new AppError(401, "ACCOUNT_DISABLED", "Akun sedang dinonaktifkan.");
  }

  const pinValid = await bcrypt.compare(input.pin, user.pinHash);
  if (!pinValid) {
    throw new AppError(401, "UNAUTHORIZED", "Username atau PIN salah.");
  }

  if (deviceAuth.deviceType === "owner_personal" && user.role !== "owner") {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Perangkat Pribadi Owner hanya dapat digunakan oleh akun Owner.",
    );
  }

  if (
    deviceAuth.deviceType === "branch_pos" &&
    user.role === "kasir" &&
    user.branchId !== deviceAuth.branchId
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Akun kasir tidak memiliki akses pada cabang perangkat ini.",
    );
  }

  const [updatedDevice] = await db
    .update(boundDevices)
    .set({ activeUserId: user.id, lastActiveAt: new Date() })
    .where(
      and(
        eq(boundDevices.id, deviceAuth.deviceId),
        eq(boundDevices.storeId, deviceAuth.storeId),
      ),
    )
    .returning();

  const appToken = signAppToken({
    sub: user.id,
    storeId: user.storeId,
    role: user.role as UserRole,
    branchId: deviceAuth.branchId,
    deviceId: deviceAuth.deviceId,
  });

  const { pinHash: _p, ...safeUser } = user;
  const { deviceTokenHash: _d, ...safeDevice } = updatedDevice;

  return { appToken, user: safeUser, device: safeDevice };
}

export async function verifyPin(auth: AppAuthContext, input: VerifyPinInput) {
  const activeUsers = await db
    .select()
    .from(users)
    .where(and(eq(users.storeId, auth.storeId), eq(users.isActive, true)));

  const targetBranchId = input.branchId ?? auth.branchId;

  for (const candidate of activeUsers) {
    if (candidate.role === "kasir" && candidate.branchId !== targetBranchId) {
      continue;
    }
    if (await bcrypt.compare(input.pin, candidate.pinHash)) {
      return {
        verified: true as const,
        actor: {
          id: candidate.id,
          fullName: candidate.fullName,
          role: candidate.role as UserRole,
        },
      };
    }
  }

  throw new AppError(401, "UNAUTHORIZED", "PIN tidak cocok.");
}

export async function logout(auth: AppAuthContext) {
  await db.transaction(async (tx) => {
    await tx
      .delete(posBranchLocks)
      .where(
        and(
          eq(posBranchLocks.storeId, auth.storeId),
          eq(posBranchLocks.userId, auth.userId),
          eq(posBranchLocks.deviceId, auth.deviceId),
        ),
      );

    await tx
      .update(boundDevices)
      .set({ activeUserId: null })
      .where(
        and(
          eq(boundDevices.id, auth.deviceId),
          eq(boundDevices.storeId, auth.storeId),
        ),
      );
  });

  return { loggedOut: true as const };
}
