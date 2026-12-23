import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import {
  movementsQuerySchema,
  receiveStockSchema,
  stocksQuerySchema,
  transfersQuerySchema,
} from "./inventory.schema";
import * as svc from "./inventory.service";

export const listStocksCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.listStocks(req.auth!.storeId, stocksQuerySchema.parse(req.query)),
  );

export const listMovementsCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.listStockMovements(
      req.auth!.storeId,
      movementsQuerySchema.parse(req.query),
    ),
  );

export const listTransfersCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.listStockTransfers(
      req.auth!.storeId,
      transfersQuerySchema.parse(req.query),
    ),
  );

export const receiveStockCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.receiveStock(req.auth!, receiveStockSchema.parse(req.body)),
    201,
  );
