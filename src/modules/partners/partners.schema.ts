import { z } from "zod";

export const supplierCompanySchema = z.object({
  name: z.string().trim().min(2).max(140),
});

export const supplierSchema = z.object({
  companyId: z.string().uuid().nullable().optional(),
  companyName: z.string().trim().min(2).max(140),
  salesName: z.string().trim().min(2).max(120),
  whatsapp: z.string().trim().max(30).nullable().optional(),
  visitDays: z.string().trim().max(120).nullable().optional(),
  categories: z.array(z.string().trim().min(1)).default([]),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const updateSupplierSchema = supplierSchema.partial();

export const createCustomerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).nullable().optional(),
  type: z.enum(["Eceran", "Grosir", "Langganan"]).default("Eceran"),
  segment: z.enum(["Reguler", "Langganan", "VIP"]).default("Reguler"),
  originBranchId: z.string().uuid(),
  initialMonthlySpend: z.coerce.number().min(0).default(0),
});

export const updateCustomerSchema = createCustomerSchema
  .omit({ originBranchId: true })
  .partial()
  .extend({ isActive: z.boolean().optional() });
