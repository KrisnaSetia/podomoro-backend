import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import * as ctrl from "./catalog.controller";

export const categoriesRouter = Router();
categoriesRouter.use(verifyAppAuth);
categoriesRouter.get(
  "/",
  requireRole("owner", "admin", "kasir"),
  ctrl.listCategoriesCtrl,
);
categoriesRouter.post(
  "/",
  requireRole("owner", "admin"),
  ctrl.createCategoryCtrl,
);
categoriesRouter.patch(
  "/:id",
  requireRole("owner", "admin"),
  ctrl.renameCategoryCtrl,
);
categoriesRouter.delete(
  "/:id",
  requireRole("owner", "admin"),
  ctrl.deleteCategoryCtrl,
);

export const productsRouter = Router();
productsRouter.use(verifyAppAuth);
productsRouter.get(
  "/",
  requireRole("owner", "admin", "kasir"),
  ctrl.listProductsCtrl,
);
productsRouter.post("/", requireRole("owner", "admin"), ctrl.createProductCtrl);
productsRouter.patch(
  "/:productId",
  requireRole("owner", "admin"),
  ctrl.updateProductCtrl,
);
productsRouter.patch(
  "/:productId/toggle-active",
  requireRole("owner", "admin"),
  ctrl.toggleProductActiveCtrl,
);
productsRouter.delete(
  "/:productId",
  requireRole("owner", "admin"),
  ctrl.deleteProductCtrl,
);
