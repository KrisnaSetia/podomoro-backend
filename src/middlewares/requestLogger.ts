import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const requestId =
    req.header("x-vercel-id") ??
    req.header("x-request-id") ??
    crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  if (env.NODE_ENV === "test") {
    next();
    return;
  }

  const start = Date.now();

  res.on("finish", () => {
    const durationMs = Date.now() - start;
    const statusCode = res.statusCode;
    const level =
      statusCode >= 500 ? "error" : statusCode >= 400 ? "warn" : "info";

    const storeId = req.auth?.storeId ?? req.deviceAuth?.storeId;
    const userId = req.auth?.userId;
    const role = req.auth?.role;
    const deviceId = req.auth?.deviceId ?? req.deviceAuth?.deviceId;
    const errorCode =
      typeof res.locals.errorCode === "string"
        ? res.locals.errorCode
        : undefined;

    if (env.NODE_ENV === "production") {
      console[level](
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level,
          requestId,
          method: req.method,
          path: req.originalUrl,
          statusCode,
          durationMs,
          ...(storeId ? { storeId } : {}),
          ...(userId ? { userId } : {}),
          ...(role ? { role } : {}),
          ...(deviceId ? { deviceId } : {}),
          ...(errorCode ? { errorCode } : {}),
        }),
      );
      return;
    }

    const meta = [
      `req=${requestId.slice(0, 8)}`,
      storeId ? `store=${storeId.slice(0, 8)}` : null,
      userId ? `user=${userId.slice(0, 8)}` : null,
      role ? `role=${role}` : null,
      errorCode ? `code=${errorCode}` : null,
    ]
      .filter(Boolean)
      .join(" ");

    console[level](
      `[${level.toUpperCase()}] ${req.method} ${req.originalUrl} ${statusCode} ${durationMs}ms ${meta}`,
    );
  });

  next();
}
