import { describe, expect, it } from "vitest";
import { generateReceiptNumber } from "../src/modules/pos/posTransactions.service";

describe("generateReceiptNumber", () => {
  it("menghasilkan format online INV-{CODE}-{YYYYMMDD}-{HURUF + 5 CHAR} dalam WIB", () => {
    // 2026-12-28 20:30 UTC === 2026-12-29 03:30 WIB
    const date = new Date("2026-12-28T20:30:00.000Z");

    for (let i = 0; i < 50; i += 1) {
      const receipt = generateReceiptNumber("p1", "online", date);
      expect(receipt).toMatch(/^INV-P1-20261229-[A-HJ-NP-Z][2-9A-HJ-NP-Z]{5}$/);
    }
  });

  it("menghasilkan format offline INV-{CODE}-{YYYYMMDD}-{ANGKA + 5 CHAR} dalam WIB", () => {
    const date = new Date("2026-12-29T07:00:00.000Z");

    for (let i = 0; i < 50; i += 1) {
      const receipt = generateReceiptNumber("c2", "offline", date);
      expect(receipt).toMatch(/^INV-C2-20261229-[2-9][2-9A-HJ-NP-Z]{5}$/);
    }
  });

  it("memakai fallback kode CB bila branchShortCode kosong", () => {
    const date = new Date("2026-12-29T07:00:00.000Z");
    const receipt = generateReceiptNumber("   ", "online", date);
    expect(receipt).toMatch(/^INV-CB-20261229-[A-HJ-NP-Z][2-9A-HJ-NP-Z]{5}$/);
  });
});
