import { z } from "zod";

export const stocksQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
});

export const movementsQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(200),
});

export const transfersQuerySchema = z.object({
  status: z.enum(["BERHASIL", "REFUND"]).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(200),
});

export const receiveStockSchema = z.object({
  branchId: z.string().uuid(),
  productId: z.string().uuid(),
  variantName: z.string().trim().max(80).default(""),
  unitId: z.string().uuid(),
  qty: z.coerce.number().positive("Jumlah penerimaan harus > 0"),
  purchaseTotalCost: z.coerce
    .number()
    .min(0, "Total biaya beli tidak boleh negatif"),
  note: z.string().trim().max(500).optional(),
});
