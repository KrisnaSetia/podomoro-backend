import bcrypt from "bcryptjs";
import { and, asc, eq, ne } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../../config/db";
import { branches, users } from "../../db/schema";
import { AppError } from "../../utils/appError";
import type { createUserSchema, updateUserSchema } from "./users.schema";

function stripPin<T extends { pinHash: string }>(u: T) {
  const { pinHash: _p, ...safe } = u;
  return safe;
}

async function assertPinUnique(
  storeId: string,
  pin: string,
  excludeUserId?: string,
) {
  const existing = await db
    .select({ id: users.id, pinHash: users.pinHash })
    .from(users)
    .where(
      excludeUserId
        ? and(eq(users.storeId, storeId), ne(users.id, excludeUserId))
        : eq(users.storeId, storeId),
    );

  for (const row of existing) {
    if (await bcrypt.compare(pin, row.pinHash)) {
      throw new AppError(
        409,
        "CONFLICT",
        "PIN sudah digunakan oleh akun lain di toko ini.",
      );
    }
  }
}

async function assertBranchInStore(
  storeId: string,
  branchId: string | null | undefined,
) {
  if (!branchId) return;
  const [branch] = await db
    .select({ id: branches.id })
    .from(branches)
    .where(and(eq(branches.id, branchId), eq(branches.storeId, storeId)))
    .limit(1);
  if (!branch) throw new AppError(404, "NOT_FOUND", "Cabang tidak ditemukan.");
}

export async function listUsers(storeId: string) {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.storeId, storeId))
    .orderBy(asc(users.createdAt));
  return { users: rows.map(stripPin) };
}

export async function createUser(
  storeId: string,
  input: z.infer<typeof createUserSchema>,
) {
  const [dup] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.storeId, storeId), eq(users.username, input.username)))
    .limit(1);
  if (dup) throw new AppError(409, "CONFLICT", "Username sudah digunakan.");

  await assertBranchInStore(storeId, input.branchId);
  await assertPinUnique(storeId, input.pin);

  const pinHash = await bcrypt.hash(input.pin, 10);
  const [user] = await db
    .insert(users)
    .values({
      storeId,
      username: input.username,
      fullName: input.fullName,
      role: input.role,
      branchId: input.branchId ?? null,
      pinHash,
    })
    .returning();

  return { user: stripPin(user) };
}

export async function updateUser(
  storeId: string,
  userId: string,
  input: z.infer<typeof updateUserSchema>,
) {
  const [target] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.storeId, storeId)))
    .limit(1);
  if (!target) throw new AppError(404, "NOT_FOUND", "Akun tidak ditemukan.");
  if (target.role === "owner") {
    throw new AppError(
      400,
      "BUSINESS_RULE_VIOLATION",
      "Akun Owner tidak dapat diubah dari menu ini.",
    );
  }

  await assertBranchInStore(storeId, input.branchId);
  let pinHash: string | undefined;
  if (input.pin) {
    await assertPinUnique(storeId, input.pin, userId);
    pinHash = await bcrypt.hash(input.pin, 10);
  }

  const [user] = await db
    .update(users)
    .set({
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
      ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
      ...(pinHash ? { pinHash } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(users.id, userId), eq(users.storeId, storeId)))
    .returning();

  return { user: stripPin(user) };
}

export async function toggleUserActive(storeId: string, userId: string) {
  const [target] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.storeId, storeId)))
    .limit(1);
  if (!target) throw new AppError(404, "NOT_FOUND", "Akun tidak ditemukan.");
  if (target.role === "owner") {
    throw new AppError(
      400,
      "BUSINESS_RULE_VIOLATION",
      "Akun Owner tidak dapat dinonaktifkan.",
    );
  }

  const [user] = await db
    .update(users)
    .set({ isActive: !target.isActive, updatedAt: new Date() })
    .where(and(eq(users.id, userId), eq(users.storeId, storeId)))
    .returning();

  return { user: stripPin(user) };
}

export async function deleteUser(
  storeId: string,
  actorUserId: string,
  userId: string,
) {
  if (actorUserId === userId) {
    throw new AppError(
      400,
      "BUSINESS_RULE_VIOLATION",
      "Tidak dapat menghapus akun sendiri.",
    );
  }
  const [target] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.storeId, storeId)))
    .limit(1);
  if (!target) throw new AppError(404, "NOT_FOUND", "Akun tidak ditemukan.");
  if (target.role === "owner") {
    throw new AppError(
      400,
      "BUSINESS_RULE_VIOLATION",
      "Akun Owner tidak dapat dihapus.",
    );
  }

  await db
    .delete(users)
    .where(and(eq(users.id, userId), eq(users.storeId, storeId)));

  return { deleted: true };
}
