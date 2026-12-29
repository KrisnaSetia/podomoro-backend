import { z } from "zod";

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
});

const unitInputSchema = z.object({
  id: z.string().optional(),
  label: z.string().trim().min(1).max(60),
  shortLabel: z.string().trim().min(1).max(24),
  baseReferenceLabel: z.string().trim().max(40).nullable().optional(),
  conversion: z.coerce.number().positive(),
  barcode: z.string().trim().max(64).nullable().optional(),
  price: z.coerce.number().min(0).default(0),
  costPrice: z.coerce.number().min(0).default(0),
  isMandatoryTemplate: z.boolean().default(false),
  isParentUnitRow: z.boolean().default(false),
});

const variantInputSchema = z.object({
  id: z.string().optional(),
  unitIndex: z.number().int().min(0), // indeks ke array units[]
  variantName: z.string().trim().min(1).max(80),
  barcode: z.string().trim().max(64).nullable().optional(),
  price: z.coerce.number().min(0),
  baseCost: z.coerce.number().min(0).default(0),
  isPriceOverridden: z.boolean().default(false),
});

const bundleInputSchema = z.object({
  id: z.string().optional(),
  unitIndex: z.number().int().min(0),
  label: z.string().trim().min(1).max(80),
  quantityInUnit: z.coerce.number().positive(),
  baseUnitsDeducted: z.coerce.number().positive(),
  price: z.coerce.number().min(0),
  normalPrice: z.coerce.number().min(0),
  costPrice: z.coerce.number().min(0).default(0),
});

const productFields = z.object({
  name: z.string().trim().min(2).max(180),
  brand: z.string().trim().max(80).nullable().optional(),
  barcode: z.string().trim().max(64).nullable().optional(),
  categoryId: z.string().uuid(),
  supplierId: z.string().uuid().nullable().optional(),
  imageUrl: z.string().url().nullable().optional(),
  isBulk: z.boolean().default(false),
  hasVariants: z.boolean().default(false),
  costStatus: z.enum(["set", "pending"]).default("set"),
  parentUnitConfig: z.record(z.string(), z.unknown()).nullable().optional(),
  minStockBase: z.coerce.number().min(0).default(0),
  units: z.array(unitInputSchema).min(1, "Minimal 1 satuan wajib diisi"),
  variants: z.array(variantInputSchema).default([]),
  bundles: z.array(bundleInputSchema).default([]),
});

const initialStockItemSchema = z.object({
  branchId: z.string().uuid(),
  variantName: z.string().trim().max(80).default(""),
  qtyBase: z.number().positive(),
});

export const createProductSchema = productFields.extend({
  initialStock: z.array(initialStockItemSchema).default([]),
});

// A partial patch must not reset flags, costs or prices through create defaults.
export const updateProductSchema = productFields.partial().extend({
  isBulk: z.boolean().optional(),
  hasVariants: z.boolean().optional(),
  costStatus: z.enum(["set", "pending"]).optional(),
  minStockBase: z.coerce.number().min(0).optional(),
  unitPriceMap: z.record(z.string().uuid(), z.number().positive()).optional(),
  variantName: z.string().trim().max(80).optional(),
  initialStock: z.array(initialStockItemSchema).optional(),
});

export const listProductsQuerySchema = z.object({
  search: z.string().trim().optional(),
  categoryId: z.string().uuid().optional(),
  activeOnly: z.enum(["true", "false"]).optional(),
});
