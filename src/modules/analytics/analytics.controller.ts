import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { analyticsSummaryQuerySchema } from "./analytics.schema";
import * as svc from "./analytics.service";

export const getAnalyticsSummaryCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.getAnalyticsSummary(
      req.auth!.storeId,
      analyticsSummaryQuerySchema.parse(req.query),
    ),
  );
