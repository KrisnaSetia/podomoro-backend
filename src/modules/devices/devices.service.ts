import { and, count, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "../../config/db";
import {
  boundDevices,
  branches,
  deviceActivationCodes,
  posBranchLocks,
  stores,
  users,
} from "../../db/schema";
import type { AppAuthContext, DeviceAuthContext } from "../../types/express";
import { AppError } from "../../utils/appError";
import {
  generateActivationCode,
  generateDeviceToken,
  hashDeviceToken,
} from "../../utils/token";
import { OWNER_PERSONAL_DEVICE_LIMIT } from "../auth/auth.service";
import type {
  ActivateDeviceInput,
  BindOwnerDeviceInput,
  CreateActivationCodeInput,
  ListDevicesQuery,
} from "./devices.schema";

const ACTIVATION_CODE_TTL_MS = 10 * 60 * 1000;

export async function bindOwnerDevice(
  authUserId: string,
  input: BindOwnerDeviceInput,
) {
  return db.transaction(async (tx) => {
    const [owner] = await tx
      .select()
      .from(users)
      .where(and(eq(users.authUserId, authUserId), eq(users.role, "owner")))
      .limit(1);

    if (!owner) {
      throw new AppError(404, "NOT_FOUND", "Akun Owner tidak ditemukan.");
    }

    const [branch] = await tx
      .select()
      .from(branches)
      .where(
        and(
          eq(branches.id, input.branchId),
          eq(branches.storeId, owner.storeId),
        ),
      )
      .limit(1);

    if (!branch) {
      throw new AppError(404, "NOT_FOUND", "Cabang tidak ditemukan.");
    }

    if (input.deviceType === "owner_personal") {
      // Lock baris store agar pengecekan kuota owner_personal atomik terhadap request paralel
      await tx
        .select({ id: stores.id })
        .from(stores)
        .where(eq(stores.id, owner.storeId))
        .for("update");

      const [quota] = await tx
        .select({ total: count() })
        .from(boundDevices)
        .where(
          and(
            eq(boundDevices.storeId, owner.storeId),
            eq(boundDevices.deviceType, "owner_personal"),
            isNull(boundDevices.revokedAt),
          ),
        );

      if (Number(quota?.total ?? 0) >= OWNER_PERSONAL_DEVICE_LIMIT) {
        throw new AppError(
          409,
          "OWNER_DEVICE_LIMIT_REACHED",
          `Kuota Perangkat Pribadi Owner sudah penuh (maksimal ${OWNER_PERSONAL_DEVICE_LIMIT} perangkat aktif).`,
        );
      }
    }

    const rawDeviceToken = generateDeviceToken();
    const [device] = await tx
      .insert(boundDevices)
      .values({
        storeId: owner.storeId,
        branchId: branch.id,
        deviceType: input.deviceType,
        deviceTokenHash: hashDeviceToken(rawDeviceToken),
        name:
          input.deviceName ??
          (input.deviceType === "owner_personal"
            ? "Perangkat Pribadi Owner"
            : `POS ${branch.name}`),
        boundByLabel: owner.fullName,
      })
      .returning();

    const { deviceTokenHash: _d, ...safeDevice } = device;
    return { device: safeDevice, deviceToken: rawDeviceToken };
  });
}

export async function activateDevice(input: ActivateDeviceInput) {
  const normalizedCode = input.code.toUpperCase();

  return db.transaction(async (tx) => {
    const [activation] = await tx
      .select()
      .from(deviceActivationCodes)
      .where(eq(deviceActivationCodes.code, normalizedCode))
      .for("update")
      .limit(1);

    if (!activation) {
      throw new AppError(404, "NOT_FOUND", "Kode aktivasi tidak ditemukan.");
    }

    const now = new Date();
    if (activation.usedAt !== null || activation.expiresAt < now) {
      throw new AppError(
        409,
        "CONFLICT",
        "Kode aktivasi sudah terpakai atau kedaluwarsa.",
      );
    }

    const [[store], [branch]] = await Promise.all([
      tx
        .select()
        .from(stores)
        .where(eq(stores.id, activation.storeId))
        .limit(1),
      tx
        .select()
        .from(branches)
        .where(
          and(
            eq(branches.id, activation.branchId),
            eq(branches.storeId, activation.storeId),
          ),
        )
        .limit(1),
    ]);

    const rawDeviceToken = generateDeviceToken();
    const [device] = await tx
      .insert(boundDevices)
      .values({
        storeId: activation.storeId,
        branchId: activation.branchId,
        deviceType: "branch_pos",
        deviceTokenHash: hashDeviceToken(rawDeviceToken),
        name:
          input.deviceName ?? activation.deviceLabel ?? `POS ${branch.name}`,
        boundByLabel: `Kode Aktivasi (${activation.code})`,
      })
      .returning();

    await tx
      .update(deviceActivationCodes)
      .set({ usedAt: now, usedByDeviceId: device.id })
      .where(eq(deviceActivationCodes.id, activation.id));

    const { deviceTokenHash: _d, ...safeDevice } = device;
    return { device: safeDevice, deviceToken: rawDeviceToken, store, branch };
  });
}

export async function getMyDeviceAccounts(deviceAuth: DeviceAuthContext) {
  const [[store], [branch], [device]] = await Promise.all([
    db
      .select({
        id: stores.id,
        name: stores.name,
        logoUrl: stores.logoUrl,
        maxCustomAmount: stores.maxCustomAmount,
      })
      .from(stores)
      .where(eq(stores.id, deviceAuth.storeId))
      .limit(1),
    db
      .select({
        id: branches.id,
        code: branches.code,
        name: branches.name,
      })
      .from(branches)
      .where(
        and(
          eq(branches.id, deviceAuth.branchId),
          eq(branches.storeId, deviceAuth.storeId),
        ),
      )
      .limit(1),
    db
      .select({
        id: boundDevices.id,
        name: boundDevices.name,
        deviceType: boundDevices.deviceType,
        branchId: boundDevices.branchId,
      })
      .from(boundDevices)
      .where(
        and(
          eq(boundDevices.id, deviceAuth.deviceId),
          eq(boundDevices.storeId, deviceAuth.storeId),
        ),
      )
      .limit(1),
  ]);

  const roleFilter =
    deviceAuth.deviceType === "owner_personal"
      ? eq(users.role, "owner")
      : or(
          inArray(users.role, ["owner", "admin"]),
          and(eq(users.role, "kasir"), eq(users.branchId, deviceAuth.branchId)),
        );

  const accounts = await db
    .select({
      id: users.id,
      username: users.username,
      role: users.role,
    })
    .from(users)
    .where(
      and(
        eq(users.storeId, deviceAuth.storeId),
        eq(users.isActive, true),
        roleFilter,
      ),
    );

  return { store, branch, device, accounts };
}

export async function listDevices(storeId: string, query: ListDevicesQuery) {
  const conditions = [
    eq(boundDevices.storeId, storeId),
    isNull(boundDevices.revokedAt),
  ];
  if (query.branchId) {
    conditions.push(eq(boundDevices.branchId, query.branchId));
  }
  if (query.deviceType) {
    conditions.push(eq(boundDevices.deviceType, query.deviceType));
  }

  const [rows, [quota]] = await Promise.all([
    db
      .select()
      .from(boundDevices)
      .where(and(...conditions))
      .orderBy(desc(boundDevices.boundAt)),
    db
      .select({ total: count() })
      .from(boundDevices)
      .where(
        and(
          eq(boundDevices.storeId, storeId),
          eq(boundDevices.deviceType, "owner_personal"),
          isNull(boundDevices.revokedAt),
        ),
      ),
  ]);

  return {
    devices: rows.map(({ deviceTokenHash: _d, ...safe }) => safe),
    ownerPersonalDevicesActive: Number(quota?.total ?? 0),
    ownerPersonalDevicesLimit: OWNER_PERSONAL_DEVICE_LIMIT,
  };
}

export async function revokeDevice(storeId: string, deviceId: string) {
  return db.transaction(async (tx) => {
    const [revoked] = await tx
      .update(boundDevices)
      .set({ revokedAt: new Date(), activeUserId: null })
      .where(
        and(
          eq(boundDevices.id, deviceId),
          eq(boundDevices.storeId, storeId),
          isNull(boundDevices.revokedAt),
        ),
      )
      .returning({ id: boundDevices.id });

    if (!revoked) {
      throw new AppError(404, "NOT_FOUND", "Perangkat aktif tidak ditemukan.");
    }

    await tx
      .delete(posBranchLocks)
      .where(
        and(
          eq(posBranchLocks.storeId, storeId),
          eq(posBranchLocks.deviceId, deviceId),
        ),
      );

    return { revoked: true as const, deviceId };
  });
}

export async function listActivationCodes(storeId: string) {
  const codes = await db
    .select()
    .from(deviceActivationCodes)
    .where(eq(deviceActivationCodes.storeId, storeId))
    .orderBy(desc(deviceActivationCodes.createdAt));

  return { codes };
}

export async function createActivationCode(
  auth: AppAuthContext,
  input: CreateActivationCodeInput,
) {
  const [branch] = await db
    .select({ id: branches.id })
    .from(branches)
    .where(
      and(eq(branches.id, input.branchId), eq(branches.storeId, auth.storeId)),
    )
    .limit(1);

  if (!branch) {
    throw new AppError(404, "NOT_FOUND", "Cabang tidak ditemukan.");
  }

  const expiresAt = new Date(Date.now() + ACTIVATION_CODE_TTL_MS);
  const [created] = await db
    .insert(deviceActivationCodes)
    .values({
      storeId: auth.storeId,
      branchId: input.branchId,
      code: generateActivationCode(6),
      deviceLabel: input.deviceLabel ?? null,
      createdByUserId: auth.userId,
      expiresAt,
    })
    .returning();

  return { code: created };
}

export async function deleteActivationCode(storeId: string, id: string) {
  const [deleted] = await db
    .delete(deviceActivationCodes)
    .where(
      and(
        eq(deviceActivationCodes.id, id),
        eq(deviceActivationCodes.storeId, storeId),
      ),
    )
    .returning({ id: deviceActivationCodes.id });

  if (!deleted) {
    throw new AppError(404, "NOT_FOUND", "Kode aktivasi tidak ditemukan.");
  }

  return { deleted: true as const };
}
