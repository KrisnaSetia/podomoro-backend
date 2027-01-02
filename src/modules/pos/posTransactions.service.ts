import crypto from "node:crypto";
import { and, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../../config/db";
import {
  branches,
  customers,
  productBundles,
  posBranchLocks,
  products,
  productUnits,
  productVariants,
  stockMovements,
  stocks,
  stockTransfers,
  stores,
  transactionItems,
  transactionReturns,
  transactions,
  users,
  adminReviewFlags,
} from "../../db/schema";
import {
  calculateCartTotals,
  evaluateCartDiscountGuard,
  evaluateNegotiatedPrice,
  type DomainCartItem,
} from "../../domain/pricingGuard";
import {
  calculateBaseUnitsDeducted,
  computeUnitCostFromBase,
  roundCostPrecision,
  toNumber,
} from "../../domain/unitConversion";
import type { AppAuthContext, UserRole } from "../../types/express";
import { AppError } from "../../utils/appError";
import { LOCK_TTL_MS } from "./posLocks.service";
import type {
  checkoutItemSchema,
  createPosTransactionSchema,
  listTransactionsQuerySchema,
  returnTransactionSchema,
  reviseTransactionSchema,
  syncBatchSchema,
} from "./posTransactions.schema";

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type CheckoutItemInput = z.infer<typeof checkoutItemSchema>;

interface ResolvedCheckoutItem {
  productId: string | null;
  unitId: string | null;
  variantId: string | null;
  variantName: string;
  itemName: string;
  unitLabel: string | null;
  unitConversion: number;
  qty: number;
  unitPrice: number;
  standardUnitPrice: number;
  internalUnitCost: number;
  baseUnitsPerQty: number;
  deductBaseUnits: number;
  isCustom: boolean;
  isBulk: boolean;
  isBundle: boolean;
  isNegotiated: boolean;
  isPendingCost: boolean;
  negotiatedPackQty: number | null;
  negotiatedPackPrice: number | null;
  transferFromBranchId: string | null;
  transferRequestedBaseUnits: number;
}

const RECEIPT_ONLINE_FIRST_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const RECEIPT_OFFLINE_FIRST_CHARS = "23456789";
const RECEIPT_RANDOM_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function formatWibDateYYYYMMDD(date = new Date()): string {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(safeDate);
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${year}${month}${day}`;
}

export function generateReceiptNumber(
  branchShortCode: string,
  mode: "online" | "offline" = "online",
  now = new Date(),
): string {
  const code = (branchShortCode.trim() || "CB").toUpperCase();
  const datePart = formatWibDateYYYYMMDD(now);
  const firstAlphabet =
    mode === "offline"
      ? RECEIPT_OFFLINE_FIRST_CHARS
      : RECEIPT_ONLINE_FIRST_CHARS;
  const firstChar = firstAlphabet[crypto.randomInt(firstAlphabet.length)];
  let rest = "";
  for (let i = 0; i < 5; i += 1) {
    rest += RECEIPT_RANDOM_CHARS[crypto.randomInt(RECEIPT_RANDOM_CHARS.length)];
  }
  return `INV-${code}-${datePart}-${firstChar}${rest}`;
}

export function generateTransferCode(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `TRF-${datePart}-${rand}`;
}

function stripCostForKasir<
  T extends { internalUnitCost?: string | number | null },
>(items: T[], role: UserRole) {
  if (role !== "kasir") return items;
  return items.map(({ internalUnitCost: _hidden, ...rest }) => rest);
}

/**
 * Resolve item dari database agar harga standar, konversi, dan HPP 100% server-side.
 */
export async function resolveCheckoutItems(
  tx: DbTx,
  storeId: string,
  maxCustomAmount: number,
  rawItems: CheckoutItemInput[],
  options?: {
    allowCustomOverLimit?: boolean;
    onCustomOverLimit?: (info: {
      itemName: string;
      lineTotal: number;
      maxCustomAmount: number;
    }) => void;
  },
): Promise<ResolvedCheckoutItem[]> {
  const resolved: ResolvedCheckoutItem[] = [];

  for (const raw of rawItems) {
    if (raw.isCustom) {
      if (!raw.itemName) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Item custom wajib memiliki nama (itemName).",
        );
      }
      const lineTotal = Math.round(raw.qty * raw.unitPrice);
      if (lineTotal > maxCustomAmount) {
        if (options?.allowCustomOverLimit) {
          options.onCustomOverLimit?.({
            itemName: raw.itemName,
            lineTotal,
            maxCustomAmount,
          });
        } else {
          throw new AppError(
            400,
            "BUSINESS_RULE_VIOLATION",
            `Nominal item custom (${lineTotal}) melebihi batas maksimal toko (${maxCustomAmount}).`,
          );
        }
      }
      resolved.push({
        productId: null,
        unitId: raw.unitId ?? "custom",
        variantId: null,
        variantName: "",
        itemName: raw.itemName,
        unitLabel: "Custom",
        unitConversion: 0,
        qty: raw.qty,
        unitPrice: raw.unitPrice,
        standardUnitPrice: raw.unitPrice,
        internalUnitCost: 0,
        baseUnitsPerQty: 0,
        deductBaseUnits: 0,
        isCustom: true,
        isBulk: false,
        isBundle: false,
        isNegotiated: false,
        isPendingCost: false,
        negotiatedPackQty: null,
        negotiatedPackPrice: null,
        transferFromBranchId: null,
        transferRequestedBaseUnits: 0,
      });
      continue;
    }

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!raw.productId || !raw.unitId || !uuidRegex.test(raw.unitId)) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Item reguler wajib menyertakan productId dan unitId (UUID valid).",
      );
    }

    const [product] = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.id, raw.productId),
          eq(products.storeId, storeId),
          eq(products.isActive, true),
        ),
      )
      .limit(1);

    if (!product) {
      throw new AppError(
        404,
        "NOT_FOUND",
        `Produk tidak ditemukan atau nonaktif (${raw.productId}).`,
      );
    }

    const [unit] = await tx
      .select()
      .from(productUnits)
      .where(
        and(
          eq(productUnits.id, raw.unitId),
          eq(productUnits.productId, product.id),
        ),
      )
      .limit(1);

    if (!unit) {
      throw new AppError(
        404,
        "NOT_FOUND",
        `Satuan produk tidak ditemukan (${raw.unitId}).`,
      );
    }

    let variantName = "";
    let standardUnitPrice = toNumber(unit.price);
    let internalUnitCost = toNumber(unit.costPrice);
    let baseUnitsPerQty = toNumber(unit.conversion);
    let unitLabel = unit.label;

    if (raw.variantId) {
      const [variant] = await tx
        .select()
        .from(productVariants)
        .where(
          and(
            eq(productVariants.id, raw.variantId),
            eq(productVariants.productId, product.id),
          ),
        )
        .limit(1);

      if (!variant) {
        throw new AppError(
          404,
          "NOT_FOUND",
          `Varian produk tidak ditemukan (${raw.variantId}).`,
        );
      }

      variantName = variant.variantName;
      if (toNumber(variant.price) > 0) {
        standardUnitPrice = toNumber(variant.price);
      }
      if (toNumber(variant.baseCost) > 0) {
        internalUnitCost = computeUnitCostFromBase(
          toNumber(variant.baseCost),
          baseUnitsPerQty,
        );
      }
    }

    if (raw.weighed) {
      if (!product.isBulk || raw.isBundle)
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Barang bukan produk curah.",
        );
      standardUnitPrice = Math.round(
        (standardUnitPrice * 1000) / baseUnitsPerQty,
      );
      internalUnitCost = (internalUnitCost * 1000) / baseUnitsPerQty;
      baseUnitsPerQty = 1000;
      unitLabel = "KG";
    }
    let bundleBaseUnitsDeducted: number | undefined;
    if (raw.isBundle && raw.bundleId) {
      const [bundle] = await tx
        .select()
        .from(productBundles)
        .where(
          and(
            eq(productBundles.id, raw.bundleId),
            eq(productBundles.productId, product.id),
          ),
        )
        .limit(1);

      if (!bundle) {
        throw new AppError(
          404,
          "NOT_FOUND",
          `Bundle produk tidak ditemukan (${raw.bundleId}).`,
        );
      }

      unitLabel = bundle.label;
      standardUnitPrice = toNumber(bundle.price);
      internalUnitCost = toNumber(bundle.costPrice);
      bundleBaseUnitsDeducted = toNumber(bundle.baseUnitsDeducted);
      baseUnitsPerQty = bundleBaseUnitsDeducted;
    }

    const isPendingCost =
      product.costStatus === "pending" || internalUnitCost <= 0;

    let effectiveQty = raw.qty;
    let effectiveUnitPrice = standardUnitPrice;
    let negotiatedPackPrice = raw.negotiatedPackPrice ?? null;

    if (
      raw.weighed &&
      raw.nominalAmount !== undefined &&
      raw.nominalAmount !== null &&
      raw.nominalAmount > 0 &&
      !raw.isNegotiated
    ) {
      if (standardUnitPrice <= 0) {
        throw new AppError(
          400,
          "BUSINESS_RULE_VIOLATION",
          `${product.name}: Harga patokan per kg belum diatur.`,
        );
      }
      const nominalTotal = Math.round(raw.nominalAmount);
      effectiveQty = Number((nominalTotal / standardUnitPrice).toFixed(3));
      if (effectiveQty <= 0) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Nominal terlalu kecil untuk berat timbangan.",
        );
      }
      effectiveUnitPrice = roundCostPrecision(nominalTotal / effectiveQty, 2);
      standardUnitPrice = effectiveUnitPrice;
      negotiatedPackPrice = nominalTotal;
    }

    if (raw.isNegotiated) {
      const negoCheck = evaluateNegotiatedPrice(
        raw.unitPrice,
        standardUnitPrice,
        internalUnitCost,
        isPendingCost,
      );
      if (negoCheck.status === "blocked") {
        throw new AppError(
          400,
          "BUSINESS_RULE_VIOLATION",
          `${product.name}: ${negoCheck.message}`,
        );
      }
      effectiveUnitPrice = raw.unitPrice;
    }

    const deductBaseUnits = calculateBaseUnitsDeducted({
      qty: effectiveQty,
      conversion: baseUnitsPerQty,
      isBundle: raw.isBundle,
      bundleBaseUnitsDeducted,
    });

    resolved.push({
      productId: product.id,
      unitId: unit.id,
      variantId: raw.variantId ?? null,
      variantName,
      itemName: product.name,
      unitLabel,
      unitConversion: baseUnitsPerQty,
      qty: effectiveQty,
      unitPrice: effectiveUnitPrice,
      standardUnitPrice,
      internalUnitCost,
      baseUnitsPerQty,
      deductBaseUnits,
      isCustom: false,
      isBulk: Boolean(raw.weighed),
      isBundle: raw.isBundle,
      isNegotiated: raw.isNegotiated,
      isPendingCost,
      negotiatedPackQty: raw.negotiatedPackQty ?? null,
      negotiatedPackPrice,
      transferFromBranchId: raw.transferRequest?.fromBranchId ?? null,
      transferRequestedBaseUnits: raw.transferRequest?.requestedBaseUnits ?? 0,
    });
  }

  return resolved;
}

/**
 * Kunci seluruh baris `stocks` yang terlibat dengan urutan deterministik
 * (branchId -> productId -> variantName) untuk mencegah deadlock.
 */
export async function lockInvolvedStocks(
  tx: DbTx,
  storeId: string,
  keys: { branchId: string; productId: string; variantName: string }[],
) {
  const uniqueMap = new Map<
    string,
    { branchId: string; productId: string; variantName: string }
  >();
  for (const k of keys) {
    uniqueMap.set(`${k.branchId}:${k.productId}:${k.variantName}`, k);
  }

  const sortedKeys = Array.from(uniqueMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => v);

  const stockMap = new Map<string, { id: string; qtyBase: number }>();

  for (const key of sortedKeys) {
    await tx
      .insert(stocks)
      .values({
        storeId,
        branchId: key.branchId,
        productId: key.productId,
        variantName: key.variantName,
        qtyBase: "0",
      })
      .onConflictDoNothing();

    const [row] = await tx
      .select()
      .from(stocks)
      .where(
        and(
          eq(stocks.storeId, storeId),
          eq(stocks.branchId, key.branchId),
          eq(stocks.productId, key.productId),
          eq(stocks.variantName, key.variantName),
        ),
      )
      .for("update");

    if (row) {
      stockMap.set(`${key.branchId}:${key.productId}:${key.variantName}`, {
        id: row.id,
        qtyBase: toNumber(row.qtyBase),
      });
    }
  }

  return stockMap;
}

async function resolveSessionActor(auth: AppAuthContext): Promise<{
  id: string;
  fullName: string;
  role: UserRole;
}> {
  const [user] = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      role: users.role,
      isActive: users.isActive,
    })
    .from(users)
    .where(and(eq(users.id, auth.userId), eq(users.storeId, auth.storeId)))
    .limit(1);

  if (!user || !user.isActive) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Sesi akun tidak valid atau akun telah dinonaktifkan.",
    );
  }

  return {
    id: user.id,
    fullName: user.fullName,
    role: user.role as UserRole,
  };
}

export async function createPosTransaction(
  auth: AppAuthContext,
  input: z.infer<typeof createPosTransactionSchema>,
) {
  const targetBranchId = auth.role === "owner" ? input.branchId : auth.branchId;

  // 1. Ambil aktor transaksi dari sesi login aktif (tanpa input PIN ulang)
  const actor = await resolveSessionActor(auth);
  const loggedInUser = { fullName: actor.fullName };

  return db.transaction(async (tx) => {
    // Repeat a confirmed receipt after a lost response without reapplying stock changes.
    if (input.id) {
      const [prior] = await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.storeId, auth.storeId),
            eq(transactions.id, input.id),
          ),
        )
        .limit(1);
      if (prior) {
        if (
          prior.branchId !== targetBranchId ||
          prior.cashierUserId !== actor.id ||
          prior.paymentMethod !== input.paymentMethod ||
          toNumber(prior.amountPaid) !== input.amountPaid ||
          prior.customerId !== (input.customerId ?? null)
        )
          throw new AppError(
            409,
            "CONFLICT",
            "ID pembayaran sudah digunakan. Periksa riwayat transaksi.",
          );
        const items = await tx
          .select()
          .from(transactionItems)
          .where(eq(transactionItems.transactionId, prior.id));
        const transfers = await tx
          .select()
          .from(stockTransfers)
          .where(
            and(
              eq(stockTransfers.storeId, auth.storeId),
              eq(stockTransfers.transactionId, prior.id),
            ),
          );
        return {
          transaction: { ...prior, items: stripCostForKasir(items, auth.role) },
          transfers,
        };
      }
    }
    const [held] = await tx
      .select()
      .from(posBranchLocks)
      .where(
        and(
          eq(posBranchLocks.storeId, auth.storeId),
          eq(posBranchLocks.branchId, targetBranchId),
        ),
      )
      .limit(1);
    if (
      held &&
      held.lastHeartbeatAt.getTime() > Date.now() - LOCK_TTL_MS &&
      (held.deviceId !== auth.deviceId || held.userId !== auth.userId)
    )
      throw new AppError(
        409,
        "POS_BRANCH_LOCKED",
        "Cabang sedang digunakan oleh kasir lain.",
      );
    // 2. Validasi store, branch, dan customer (opsional)
    const [[store], [branch]] = await Promise.all([
      tx.select().from(stores).where(eq(stores.id, auth.storeId)).limit(1),
      tx
        .select()
        .from(branches)
        .where(
          and(
            eq(branches.id, targetBranchId),
            eq(branches.storeId, auth.storeId),
            eq(branches.isActive, true),
          ),
        )
        .limit(1),
    ]);

    if (!store) {
      throw new AppError(404, "NOT_FOUND", "Toko tidak ditemukan.");
    }
    if (!branch) {
      throw new AppError(404, "NOT_FOUND", "Cabang aktif tidak ditemukan.");
    }

    if (input.customerId) {
      const [cust] = await tx
        .select({ id: customers.id })
        .from(customers)
        .where(
          and(
            eq(customers.id, input.customerId),
            eq(customers.storeId, auth.storeId),
          ),
        )
        .limit(1);
      if (!cust) {
        throw new AppError(404, "NOT_FOUND", "Pelanggan tidak ditemukan.");
      }
    }

    // 3. Resolve item & validasi harga/nego/custom limit server-side
    const resolvedItems = await resolveCheckoutItems(
      tx,
      auth.storeId,
      toNumber(store.maxCustomAmount),
      input.items,
    );

    // 4. Hitung total & jalankan Margin Guard + batas diskon Kasir 10%
    const domainItems: DomainCartItem[] = resolvedItems.map((item) => ({
      name: item.itemName,
      qty: item.qty,
      unitPrice: item.unitPrice,
      standardUnitPrice: item.standardUnitPrice,
      internalUnitCost: item.internalUnitCost,
      baseUnitsPerQty: item.baseUnitsPerQty,
      isCustom: item.isCustom,
      isBulk: item.isBulk,
      isPendingCost: item.isPendingCost,
    }));

    const totals = calculateCartTotals(domainItems, input.discount ?? null);
    const discountGuard = evaluateCartDiscountGuard(
      domainItems,
      input.discount ?? null,
      actor.role,
    );

    if (!discountGuard.allowed) {
      throw new AppError(400, "BUSINESS_RULE_VIOLATION", discountGuard.reason, {
        violatedItemNames: discountGuard.violatedItemNames,
        exceedsKasirCap: discountGuard.exceedsKasirCap,
      });
    }

    if (input.amountPaid < totals.total) {
      throw new AppError(
        400,
        "BUSINESS_RULE_VIOLATION",
        "Nominal pembayaran kurang dari total belanja.",
      );
    }

    // 5. Validasi cabang asal untuk semua transferRequest & kunci stok (FOR UPDATE)
    const lockKeys: {
      branchId: string;
      productId: string;
      variantName: string;
    }[] = [];

    for (const item of resolvedItems) {
      if (item.isCustom || !item.productId) continue;
      lockKeys.push({
        branchId: targetBranchId,
        productId: item.productId,
        variantName: item.variantName,
      });

      if (item.transferFromBranchId) {
        if (item.transferFromBranchId === targetBranchId) {
          throw new AppError(
            400,
            "BUSINESS_RULE_VIOLATION",
            "Cabang asal transfer tidak boleh sama dengan cabang tujuan.",
          );
        }
        const [srcBranch] = await tx
          .select({ id: branches.id })
          .from(branches)
          .where(
            and(
              eq(branches.id, item.transferFromBranchId),
              eq(branches.storeId, auth.storeId),
              eq(branches.isActive, true),
            ),
          )
          .limit(1);
        if (!srcBranch) {
          throw new AppError(
            404,
            "NOT_FOUND",
            "Cabang asal transfer tidak ditemukan.",
          );
        }
        lockKeys.push({
          branchId: item.transferFromBranchId,
          productId: item.productId,
          variantName: item.variantName,
        });
      }
    }

    const stockMap = await lockInvolvedStocks(tx, auth.storeId, lockKeys);

    // 6. Insert header transaksi dulu (agar transactionId tersedia utk FK stock_transfers)
    const receiptNumber = generateReceiptNumber(branch.shortCode);
    const changeAmount = roundCostPrecision(input.amountPaid - totals.total, 2);

    const [createdTx] = await tx
      .insert(transactions)
      .values({
        ...(input.id ? { id: input.id } : {}),
        storeId: auth.storeId,
        branchId: targetBranchId,
        receiptNumber,
        cashierUserId: actor.id,
        cashierName: actor.fullName,
        loggedInCashierName: loggedInUser?.fullName ?? actor.fullName,
        customerId: input.customerId ?? null,
        subtotal: totals.subtotal.toFixed(2),
        discountAmount: totals.discountAmount.toFixed(2),
        discountLabel: input.discount?.label ?? null,
        totalSavings: totals.totalSavings.toFixed(2),
        total: totals.total.toFixed(2),
        paymentMethod: input.paymentMethod,
        amountPaid: input.amountPaid.toFixed(2),
        changeAmount: changeAmount.toFixed(2),
        referenceNumber: input.referenceNumber ?? null,
        revisionCount: 1,
        status: "lunas",
        syncedAt: new Date(),
      })
      .returning();

    // 7. Mutasi stok (Auto-Transfer + Penjualan) dalam 1 transaksi ACID
    const createdTransfers = [];

    for (const item of resolvedItems) {
      if (item.isCustom || !item.productId) continue;

      const targetKey = `${targetBranchId}:${item.productId}:${item.variantName}`;
      const targetStock = stockMap.get(targetKey)!;

      // Auto-transfer bila ada transferRequest
      if (item.transferFromBranchId) {
        const srcKey = `${item.transferFromBranchId}:${item.productId}:${item.variantName}`;
        const srcStock = stockMap.get(srcKey)!;

        const transferBase =
          item.transferRequestedBaseUnits > 0
            ? item.transferRequestedBaseUnits
            : Math.max(
                0,
                roundCostPrecision(
                  item.deductBaseUnits - targetStock.qtyBase,
                  4,
                ),
              );

        if (transferBase > 0) {
          if (srcStock.qtyBase < transferBase) {
            throw new AppError(
              400,
              "BUSINESS_RULE_VIOLATION",
              `Stok cabang asal tidak mencukupi untuk transfer ${item.itemName}.`,
            );
          }

          const transferCode = generateTransferCode();

          // a. transfer_keluar di cabang asal
          srcStock.qtyBase = roundCostPrecision(
            srcStock.qtyBase - transferBase,
            4,
          );
          await tx
            .update(stocks)
            .set({
              qtyBase: srcStock.qtyBase.toFixed(4),
              updatedAt: new Date(),
            })
            .where(eq(stocks.id, srcStock.id));

          await tx.insert(stockMovements).values({
            storeId: auth.storeId,
            branchId: item.transferFromBranchId,
            productId: item.productId,
            variantName: item.variantName,
            type: "transfer_keluar",
            deltaBase: (-transferBase).toFixed(4),
            balanceAfterBase: srcStock.qtyBase.toFixed(4),
            reference: transferCode,
            actorName: actor.fullName,
            note: `Auto-transfer POS ke cabang ${branch.name} (${receiptNumber})`,
          });

          // b. transfer_masuk di cabang tujuan
          targetStock.qtyBase = roundCostPrecision(
            targetStock.qtyBase + transferBase,
            4,
          );
          await tx
            .update(stocks)
            .set({
              qtyBase: targetStock.qtyBase.toFixed(4),
              updatedAt: new Date(),
            })
            .where(eq(stocks.id, targetStock.id));

          await tx.insert(stockMovements).values({
            storeId: auth.storeId,
            branchId: targetBranchId,
            productId: item.productId,
            variantName: item.variantName,
            type: "transfer_masuk",
            deltaBase: transferBase.toFixed(4),
            balanceAfterBase: targetStock.qtyBase.toFixed(4),
            reference: transferCode,
            actorName: actor.fullName,
            note: `Auto-transfer POS untuk nota ${receiptNumber}`,
          });

          // c. Catat stock_transfers status BERHASIL
          const transferQtyInUnit =
            item.unitConversion > 0
              ? roundCostPrecision(transferBase / item.unitConversion, 4)
              : transferBase;

          const [transferRow] = await tx
            .insert(stockTransfers)
            .values({
              storeId: auth.storeId,
              transferCode,
              transactionId: createdTx.id,
              receiptNumber,
              fromBranchId: item.transferFromBranchId,
              toBranchId: targetBranchId,
              productId: item.productId,
              variantName: item.variantName,
              unitId: item.unitId,
              unitLabel: item.unitLabel ?? "Unit",
              unitConversion: item.unitConversion.toFixed(4),
              qty: transferQtyInUnit.toFixed(4),
              totalBaseUnits: transferBase.toFixed(4),
              status: "BERHASIL",
              requestedBy: actor.fullName,
              note: `Auto-transfer saat checkout POS (${receiptNumber})`,
            })
            .returning();

          createdTransfers.push(transferRow);
          item.transferRequestedBaseUnits = transferBase;
        }
      }

      // Cek & potong stok penjualan di cabang aktif
      if (targetStock.qtyBase < item.deductBaseUnits) {
        throw new AppError(
          400,
          "BUSINESS_RULE_VIOLATION",
          `Stok ${item.itemName} di cabang ${branch.name} tidak mencukupi.`,
        );
      }

      targetStock.qtyBase = roundCostPrecision(
        targetStock.qtyBase - item.deductBaseUnits,
        4,
      );
      await tx
        .update(stocks)
        .set({
          qtyBase: targetStock.qtyBase.toFixed(4),
          updatedAt: new Date(),
        })
        .where(eq(stocks.id, targetStock.id));

      await tx.insert(stockMovements).values({
        storeId: auth.storeId,
        branchId: targetBranchId,
        productId: item.productId,
        variantName: item.variantName,
        type: "penjualan",
        deltaBase: (-item.deductBaseUnits).toFixed(4),
        balanceAfterBase: targetStock.qtyBase.toFixed(4),
        reference: receiptNumber,
        actorName: actor.fullName,
      });
    }

    // 8. Insert transaction_items
    const insertedItems = await tx
      .insert(transactionItems)
      .values(
        resolvedItems.map((item) => ({
          transactionId: createdTx.id,
          productId: item.productId,
          unitId: item.unitId,
          variantId: item.variantId,
          variantName: item.variantName || null,
          itemName: item.itemName,
          unitLabel: item.unitLabel,
          qty: item.qty.toFixed(4),
          unitPrice: item.unitPrice.toFixed(2),
          standardUnitPrice: item.standardUnitPrice.toFixed(2),
          internalUnitCost: item.internalUnitCost.toFixed(4),
          baseUnitsPerQty: item.baseUnitsPerQty.toFixed(4),
          isCustom: item.isCustom,
          isBulk: item.isBulk,
          isBundle: item.isBundle,
          isNegotiated: item.isNegotiated,
          negotiatedPackQty:
            item.negotiatedPackQty !== null
              ? item.negotiatedPackQty.toFixed(4)
              : null,
          negotiatedPackPrice:
            item.negotiatedPackPrice !== null
              ? item.negotiatedPackPrice.toFixed(2)
              : null,
          transferFromBranchId: item.transferFromBranchId,
          transferRequestedBaseUnits:
            item.transferRequestedBaseUnits.toFixed(4),
        })),
      )
      .returning();

    return {
      transaction: {
        ...createdTx,
        items: stripCostForKasir(insertedItems, auth.role),
      },
      transfers: createdTransfers,
    };
  });
}

export async function listTransactions(
  auth: AppAuthContext,
  query: z.infer<typeof listTransactionsQuerySchema>,
) {
  const conds = [eq(transactions.storeId, auth.storeId)];

  if (auth.role === "kasir") {
    conds.push(eq(transactions.branchId, auth.branchId));
  } else if (query.branchId) {
    conds.push(eq(transactions.branchId, query.branchId));
  }

  const soldAt = sql`coalesce(${transactions.offlineCreatedAt},${transactions.createdAt})`;
  if (query.beforeId) {
    // Read the date from the cursor row to preserve PostgreSQL sub-millisecond precision.
    const branchGuard =
      auth.role === "kasir"
        ? sql`and cursor_row.branch_id = ${auth.branchId}`
        : sql``;
    conds.push(sql`(${soldAt}, ${transactions.id}) < (
      select coalesce(cursor_row.offline_created_at,cursor_row.created_at), cursor_row.id
      from ${transactions} as cursor_row where cursor_row.id = ${query.beforeId}
      and cursor_row.store_id = ${auth.storeId} ${branchGuard}
    )`);
  }
  if (query.from) {
    conds.push(gte(soldAt, new Date(query.from).toISOString()));
  }
  if (query.to) {
    const toDate = /^\d{4}-\d{2}-\d{2}$/.test(query.to)
      ? new Date(`${query.to}T23:59:59.999Z`)
      : new Date(query.to);
    conds.push(lte(soldAt, toDate.toISOString()));
  }
  if (query.search) {
    const q = `%${query.search}%`;
    conds.push(
      or(
        ilike(transactions.receiptNumber, q),
        ilike(transactions.cashierName, q),
      )!,
    );
  }

  const whereClause = and(...conds);
  const usePageMode = query.page !== undefined && !query.beforeId;
  const currentPage = query.page ?? 1;
  const offset = usePageMode ? (currentPage - 1) * query.pageSize : 0;

  let rows: (typeof transactions.$inferSelect)[];
  let total: number | undefined;
  let hasMore = false;

  if (usePageMode) {
    const [[countRow], pagedRows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(transactions)
        .where(whereClause),
      db
        .select()
        .from(transactions)
        .where(whereClause)
        .orderBy(desc(soldAt), desc(transactions.id))
        .limit(query.pageSize)
        .offset(offset),
    ]);
    rows = pagedRows;
    total = Number(countRow?.count ?? 0);
    hasMore = offset + rows.length < total;
  } else {
    rows = await db
      .select()
      .from(transactions)
      .where(whereClause)
      .orderBy(desc(soldAt), desc(transactions.id))
      .limit(query.pageSize + 1);
    hasMore = rows.length > query.pageSize;
    if (hasMore) rows.pop();
  }

  if (rows.length === 0) {
    return {
      transactions: [],
      nextCursor: null,
      page: currentPage,
      pageSize: query.pageSize,
      ...(total !== undefined ? { total } : {}),
      hasMore: false,
    };
  }

  const txIds = rows.map((r) => r.id);
  const [allItems, allReturns] = await Promise.all([
    db
      .select()
      .from(transactionItems)
      .where(inArray(transactionItems.transactionId, txIds)),
    db
      .select()
      .from(transactionReturns)
      .where(inArray(transactionReturns.transactionId, txIds))
      .orderBy(desc(transactionReturns.createdAt)),
  ]);

  const itemsByTx = new Map<string, typeof allItems>();
  for (const item of allItems) {
    const list = itemsByTx.get(item.transactionId) ?? [];
    list.push(item);
    itemsByTx.set(item.transactionId, list);
  }

  const returnsByTx = new Map<string, typeof allReturns>();
  for (const ret of allReturns) {
    const list = returnsByTx.get(ret.transactionId) ?? [];
    list.push(ret);
    returnsByTx.set(ret.transactionId, list);
  }

  return {
    nextCursor: hasMore ? rows[rows.length - 1].id : null,
    page: currentPage,
    pageSize: query.pageSize,
    ...(total !== undefined ? { total } : {}),
    hasMore,
    transactions: rows.map((row) => ({
      ...row,
      items: stripCostForKasir(itemsByTx.get(row.id) ?? [], auth.role),
      returns: returnsByTx.get(row.id) ?? [],
    })),
  };
}

export async function reviseTransaction(
  auth: AppAuthContext,
  transactionId: string,
  input: z.infer<typeof reviseTransactionSchema>,
) {
  const [existingTx] = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.id, transactionId),
        eq(transactions.storeId, auth.storeId),
      ),
    )
    .limit(1);

  if (!existingTx) {
    throw new AppError(404, "NOT_FOUND", "Transaksi tidak ditemukan.");
  }

  if (auth.role !== "owner" && existingTx.branchId !== auth.branchId) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Tidak diizinkan merevisi transaksi cabang lain.",
    );
  }

  if (existingTx.status === "void") {
    throw new AppError(
      400,
      "BUSINESS_RULE_VIOLATION",
      "Transaksi yang sudah void tidak dapat direvisi.",
    );
  }

  const actor = await resolveSessionActor(auth);

  return db.transaction(async (tx) => {
    const [[store], [branch]] = await Promise.all([
      tx.select().from(stores).where(eq(stores.id, auth.storeId)).limit(1),
      tx
        .select()
        .from(branches)
        .where(
          and(
            eq(branches.id, existingTx.branchId),
            eq(branches.storeId, auth.storeId),
          ),
        )
        .limit(1),
    ]);

    if (!store || !branch) {
      throw new AppError(404, "NOT_FOUND", "Toko atau cabang tidak ditemukan.");
    }

    if (input.addedItems.some((i) => i.transferRequest))
      throw new AppError(
        400,
        "BUSINESS_RULE_VIOLATION",
        "Transfer antar-cabang hanya tersedia untuk nota baru.",
      );
    const resolvedAdded = await resolveCheckoutItems(
      tx,
      auth.storeId,
      toNumber(store.maxCustomAmount),
      input.addedItems,
    );

    const addedTotals = calculateCartTotals(
      resolvedAdded.map((item) => ({
        name: item.itemName,
        qty: item.qty,
        unitPrice: item.unitPrice,
        standardUnitPrice: item.standardUnitPrice,
        internalUnitCost: item.internalUnitCost,
        baseUnitsPerQty: item.baseUnitsPerQty,
        isCustom: item.isCustom,
        isBulk: item.isBulk,
        isPendingCost: item.isPendingCost,
      })),
      null,
    );

    if (input.additionalPaid < addedTotals.total) {
      throw new AppError(
        400,
        "BUSINESS_RULE_VIOLATION",
        "Nominal pembayaran tambahan kurang dari total item tambahan.",
      );
    }

    const lockKeys = resolvedAdded
      .filter((item) => !item.isCustom && item.productId)
      .map((item) => ({
        branchId: existingTx.branchId,
        productId: item.productId!,
        variantName: item.variantName,
      }));

    const stockMap = await lockInvolvedStocks(tx, auth.storeId, lockKeys);
    const nextRevisionCount = existingTx.revisionCount + 1;

    for (const item of resolvedAdded) {
      if (item.isCustom || !item.productId) continue;

      const key = `${existingTx.branchId}:${item.productId}:${item.variantName}`;
      const targetStock = stockMap.get(key)!;

      if (targetStock.qtyBase < item.deductBaseUnits) {
        throw new AppError(
          400,
          "BUSINESS_RULE_VIOLATION",
          `Stok ${item.itemName} di cabang ${branch.name} tidak mencukupi untuk revisi.`,
        );
      }

      targetStock.qtyBase = roundCostPrecision(
        targetStock.qtyBase - item.deductBaseUnits,
        4,
      );

      await tx
        .update(stocks)
        .set({
          qtyBase: targetStock.qtyBase.toFixed(4),
          updatedAt: new Date(),
        })
        .where(eq(stocks.id, targetStock.id));

      await tx.insert(stockMovements).values({
        storeId: auth.storeId,
        branchId: existingTx.branchId,
        productId: item.productId,
        variantName: item.variantName,
        type: "penjualan",
        deltaBase: (-item.deductBaseUnits).toFixed(4),
        balanceAfterBase: targetStock.qtyBase.toFixed(4),
        reference: existingTx.receiptNumber,
        actorName: actor.fullName,
        note: `Revisi nota #${nextRevisionCount}`,
      });
    }

    await tx.insert(transactionItems).values(
      resolvedAdded.map((item) => ({
        transactionId: existingTx.id,
        productId: item.productId,
        unitId: item.unitId,
        variantId: item.variantId,
        variantName: item.variantName || null,
        itemName: item.itemName,
        unitLabel: item.unitLabel,
        qty: item.qty.toFixed(4),
        unitPrice: item.unitPrice.toFixed(2),
        standardUnitPrice: item.standardUnitPrice.toFixed(2),
        internalUnitCost: item.internalUnitCost.toFixed(4),
        baseUnitsPerQty: item.baseUnitsPerQty.toFixed(4),
        isCustom: item.isCustom,
        isBulk: item.isBulk,
        isBundle: item.isBundle,
        isNegotiated: item.isNegotiated,
        negotiatedPackQty:
          item.negotiatedPackQty !== null
            ? item.negotiatedPackQty.toFixed(4)
            : null,
        negotiatedPackPrice:
          item.negotiatedPackPrice !== null
            ? item.negotiatedPackPrice.toFixed(2)
            : null,
        transferFromBranchId: null,
        transferRequestedBaseUnits: "0",
      })),
    );

    const nextSubtotal = roundCostPrecision(
      toNumber(existingTx.subtotal) + addedTotals.subtotal,
      2,
    );
    const nextTotal = roundCostPrecision(
      toNumber(existingTx.total) + addedTotals.total,
      2,
    );
    const nextTotalSavings = roundCostPrecision(
      toNumber(existingTx.totalSavings) + addedTotals.totalSavings,
      2,
    );
    const nextAmountPaid = roundCostPrecision(
      toNumber(existingTx.amountPaid) + input.additionalPaid,
      2,
    );
    const nextChangeAmount = roundCostPrecision(nextAmountPaid - nextTotal, 2);

    const [updatedTx] = await tx
      .update(transactions)
      .set({
        subtotal: nextSubtotal.toFixed(2),
        total: nextTotal.toFixed(2),
        totalSavings: nextTotalSavings.toFixed(2),
        amountPaid: nextAmountPaid.toFixed(2),
        changeAmount: nextChangeAmount.toFixed(2),
        paymentMethod: input.additionalPaymentMethod,
        ...(input.referenceNumber !== undefined
          ? { referenceNumber: input.referenceNumber }
          : {}),
        revisionCount: nextRevisionCount,
      })
      .where(
        and(
          eq(transactions.id, existingTx.id),
          eq(transactions.storeId, auth.storeId),
        ),
      )
      .returning();

    const allItems = await tx
      .select()
      .from(transactionItems)
      .where(eq(transactionItems.transactionId, existingTx.id));

    return {
      transaction: {
        ...updatedTx,
        items: stripCostForKasir(allItems, auth.role),
      },
    };
  });
}

export async function returnTransaction(
  auth: AppAuthContext,
  transactionId: string,
  input: z.infer<typeof returnTransactionSchema>,
) {
  const [existingTx] = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.id, transactionId),
        eq(transactions.storeId, auth.storeId),
      ),
    )
    .limit(1);

  if (!existingTx) {
    throw new AppError(404, "NOT_FOUND", "Transaksi tidak ditemukan.");
  }

  if (auth.role !== "owner" && existingTx.branchId !== auth.branchId) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Tidak diizinkan meretur transaksi cabang lain.",
    );
  }

  if (existingTx.status === "void") {
    throw new AppError(
      400,
      "BUSINESS_RULE_VIOLATION",
      "Transaksi sudah berstatus void.",
    );
  }

  const actor = await resolveSessionActor(auth);
  const loggedInUser = { fullName: actor.fullName };

  return db.transaction(async (tx) => {
    const txItems = await tx
      .select()
      .from(transactionItems)
      .where(eq(transactionItems.transactionId, existingTx.id));

    const itemById = new Map(txItems.map((it) => [it.id, it]));

    // Tentukan daftar item & qty yang diretur
    const returnPlan: {
      item: (typeof txItems)[number];
      returnQty: number;
    }[] = [];

    if (input.isFullVoid && input.items.length === 0) {
      for (const item of txItems) {
        const remaining = roundCostPrecision(
          toNumber(item.qty) - toNumber(item.returnedQty),
          4,
        );
        if (remaining > 0) {
          returnPlan.push({ item, returnQty: remaining });
        }
      }
    } else {
      for (const reqItem of input.items) {
        const item = itemById.get(reqItem.transactionItemId);
        if (!item) {
          throw new AppError(
            404,
            "NOT_FOUND",
            `Item transaksi tidak ditemukan (${reqItem.transactionItemId}).`,
          );
        }
        const remaining = roundCostPrecision(
          toNumber(item.qty) - toNumber(item.returnedQty),
          4,
        );
        if (reqItem.returnQty > remaining + 1e-4) {
          throw new AppError(
            400,
            "BUSINESS_RULE_VIOLATION",
            `Qty retur ${item.itemName} (${reqItem.returnQty}) melebihi sisa qty (${remaining}).`,
          );
        }
        returnPlan.push({ item, returnQty: reqItem.returnQty });
      }
    }

    if (returnPlan.length === 0) {
      throw new AppError(
        400,
        "BUSINESS_RULE_VIOLATION",
        "Tidak ada sisa item yang dapat diretur.",
      );
    }

    // Kembalikan stok ke cabang aktif bila barang layak jual (isResellable)
    if (input.isResellable) {
      const lockKeys = returnPlan
        .filter(({ item }) => !item.isCustom && item.productId)
        .map(({ item }) => ({
          branchId: existingTx.branchId,
          productId: item.productId!,
          variantName: item.variantName ?? "",
        }));

      const stockMap = await lockInvolvedStocks(tx, auth.storeId, lockKeys);

      for (const { item, returnQty } of returnPlan) {
        if (item.isCustom || !item.productId) continue;

        const returnBaseUnits = roundCostPrecision(
          returnQty * toNumber(item.baseUnitsPerQty),
          4,
        );
        if (returnBaseUnits <= 0) continue;

        const key = `${existingTx.branchId}:${item.productId}:${item.variantName ?? ""}`;
        const targetStock = stockMap.get(key)!;
        targetStock.qtyBase = roundCostPrecision(
          targetStock.qtyBase + returnBaseUnits,
          4,
        );

        await tx
          .update(stocks)
          .set({
            qtyBase: targetStock.qtyBase.toFixed(4),
            updatedAt: new Date(),
          })
          .where(eq(stocks.id, targetStock.id));

        await tx.insert(stockMovements).values({
          storeId: auth.storeId,
          branchId: existingTx.branchId,
          productId: item.productId,
          variantName: item.variantName ?? "",
          type: "retur",
          deltaBase: returnBaseUnits.toFixed(4),
          balanceAfterBase: targetStock.qtyBase.toFixed(4),
          reference: existingTx.receiptNumber,
          actorName: actor.fullName,
          note: `Retur layak jual: ${input.reason}`,
        });
      }
    }

    // Hitung refund proporsional terhadap diskon nota & update returnedQty tiap item
    const subtotalNum = toNumber(existingTx.subtotal);
    const totalNum = toNumber(existingTx.total);
    const netRatio = subtotalNum > 0 ? totalNum / subtotalNum : 1;

    let refundAmount = 0;
    const itemNames: string[] = [];

    for (const { item, returnQty } of returnPlan) {
      const nextReturnedQty = roundCostPrecision(
        toNumber(item.returnedQty) + returnQty,
        4,
      );
      await tx
        .update(transactionItems)
        .set({ returnedQty: nextReturnedQty.toFixed(4) })
        .where(eq(transactionItems.id, item.id));

      refundAmount += Math.round(
        returnQty * toNumber(item.unitPrice) * netRatio,
      );
      itemNames.push(`${item.itemName} (${returnQty})`);
    }

    const updatedItems = await tx
      .select()
      .from(transactionItems)
      .where(eq(transactionItems.transactionId, existingTx.id));

    const allReturned = updatedItems.every(
      (it) => toNumber(it.returnedQty) >= toNumber(it.qty) - 1e-4,
    );
    const nextStatus =
      input.isFullVoid || allReturned ? "void" : "retur_sebagian";

    const [updatedTx] = await tx
      .update(transactions)
      .set({ status: nextStatus })
      .where(
        and(
          eq(transactions.id, existingTx.id),
          eq(transactions.storeId, auth.storeId),
        ),
      )
      .returning();

    const [returnRecord] = await tx
      .insert(transactionReturns)
      .values({
        transactionId: existingTx.id,
        reason: input.reason,
        cashierName: actor.fullName,
        loggedInCashierName: loggedInUser?.fullName ?? actor.fullName,
        itemNames,
        refundAmount: refundAmount.toFixed(2),
        isFullVoid: nextStatus === "void",
        isResellable: input.isResellable,
      })
      .returning();

    // Ubah stock_transfers terkait transaksi ini menjadi REFUND
    const updatedTransfers = await tx
      .update(stockTransfers)
      .set({ status: "REFUND" })
      .where(
        and(
          eq(stockTransfers.storeId, auth.storeId),
          eq(stockTransfers.transactionId, existingTx.id),
          eq(stockTransfers.status, "BERHASIL"),
        ),
      )
      .returning();

    return {
      transaction: {
        ...updatedTx,
        items: stripCostForKasir(updatedItems, auth.role),
      },
      returnRecord,
      updatedTransfers,
    };
  });
}

export async function syncBatchTransactions(
  auth: AppAuthContext,
  input: z.infer<typeof syncBatchSchema>,
) {
  // Urutkan FIFO berdasarkan offlineCreatedAt (paling lama diproses lebih dulu)
  const ordered = [...input.transactions].sort(
    (a, b) =>
      new Date(a.offlineCreatedAt).getTime() -
      new Date(b.offlineCreatedAt).getTime(),
  );

  const [loggedInUser] = await db
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .where(and(eq(users.id, auth.userId), eq(users.storeId, auth.storeId)))
    .limit(1);

  const syncedIds: string[] = [];
  const failedIds: { id: string; reason: string }[] = [];

  for (const payload of ordered) {
    try {
      await db.transaction(async (tx) => {
        const targetBranchId =
          auth.role === "owner" ? payload.branchId : auth.branchId;

        const [[store], [branch]] = await Promise.all([
          tx.select().from(stores).where(eq(stores.id, auth.storeId)).limit(1),
          tx
            .select()
            .from(branches)
            .where(
              and(
                eq(branches.id, targetBranchId),
                eq(branches.storeId, auth.storeId),
              ),
            )
            .limit(1),
        ]);

        if (!store || !branch) {
          throw new AppError(
            404,
            "NOT_FOUND",
            "Toko atau cabang tidak ditemukan.",
          );
        }

        const customLimitWarnings: {
          itemName: string;
          lineTotal: number;
          maxCustomAmount: number;
        }[] = [];

        const [prior] = await tx
          .select({
            branchId: transactions.branchId,
            cashierUserId: transactions.cashierUserId,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.id, payload.id),
              eq(transactions.storeId, auth.storeId),
            ),
          )
          .limit(1);
        if (prior) {
          if (
            prior.branchId !== targetBranchId ||
            prior.cashierUserId !== auth.userId
          )
            throw new AppError(
              409,
              "CONFLICT",
              "Cabang atau kasir nota berbeda.",
            );
          return;
        }
        const resolvedItems = await resolveCheckoutItems(
          tx,
          auth.storeId,
          toNumber(store.maxCustomAmount),
          payload.items,
          {
            allowCustomOverLimit: true,
            onCustomOverLimit: (info) => customLimitWarnings.push(info),
          },
        );

        const totals = calculateCartTotals(
          resolvedItems.map((item) => ({
            name: item.itemName,
            qty: item.qty,
            unitPrice: item.unitPrice,
            standardUnitPrice: item.standardUnitPrice,
            internalUnitCost: item.internalUnitCost,
            baseUnitsPerQty: item.baseUnitsPerQty,
            isCustom: item.isCustom,
            isBulk: item.isBulk,
            isPendingCost: item.isPendingCost,
          })),
          payload.discount ?? null,
        );

        if (
          payload.branchId !== targetBranchId ||
          payload.items.some((i) => i.transferRequest)
        )
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "Cabang atau transfer offline tidak valid.",
          );
        if (payload.customerId) {
          const [customer] = await tx
            .select({ id: customers.id })
            .from(customers)
            .where(
              and(
                eq(customers.id, payload.customerId),
                eq(customers.storeId, auth.storeId),
              ),
            );
          if (!customer)
            throw new AppError(404, "NOT_FOUND", "Pelanggan tidak ditemukan.");
        }
        const guard = evaluateCartDiscountGuard(
          resolvedItems.map((item) => ({ ...item, name: item.itemName })),
          payload.discount ?? null,
          auth.role,
        );
        if (!guard.allowed)
          throw new AppError(400, "BUSINESS_RULE_VIOLATION", guard.reason);
        if (payload.amountPaid < totals.total)
          throw new AppError(
            400,
            "BUSINESS_RULE_VIOLATION",
            "Pembayaran tidak mencukupi.",
          );
        const receiptNumber =
          payload.receiptNumber ??
          generateReceiptNumber(
            branch.shortCode,
            "offline",
            new Date(payload.offlineCreatedAt),
          );
        const actorName =
          payload.cashierName ?? loggedInUser?.fullName ?? "Kasir Offline";
        const changeAmount = roundCostPrecision(
          Math.max(0, payload.amountPaid - totals.total),
          2,
        );

        // Idempotency: ON CONFLICT (id) DO NOTHING sebelum mutasi stok apa pun
        const [insertedTx] = await tx
          .insert(transactions)
          .values({
            id: payload.id,
            storeId: auth.storeId,
            branchId: targetBranchId,
            receiptNumber,
            cashierUserId: auth.userId,
            cashierName: actorName,
            loggedInCashierName: loggedInUser?.fullName ?? actorName,
            customerId: payload.customerId ?? null,
            subtotal: totals.subtotal.toFixed(2),
            discountAmount: totals.discountAmount.toFixed(2),
            discountLabel: payload.discount?.label ?? null,
            totalSavings: totals.totalSavings.toFixed(2),
            total: totals.total.toFixed(2),
            paymentMethod: payload.paymentMethod,
            amountPaid: payload.amountPaid.toFixed(2),
            changeAmount: changeAmount.toFixed(2),
            referenceNumber: payload.referenceNumber ?? null,
            revisionCount: 1,
            status: "lunas",
            offlineCreatedAt: new Date(payload.offlineCreatedAt),
            syncedAt: new Date(),
          })
          .onConflictDoNothing({ target: transactions.id })
          .returning();

        // A concurrent submission won the race. Only confirm the same scoped sale.
        if (!insertedTx) {
          const [match] = await tx
            .select({ id: transactions.id })
            .from(transactions)
            .where(
              and(
                eq(transactions.id, payload.id),
                eq(transactions.storeId, auth.storeId),
                eq(transactions.branchId, targetBranchId),
                eq(transactions.cashierUserId, auth.userId),
              ),
            );
          if (!match)
            throw new AppError(409, "CONFLICT", "ID nota sudah digunakan.");
          return;
        }

        // Kunci baris stok & potong (offline boleh menjadi minus + catat review flag)
        const lockKeys = resolvedItems
          .filter((item) => !item.isCustom && item.productId)
          .map((item) => ({
            branchId: targetBranchId,
            productId: item.productId!,
            variantName: item.variantName,
          }));

        const stockMap = await lockInvolvedStocks(tx, auth.storeId, lockKeys);

        for (const item of resolvedItems) {
          if (item.isCustom || !item.productId) continue;

          const key = `${targetBranchId}:${item.productId}:${item.variantName}`;
          const targetStock = stockMap.get(key)!;
          targetStock.qtyBase = roundCostPrecision(
            targetStock.qtyBase - item.deductBaseUnits,
            4,
          );

          await tx
            .update(stocks)
            .set({
              qtyBase: targetStock.qtyBase.toFixed(4),
              updatedAt: new Date(),
            })
            .where(eq(stocks.id, targetStock.id));

          await tx.insert(stockMovements).values({
            storeId: auth.storeId,
            branchId: targetBranchId,
            productId: item.productId,
            variantName: item.variantName,
            type: "penjualan",
            deltaBase: (-item.deductBaseUnits).toFixed(4),
            balanceAfterBase: targetStock.qtyBase.toFixed(4),
            reference: receiptNumber,
            actorName,
            note: "Offline sync",
          });

          if (targetStock.qtyBase < 0) {
            await tx.insert(adminReviewFlags).values({
              storeId: auth.storeId,
              branchId: targetBranchId,
              category: "offline_stock_shortage",
              title: `Stok minus saat sync offline: ${item.itemName}`,
              detail: `Transaksi offline ${receiptNumber} menyebabkan stok ${item.itemName} menjadi ${targetStock.qtyBase} base unit.`,
              actorName,
              reference: receiptNumber,
            });
          }
        }

        for (const warn of customLimitWarnings) {
          await tx.insert(adminReviewFlags).values({
            storeId: auth.storeId,
            branchId: targetBranchId,
            category: "offline_custom_limit",
            title: `Item custom melebihi batas saat offline: ${warn.itemName}`,
            detail: `Nominal ${warn.lineTotal} melebihi batas toko ${warn.maxCustomAmount} pada nota ${receiptNumber}.`,
            actorName,
            reference: receiptNumber,
          });
        }

        await tx.insert(transactionItems).values(
          resolvedItems.map((item) => ({
            transactionId: insertedTx.id,
            productId: item.productId,
            unitId: item.unitId,
            variantId: item.variantId,
            variantName: item.variantName || null,
            itemName: item.itemName,
            unitLabel: item.unitLabel,
            qty: item.qty.toFixed(4),
            unitPrice: item.unitPrice.toFixed(2),
            standardUnitPrice: item.standardUnitPrice.toFixed(2),
            internalUnitCost: item.internalUnitCost.toFixed(4),
            baseUnitsPerQty: item.baseUnitsPerQty.toFixed(4),
            isCustom: item.isCustom,
            isBulk: item.isBulk,
            isBundle: item.isBundle,
            isNegotiated: item.isNegotiated,
            negotiatedPackQty:
              item.negotiatedPackQty !== null
                ? item.negotiatedPackQty.toFixed(4)
                : null,
            negotiatedPackPrice:
              item.negotiatedPackPrice !== null
                ? item.negotiatedPackPrice.toFixed(2)
                : null,
            transferFromBranchId: null,
            transferRequestedBaseUnits: "0",
          })),
        );
      });

      syncedIds.push(payload.id);
    } catch (err) {
      failedIds.push({
        id: payload.id,
        reason: err instanceof AppError ? err.message : "Gagal sinkronisasi.",
      });
    }
  }

  return { syncedIds, failedIds };
}
