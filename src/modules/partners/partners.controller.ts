import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../utils/response";
import {
  createCustomerSchema,
  supplierCompanySchema,
  supplierSchema,
  updateCustomerSchema,
  updateSupplierSchema,
} from "./partners.schema";
import * as svc from "./partners.service";

const uuidParam = z.string().uuid();

export const listCompaniesCtrl = async (req: Request, res: Response) =>
  sendSuccess(res, await svc.listSupplierCompanies(req.auth!.storeId));
export const createCompanyCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.createSupplierCompany(
      req.auth!.storeId,
      supplierCompanySchema.parse(req.body),
    ),
    201,
  );
export const updateCompanyCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.updateSupplierCompany(
      req.auth!.storeId,
      uuidParam.parse(req.params.id),
      supplierCompanySchema.parse(req.body),
    ),
  );
export const deleteCompanyCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.deleteSupplierCompany(
      req.auth!.storeId,
      uuidParam.parse(req.params.id),
    ),
  );

export const listSuppliersCtrl = async (req: Request, res: Response) =>
  sendSuccess(res, await svc.listSuppliers(req.auth!.storeId));
export const createSupplierCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.createSupplier(req.auth!.storeId, supplierSchema.parse(req.body)),
    201,
  );
export const updateSupplierCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.updateSupplier(
      req.auth!.storeId,
      uuidParam.parse(req.params.id),
      updateSupplierSchema.parse(req.body),
    ),
  );
export const deleteSupplierCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.deleteSupplier(req.auth!.storeId, uuidParam.parse(req.params.id)),
  );

export const listCustomersCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.listCustomers(req.auth!.storeId, req.auth!.role !== "kasir"),
  );
export const createCustomerCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.createCustomer(
      req.auth!.storeId,
      createCustomerSchema.parse(req.body),
    ),
    201,
  );
export const updateCustomerCtrl = async (req: Request, res: Response) =>
  sendSuccess(
    res,
    await svc.updateCustomer(
      req.auth!.storeId,
      uuidParam.parse(req.params.id),
      updateCustomerSchema.parse(req.body),
    ),
  );
