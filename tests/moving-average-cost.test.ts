import { describe, expect, it } from "vitest";
import { calculateMovingAverageCost } from "../src/modules/inventory/inventory.service";

describe("calculateMovingAverageCost", () => {
  it("menghitung rata-rata tertimbang dengan stok lama", () => {
    // 10 pcs @ Rp10.000 + 10 pcs baru total Rp120.000 => Rp11.000
    expect(calculateMovingAverageCost(10, 10000, 10, 120000)).toBe(11000);
  });

  it("mengabaikan stok lama negatif saat hitung MAC", () => {
    // stok minus -2 + 10 pcs baru total Rp100.000 => Rp10.000
    expect(calculateMovingAverageCost(-2, 8000, 10, 100000)).toBe(10000);
  });
});