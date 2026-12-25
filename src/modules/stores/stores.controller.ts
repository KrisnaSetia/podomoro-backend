import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../utils/response";
import {
  createBranchSchema,
  registerStoreSchema,
  updateBranchSchema,
  updateBranchSettingsSchema,
  updateStoreSchema,
} from "./stores.schema";
import {
  createBranch,
  deleteBranch,
  getStoreWithBranches,
  listBranches,
  registerStore,
  updateBranch,
  updateBranchSettings,
  updateStore,
} from "./stores.service";

const uuidParam = z.string().uuid();

export async function registerStoreController(req: Request, res: Response) {
  const input = registerStoreSchema.parse(req.body);
  sendSuccess(
    res,
    await registerStore(req.supabaseUser!.authUserId, input),
    201,
  );
}

export async function getStoreController(req: Request, res: Response) {
  sendSuccess(res, await getStoreWithBranches(req.auth!.storeId));
}

export async function updateStoreController(req: Request, res: Response) {
  const input = updateStoreSchema.parse(req.body);
  sendSuccess(res, await updateStore(req.auth!.storeId, input));
}

export async function listBranchesController(req: Request, res: Response) {
  sendSuccess(res, await listBranches(req.auth!.storeId));
}

export async function createBranchController(req: Request, res: Response) {
  const input = createBranchSchema.parse(req.body);
  sendSuccess(res, await createBranch(req.auth!.storeId, input), 201);
}

export async function updateBranchController(req: Request, res: Response) {
  const branchId = uuidParam.parse(req.params.branchId);
  const input = updateBranchSchema.parse(req.body);
  sendSuccess(res, await updateBranch(req.auth!.storeId, branchId, input));
}

export async function deleteBranchController(req: Request, res: Response) {
  const branchId = uuidParam.parse(req.params.branchId);
  sendSuccess(res, await deleteBranch(req.auth!.storeId, branchId));
}

export async function updateBranchSettingsController(
  req: Request,
  res: Response,
) {
  const branchId = uuidParam.parse(req.params.branchId);
  const input = updateBranchSettingsSchema.parse(req.body);
  sendSuccess(res, await updateBranchSettings(req.auth!, branchId, input));
}
