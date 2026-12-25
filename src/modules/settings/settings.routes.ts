import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import * as ctrl from "./settings.controller";

export const settingsRouter = Router();
settingsRouter.use(verifyAppAuth);

settingsRouter.get(
  "/discount-presets",
  requireRole("owner", "admin", "kasir"),
  ctrl.listDiscountPresetsCtrl,
);
settingsRouter.post(
  "/discount-presets",
  requireRole("owner", "admin"),
  ctrl.createDiscountPresetCtrl,
);
settingsRouter.patch(
  "/discount-presets/:id",
  requireRole("owner", "admin"),
  ctrl.updateDiscountPresetCtrl,
);
settingsRouter.delete(
  "/discount-presets/:id",
  requireRole("owner", "admin"),
  ctrl.deleteDiscountPresetCtrl,
);
settingsRouter.patch(
  "/max-custom-amount",
  requireRole("owner"),
  ctrl.updateMaxCustomAmountCtrl,
);

export const adminRouter = Router();
adminRouter.use(verifyAppAuth, requireRole("owner", "admin"));

adminRouter.get("/review-flags", ctrl.listAdminReviewFlagsCtrl);
adminRouter.patch("/review-flags/:id/resolve", ctrl.resolveAdminReviewFlagCtrl);
