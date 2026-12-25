import { Router } from "express";
import { authPinRateLimiter } from "../../middlewares/rateLimiter";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import { verifyDeviceAuth } from "../../middlewares/verifyDeviceAuth";
import { verifySupabaseJwt } from "../../middlewares/verifySupabaseJwt";
import {
  accountLoginController,
  logoutController,
  ownerContextController,
  verifyPinController,
} from "./auth.controller";

export const authRouter = Router();

authRouter.get("/owner-context", verifySupabaseJwt, ownerContextController);
authRouter.post(
  "/account-login",
  verifyDeviceAuth,
  authPinRateLimiter,
  accountLoginController,
);
authRouter.post(
  "/verify-pin",
  verifyAppAuth,
  authPinRateLimiter,
  verifyPinController,
);
authRouter.post("/logout", verifyAppAuth, logoutController);
