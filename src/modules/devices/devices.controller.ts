import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../utils/response";
import {
  activateDeviceSchema,
  bindOwnerDeviceSchema,
  createActivationCodeSchema,
  listDevicesQuerySchema,
} from "./devices.schema";
import {
  activateDevice,
  bindOwnerDevice,
  createActivationCode,
  deleteActivationCode,
  getMyDeviceAccounts,
  listActivationCodes,
  listDevices,
  revokeDevice,
} from "./devices.service";

const uuidParam = z.string().uuid();

export async function bindOwnerDeviceController(req: Request, res: Response) {
  const input = bindOwnerDeviceSchema.parse(req.body);
  const result = await bindOwnerDevice(req.supabaseUser!.authUserId, input);
  sendSuccess(res, result, 201);
}

export async function activateDeviceController(req: Request, res: Response) {
  const input = activateDeviceSchema.parse(req.body);
  const result = await activateDevice(input);
  sendSuccess(res, result, 201);
}

export async function getMyDeviceAccountsController(
  req: Request,
  res: Response,
) {
  const result = await getMyDeviceAccounts(req.deviceAuth!);
  sendSuccess(res, result);
}

export async function revokeMyDeviceController(req: Request, res: Response) {
  const result = await revokeDevice(
    req.deviceAuth!.storeId,
    req.deviceAuth!.deviceId,
  );
  sendSuccess(res, result);
}

export async function listDevicesController(req: Request, res: Response) {
  const query = listDevicesQuerySchema.parse(req.query);
  const result = await listDevices(req.auth!.storeId, query);
  sendSuccess(res, result);
}

export async function revokeDeviceController(req: Request, res: Response) {
  const deviceId = uuidParam.parse(req.params.deviceId);
  const result = await revokeDevice(req.auth!.storeId, deviceId);
  sendSuccess(res, result);
}

export async function listActivationCodesController(
  req: Request,
  res: Response,
) {
  const result = await listActivationCodes(req.auth!.storeId);
  sendSuccess(res, result);
}

export async function createActivationCodeController(
  req: Request,
  res: Response,
) {
  const input = createActivationCodeSchema.parse(req.body);
  const result = await createActivationCode(req.auth!, input);
  sendSuccess(res, result, 201);
}

export async function deleteActivationCodeController(
  req: Request,
  res: Response,
) {
  const id = uuidParam.parse(req.params.id);
  const result = await deleteActivationCode(req.auth!.storeId, id);
  sendSuccess(res, result);
}
