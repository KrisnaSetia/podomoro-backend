import { eq } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { db } from "../config/db";
import { boundDevices } from "../db/schema";
import type { DeviceType } from "../types/express";
import { AppError } from "../utils/appError";
import { hashDeviceToken } from "../utils/token";

export async function verifyDeviceAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const rawToken = req.header("X-Device-Token")?.trim();
  if (!rawToken) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Header X-Device-Token wajib diisi.",
    );
  }

  const [device] = await db
    .select()
    .from(boundDevices)
    .where(eq(boundDevices.deviceTokenHash, hashDeviceToken(rawToken)))
    .limit(1);

  if (!device) {
    throw new AppError(401, "UNAUTHORIZED", "Perangkat tidak dikenali.");
  }
  if (device.revokedAt !== null) {
    throw new AppError(
      401,
      "DEVICE_REVOKED",
      "Akses perangkat ini telah diputus oleh Owner.",
    );
  }

  req.deviceAuth = {
    deviceId: device.id,
    storeId: device.storeId,
    branchId: device.branchId,
    deviceType: device.deviceType as DeviceType,
    deviceName: device.name,
  };
  next();
}
