export type FeeSplitMode = 'percentage' | 'fixed_amount';

export interface TreatmentDefaultSplit {
  mode: FeeSplitMode;
  value: number;
}

export interface ResolvedFeeSplit {
  percentage: number;
  specialistAmount: number;
  clinicAmount: number;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * Resolve specialist/clinic amounts for a treatment-level default split
 * against a payment amount (or a catalog price for previews).
 * Percentage defaults scale with the amount; fixed defaults are capped
 * at the amount so the split never exceeds what was actually paid.
 */
export function resolveTreatmentDefaultSplit(
  mode: FeeSplitMode,
  value: number,
  amount: number,
): ResolvedFeeSplit {
  const base = Number.isFinite(amount) && amount > 0 ? amount : 0;

  if (mode === 'percentage') {
    const percentage = Math.min(100, Math.max(0, Number(value) || 0));
    const specialistAmount = base > 0 ? round2((base * percentage) / 100) : 0;
    return {
      percentage,
      specialistAmount,
      clinicAmount: Math.max(0, round2(base - specialistAmount)),
    };
  }

  const specialistAmount = Math.max(0, Math.min(base, Number(value) || 0));
  return {
    percentage: base > 0 ? round2((specialistAmount / base) * 100) : 0,
    specialistAmount,
    clinicAmount: Math.max(0, round2(base - specialistAmount)),
  };
}
