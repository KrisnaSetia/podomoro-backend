import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { posLockBranchSchema, releasePosLockSchema } from "./posLocks.schema";
import {
  acquirePosLock,
  heartbeatPosLock,
  listPosLocks,
  releasePosLock,
} from "./posLocks.service";

export async function listPosLocksController(req: Request, res: Response) {
  const result = await listPosLocks(req.auth!.storeId);
  sendSuccess(res, result);
}

export async function acquirePosLockController(req: Request, res: Response) {
  const { branchId } = posLockBranchSchema.parse(req.body);
  const result = await acquirePosLock(req.auth!, branchId);
  sendSuccess(res, result);
}

export async function heartbeatPosLockController(req: Request, res: Response) {
  const { branchId } = posLockBranchSchema.parse(req.body);
  const result = await heartbeatPosLock(req.auth!, branchId);
  sendSuccess(res, result);
}

export async function releasePosLockController(req: Request, res: Response) {
  const { branchId } = releasePosLockSchema.parse(req.body ?? {});
  const result = await releasePosLock(req.auth!, branchId);
  sendSuccess(res, result);
}
