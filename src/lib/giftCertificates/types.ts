export type GiftCertificateStatus = 'active' | 'redeemed' | 'expired' | 'cancelled';

export type GiftCertificateCoverageType = 'treatment' | 'fixed_amount';

export type GiftCertificatePaymentMethod = 'efectivo' | 'transferencia' | 'tarjeta_pos';

export interface GiftCertificateRecord {
  id: string;
  token: string;
  folio: string;
  status: GiftCertificateStatus;
  coverage_type: GiftCertificateCoverageType;
  treatment_id: number | null;
  treatment_name: string | null;
  coverage_amount_hnl: number;
  beneficiary_name: string;
  purchaser_name: string;
  purchaser_phone: string | null;
  dedication: string | null;
  payment_method: GiftCertificatePaymentMethod;
  issued_at: string;
  expires_at: string;
  issued_by: string;
  clinic_location_id: string | null;
  issuance_payment_id: string;
  redeemed_at: string | null;
  redemption_patient_id: string | null;
  redemption_patient_name: string | null;
  redemption_treatment_id: string | null;
  redemption_treatment_name: string | null;
  redemption_payment_id: string | null;
  redeemed_by: string | null;
  extended_at: string | null;
  extended_by: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicGiftCertificate {
  folio: string;
  status: GiftCertificateStatus;
  beneficiaryName: string;
  coverageType: GiftCertificateCoverageType;
  treatmentName: string | null;
  coverageAmountHnl: number;
  issuedAt: string;
  expiresAt: string;
  redeemedAt: string | null;
  redeemedPatientName: string | null;
  redeemedTreatmentName: string | null;
  issuedByUserId: string;
  clinicLocationId: string | null;
}

export interface GiftRedemptionAmounts {
  appliedAmountHnl: number;
  excessCreditHnl: number;
  remainingBalanceHnl: number;
}

export interface GiftCertificateRenderModel {
  isDraft: boolean;
  folio: string;
  beneficiaryName: string;
  purchaserName: string;
  coverageTitle: 'TRATAMIENTO' | 'VALOR';
  coverageName: string | null;
  amountText: string;
  issuedDateText: string;
  expiresDateText: string;
  dedication: string | null;
  clinicName: string;
  legalCopy: string;
  footer: string;
  contact: string;
  verificationUrl: string;
  qrDataUrl: string | null;
  logoUrl: string;
}
