import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { registerStoreSchema } from "./stores.schema";
import { registerStore } from "./stores.service";

export async function registerStoreController(req: Request, res: Response) {
  const input = registerStoreSchema.parse(req.body);
  const result = await registerStore(req.supabaseUser!.authUserId, input);
  sendSuccess(res, result, 201);
}
