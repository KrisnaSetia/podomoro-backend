import { z } from "zod";

export const transferRequestSchema = z.object({
  fromBranchId: z.string().uuid(),
  requestedBaseUnits: z.coerce.number().positive().optional(),
});

export const checkoutItemSchema = z.object({
  productId: z.string().uuid().nullable().optional(),
  unitId: z.string().trim().max(64).nullable().optional(),
  variantId: z.string().uuid().nullable().optional(),
  bundleId: z.string().uuid().nullable().optional(),
  itemName: z.string().trim().min(1).max(180).optional(),
  qty: z.coerce.number().positive(),
  unitPrice: z.coerce.number().positive(),
  weighed: z.boolean().optional(),
  isCustom: z.boolean().optional().default(false),
  isBundle: z.boolean().optional().default(false),
  isNegotiated: z.boolean().optional().default(false),
  negotiatedPackQty: z.coerce.number().positive().nullable().optional(),
  negotiatedPackPrice: z.coerce.number().positive().nullable().optional(),
  transferRequest: transferRequestSchema.nullable().optional(),
});

export const checkoutDiscountSchema = z.object({
  type: z.enum(["amount", "percent"]),
  value: z.coerce.number().min(0),
  label: z.string().trim().max(120).optional(),
});

// Transfer / QRIS is paused for new payments. Keep the historic method on stored receipts.
const availablePaymentMethod = z
  .enum(["tunai", "transfer_qris"])
  .refine((method) => method === "tunai", "Transfer / QRIS belum tersedia.");

export const createPosTransactionSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid(),
  paymentMethod: availablePaymentMethod,
  amountPaid: z.coerce.number().min(0),
  referenceNumber: z.string().trim().max(80).nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
  discount: checkoutDiscountSchema.nullable().optional(),
  pin: z.string().regex(/^\d{4,6}$/, "PIN harus 4-6 digit angka."),
  items: z.array(checkoutItemSchema).min(1),
});

export const listTransactionsQuerySchema = z.object({
  beforeId: z.string().uuid().optional(),
  pageSize: z.coerce.number().int().min(1).max(200).default(200),
  branchId: z.string().uuid().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().trim().optional(),
});

export const reviseTransactionSchema = z.object({
  addedItems: z.array(checkoutItemSchema).min(1),
  additionalPaymentMethod: availablePaymentMethod,
  additionalPaid: z.coerce.number().min(0),
  referenceNumber: z.string().trim().max(80).nullable().optional(),
  pin: z.string().regex(/^\d{4,6}$/, "PIN harus 4-6 digit angka."),
});

export const returnItemSchema = z.object({
  transactionItemId: z.string().uuid(),
  returnQty: z.coerce.number().positive(),
});

export const returnTransactionSchema = z
  .object({
    reason: z.string().trim().min(2).max(500),
    isResellable: z.boolean().default(true),
    isFullVoid: z.boolean().default(false),
    items: z.array(returnItemSchema).default([]),
    pin: z.string().regex(/^\d{4,6}$/, "PIN harus 4-6 digit angka."),
  })
  .refine((data) => data.isFullVoid || data.items.length > 0, {
    message: "Minimal 1 item retur wajib dipilih jika bukan full void.",
    path: ["items"],
  });
export const offlineSyncTransactionSchema = z.object({
  id: z.string().uuid(),
  branchId: z.string().uuid(),
  receiptNumber: z.string().trim().min(1).max(40).optional(),
  paymentMethod: availablePaymentMethod,
  amountPaid: z.coerce.number().min(0),
  referenceNumber: z.string().trim().max(80).nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
  discount: checkoutDiscountSchema.nullable().optional(),
  offlineCreatedAt: z.string().datetime({ offset: true }).or(z.string().min(1)),
  cashierName: z.string().trim().min(1).max(120).optional(),
  items: z.array(checkoutItemSchema).min(1),
});

export const syncBatchSchema = z.object({
  transactions: z.array(offlineSyncTransactionSchema).max(100),
});
