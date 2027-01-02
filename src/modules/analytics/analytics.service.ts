import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../../config/db";
import { branches, transactionItems, transactions } from "../../db/schema";
import { roundCostPrecision, toNumber } from "../../domain/unitConversion";
import type { analyticsSummaryQuerySchema } from "./analytics.schema";

function parseDateStart(raw: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T00:00:00.000Z`)
    : new Date(raw);
}

function parseDateEnd(raw: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T23:59:59.999Z`)
    : new Date(raw);
}

export async function getAnalyticsSummary(
  storeId: string,
  query: z.infer<typeof analyticsSummaryQuerySchema>,
) {
  const soldAt = sql`coalesce(${transactions.offlineCreatedAt},${transactions.createdAt})`;
  const conds = [eq(transactions.storeId, storeId)];
  if (query.branchId) conds.push(eq(transactions.branchId, query.branchId));
  if (query.from) {
    conds.push(gte(soldAt, parseDateStart(query.from).toISOString()));
  }
  if (query.to) {
    conds.push(lte(soldAt, parseDateEnd(query.to).toISOString()));
  }

  const [storeBranches, txRows] = await Promise.all([
    db.select().from(branches).where(eq(branches.storeId, storeId)),
    db
      .select()
      .from(transactions)
      .where(and(...conds)),
  ]);

  const activeTxs = txRows.filter((t) => t.status !== "void");
  const voidCount = txRows.length - activeTxs.length;

  const activeTxIds = activeTxs.map((t) => t.id);
  const allItems =
    activeTxIds.length > 0
      ? await db
          .select()
          .from(transactionItems)
          .where(inArray(transactionItems.transactionId, activeTxIds))
      : [];

  const itemsByTx = new Map<string, typeof allItems>();
  for (const item of allItems) {
    const list = itemsByTx.get(item.transactionId) ?? [];
    list.push(item);
    itemsByTx.set(item.transactionId, list);
  }

  // Siapkan peta perbandingan cabang
  const branchStatsMap = new Map<
    string,
    {
      branchId: string;
      branchName: string;
      branchCode: string;
      transactionCount: number;
      totalRevenue: number;
      regularRevenue: number;
      customRevenue: number;
      totalCost: number;
      netProfit: number;
    }
  >();

  for (const b of storeBranches) {
    if (query.branchId && b.id !== query.branchId) continue;
    branchStatsMap.set(b.id, {
      branchId: b.id,
      branchName: b.name,
      branchCode: b.code,
      transactionCount: 0,
      totalRevenue: 0,
      regularRevenue: 0,
      customRevenue: 0,
      totalCost: 0,
      netProfit: 0,
    });
  }

  // Siapkan peta Top Products (non-custom)
  const productStatsMap = new Map<
    string,
    {
      productId: string;
      itemName: string;
      totalQty: number;
      qtyBase: number;
      totalRevenue: number;
      totalCost: number;
      netProfit: number;
    }
  >();

  let totalRevenue = 0;
  let regularRevenue = 0;
  let customRevenue = 0;
  let totalCost = 0;
  let totalDiscount = 0;

  const series: {
    branchId: string;
    at: Date;
    revenue: number;
    profit: number;
  }[] = [];
  for (const tx of activeTxs) {
    const txItems = itemsByTx.get(tx.id) ?? [];
    const txSubtotal = toNumber(tx.subtotal);
    const txTotal = toNumber(tx.total);
    const txDiscount = toNumber(tx.discountAmount);
    const netRatio = txSubtotal > 0 ? txTotal / txSubtotal : 1;

    totalDiscount += txDiscount;

    let txRegularRev = 0;
    let txCustomRev = 0;
    let txCost = 0;

    for (const item of txItems) {
      const effectiveQty = Math.max(
        0,
        roundCostPrecision(toNumber(item.qty) - toNumber(item.returnedQty), 4),
      );
      if (effectiveQty <= 0) continue;

      const lineRevenue = Math.round(
        effectiveQty * toNumber(item.unitPrice) * netRatio,
      );
      const lineCost = item.isCustom
        ? 0
        : Math.round(effectiveQty * toNumber(item.internalUnitCost));

      if (item.isCustom) {
        txCustomRev += lineRevenue;
      } else {
        txRegularRev += lineRevenue;
        txCost += lineCost;

        if (item.productId) {
          const existingProd = productStatsMap.get(item.productId) ?? {
            productId: item.productId,
            itemName: item.itemName,
            totalQty: 0,
            qtyBase: 0,
            totalRevenue: 0,
            totalCost: 0,
            netProfit: 0,
          };
          existingProd.totalQty = roundCostPrecision(
            existingProd.totalQty + effectiveQty,
            4,
          );
          existingProd.qtyBase = roundCostPrecision(
            existingProd.qtyBase + effectiveQty * toNumber(item.baseUnitsPerQty),
            4,
          );
          existingProd.totalRevenue += lineRevenue;
          existingProd.totalCost += lineCost;
          existingProd.netProfit =
            existingProd.totalRevenue - existingProd.totalCost;
          productStatsMap.set(item.productId, existingProd);
        }
      }
    }

    const txNetRev = txRegularRev + txCustomRev;
    series.push({
      branchId: tx.branchId,
      at: tx.offlineCreatedAt ?? tx.createdAt,
      revenue: txNetRev,
      profit: txNetRev - txCost,
    });
    totalRevenue += txNetRev;
    regularRevenue += txRegularRev;
    customRevenue += txCustomRev;
    totalCost += txCost;

    const branchStat = branchStatsMap.get(tx.branchId);
    if (branchStat) {
      branchStat.transactionCount += 1;
      branchStat.totalRevenue += txNetRev;
      branchStat.regularRevenue += txRegularRev;
      branchStat.customRevenue += txCustomRev;
      branchStat.totalCost += txCost;
      branchStat.netProfit = branchStat.totalRevenue - branchStat.totalCost;
    }
  }

  const branchComparison = Array.from(branchStatsMap.values()).sort(
    (a, b) => b.totalRevenue - a.totalRevenue,
  );

  const allProductStats = Array.from(productStatsMap.values());
  const topProductsByRevenue = [...allProductStats]
    .sort((a, b) => b.totalRevenue - a.totalRevenue)
    .slice(0, 10);
  const topProductsByQty = [...allProductStats]
    .sort((a, b) => b.qtyBase - a.qtyBase)
    .slice(0, 10);
  const topProducts =
    query.metric === "qty" ? topProductsByQty : topProductsByRevenue;

  return {
    kpi: {
      totalTransactions: activeTxs.length,
      voidCount,
      totalRevenue,
      regularRevenue,
      customRevenue,
      totalCost,
      netProfit: totalRevenue - totalCost,
      totalDiscount,
    },
    branchComparison,
    series,
    topProducts,
    topProductsByRevenue,
    topProductsByQty,
  };
}
