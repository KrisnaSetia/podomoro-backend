import { roundCostPrecision } from "./unitConversion";

export interface MarginCheckUnit {
  id: string;
  label: string;
  conversion: number;
  price: number;
}

export interface MarginWarningItem {
  unitId: string;
  unitLabel: string;
  currentSellPrice: number;
  newCostPrice: number;
  marginPercent: number;
  isLoss: boolean;
}
/**
 * Menghitung Moving Average Cost (MAC) per unit dasar dengan presisi 4 desimal.
 * Bila stok lama <= 0, 100% biaya pembelian baru menjadi HPP aktif.
 */
export function calculateMovingAverageCost(
  existingQtyBase: number,
  oldBaseCost: number,
  addedQtyBase: number,
  purchaseTotalCost: number,
): number {
  const effectiveExisting = Math.max(0, existingQtyBase);
  const totalQty = effectiveExisting + addedQtyBase;
  if (totalQty <= 0) return roundCostPrecision(oldBaseCost, 4);
  return roundCostPrecision(
    (effectiveExisting * oldBaseCost + purchaseTotalCost) / totalQty,
    4,
  );
}

/**
 * Mengevaluasi apakah HPP baru menggerus margin (< minMarginPercent) atau melebihi harga jual satuan.
 */
export function evaluateUnitMarginWarnings(
  units: MarginCheckUnit[],
  nextBaseCost: number,
  minMarginPercent = 5,
): MarginWarningItem[] {
  const warnings: MarginWarningItem[] = [];

  for (const unit of units) {
    if (unit.price <= 0) continue;
    const newCostPrice = roundCostPrecision(nextBaseCost * unit.conversion, 4);
    const marginPercent = roundCostPrecision(
      ((unit.price - newCostPrice) / unit.price) * 100,
      2,
    );
    const isLoss = newCostPrice >= unit.price;

    if (isLoss || marginPercent < minMarginPercent) {
      warnings.push({
        unitId: unit.id,
        unitLabel: unit.label,
        currentSellPrice: unit.price,
        newCostPrice,
        marginPercent,
        isLoss,
      });
    }
  }

  return warnings;
}
