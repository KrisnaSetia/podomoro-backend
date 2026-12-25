import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import { verifySupabaseJwt } from "../../middlewares/verifySupabaseJwt";
import {
  createBranchController,
  deleteBranchController,
  getStoreController,
  listBranchesController,
  registerStoreController,
  updateBranchController,
  updateBranchSettingsController,
  updateStoreController,
} from "./stores.controller";

export const storesRouter = Router();
storesRouter.post("/register", verifySupabaseJwt, registerStoreController);

export const storeRouter = Router();
storeRouter.use(verifyAppAuth);
storeRouter.get("/", requireRole("owner", "admin"), getStoreController);
storeRouter.patch("/", requireRole("owner"), updateStoreController);

export const branchesRouter = Router();
branchesRouter.use(verifyAppAuth);
branchesRouter.get(
  "/",
  requireRole("owner", "admin", "kasir"),
  listBranchesController,
);
branchesRouter.post("/", requireRole("owner"), createBranchController);
branchesRouter.patch(
  "/:branchId",
  requireRole("owner"),
  updateBranchController,
);
branchesRouter.delete(
  "/:branchId",
  requireRole("owner"),
  deleteBranchController,
);
branchesRouter.patch(
  "/:branchId/settings",
  requireRole("owner", "admin", "kasir"),
  updateBranchSettingsController,
);
