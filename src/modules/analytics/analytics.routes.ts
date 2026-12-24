import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import * as ctrl from "./analytics.controller";

export const analyticsRouter = Router();
analyticsRouter.use(verifyAppAuth, requireRole("owner", "admin"));
analyticsRouter.get("/summary", ctrl.getAnalyticsSummaryCtrl);
