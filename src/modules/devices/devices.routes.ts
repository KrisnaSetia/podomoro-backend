import { Router } from "express";
import { activateDeviceRateLimiter } from "../../middlewares/rateLimiter";
import { requireRole } from "../../middlewares/requireRole";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import { verifyDeviceAuth } from "../../middlewares/verifyDeviceAuth";
import { verifySupabaseJwt } from "../../middlewares/verifySupabaseJwt";
import {
  activateDeviceController,
  bindOwnerDeviceController,
  createActivationCodeController,
  deleteActivationCodeController,
  getMyDeviceAccountsController,
  listActivationCodesController,
  listDevicesController,
  revokeDeviceController,
  revokeMyDeviceController,
} from "./devices.controller";

export const devicesRouter = Router();

// Onboarding & aktivasi perangkat
devicesRouter.post("/bind-owner", verifySupabaseJwt, bindOwnerDeviceController);
devicesRouter.post(
  "/activate",
  activateDeviceRateLimiter,
  activateDeviceController,
);
devicesRouter.get(
  "/me/accounts",
  verifyDeviceAuth,
  getMyDeviceAccountsController,
);
devicesRouter.post("/me/revoke", verifyDeviceAuth, revokeMyDeviceController);

// Manajemen perangkat & kode aktivasi (khusus Owner)
devicesRouter.get(
  "/",
  verifyAppAuth,
  requireRole("owner"),
  listDevicesController,
);
devicesRouter.get(
  "/activation-codes",
  verifyAppAuth,
  requireRole("owner"),
  listActivationCodesController,
);
devicesRouter.post(
  "/activation-codes",
  verifyAppAuth,
  requireRole("owner"),
  createActivationCodeController,
);
devicesRouter.delete(
  "/activation-codes/:id",
  verifyAppAuth,
  requireRole("owner"),
  deleteActivationCodeController,
);
devicesRouter.post(
  "/:deviceId/revoke",
  verifyAppAuth,
  requireRole("owner"),
  revokeDeviceController,
);
