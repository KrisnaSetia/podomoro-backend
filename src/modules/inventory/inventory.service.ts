import { and, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../../config/db";
import {
  branches,
  products,
  productUnits,
  productVariants,
  stockMovements,
  stocks,
  stockTransfers,
  users,
} from "../../db/schema";
import type { AppAuthContext } from "../../types/express";
import { AppError } from "../../utils/appError";
import type {
  movementsQuerySchema,
  receiveStockSchema,
  stocksQuerySchema,
  transfersQuerySchema,
} from "./inventory.schema";

/** Pure helper agar mudah dites unit: hitung HPP Moving Average Cost per unit dasar */
export function calculateMovingAverageCost(
  existingQtyBase: number,
  oldBaseCost: number,
  addedQtyBase: number,
  purchaseTotalCost: number,
): number {
  const effectiveExisting = Math.max(0, existingQtyBase);
  const totalQty = effectiveExisting + addedQtyBase;
  if (totalQty <= 0) return oldBaseCost;
  return (effectiveExisting * oldBaseCost + purchaseTotalCost) / totalQty;
}

export async function listStocks(
  storeId: string,
  query: z.infer<typeof stocksQuerySchema>,
) {
  const conds = [eq(stocks.storeId, storeId)];
  if (query.branchId) conds.push(eq(stocks.branchId, query.branchId));
  if (query.productId) conds.push(eq(stocks.productId, query.productId));

  const rows = await db
    .select()
    .from(stocks)
    .where(and(...conds));
  return { stocks: rows };
}

export async function listStockMovements(
  storeId: string,
  query: z.infer<typeof movementsQuerySchema>,
) {
  const conds = [eq(stockMovements.storeId, storeId)];
  if (query.branchId) conds.push(eq(stockMovements.branchId, query.branchId));
  if (query.productId)
    conds.push(eq(stockMovements.productId, query.productId));
  if (query.from)
    conds.push(gte(stockMovements.createdAt, new Date(query.from)));
  if (query.to) conds.push(lte(stockMovements.createdAt, new Date(query.to)));

  const whereClause = and(...conds);
  const offset = (query.page - 1) * query.pageSize;

  const [[countRow], movements] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(stockMovements)
      .where(whereClause),
    db
      .select()
      .from(stockMovements)
      .where(whereClause)
      .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  const total = Number(countRow?.count ?? 0);
  return {
    movements,
    page: query.page,
    pageSize: query.pageSize,
    total,
    hasMore: offset + movements.length < total,
  };
}

export async function listStockTransfers(
  storeId: string,
  query: z.infer<typeof transfersQuerySchema>,
) {
  const baseConds = [eq(stockTransfers.storeId, storeId)];
  if (query.search) {
    const q = `%${query.search}%`;
    baseConds.push(
      or(
        ilike(stockTransfers.transferCode, q),
        ilike(stockTransfers.receiptNumber, q),
      )!,
    );
  }

  const conds = [...baseConds];
  if (query.status) conds.push(eq(stockTransfers.status, query.status));

  const baseWhere = and(...baseConds);
  const whereClause = and(...conds);
  const offset = (query.page - 1) * query.pageSize;

  const [statusRows, transfers] = await Promise.all([
    db
      .select({
        status: stockTransfers.status,
        count: sql<number>`count(*)::int`,
      })
      .from(stockTransfers)
      .where(baseWhere)
      .groupBy(stockTransfers.status),
    db
      .select()
      .from(stockTransfers)
      .where(whereClause)
      .orderBy(desc(stockTransfers.createdAt), desc(stockTransfers.id))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  let berhasil = 0;
  let refund = 0;
  let all = 0;
  for (const row of statusRows) {
    const cnt = Number(row.count ?? 0);
    all += cnt;
    if (row.status === "BERHASIL") berhasil += cnt;
    if (row.status === "REFUND") refund += cnt;
  }

  const total =
    query.status === "BERHASIL"
      ? berhasil
      : query.status === "REFUND"
        ? refund
        : all;

  return {
    transfers,
    page: query.page,
    pageSize: query.pageSize,
    total,
    hasMore: offset + transfers.length < total,
    counts: { all, berhasil, refund },
  };
}

export async function receiveStock(
  auth: AppAuthContext,
  input: z.infer<typeof receiveStockSchema>,
) {
  return db.transaction(async (tx) => {
    const [[branch], [product], [actor]] = await Promise.all([
      tx
        .select()
        .from(branches)
        .where(
          and(
            eq(branches.id, input.branchId),
            eq(branches.storeId, auth.storeId),
          ),
        )
        .limit(1),
      tx
        .select()
        .from(products)
        .where(
          and(
            eq(products.id, input.productId),
            eq(products.storeId, auth.storeId),
          ),
        )
        .for("update")
        .limit(1),
      tx
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, auth.userId))
        .limit(1),
    ]);

    if (!branch)
      throw new AppError(404, "NOT_FOUND", "Cabang tidak ditemukan.");
    if (!product)
      throw new AppError(404, "NOT_FOUND", "Produk tidak ditemukan.");

    const units = await tx
      .select()
      .from(productUnits)
      .where(eq(productUnits.productId, product.id));

    const receiveUnit = units.find((u) => u.id === input.unitId);
    if (!receiveUnit)
      throw new AppError(404, "NOT_FOUND", "Satuan produk tidak ditemukan.");

    const variants = input.variantName
      ? await tx
          .select()
          .from(productVariants)
          .where(
            and(
              eq(productVariants.productId, product.id),
              eq(productVariants.variantName, input.variantName),
            ),
          )
      : [];
    if (product.hasVariants ? !variants.length : !!input.variantName)
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Varian penerimaan tidak sesuai dengan produk.",
      );
    const addedBase = input.qty * Number(receiveUnit.conversion);

    // Lock semua baris stok produk ini untuk toko aktif agar perhitungan MAC & saldo atomik
    const allProductStocks = await tx
      .select()
      .from(stocks)
      .where(
        and(
          eq(stocks.storeId, auth.storeId),
          eq(stocks.productId, product.id),
          eq(stocks.variantName, input.variantName),
        ),
      )
      .for("update");

    const totalExistingBase = allProductStocks.reduce(
      (acc, s) => acc + Number(s.qtyBase),
      0,
    );
    const branchStock = allProductStocks.find((s) => s.branchId === branch.id);
    const newBranchQty =
      (branchStock ? Number(branchStock.qtyBase) : 0) + addedBase;

    const oldBaseCost = variants.length
      ? Number(variants[0].baseCost)
      : Number(receiveUnit.costPrice) / Number(receiveUnit.conversion);
    const newBaseCost = calculateMovingAverageCost(
      totalExistingBase,
      oldBaseCost,
      addedBase,
      input.purchaseTotalCost,
    );

    const [stock] = branchStock
      ? await tx
          .update(stocks)
          .set({ qtyBase: newBranchQty.toFixed(4), updatedAt: new Date() })
          .where(eq(stocks.id, branchStock.id))
          .returning()
      : await tx
          .insert(stocks)
          .values({
            storeId: auth.storeId,
            branchId: branch.id,
            productId: product.id,
            variantName: input.variantName,
            qtyBase: newBranchQty.toFixed(4),
          })
          .returning();

    const ref = `RCV-${Date.now().toString(36).toUpperCase()}`;
    const [movement] = await tx
      .insert(stockMovements)
      .values({
        storeId: auth.storeId,
        branchId: branch.id,
        productId: product.id,
        variantName: input.variantName,
        type: "penerimaan",
        deltaBase: addedBase.toFixed(4),
        balanceAfterBase: newBranchQty.toFixed(4),
        reference: ref,
        actorName: actor?.fullName ?? "System",
        note: input.note ?? null,
      })
      .returning();

    // Update HPP seluruh satuan produk berdasarkan newBaseCost
    const updatedUnits = [];
    const marginWarnings: {
      unitId: string;
      label: string;
      price: number;
      newCostPrice: number;
    }[] = [];

    for (const u of units) {
      const newUnitCost = newBaseCost * Number(u.conversion);
      const [upd] = variants.length
        ? [{ ...u, costPrice: newUnitCost.toFixed(4) }]
        : await tx
            .update(productUnits)
            .set({ costPrice: newUnitCost.toFixed(4) })
            .where(eq(productUnits.id, u.id))
            .returning();
      updatedUnits.push(upd);

      const sellingPrice =
        Number(variants.find((v) => v.unitId === u.id)?.price) ||
        Number(u.price);
      if (sellingPrice > 0 && sellingPrice <= newUnitCost) {
        marginWarnings.push({
          unitId: u.id,
          label: u.label,
          price: sellingPrice,
          newCostPrice: Number(newUnitCost.toFixed(2)),
        });
      }
    }

    if (input.variantName) {
      await tx
        .update(productVariants)
        .set({ baseCost: newBaseCost.toFixed(4) })
        .where(
          and(
            eq(productVariants.productId, product.id),
            eq(productVariants.variantName, input.variantName),
          ),
        );
    }

    await tx
      .update(products)
      .set({ costStatus: "set", updatedAt: new Date() })
      .where(eq(products.id, product.id));

    return { stock, movement, updatedUnits, marginWarnings };
  });
}
