import type { NextFunction, Request, Response } from "express";
import { supabaseAdmin } from "../config/supabase";
import { AppError } from "../utils/appError";
import { decodeJwtPayload } from "../utils/token";

export async function verifySupabaseJwt(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError(401, "UNAUTHORIZED", "Token Supabase tidak ditemukan.");
  }

  const token = header.slice(7).trim();
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    throw new AppError(401, "UNAUTHORIZED", "Token Supabase tidak valid.");
  }

  const claims = decodeJwtPayload(token);
  const aal = typeof claims.aal === "string" ? claims.aal : "aal1";
  if (aal !== "aal2") {
    throw new AppError(
      401,
      "MFA_REQUIRED",
      "Verifikasi MFA (aal2) diperlukan untuk aksi ini.",
    );
  }

  req.supabaseUser = {
    authUserId: data.user.id,
    email: data.user.email,
    aal,
  };
  next();
}
