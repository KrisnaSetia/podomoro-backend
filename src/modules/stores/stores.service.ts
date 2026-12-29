import bcrypt from "bcryptjs";
import { and, asc, count, eq, ne } from "drizzle-orm";
import { db } from "../../config/db";
import type { z } from "zod";
import type { AppAuthContext } from "../../types/express";
import { boundDevices, branches, stores, users } from "../../db/schema";
import { AppError } from "../../utils/appError";
import { removeStoredImage } from "../uploads/uploads.routes";
import {
  generateDeviceToken,
  hashDeviceToken,
  signAppToken,
} from "../../utils/token";
import type {
  createBranchSchema,
  updateBranchSchema,
  updateBranchSettingsSchema,
  updateStoreSchema,
  RegisterStoreInput,
} from "./stores.schema";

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
export async function getStoreWithBranches(storeId: string) {
  const [[store], branchList] = await Promise.all([
    db.select().from(stores).where(eq(stores.id, storeId)).limit(1),
    db
      .select()
      .from(branches)
      .where(eq(branches.storeId, storeId))
      .orderBy(asc(branches.createdAt)),
  ]);
  if (!store) throw new AppError(404, "NOT_FOUND", "Toko tidak ditemukan.");
  return { store, branches: branchList };
}

export async function updateStore(
  storeId: string,
  input: z.infer<typeof updateStoreSchema>,
) {
  const [existing] = await db
    .select({ id: stores.id, logoUrl: stores.logoUrl })
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1);
  if (!existing) throw new AppError(404, "NOT_FOUND", "Toko tidak ditemukan.");

  if (input.storeName) {
    const [dup] = await db
      .select({ id: stores.id })
      .from(stores)
      .where(and(eq(stores.name, input.storeName), ne(stores.id, storeId)))
      .limit(1);
    if (dup) throw new AppError(409, "CONFLICT", "Nama toko sudah digunakan.");
  }

  const [store] = await db
    .update(stores)
    .set({
      ...(input.storeName !== undefined ? { name: input.storeName } : {}),
      ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
      ...(input.ownerName !== undefined ? { ownerName: input.ownerName } : {}),
      ...(input.ownerEmail !== undefined
        ? { ownerEmail: input.ownerEmail }
        : {}),
      ...(input.ownerPhone !== undefined
        ? { ownerPhone: input.ownerPhone }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(stores.id, storeId))
    .returning();

  if (!store) throw new AppError(404, "NOT_FOUND", "Toko tidak ditemukan.");

  if (
    input.logoUrl !== undefined &&
    existing.logoUrl &&
    existing.logoUrl !== store.logoUrl
  ) {
    await removeStoredImage(storeId, "logos", existing.logoUrl);
  }

  return { store };
}

export async function listBranches(storeId: string) {
  const branchList = await db
    .select()
    .from(branches)
    .where(eq(branches.storeId, storeId))
    .orderBy(asc(branches.createdAt));
  return { branches: branchList };
}

export async function createBranch(
  storeId: string,
  input: z.infer<typeof createBranchSchema>,
) {
  return db.transaction(async (tx) => {
    const [{ total }] = await tx
      .select({ total: count() })
      .from(branches)
      .where(eq(branches.storeId, storeId));

    const code = (input.code ?? `C${total + 1}`).toUpperCase();
    const [dup] = await tx
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.storeId, storeId), eq(branches.code, code)))
      .limit(1);
    if (dup)
      throw new AppError(409, "CONFLICT", "Kode cabang sudah digunakan.");

    if (input.isMainBranch) {
      await tx
        .update(branches)
        .set({ isMainBranch: false })
        .where(eq(branches.storeId, storeId));
    }

    const [branch] = await tx
      .insert(branches)
      .values({
        storeId,
        code,
        shortCode: code,
        name: input.name,
        city: input.city ?? null,
        address: input.address,
        phone: input.phone ?? null,
        isMainBranch: input.isMainBranch ?? false,
      })
      .returning();

    return { branch };
  });
}

export async function updateBranch(
  storeId: string,
  branchId: string,
  input: z.infer<typeof updateBranchSchema>,
) {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.storeId, storeId)))
      .limit(1);
    if (!existing)
      throw new AppError(404, "NOT_FOUND", "Cabang tidak ditemukan.");

    if (input.isActive === false && existing.isActive) {
      const [{ activeCount }] = await tx
        .select({ activeCount: count() })
        .from(branches)
        .where(and(eq(branches.storeId, storeId), eq(branches.isActive, true)));
      if (activeCount <= 1) {
        throw new AppError(
          400,
          "BUSINESS_RULE_VIOLATION",
          "Minimal harus ada 1 cabang aktif.",
        );
      }
    }

    const code = input.code?.toUpperCase();
    if (code && code !== existing.code) {
      const [dup] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.storeId, storeId), eq(branches.code, code)))
        .limit(1);
      if (dup)
        throw new AppError(409, "CONFLICT", "Kode cabang sudah digunakan.");
    }

    if (input.isMainBranch) {
      await tx
        .update(branches)
        .set({ isMainBranch: false })
        .where(eq(branches.storeId, storeId));
    }

    const [branch] = await tx
      .update(branches)
      .set({
        ...(code ? { code, shortCode: code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.isMainBranch !== undefined
          ? { isMainBranch: input.isMainBranch }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      })
      .where(and(eq(branches.id, branchId), eq(branches.storeId, storeId)))
      .returning();

    return { branch };
  });
}

export async function deleteBranch(storeId: string, branchId: string) {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.storeId, storeId)))
      .limit(1);
    if (!existing)
      throw new AppError(404, "NOT_FOUND", "Cabang tidak ditemukan.");

    const [{ activeCount }] = await tx
      .select({ activeCount: count() })
      .from(branches)
      .where(and(eq(branches.storeId, storeId), eq(branches.isActive, true)));

    if (existing.isActive && activeCount <= 1) {
      throw new AppError(
        400,
        "BUSINESS_RULE_VIOLATION",
        "Tidak dapat menghapus cabang aktif terakhir.",
      );
    }

    // Soft-deactivate agar riwayat transaksi/stok cabang tidak melanggar FK
    await tx
      .update(branches)
      .set({ isActive: false, isMainBranch: false })
      .where(and(eq(branches.id, branchId), eq(branches.storeId, storeId)));

    return { deleted: true };
  });
}

export async function updateBranchSettings(
  auth: AppAuthContext,
  branchId: string,
  input: z.infer<typeof updateBranchSettingsSchema>,
) {
  if (auth.role !== "owner" && branchId !== auth.branchId) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Hanya bisa mengubah pengaturan cabang perangkat ini.",
    );
  }

  const [branch] = await db
    .update(branches)
    .set({
      ...(input.receiptPaperSize !== undefined
        ? { receiptPaperSize: input.receiptPaperSize }
        : {}),
      ...(input.receiptHeaderNote !== undefined
        ? { receiptHeaderNote: input.receiptHeaderNote }
        : {}),
      ...(input.receiptFooterNote !== undefined
        ? { receiptFooterNote: input.receiptFooterNote }
        : {}),
    })
    .where(and(eq(branches.id, branchId), eq(branches.storeId, auth.storeId)))
    .returning();

  if (!branch) throw new AppError(404, "NOT_FOUND", "Cabang tidak ditemukan.");
  return { branch };
}
