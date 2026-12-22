import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "../types/express";
import { AppError } from "../utils/appError";

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      throw new AppError(401, "UNAUTHORIZED", "Autentikasi diperlukan.");
    }
    if (!allowedRoles.includes(req.auth.role)) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Role Anda tidak memiliki akses ke endpoint ini.",
      );
    }
    next();
  };
}
