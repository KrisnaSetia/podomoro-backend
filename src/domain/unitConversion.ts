export function roundCostPrecision(value: number, decimals = 4): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function toNumber(
  value: string | number | null | undefined,
  fallback = 0,
): number {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function computeUnitCostFromBase(
  baseCost: number,
  conversion: number,
): number {
  return roundCostPrecision(baseCost * conversion, 4);
}

export interface BaseUnitsDeductionInput {
  qty: number;
  conversion: number;
  isBundle?: boolean;
  bundleBaseUnitsDeducted?: number;
}

export function calculateBaseUnitsDeducted(
  input: BaseUnitsDeductionInput,
): number {
  const safeQty = Math.max(0, input.qty);
  if (
    input.isBundle &&
    input.bundleBaseUnitsDeducted !== undefined &&
    input.bundleBaseUnitsDeducted > 0
  ) {
    return roundCostPrecision(safeQty * input.bundleBaseUnitsDeducted, 4);
  }
  const safeConversion = Math.max(0, input.conversion);
  return roundCostPrecision(safeQty * safeConversion, 4);
}
