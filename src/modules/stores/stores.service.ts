import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "../../config/db";
import { boundDevices, branches, stores, users } from "../../db/schema";
import { AppError } from "../../utils/appError";
import {
  generateDeviceToken,
  hashDeviceToken,
  signAppToken,
} from "../../utils/token";
import type { RegisterStoreInput } from "./stores.schema";

export async function registerStore(
  authUserId: string,
  input: RegisterStoreInput,
) {
  const [existingOwner] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.authUserId, authUserId))
    .limit(1);

  if (existingOwner) {
    throw new AppError(409, "CONFLICT", "Akun Owner ini sudah terdaftar.");
  }

  const [existingStore] = await db
    .select({ id: stores.id })
    .from(stores)
    .where(eq(stores.name, input.storeName))
    .limit(1);

  if (existingStore) {
    throw new AppError(409, "CONFLICT", "Nama toko sudah digunakan.");
  }

  const pinHash = await bcrypt.hash(input.pin, 10);
  const rawDeviceToken = generateDeviceToken();

  return db.transaction(async (tx) => {
    const [store] = await tx
      .insert(stores)
      .values({
        name: input.storeName,
        logoUrl: input.logoUrl ?? null,
        ownerName: input.ownerName,
        ownerEmail: input.ownerEmail,
        ownerPhone: input.ownerPhone ?? null,
      })
      .returning();

    const insertedBranches = await tx
      .insert(branches)
      .values(
        input.branches.map((b, idx) => {
          const code = (b.code ?? `C${idx + 1}`).toUpperCase();
          return {
            storeId: store.id,
            code,
            shortCode: code,
            name: b.name,
            address: b.address,
            phone: b.phone ?? null,
            isMainBranch: idx === 0,
          };
        }),
      )
      .returning();

    const mainBranch = insertedBranches[0];

    const [owner] = await tx
      .insert(users)
      .values({
        storeId: store.id,
        authUserId,
        username: input.username,
        email: input.ownerEmail,
        fullName: input.ownerName,
        role: "owner",
        branchId: null,
        pinHash,
      })
      .returning();

    const [device] = await tx
      .insert(boundDevices)
      .values({
        storeId: store.id,
        branchId: mainBranch.id,
        deviceType: input.deviceType,
        deviceTokenHash: hashDeviceToken(rawDeviceToken),
        name: input.deviceName ?? "Perangkat Utama Owner",
        boundByLabel: owner.fullName,
        activeUserId: owner.id,
      })
      .returning();

    const appToken = signAppToken({
      sub: owner.id,
      storeId: store.id,
      role: "owner",
      branchId: mainBranch.id,
      deviceId: device.id,
    });

    const { pinHash: _p, ...safeOwner } = owner;
    const { deviceTokenHash: _d, ...safeDevice } = device;

    return {
      store,
      branches: insertedBranches,
      owner: safeOwner,
      device: safeDevice,
      deviceToken: rawDeviceToken,
      appToken,
    };
  });
}
