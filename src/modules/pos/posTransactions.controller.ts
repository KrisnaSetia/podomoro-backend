import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../utils/response";
import {
  createPosTransactionSchema,
  listTransactionsQuerySchema,
  returnTransactionSchema,
  reviseTransactionSchema,
  syncBatchSchema,
} from "./posTransactions.schema";
import * as svc from "./posTransactions.service";

const uuidParam = z.string().uuid();

export const createPosTransactionCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.createPosTransaction(
      req.auth!,
      createPosTransactionSchema.parse(req.body),
    ),
    201,
  );

export const listTransactionsCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.listTransactions(
      req.auth!,
      listTransactionsQuerySchema.parse(req.query),
    ),
  );

export const reviseTransactionCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.reviseTransaction(
      req.auth!,
      uuidParam.parse(req.params.id),
      reviseTransactionSchema.parse(req.body),
    ),
  );

export const returnTransactionCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.returnTransaction(
      req.auth!,
      uuidParam.parse(req.params.id),
      returnTransactionSchema.parse(req.body),
    ),
  );
export const syncBatchCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.syncBatchTransactions(req.auth!, syncBatchSchema.parse(req.body)),
  );
