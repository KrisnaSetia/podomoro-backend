import { and, eq, gte } from "drizzle-orm";
import { db } from "../../config/db";
import { branches, posBranchLocks, users } from "../../db/schema";
import type { AppAuthContext } from "../../types/express";
import { AppError } from "../../utils/appError";

export const LOCK_TTL_MS = 2 * 60 * 1000;

function resolveTargetBranch(auth: AppAuthContext, requestedBranchId: string) {
  return auth.role === "owner" ? requestedBranchId : auth.branchId;
}

export async function listPosLocks(storeId: string) {
  const cutoff = new Date(Date.now() - LOCK_TTL_MS);

  const locks = await db
    .select({
      storeId: posBranchLocks.storeId,
      branchId: posBranchLocks.branchId,
      userId: posBranchLocks.userId,
      deviceId: posBranchLocks.deviceId,
      startedAt: posBranchLocks.startedAt,
      lastHeartbeatAt: posBranchLocks.lastHeartbeatAt,
      userName: users.fullName,
      userRole: users.role,
    })
    .from(posBranchLocks)
    .innerJoin(users, eq(posBranchLocks.userId, users.id))
    .where(
      and(
        eq(posBranchLocks.storeId, storeId),
        gte(posBranchLocks.lastHeartbeatAt, cutoff),
      ),
    );

  return { locks };
}

export async function acquirePosLock(
  auth: AppAuthContext,
  requestedBranchId: string,
) {
  const branchId = resolveTargetBranch(auth, requestedBranchId);

  return db.transaction(async (tx) => {
    const [branch] = await tx
      .select({ id: branches.id, name: branches.name })
      .from(branches)
      .where(
        and(
          eq(branches.id, branchId),
          eq(branches.storeId, auth.storeId),
          eq(branches.isActive, true),
        ),
      )
      .for("update")
      .limit(1);

    if (!branch) {
      throw new AppError(404, "NOT_FOUND", "Cabang tidak ditemukan.");
    }

    const now = new Date();
    const cutoff = new Date(now.getTime() - LOCK_TTL_MS);

    const [existing] = await tx
      .select()
      .from(posBranchLocks)
      .where(
        and(
          eq(posBranchLocks.storeId, auth.storeId),
          eq(posBranchLocks.branchId, branchId),
        ),
      )
      .for("update")
      .limit(1);

    const isHeldByOther =
      existing &&
      existing.lastHeartbeatAt >= cutoff &&
      (existing.userId !== auth.userId || existing.deviceId !== auth.deviceId);

    if (isHeldByOther) {
      const [holder] = await tx
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, existing.userId))
        .limit(1);

      const lockedBy = holder?.fullName ?? "Pengguna lain";
      throw new AppError(
        409,
        "POS_BRANCH_LOCKED",
        `POS ${branch.name} sedang aktif digunakan oleh ${lockedBy}.`,
        { lockedBy, branchId, userId: existing.userId },
      );
    }

    // Switching branches on a device must not leave a stale lock behind.
    await tx
      .delete(posBranchLocks)
      .where(
        and(
          eq(posBranchLocks.storeId, auth.storeId),
          eq(posBranchLocks.deviceId, auth.deviceId),
          eq(posBranchLocks.userId, auth.userId),
        ),
      );
    const [lock] = await tx
      .insert(posBranchLocks)
      .values({
        storeId: auth.storeId,
        branchId,
        userId: auth.userId,
        deviceId: auth.deviceId,
        startedAt: now,
        lastHeartbeatAt: now,
      })
      .onConflictDoUpdate({
        target: [posBranchLocks.storeId, posBranchLocks.branchId],
        set: {
          userId: auth.userId,
          deviceId: auth.deviceId,
          startedAt:
            existing &&
            existing.userId === auth.userId &&
            existing.deviceId === auth.deviceId
              ? existing.startedAt
              : now,
          lastHeartbeatAt: now,
        },
      })
      .returning();

    return { lock };
  });
}

export async function heartbeatPosLock(
  auth: AppAuthContext,
  requestedBranchId: string,
) {
  const branchId = resolveTargetBranch(auth, requestedBranchId);

  const [lock] = await db
    .update(posBranchLocks)
    .set({ lastHeartbeatAt: new Date() })
    .where(
      and(
        eq(posBranchLocks.storeId, auth.storeId),
        eq(posBranchLocks.branchId, branchId),
        eq(posBranchLocks.userId, auth.userId),
        eq(posBranchLocks.deviceId, auth.deviceId),
      ),
    )
    .returning();

  if (!lock) {
    throw new AppError(
      409,
      "POS_BRANCH_LOCKED",
      "Sesi POS lock tidak lagi dimiliki oleh perangkat ini.",
    );
  }

  return { lock };
}

export async function releasePosLock(
  auth: AppAuthContext,
  requestedBranchId?: string,
) {
  const conditions = [
    eq(posBranchLocks.storeId, auth.storeId),
    eq(posBranchLocks.userId, auth.userId),
    eq(posBranchLocks.deviceId, auth.deviceId),
  ];

  if (requestedBranchId) {
    conditions.push(
      eq(posBranchLocks.branchId, resolveTargetBranch(auth, requestedBranchId)),
    );
  }

  await db.delete(posBranchLocks).where(and(...conditions));
  return { released: true as const };
}
