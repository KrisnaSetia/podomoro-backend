import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { db, pgClient } from "../src/config/db";
import {
  adminReviewFlags,
  boundDevices,
  branches,
  categories,
  discountPresets,
  products,
  productUnits,
  stockMovements,
  stocks,
  stockTransfers,
  stores,
  transactions,
  users,
} from "../src/db/schema";
import { toNumber } from "../src/domain/unitConversion";
import { hashDeviceToken, signAppToken } from "../src/utils/token";

let storeId = "";
let branch1Id = "";
let branch2Id = "";
let productId = "";
let unitId = "";
let ownerToken = "";
let kasirToken = "";
let checkoutTxId = "";

const ownerPin = "111111";
const kasirPin = "222222";

beforeAll(async () => {
  const [store] = await db
    .insert(stores)
    .values({
      name: `TOKO POS TEST ${Date.now()}`,
      ownerName: "Owner POS",
      ownerEmail: "owner.pos@purnakas.id",
      maxCustomAmount: "50000.00",
    })
    .returning();
  storeId = store.id;

  const [b1, b2] = await db
    .insert(branches)
    .values([
      {
        storeId,
        code: "C1",
        shortCode: "C1",
        name: "Cabang 1",
        address: "Jl. Cabang 1",
        isMainBranch: true,
      },
      {
        storeId,
        code: "C2",
        shortCode: "C2",
        name: "Cabang 2",
        address: "Jl. Cabang 2",
      },
    ])
    .returning();
  branch1Id = b1.id;
  branch2Id = b2.id;

  const [owner, kasir] = await db
    .insert(users)
    .values([
      {
        storeId,
        username: "owner_pos",
        fullName: "Owner POS",
        role: "owner",
        branchId: null,
        pinHash: await bcrypt.hash(ownerPin, 10),
      },
      {
        storeId,
        username: "kasir_pos",
        fullName: "Kasir POS",
        role: "kasir",
        branchId: branch1Id,
        pinHash: await bcrypt.hash(kasirPin, 10),
      },
    ])
    .returning();

  const [device] = await db
    .insert(boundDevices)
    .values({
      storeId,
      branchId: branch1Id,
      deviceType: "branch_pos",
      deviceTokenHash: hashDeviceToken(crypto.randomBytes(32).toString("hex")),
      name: "POS Kasir Test",
      boundByLabel: "Owner POS",
      activeUserId: kasir.id,
    })
    .returning();

  ownerToken = signAppToken({
    sub: owner.id,
    storeId,
    role: "owner",
    branchId: branch1Id,
    deviceId: device.id,
  });

  kasirToken = signAppToken({
    sub: kasir.id,
    storeId,
    role: "kasir",
    branchId: branch1Id,
    deviceId: device.id,
  });

  const [cat] = await db
    .insert(categories)
    .values({ storeId, name: "Sembako" })
    .returning();

  const [prod] = await db
    .insert(products)
    .values({
      storeId,
      categoryId: cat.id,
      name: "Gula Pasir 1kg",
      isBulk: false,
      hasVariants: false,
      costStatus: "set",
      minStockBase: "2",
    })
    .returning();
  productId = prod.id;

  const [unit] = await db
    .insert(productUnits)
    .values({
      productId,
      label: "Pcs",
      shortLabel: "pcs",
      conversion: "1",
      price: "15000.00",
      costPrice: "12000.00",
    })
    .returning();
  unitId = unit.id;

  // Stok awal: Cabang 1 = 5, Cabang 2 = 20
  await db.insert(stocks).values([
    { storeId, branchId: branch1Id, productId, variantName: "", qtyBase: "5" },
    { storeId, branchId: branch2Id, productId, variantName: "", qtyBase: "20" },
  ]);
});

afterAll(async () => {
  if (storeId) {
    await db
      .delete(adminReviewFlags)
      .where(eq(adminReviewFlags.storeId, storeId));
    await db.delete(stockTransfers).where(eq(stockTransfers.storeId, storeId));
    await db.delete(stockMovements).where(eq(stockMovements.storeId, storeId));
    await db.delete(stocks).where(eq(stocks.storeId, storeId));
    await db.delete(transactions).where(eq(transactions.storeId, storeId));
    await db
      .delete(discountPresets)
      .where(eq(discountPresets.storeId, storeId));
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(categories).where(eq(categories.storeId, storeId));
    await db.delete(boundDevices).where(eq(boundDevices.storeId, storeId));
    await db.delete(users).where(eq(users.storeId, storeId));
    await db.delete(branches).where(eq(branches.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
  }
  await pgClient.end();
});

async function getStockQty(branchId: string): Promise<number> {
  const [row] = await db
    .select()
    .from(stocks)
    .where(
      and(
        eq(stocks.storeId, storeId),
        eq(stocks.branchId, branchId),
        eq(stocks.productId, productId),
      ),
    )
    .limit(1);
  return toNumber(row?.qtyBase);
}

describe("Fase 4 — POS Checkout ACID, Margin Guard, Retur, Sync Batch & Analytics", () => {
  it("menolak diskon Kasir > 10% dan menolak harga nego <= HPP", async () => {
    const kasirDiscRes = await request(app)
      .post("/api/v1/pos/transactions")
      .set("Authorization", `Bearer ${kasirToken}`)
      .send({
        branchId: branch1Id,
        paymentMethod: "tunai",
        amountPaid: 30000,
        pin: kasirPin,
        discount: { type: "percent", value: 15 },
        items: [{ productId, unitId, qty: 2, unitPrice: 15000 }],
      });

    expect(kasirDiscRes.status).toBe(400);
    expect(kasirDiscRes.body.error.code).toBe("BUSINESS_RULE_VIOLATION");

    const negoRes = await request(app)
      .post("/api/v1/pos/transactions")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        branchId: branch1Id,
        paymentMethod: "tunai",
        amountPaid: 24000,
        pin: ownerPin,
        items: [
          {
            productId,
            unitId,
            qty: 2,
            unitPrice: 12000, // <= HPP 12000
            isNegotiated: true,
          },
        ],
      });

    expect(negoRes.status).toBe(400);
    expect(negoRes.body.error.code).toBe("BUSINESS_RULE_VIOLATION");
  });

  it("checkout ACID dengan auto-transfer antar-cabang & strip HPP untuk Kasir", async () => {
    // Cabang 1 hanya punya 5, beli 8 -> auto-transfer 3 dari Cabang 2
    const res = await request(app)
      .post("/api/v1/pos/transactions")
      .set("Authorization", `Bearer ${kasirToken}`)
      .send({
        branchId: branch1Id,
        paymentMethod: "tunai",
        amountPaid: 120000,
        pin: kasirPin,
        items: [
          {
            productId,
            unitId,
            qty: 8,
            unitPrice: 15000,
            transferRequest: { fromBranchId: branch2Id },
          },
        ],
      });

    expect(res.status).toBe(201);
    checkoutTxId = res.body.data.transaction.id;
    expect(res.body.data.transfers).toHaveLength(1);
    expect(res.body.data.transfers[0].status).toBe("BERHASIL");
    expect(toNumber(res.body.data.transfers[0].totalBaseUnits)).toBe(3);

    // Hard Rule: HPP tidak boleh bocor ke Kasir
    expect(res.body.data.transaction.items[0].internalUnitCost).toBeUndefined();

    expect(await getStockQty(branch1Id)).toBe(0);
    expect(await getStockQty(branch2Id)).toBe(17);
  });

  it("isolasi HPP di GET /transactions dan proteksi RBAC di GET /analytics/summary", async () => {
    const kasirList = await request(app)
      .get("/api/v1/transactions")
      .set("Authorization", `Bearer ${kasirToken}`);
    expect(kasirList.status).toBe(200);
    expect(
      kasirList.body.data.transactions[0].items[0].internalUnitCost,
    ).toBeUndefined();

    const ownerList = await request(app)
      .get("/api/v1/transactions")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(ownerList.status).toBe(200);
    expect(
      toNumber(ownerList.body.data.transactions[0].items[0].internalUnitCost),
    ).toBe(12000);

    const kasirAnalytics = await request(app)
      .get("/api/v1/analytics/summary")
      .set("Authorization", `Bearer ${kasirToken}`);
    expect(kasirAnalytics.status).toBe(403);

    const ownerAnalytics = await request(app)
      .get("/api/v1/analytics/summary")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(ownerAnalytics.status).toBe(200);
    expect(ownerAnalytics.body.data.kpi.totalRevenue).toBe(120000);
    expect(ownerAnalytics.body.data.kpi.netProfit).toBe(24000);
  });

  it("revisi nota menambah item custom & menaikkan revisionCount", async () => {
    const res = await request(app)
      .post(`/api/v1/transactions/${checkoutTxId}/revise`)
      .set("Authorization", `Bearer ${kasirToken}`)
      .send({
        addedItems: [
          {
            isCustom: true,
            itemName: "Plastik Besar",
            qty: 1,
            unitPrice: 5000,
          },
        ],
        additionalPaymentMethod: "tunai",
        additionalPaid: 5000,
        pin: kasirPin,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.transaction.revisionCount).toBe(2);
    expect(toNumber(res.body.data.transaction.total)).toBe(125000);
  });

  it("retur full void mengembalikan stok ke cabang aktif & ubah transfer menjadi REFUND", async () => {
    const res = await request(app)
      .post(`/api/v1/transactions/${checkoutTxId}/return`)
      .set("Authorization", `Bearer ${kasirToken}`)
      .send({
        reason: "Pelanggan batal beli",
        isResellable: true,
        isFullVoid: true,
        pin: kasirPin,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.transaction.status).toBe("void");
    expect(res.body.data.updatedTransfers).toHaveLength(1);
    expect(res.body.data.updatedTransfers[0].status).toBe("REFUND");

    // 8 pcs kembali ke Cabang 1
    expect(await getStockQty(branch1Id)).toBe(8);
  });

  it("POST /pos/sync-batch idempotent (UUID v4) & catat admin_review_flags bila stok offline minus", async () => {
    const offlineTxId = crypto.randomUUID();
    const payload = {
      transactions: [
        {
          id: offlineTxId,
          branchId: branch1Id,
          paymentMethod: "tunai",
          amountPaid: 150000,
          offlineCreatedAt: new Date(Date.now() - 60_000).toISOString(),
          items: [{ productId, unitId, qty: 10, unitPrice: 15000 }],
        },
      ],
    };

    // Sync pertama: stok 8 - 10 = -2 -> catat flag offline_stock_shortage
    const first = await request(app)
      .post("/api/v1/pos/sync-batch")
      .set("Authorization", `Bearer ${kasirToken}`)
      .send(payload);
    expect(first.status).toBe(200);
    expect(first.body.data.syncedIds).toEqual([offlineTxId]);
    expect(first.body.data.failedIds).toEqual([]);
    expect(await getStockQty(branch1Id)).toBe(-2);

    // Sync kedua dengan UUID sama: harus idempotent, stok tetap -2 (tidak dipotong lagi)
    const second = await request(app)
      .post("/api/v1/pos/sync-batch")
      .set("Authorization", `Bearer ${kasirToken}`)
      .send(payload);
    expect(second.status).toBe(200);
    expect(second.body.data.syncedIds).toEqual([offlineTxId]);
    expect(await getStockQty(branch1Id)).toBe(-2);

    const flagsRes = await request(app)
      .get("/api/v1/admin/review-flags")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(flagsRes.status).toBe(200);
    expect(
      flagsRes.body.data.reviewFlags.some(
        (f: { category: string }) => f.category === "offline_stock_shortage",
      ),
    ).toBe(true);
  });

  it("PATCH /settings/max-custom-amount hanya boleh diakses Owner", async () => {
    const kasirRes = await request(app)
      .patch("/api/v1/settings/max-custom-amount")
      .set("Authorization", `Bearer ${kasirToken}`)
      .send({ amount: 75000 });
    expect(kasirRes.status).toBe(403);

    const ownerRes = await request(app)
      .patch("/api/v1/settings/max-custom-amount")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ amount: 75000 });
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body.data.maxCustomAmount).toBe(75000);
  });
});
