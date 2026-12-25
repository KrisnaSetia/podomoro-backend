import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { accountLoginSchema, verifyPinSchema } from "./auth.schema";
import {
  accountLogin,
  getOwnerContext,
  logout,
  verifyPin,
} from "./auth.service";

export async function ownerContextController(req: Request, res: Response) {
  const result = await getOwnerContext(req.supabaseUser!.authUserId);
  sendSuccess(res, result);
}

export async function accountLoginController(req: Request, res: Response) {
  const input = accountLoginSchema.parse(req.body);
  const result = await accountLogin(req.deviceAuth!, input);
  sendSuccess(res, result);
}

export async function verifyPinController(req: Request, res: Response) {
  const input = verifyPinSchema.parse(req.body);
  const result = await verifyPin(req.auth!, input);
  sendSuccess(res, result);
}

export async function logoutController(req: Request, res: Response) {
  const result = await logout(req.auth!);
  sendSuccess(res, result);
}
