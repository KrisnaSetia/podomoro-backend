import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import * as ctrl from "./inventory.controller";

export const stocksRouter = Router();
stocksRouter.use(verifyAppAuth);
stocksRouter.get(
  "/",
  requireRole("owner", "admin", "kasir"),
  ctrl.listStocksCtrl,
);
stocksRouter.post(
  "/receive",
  requireRole("owner", "admin"),
  ctrl.receiveStockCtrl,
);

export const stockMovementsRouter = Router();
stockMovementsRouter.use(verifyAppAuth, requireRole("owner", "admin"));
stockMovementsRouter.get("/", ctrl.listMovementsCtrl);

export const stockTransfersRouter = Router();
stockTransfersRouter.use(verifyAppAuth, requireRole("owner", "admin"));
stockTransfersRouter.get("/", ctrl.listTransfersCtrl);
