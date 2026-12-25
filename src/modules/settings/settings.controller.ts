import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../utils/response";
import {
  createDiscountPresetSchema,
  maxCustomAmountSchema,
  reviewFlagsQuerySchema,
  updateDiscountPresetSchema,
} from "./settings.schema";
import * as svc from "./settings.service";

const uuidParam = z.string().uuid();

export const listDiscountPresetsCtrl = async (req: Request, res: Response) =>
  sendSuccess(res, await svc.listDiscountPresets(req.auth!.storeId));

export const createDiscountPresetCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.createDiscountPreset(
      req.auth!.storeId,
      createDiscountPresetSchema.parse(req.body),
    ),
    201,
  );

export const updateDiscountPresetCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.updateDiscountPreset(
      req.auth!.storeId,
      uuidParam.parse(req.params.id),
      updateDiscountPresetSchema.parse(req.body),
    ),
  );

export const deleteDiscountPresetCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.deleteDiscountPreset(
      req.auth!.storeId,
      uuidParam.parse(req.params.id),
    ),
  );

export const updateMaxCustomAmountCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.updateMaxCustomAmount(
      req.auth!.storeId,
      maxCustomAmountSchema.parse(req.body),
    ),
  );

export const listAdminReviewFlagsCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.listAdminReviewFlags(
      req.auth!.storeId,
      reviewFlagsQuerySchema.parse(req.query),
    ),
  );

export const resolveAdminReviewFlagCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.resolveAdminReviewFlag(
      req.auth!.storeId,
      uuidParam.parse(req.params.id),
    ),
  );
