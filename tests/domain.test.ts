import { describe, expect, it } from "vitest";
import {
  calculateMovingAverageCost,
  evaluateUnitMarginWarnings,
} from "../src/domain/inventoryMath";
import {
  calculateBulkWeightPrice,
  calculateCartTotals,
  evaluateCartDiscountGuard,
  evaluateNegotiatedPrice,
  type DomainCartItem,
} from "../src/domain/pricingGuard";
import {
  calculateBaseUnitsDeducted,
  roundCostPrecision,
  toNumber,
} from "../src/domain/unitConversion";

describe("unitConversion", () => {
  it("membulatkan presisi 4 desimal dan aman untuk NaN/Infinity", () => {
    expect(roundCostPrecision(12.34567)).toBe(12.3457);
    expect(roundCostPrecision(Number.NaN)).toBe(0);
    expect(roundCostPrecision(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it("mengonversi string DECIMAL Postgres ke number", () => {
    expect(toNumber("12500.5000")).toBe(12500.5);
    expect(toNumber(null, 5)).toBe(5);
    expect(toNumber("abc", 0)).toBe(0);
  });

  it("menghitung pengurangan base unit untuk reguler dan bundle", () => {
    expect(calculateBaseUnitsDeducted({ qty: 2, conversion: 12 })).toBe(24);
    expect(
      calculateBaseUnitsDeducted({
        qty: 3,
        conversion: 1,
        isBundle: true,
        bundleBaseUnitsDeducted: 5,
      }),
    ).toBe(15);
  });
});

describe("inventoryMath", () => {
  it("menghitung MAC dengan presisi 4 desimal", () => {
    expect(calculateMovingAverageCost(10, 10000, 10, 120000)).toBe(11000);
    expect(calculateMovingAverageCost(-5, 8000, 10, 100000)).toBe(10000);
  });

  it("mendeteksi margin warning (< 5%) dan rugi (isLoss)", () => {
    const warnings = evaluateUnitMarginWarnings(
      [
        { id: "u1", label: "Pcs", conversion: 1, price: 1000 }, // rugi (cost 1050)
        { id: "u2", label: "Pak", conversion: 10, price: 10800 }, // margin ~2.78%
        { id: "u3", label: "Dus", conversion: 100, price: 130000 }, // sehat
      ],
      1050,
    );

    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatchObject({ unitId: "u1", isLoss: true });
    expect(warnings[1]).toMatchObject({ unitId: "u2", isLoss: false });
  });
});

describe("pricingGuard", () => {
  it("menghitung harga curah secara proporsional dari harga 1 kg (pembulatan Rp 1 terdekat)", () => {
    expect(calculateBulkWeightPrice(0.25, 14500)).toBe(3625);
    expect(calculateBulkWeightPrice(0.5, 14500)).toBe(7250);
    expect(calculateBulkWeightPrice(1, 14500)).toBe(14500);
  });

  it("mengevaluasi harga nego terhadap HPP, harga standar, dan status pending", () => {
    expect(evaluateNegotiatedPrice(9000, 12000, 9000).status).toBe("blocked");
    expect(evaluateNegotiatedPrice(11000, 12000, 9000, true).status).toBe(
      "blocked",
    );
    expect(evaluateNegotiatedPrice(10500, 12000, 9000).status).toBe(
      "safe_warn",
    );
    expect(evaluateNegotiatedPrice(12000, 12000, 9000).status).toBe(
      "safe_high",
    );
  });

  const sampleItems: DomainCartItem[] = [
    {
      name: "Beras 5kg",
      qty: 1,
      unitPrice: 70000,
      standardUnitPrice: 70000,
      internalUnitCost: 56000,
      baseUnitsPerQty: 5000,
    },
  ];

  it("mengizinkan diskon Kasir <= 10% dan menolak > 10%", () => {
    const ok = evaluateCartDiscountGuard(
      sampleItems,
      { type: "percent", value: 10 },
      "kasir",
    );
    expect(ok.allowed).toBe(true);
    expect(ok.discountAmount).toBe(7000);

    const blocked = evaluateCartDiscountGuard(
      sampleItems,
      { type: "percent", value: 12 },
      "kasir",
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.exceedsKasirCap).toBe(true);
  });

  it("mengizinkan Admin/Owner diskon > 10% selama tidak tembus HPP, dan menolak bila rugi", () => {
    const ok = evaluateCartDiscountGuard(
      sampleItems,
      { type: "percent", value: 15 },
      "admin",
    );
    expect(ok.allowed).toBe(true);

    const loss = evaluateCartDiscountGuard(
      sampleItems,
      { type: "percent", value: 25 },
      "owner",
    );
    expect(loss.allowed).toBe(false);
    expect(loss.violatedItemNames).toContain("Beras 5kg");
  });

  it("menolak diskon jika ada item pending cost, dan mengabaikan HPP untuk item custom", () => {
    const pendingRes = evaluateCartDiscountGuard(
      [{ ...sampleItems[0], isPendingCost: true }],
      { type: "amount", value: 1000 },
      "owner",
    );
    expect(pendingRes.allowed).toBe(false);

    const customOnly: DomainCartItem[] = [
      {
        name: "Jasa Bungkus",
        qty: 1,
        unitPrice: 10000,
        standardUnitPrice: 10000,
        internalUnitCost: 0,
        baseUnitsPerQty: 0,
        isCustom: true,
      },
    ];
    const totals = calculateCartTotals(customOnly, {
      type: "amount",
      value: 2000,
    });
    expect(totals.total).toBe(8000);
    expect(
      evaluateCartDiscountGuard(
        customOnly,
        { type: "amount", value: 2000 },
        "admin",
      ).allowed,
    ).toBe(true);
  });
});
