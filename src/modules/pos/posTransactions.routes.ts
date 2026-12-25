import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import * as ctrl from "./posTransactions.controller";

export const posTransactionsRouter = Router();
posTransactionsRouter.use(
  verifyAppAuth,
  requireRole("owner", "admin", "kasir"),
);
posTransactionsRouter.post("/transactions", ctrl.createPosTransactionCtrl);

export const transactionsRouter = Router();
transactionsRouter.use(verifyAppAuth, requireRole("owner", "admin", "kasir"));
transactionsRouter.get("/", ctrl.listTransactionsCtrl);
transactionsRouter.post("/:id/revise", ctrl.reviseTransactionCtrl);
transactionsRouter.post("/:id/return", ctrl.returnTransactionCtrl);
posTransactionsRouter.post("/sync-batch", ctrl.syncBatchCtrl);
