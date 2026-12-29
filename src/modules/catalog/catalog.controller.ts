import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../utils/response";
import {
  categorySchema,
  createProductSchema,
  listProductsQuerySchema,
  updateProductSchema,
} from "./catalog.schema";
import * as svc from "./catalog.service";

const uuidParam = z.string().uuid();

export const listCategoriesCtrl = async (req: Request, res: Response) =>
  sendSuccess(res, await svc.listCategories(req.auth!.storeId));
export const createCategoryCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.createCategory(req.auth!.storeId, categorySchema.parse(req.body)),
    201,
  );
export const renameCategoryCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.renameCategory(
      req.auth!.storeId,
      uuidParam.parse(req.params.id),
      categorySchema.parse(req.body).name,
    ),
  );

export const deleteCategoryCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.deleteCategory(req.auth!.storeId, uuidParam.parse(req.params.id)),
  );

export const listProductsCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.listProducts(
      req.auth!.storeId,
      req.auth!.role,
      listProductsQuerySchema.parse(req.query),
    ),
  );
export const createProductCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.createProduct(
      req.auth!.storeId,
      createProductSchema.parse(req.body),
      req.auth!.userId,
    ),
    201,
  );
export const updateProductCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.updateProduct(
      req.auth!.storeId,
      uuidParam.parse(req.params.productId),
      updateProductSchema.parse(req.body),
      req.auth!.userId,
    ),
  );
export const toggleProductActiveCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.toggleProductActive(
      req.auth!.storeId,
      uuidParam.parse(req.params.productId),
    ),
  );
export const deleteProductCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.deleteProduct(
      req.auth!.storeId,
      uuidParam.parse(req.params.productId),
    ),
  );
