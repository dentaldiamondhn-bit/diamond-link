import { resolveTreatmentDefaultSplit, type TreatmentDefaultSplit } from '../feeSplitDefaults.ts';

export interface GiftCertificateFeeSplitInput {
  doctor_id: string;
  doctor_name: string;
  split_mode: 'percentage' | 'fixed_amount';
  percentage: number;
  specialist_amount_hnl: number;
  clinic_amount_hnl: number;
  payout_status: 'pendiente';
  payout_method: 'pendiente';
}

export interface GiftCertificateFeeSplitDoctor {
  id: string;
  name: string;
  is_owner: boolean;
  default_fee_percentage: number;
}

/**
 * Fee splits for a gift-certificate redemption settlement. Returns no split
 * for the clinic owner, nonpositive applied amounts, or specialists without a
 * positive treatment-level or doctor-level configuration. A positive
 * treatment default takes precedence over the doctor default; the doctor
 * default is always treated as a percentage.
 */
export function computeGiftCertificateFeeSplits(input: {
  doctor: GiftCertificateFeeSplitDoctor;
  treatmentDefault: TreatmentDefaultSplit | null;
  appliedAmountHnl: number;
}): GiftCertificateFeeSplitInput[] {
  const { doctor, treatmentDefault, appliedAmountHnl } = input;
  if (!doctor || doctor.is_owner) return [];

  const amount = Number(appliedAmountHnl);
  if (!Number.isFinite(amount) || amount <= 0) return [];

  let mode: 'percentage' | 'fixed_amount';
  let value: number;

  const treatmentValue = treatmentDefault ? Number(treatmentDefault.value) : Number.NaN;
  const hasTreatmentDefault =
    treatmentDefault != null &&
    Number.isFinite(treatmentValue) &&
    treatmentValue > 0 &&
    (treatmentDefault.mode === 'percentage' || treatmentDefault.mode === 'fixed_amount');

  if (hasTreatmentDefault) {
    mode = treatmentDefault.mode;
    value = treatmentValue;
  } else {
    const doctorValue = Number(doctor.default_fee_percentage);
    if (!Number.isFinite(doctorValue) || doctorValue <= 0) return [];
    mode = 'percentage';
    value = doctorValue;
  }

  const resolved = resolveTreatmentDefaultSplit(mode, value, amount);

  return [
    {
      doctor_id: doctor.id,
      doctor_name: doctor.name,
      split_mode: mode,
      percentage: resolved.percentage,
      specialist_amount_hnl: resolved.specialistAmount,
      clinic_amount_hnl: resolved.clinicAmount,
      payout_status: 'pendiente',
      payout_method: 'pendiente',
    },
  ];
}
