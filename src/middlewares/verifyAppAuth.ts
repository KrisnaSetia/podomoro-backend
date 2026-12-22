import { and, eq } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { db } from "../config/db";
import { boundDevices, users } from "../db/schema";
import type { DeviceType, UserRole } from "../types/express";
import { AppError } from "../utils/appError";
import { verifyAppToken } from "../utils/token";

export async function verifyAppAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError(401, "UNAUTHORIZED", "Token sesi tidak ditemukan.");
  }

  const payload = verifyAppToken(header.slice(7).trim());

  const [[device], [user]] = await Promise.all([
    db
      .select()
      .from(boundDevices)
      .where(
        and(
          eq(boundDevices.id, payload.deviceId),
          eq(boundDevices.storeId, payload.storeId),
        ),
      )
      .limit(1),
    db
      .select()
      .from(users)
      .where(and(eq(users.id, payload.sub), eq(users.storeId, payload.storeId)))
      .limit(1),
  ]);

  if (!device || device.revokedAt !== null) {
    throw new AppError(
      401,
      "DEVICE_REVOKED",
      "Akses perangkat ini telah diputus oleh Owner.",
    );
  }
  if (!user || !user.isActive) {
    throw new AppError(
      401,
      "ACCOUNT_DISABLED",
      "Akun tidak aktif atau telah dinonaktifkan.",
    );
  }

  req.auth = {
    userId: user.id,
    storeId: user.storeId,
    role: user.role as UserRole,
    branchId: device.branchId,
    deviceId: device.id,
    deviceType: device.deviceType as DeviceType,
  };
  next();
}
