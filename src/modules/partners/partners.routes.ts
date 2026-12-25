import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import * as ctrl from "./partners.controller";

export const supplierCompaniesRouter = Router();
supplierCompaniesRouter.use(verifyAppAuth, requireRole("owner", "admin"));
supplierCompaniesRouter.get("/", ctrl.listCompaniesCtrl);
supplierCompaniesRouter.post("/", ctrl.createCompanyCtrl);
supplierCompaniesRouter.patch("/:id", ctrl.updateCompanyCtrl);
supplierCompaniesRouter.delete("/:id", ctrl.deleteCompanyCtrl);

export const suppliersRouter = Router();
suppliersRouter.use(verifyAppAuth, requireRole("owner", "admin"));
suppliersRouter.get("/", ctrl.listSuppliersCtrl);
suppliersRouter.post("/", ctrl.createSupplierCtrl);
suppliersRouter.patch("/:id", ctrl.updateSupplierCtrl);
suppliersRouter.delete("/:id", ctrl.deleteSupplierCtrl);

export const customersRouter = Router();
customersRouter.use(verifyAppAuth);
customersRouter.get(
  "/",
  requireRole("owner", "admin", "kasir"),
  ctrl.listCustomersCtrl,
);
customersRouter.post(
  "/",
  requireRole("owner", "admin", "kasir"),
  ctrl.createCustomerCtrl,
);
customersRouter.patch(
  "/:id",
  requireRole("owner", "admin"),
  ctrl.updateCustomerCtrl,
);
