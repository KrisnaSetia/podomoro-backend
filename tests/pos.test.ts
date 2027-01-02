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
  customers,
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
    await db.delete(customers).where(eq(customers.storeId, storeId));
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
    const flag = flagsRes.body.data.reviewFlags.find(
      (row: { category: string }) => row.category === "offline_stock_shortage",
    );
    const resolved = await request(app)
      .patch("/api/v1/admin/review-flags/" + flag.id + "/resolve")
      .set("Authorization", "Bearer " + ownerToken)
      .expect(200);
    expect(resolved.body.data.reviewFlag.resolved).toBe(true);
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

describe("Integrasi FE dan BE Fase 5A", () => {
  const owner = () => ({ Authorization: "Bearer " + ownerToken });
  const cashier = () => ({ Authorization: "Bearer " + kasirToken });
  const api = "/api/v1";
  it("menolak QRIS dan memproses checkout tunai tanpa perlu input PIN ulang", async () => {
    const pay = {
      branchId: branch1Id,
      amountPaid: 5000,
      paymentMethod: "tunai",
      items: [{ itemName: "Custom", isCustom: true, qty: 1, unitPrice: 5000 }],
    };
    await request(app)
      .post(api + "/pos/transactions")
      .set(cashier())
      .send(pay)
      .expect(201);
    await request(app)
      .post(api + "/pos/transactions")
      .set(cashier())
      .send({ ...pay, paymentMethod: "transfer_qris" })
      .expect(400);
    await request(app)
      .post(api + "/pos/sync-batch")
      .set(cashier())
      .send({
        transactions: [
          {
            ...pay,
            id: crypto.randomUUID(),
            offlineCreatedAt: new Date().toISOString(),
            paymentMethod: "transfer_qris",
          },
        ],
      })
      .expect(400);
  });
  it("mencatat saldo awal, harga dan MAC serta menjaga UUID saat edit", async () => {
    const created = await request(app)
      .post(api + "/categories")
      .set(owner())
      .send({ name: "Barang tes" })
      .expect(201);
    const categoryId = created.body.data.category.id;
    await request(app)
      .patch(api + "/categories/" + categoryId)
      .set(owner())
      .send({ name: "Minuman tes" })
      .expect(200);
    const payload = {
      name: "Teh",
      categoryId,
      units: [
        {
          label: "Botol",
          shortLabel: "btl",
          conversion: 1,
          price: 5000,
          costPrice: 2000,
        },
      ],
      minStockBase: 2,
      parentUnitConfig: { totalReferenceCost: 2000 },
      initialStock: [{ branchId: branch1Id, qtyBase: 10 }],
    };
    const res = await request(app)
      .post(api + "/products")
      .set(owner())
      .send(payload)
      .expect(201);
    const { id, units } = res.body.data.product;
    const unitId = units[0].id;
    const changed = await request(app)
      .patch(api + "/products/" + id)
      .set(owner())
      .send({ units, name: "Teh lokal" })
      .expect(200);
    expect(changed.body.data.product.units[0].id).toBe(unitId);
    const received = await request(app)
      .post(api + "/stocks/receive")
      .set(owner())
      .send({
        productId: id,
        unitId,
        branchId: branch1Id,
        qty: 10,
        purchaseTotalCost: 30000,
      });
    expect(received.status).toBeLessThan(300);
    expect(Number(received.body.data.stock.qtyBase)).toBe(20);
    expect(Number(received.body.data.updatedUnits[0].costPrice)).toBe(2500);
    const adjusted = await request(app)
      .patch(api + "/products/" + id)
      .set(owner())
      .send({ unitPriceMap: { [unitId]: 5500 } })
      .expect(200);
    expect(Number(adjusted.body.data.product.units[0].price)).toBe(5500);
    expect(Number(adjusted.body.data.product.minStockBase)).toBe(2);
    const result = await request(app)
      .get(api + "/products?categoryId=" + categoryId)
      .set(cashier())
      .expect(200);
    expect(result.body.data.products[0].categoryName).toBe("Minuman tes");
    expect(JSON.stringify(result.body)).not.toMatch(
      /costPrice|internalUnitCost|baseCost|totalReferenceCost/,
    );
    await request(app)
      .delete(api + "/categories/" + categoryId)
      .set(owner())
      .expect(409);
    await request(app)
      .post(api + "/products")
      .set(owner())
      .send({
        ...payload,
        name: "Batal",
        initialStock: [{ branchId: crypto.randomUUID(), qtyBase: 1 }],
      })
      .expect(400);
    const rollback = await request(app)
      .get(api + "/products?search=Batal")
      .set(owner())
      .expect(200);
    expect(rollback.body.data.products).toEqual([]);
  });
  it("mengembalikan nota yang sama saat pembayaran dikirim ulang", async () => {
    const initialStock = await getStockQty(branch2Id);
    const pay = {
      id: crypto.randomUUID(),
      branchId: branch2Id,
      amountPaid: 15000,
      paymentMethod: "tunai",
      pin: ownerPin,
      items: [{ productId, unitId, qty: 1, unitPrice: 15000 }],
    };
    const submit = () =>
      request(app)
        .post(api + "/pos/transactions")
        .set(owner())
        .send(pay)
        .expect(201);
    const first = await submit();
    const second = await submit();
    expect(first.body.data.transaction.receiptNumber).toBe(
      second.body.data.transaction.receiptNumber,
    );
    expect(await getStockQty(branch2Id)).toBe(initialStock - 1);
    await request(app)
      .post(api + "/pos/transactions")
      .set(owner())
      .send({ ...pay, amountPaid: 17000 })
      .expect(409);
  });
  it("memuat halaman berikut dan menjumlahkan belanja setelah retur", async () => {
    const customer = await request(app)
      .post(api + "/customers")
      .set(owner())
      .send({ name: "Tes belanja", originBranchId: branch1Id })
      .expect(201);
    const customerId = customer.body.data.customer.id;
    const sale = await request(app)
      .post(api + "/pos/transactions")
      .set(cashier())
      .send({
        customerId,
        branchId: branch1Id,
        amountPaid: 10000,
        paymentMethod: "tunai",
        pin: kasirPin,
        items: [{ itemName: "Jasa", isCustom: true, qty: 2, unitPrice: 5000 }],
      })
      .expect(201);
    const receipt = sale.body.data.transaction;
    await request(app)
      .post(api + "/transactions/" + receipt.id + "/return")
      .set(cashier())
      .send({
        pin: kasirPin,
        reason: "Uji retur",
        items: [{ transactionItemId: receipt.items[0].id, returnQty: 1 }],
      })
      .expect(200);
    const first = await request(app)
      .get(api + "/transactions?pageSize=1")
      .set(cashier())
      .expect(200);
    expect(first.body.data.nextCursor).toBe(receipt.id);
    const next = await request(app)
      .get(api + "/transactions")
      .set(cashier())
      .query({ beforeId: receipt.id, pageSize: 1 })
      .expect(200);
    expect(next.body.data.transactions).toHaveLength(1);
    expect(next.body.data.transactions[0].id).not.toBe(receipt.id);
    const buyers = await request(app)
      .get(api + "/customers")
      .set(owner())
      .expect(200);
    expect(buyers.body.data.customers[0]).toMatchObject({
      id: customerId,
      trxCount: 1,
      netSpend: 5000,
    });
    const limited = await request(app)
      .get(api + "/customers")
      .set(cashier())
      .expect(200);
    expect(limited.body.data.customers[0]).not.toHaveProperty("netSpend");
  });
  it("mengembalikan laporan sesuai cabang dan waktu lokal", async () => {
    const from = new Date(Date.now() - 86400000).toISOString();
    const res = await request(app)
      .get(api + "/analytics/summary")
      .query({ from, branchId: branch1Id, metric: "qty" })
      .set(owner())
      .expect(200);
    expect(res.body.data.branchComparison).toHaveLength(1);
    expect(res.body.data.series).toHaveLength(
      res.body.data.kpi.totalTransactions,
    );
    expect(res.body.data.topProducts[0].qtyBase).toBeGreaterThan(0);
    await request(app)
      .get(api + "/analytics/summary")
      .set(cashier())
      .expect(403);
  });

  it("membedakan satuan jadi curah (< 1 kg) vs timbangan (weighed) pada transaksi, stok, dan analytics", async () => {
    const [cat] = await db
      .insert(categories)
      .values({ storeId, name: "Curah Test" })
      .returning();

    const [bulkProd] = await db
      .insert(products)
      .values({
        storeId,
        categoryId: cat.id,
        name: "Gula Curah Test",
        isBulk: true,
        hasVariants: false,
        costStatus: "set",
        minStockBase: "1000",
      })
      .returning();

    const [gramUnit, quarterUnit, kgUnit] = await db
      .insert(productUnits)
      .values([
        {
          productId: bulkProd.id,
          label: "Gram",
          shortLabel: "gram",
          conversion: "1",
          price: "20.00",
          costPrice: "10.00",
        },
        {
          productId: bulkProd.id,
          label: "1/4 kg",
          shortLabel: "1/4kg",
          conversion: "250",
          price: "3000.00",
          costPrice: "2500.00",
        },
        {
          productId: bulkProd.id,
          label: "1 kg",
          shortLabel: "kg",
          conversion: "1000",
          price: "12000.00",
          costPrice: "10000.00",
        },
      ])
      .returning();

    await db.insert(stocks).values({
      storeId,
      branchId: branch1Id,
      productId: bulkProd.id,
      variantName: "",
      qtyBase: "10000",
    });

    // 1) Beli 2 Gram & 1 x 1/4 kg via Satuan Jadi (weighed: false)
    const unitSale = await request(app)
      .post(api + "/pos/transactions")
      .set(cashier())
      .send({
        branchId: branch1Id,
        paymentMethod: "tunai",
        amountPaid: 5000,
        items: [
          {
            productId: bulkProd.id,
            unitId: gramUnit.id,
            qty: 2,
            unitPrice: 20,
            weighed: false,
          },
          {
            productId: bulkProd.id,
            unitId: quarterUnit.id,
            qty: 1,
            unitPrice: 3000,
            weighed: false,
          },
        ],
      })
      .expect(201);

    const [gramItem, quarterItem] = unitSale.body.data.transaction.items;
    expect(gramItem.isBulk).toBe(false);
    expect(gramItem.unitLabel).toBe("Gram");
    expect(toNumber(gramItem.baseUnitsPerQty)).toBe(1);
    expect(quarterItem.isBulk).toBe(false);
    expect(quarterItem.unitLabel).toBe("1/4 kg");
    expect(toNumber(quarterItem.baseUnitsPerQty)).toBe(250);

    // 2) Beli 0.35 kg via timbangan manual (weighed: true)
    const weighedSale = await request(app)
      .post(api + "/pos/transactions")
      .set(cashier())
      .send({
        branchId: branch1Id,
        paymentMethod: "tunai",
        amountPaid: 5000,
        items: [
          {
            productId: bulkProd.id,
            unitId: kgUnit.id,
            qty: 0.35,
            unitPrice: 12000,
            weighed: true,
          },
        ],
      })
      .expect(201);

    const [weighedItem] = weighedSale.body.data.transaction.items;
    expect(weighedItem.isBulk).toBe(true);
    expect(weighedItem.unitLabel).toBe("KG");
    expect(toNumber(weighedItem.baseUnitsPerQty)).toBe(1000);

    // 3) Beli berdasarkan Nominal Rp 10.000 pada harga 12.000/kg -> 0.833 kg, total tepat Rp 10.000
    const nominalSale = await request(app)
      .post(api + "/pos/transactions")
      .set(cashier())
      .send({
        branchId: branch1Id,
        paymentMethod: "tunai",
        amountPaid: 10000,
        items: [
          {
            productId: bulkProd.id,
            unitId: kgUnit.id,
            qty: 0.833,
            unitPrice: 12004.8,
            weighed: true,
            nominalAmount: 10000,
          },
        ],
      })
      .expect(201);

    const [nominalItem] = nominalSale.body.data.transaction.items;
    expect(nominalItem.isBulk).toBe(true);
    expect(nominalItem.isNegotiated).toBe(false);
    expect(nominalItem.unitLabel).toBe("KG");
    expect(toNumber(nominalItem.qty)).toBe(0.833);
    expect(toNumber(nominalItem.negotiatedPackPrice)).toBe(10000);
    expect(toNumber(nominalSale.body.data.transaction.total)).toBe(10000);

    // Total terpotong = 2 + 250 + 350 + 833 = 1435 gram -> sisa 8565 gram
    const [stockRow] = await db
      .select()
      .from(stocks)
      .where(
        and(
          eq(stocks.storeId, storeId),
          eq(stocks.branchId, branch1Id),
          eq(stocks.productId, bulkProd.id),
        ),
      )
      .limit(1);
    expect(toNumber(stockRow?.qtyBase)).toBe(8565);

    // Analytics qtyBase harus tepat 1435 gram
    const analyticsRes = await request(app)
      .get(api + "/analytics/summary")
      .query({ branchId: branch1Id, metric: "qty" })
      .set(owner())
      .expect(200);
    const bulkStat = analyticsRes.body.data.topProductsByQty.find(
      (p: { productId: string }) => p.productId === bulkProd.id,
    );
    expect(bulkStat?.qtyBase).toBe(1435);
  });
});
