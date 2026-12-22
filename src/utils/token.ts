import crypto from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import type { UserRole } from "../types/express";
import { AppError } from "./appError";

export interface AppJwtPayload {
  sub: string;
  storeId: string;
  role: UserRole;
  branchId: string;
  deviceId: string;
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateDeviceToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashDeviceToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateActivationCode(length = 6): string {
  const bytes = crypto.randomBytes(length);
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

export function signAppToken(payload: AppJwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: "12h",
  });
}

export function verifyAppToken(token: string): AppJwtPayload {
  try {
    return jwt.verify(token, env.JWT_SECRET, {
      algorithms: ["HS256"],
    }) as AppJwtPayload;
  } catch {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Sesi tidak valid atau sudah kedaluwarsa.",
    );
  }
}

export function decodeJwtPayload(token: string): Record<string, unknown> {
  const decoded = jwt.decode(token);
  if (!decoded || typeof decoded !== "object") {
    throw new AppError(401, "UNAUTHORIZED", "Format token tidak valid.");
  }
  return decoded as Record<string, unknown>;
}
