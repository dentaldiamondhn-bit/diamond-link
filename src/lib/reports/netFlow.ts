export interface NetFlowTotals {
  grossIncome: number;
  cardFees: number;
  specialistFees: number;
  totalDeductions: number;
  value: number;
}

const CARD_PROCESSING_FEE_RATES: Record<string, number> = {
  tarjeta_credito: 0.0295,
  tarjeta_debito: 0.0295,
  extra_bac_3meses: 0.06,
  extra_bac_6meses: 0.08,
  extra_bac_9meses: 0.1,
};

function toFiniteNumber(value: number | null | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundMoney(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function getCardProcessingFeeRate(metodoPago?: string | null): number {
  const normalized = String(metodoPago || '').trim().toLowerCase();
  return CARD_PROCESSING_FEE_RATES[normalized] ?? 0;
}

export function calculateCardProcessingFee(amountHNL: number, metodoPago?: string | null): number {
  return toFiniteNumber(amountHNL) * getCardProcessingFeeRate(metodoPago);
}

export function calculateNetFlow(input: {
  grossIncome: number;
  cardFees: number;
  specialistFees: number;
}): NetFlowTotals {
  const grossIncome = roundMoney(toFiniteNumber(input.grossIncome));
  const cardFees = roundMoney(toFiniteNumber(input.cardFees));
  const specialistFees = roundMoney(toFiniteNumber(input.specialistFees));
  const totalDeductions = roundMoney(cardFees + specialistFees);
  return {
    grossIncome,
    cardFees,
    specialistFees,
    totalDeductions,
    value: roundMoney(grossIncome - totalDeductions),
  };
}
