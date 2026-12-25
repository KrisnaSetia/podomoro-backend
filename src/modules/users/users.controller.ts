import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../utils/response";
import { createUserSchema, updateUserSchema } from "./users.schema";
import {
  createUser,
  deleteUser,
  listUsers,
  toggleUserActive,
  updateUser,
} from "./users.service";

const uuidParam = z.string().uuid();

export async function listUsersController(req: Request, res: Response) {
  sendSuccess(res, await listUsers(req.auth!.storeId));
}

export async function createUserController(req: Request, res: Response) {
  const input = createUserSchema.parse(req.body);
  sendSuccess(res, await createUser(req.auth!.storeId, input), 201);
}

export async function updateUserController(req: Request, res: Response) {
  const userId = uuidParam.parse(req.params.userId);
  const input = updateUserSchema.parse(req.body);
  sendSuccess(res, await updateUser(req.auth!.storeId, userId, input));
}

export async function toggleUserActiveController(req: Request, res: Response) {
  const userId = uuidParam.parse(req.params.userId);
  sendSuccess(res, await toggleUserActive(req.auth!.storeId, userId));
}

export async function deleteUserController(req: Request, res: Response) {
  const userId = uuidParam.parse(req.params.userId);
  sendSuccess(
    res,
    await deleteUser(req.auth!.storeId, req.auth!.userId, userId),
  );
}
