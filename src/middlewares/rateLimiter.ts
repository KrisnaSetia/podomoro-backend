import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { env } from "../config/env";
import { sendError } from "../utils/response";

const skipInTest = () => env.NODE_ENV === "test";

const rateLimitHandler = (
  _req: unknown,
  res: Parameters<typeof sendError>[0],
) => {
  sendError(
    res,
    429,
    "RATE_LIMITED",
    "Terlalu banyak percobaan. Silakan coba lagi beberapa saat.",
  );
};

export const globalRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: skipInTest,
  handler: rateLimitHandler,
});

export const authPinRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: skipInTest,
  keyGenerator: (req) => {
    const ip = ipKeyGenerator(req.ip ?? "");
    const deviceKey =
      req.deviceAuth?.deviceId ?? req.auth?.deviceId ?? "unknown";
    return `${ip}:${deviceKey}`;
  },
  handler: rateLimitHandler,
});

export const activateDeviceRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: skipInTest,
  handler: rateLimitHandler,
});
