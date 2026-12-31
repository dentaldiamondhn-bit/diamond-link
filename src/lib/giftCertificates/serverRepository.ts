import 'server-only';
import { createServerServiceClient } from '../supabase/server';
import { getActiveClinicLocationForUser } from '../server/clinicLocation';
import { currencyConversionService } from '../../services/currencyConversionService';
import { GiftCertificateError } from './errors.ts';
import { createGiftCertificateToken, isGiftCertificateToken } from './token.ts';
import { calculateGiftRedemption, effectiveGiftCertificateStatus, toPublicGiftCertificate } from './domain.ts';
import { computeGiftCertificateFeeSplits } from './accounting.ts';
import type { IssueGiftCertificateInput, RedeemGiftCertificateInput } from './validation.ts';
import type { GiftCertificateRecord, GiftCertificateStatus, GiftCertificateCoverageType, GiftCertificatePaymentMethod, PublicGiftCertificate } from './types.ts';

type ServerSupabaseClient = ReturnType<typeof createServerServiceClient>;

function mapCertificateRow(row: Record<string, unknown>): GiftCertificateRecord {
  const nullableString = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
  return {
    id: String(row.id),
    token: String(row.token),
    folio: String(row.folio),
    status: row.status as GiftCertificateStatus,
    coverage_type: row.coverage_type as GiftCertificateCoverageType,
    treatment_id: row.treatment_id === null || row.treatment_id === undefined ? null : Number(row.treatment_id),
    treatment_name: nullableString(row.treatment_name),
    coverage_amount_hnl: Number(row.coverage_amount_hnl),
    beneficiary_name: String(row.beneficiary_name),
    purchaser_name: String(row.purchaser_name),
    purchaser_phone: nullableString(row.purchaser_phone),
    dedication: nullableString(row.dedication),
    payment_method: row.payment_method as GiftCertificatePaymentMethod,
    issued_by: String(row.issued_by),
    clinic_location_id: nullableString(row.clinic_location_id),
    issued_at: String(row.issued_at),
    expires_at: String(row.expires_at),
    issuance_payment_id: nullableString(row.issuance_payment_id),
    redeemed_at: nullableString(row.redeemed_at),
    redemption_patient_id: nullableString(row.redemption_patient_id),
    redemption_patient_name: nullableString(row.redemption_patient_name),
    redemption_treatment_id: nullableString(row.redemption_treatment_id),
    redemption_treatment_name: nullableString(row.redemption_treatment_name),
    redemption_payment_id: nullableString(row.redemption_payment_id),
    redeemed_by: nullableString(row.redeemed_by),
    extended_at: nullableString(row.extended_at),
    extended_by: nullableString(row.extended_by),
    cancelled_at: nullableString(row.cancelled_at),
    cancelled_by: nullableString(row.cancelled_by),
    cancellation_reason: nullableString(row.cancellation_reason),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

async function expireCertificates(supabase: ServerSupabaseClient): Promise<void> {
  const { error } = await supabase.rpc('expire_gift_certificates');
  if (error) {
    console.error('gift_certificates: expiry sweep failed', error.message);
  }
}

function translateRpcError(message: string): GiftCertificateError {
  const lower = message.toLowerCase();
  if (lower.includes('folio_exhausted')) return new GiftCertificateError('folio_exhausted');
  if (lower.includes('invalid_token')) return new GiftCertificateError('invalid_token');
  if (lower.includes('gift_certificate_not_active') || lower.includes('invalid_state')) {
    return new GiftCertificateError('invalid_state');
  }
  if (lower.includes('gift_certificate_expired')) return new GiftCertificateError('expired');
  if (
    lower.includes('gift_certificate_treatment_mismatch') ||
    lower.includes('certificate_treatment_mismatch')
  ) {
    return new GiftCertificateError('treatment_mismatch');
  }
  if (lower.includes('invalid_treatment')) return new GiftCertificateError('treatment_not_found');
  if (lower.includes('gift_certificate_not_found')) return new GiftCertificateError('not_found');
  if (lower.includes('gift_certificate_extension_used')) return new GiftCertificateError('invalid_state');
  if (lower.includes('invalid_patient')) return new GiftCertificateError('patient_not_found');
  if (lower.includes('invalid_doctor')) return new GiftCertificateError('doctor_not_found');
  if (lower.includes('invalid_fee_splits')) return new GiftCertificateError('invalid_configuration');
  if (lower.includes('duplicate key') || lower.includes('unique')) {
    return new GiftCertificateError('conflict');
  }
  return new GiftCertificateError('invalid_configuration');
}

export async function listGiftCertificates(): Promise<GiftCertificateRecord[]> {
  const supabase = createServerServiceClient();
  await expireCertificates(supabase);

  const { data, error } = await supabase
    .from('gift_certificates')
    .select('*')
    .order('issued_at', { ascending: false });

  if (error) {
    console.error('gift_certificates: list failed', error.message);
    throw new Error('gift_certificates_list_failed');
  }

  return (data ?? []).map((row) => mapCertificateRow(row as Record<string, unknown>));
}

export async function getPublicGiftCertificateByToken(token: string): Promise<PublicGiftCertificate | null> {
  if (!isGiftCertificateToken(token)) {
    throw new GiftCertificateError('invalid_token');
  }

  // No expiry sweep here: unauthenticated lookups must not trigger writes.
  // The DTO derives effective expiry from expires_at, and the redeem RPC
  // rechecks expiry under its own lock.
  const supabase = createServerServiceClient();

  const { data, error } = await supabase
    .from('gift_certificates')
    .select('*')
    .eq('token', token)
    .maybeSingle();

  if (error) {
    console.error('gift_certificates: public lookup failed', error.message);
    throw new GiftCertificateError('not_found');
  }

  if (!data) {
    return null;
  }

  return toPublicGiftCertificate(mapCertificateRow(data as Record<string, unknown>));
}

export async function issueGiftCertificate(
  input: IssueGiftCertificateInput,
  actorId: string,
): Promise<GiftCertificateRecord> {
  const supabase = createServerServiceClient();

  let coverageType: GiftCertificateCoverageType;
  let treatmentId: number | null = null;
  let treatmentName: string | null = null;
  let coverageAmountHnl: number;

  if (input.coverageType === 'treatment') {
    const { data, error } = await supabase
      .from('tratamientos')
      .select('id, nombre, precio, moneda, activo')
      .eq('id', input.treatmentId)
      .maybeSingle();

    if (error) {
      console.error('gift_certificates: treatment lookup failed', error.message);
      throw new GiftCertificateError('treatment_not_found');
    }
    if (!data || data.activo === false) {
      throw new GiftCertificateError('treatment_not_found');
    }

    const conversion = await currencyConversionService.convertAmount(
      Number(data.precio),
      data.moneda ?? 'HNL',
      'HNL',
    );
    coverageAmountHnl = Math.round(conversion.convertedAmount * 100) / 100;
    if (!Number.isFinite(coverageAmountHnl) || coverageAmountHnl <= 0) {
      throw new GiftCertificateError('invalid_configuration');
    }

    treatmentId = Number(data.id);
    treatmentName = String(data.nombre);
    coverageType = 'treatment';
  } else {
    coverageType = 'fixed_amount';
    coverageAmountHnl = input.amountHnl;
  }

  const token = createGiftCertificateToken();
  const issuedAt = new Date().toISOString();

  // Stamp the certificate with the clinic location active at issuance time;
  // saved certificates keep this identity even if the issuer switches locations.
  let clinicLocationId: string | null = null;
  try {
    const clinicLocation = await getActiveClinicLocationForUser(actorId);
    clinicLocationId = clinicLocation?.id || null;
  } catch (clinicError) {
    console.error('gift_certificates: clinic location resolution failed', clinicError);
  }

  const { data, error } = await supabase.rpc('issue_gift_certificate', {
    p_token: token,
    p_coverage_type: coverageType,
    p_treatment_id: treatmentId,
    p_treatment_name: treatmentName,
    p_coverage_amount_hnl: coverageAmountHnl,
    p_beneficiary_name: input.beneficiaryName,
    p_purchaser_name: input.purchaserName,
    p_purchaser_phone: input.purchaserPhone ?? null,
    p_dedication: input.dedication ?? null,
    p_payment_method: input.paymentMethod,
    p_actor_id: actorId,
    p_issued_at: issuedAt,
    p_clinic_location_id: clinicLocationId,
  });

  if (error) {
    console.error('gift_certificates: issuance failed', error.message);
    throw translateRpcError(error.message);
  }

  return mapCertificateRow(data as Record<string, unknown>);
}

export async function extendGiftCertificate(
  certificateId: string,
  actorId: string,
): Promise<GiftCertificateRecord> {
  const supabase = createServerServiceClient();

  const { data, error } = await supabase.rpc('extend_gift_certificate', {
    p_certificate_id: certificateId,
    p_actor_id: actorId,
  });

  if (error) {
    console.error('gift_certificates: extension failed', error.message);
    throw translateRpcError(error.message);
  }

  return mapCertificateRow(data as Record<string, unknown>);
}

export async function cancelGiftCertificate(
  certificateId: string,
  actorId: string,
  reason: string,
): Promise<GiftCertificateRecord> {
  const supabase = createServerServiceClient();

  const { data, error } = await supabase.rpc('cancel_gift_certificate', {
    p_certificate_id: certificateId,
    p_actor_id: actorId,
    p_reason: reason,
  });

  if (error) {
    console.error('gift_certificates: cancellation failed', error.message);
    throw translateRpcError(error.message);
  }

  return mapCertificateRow(data as Record<string, unknown>);
}

export interface RedeemGiftCertificateResult {
  certificateId: string;
  treatmentId: string;
  paymentId: string;
  appliedAmountHnl: number;
  excessCreditHnl: number;
}

export async function redeemGiftCertificate(
  certificateId: string,
  input: RedeemGiftCertificateInput,
  actorId: string,
): Promise<RedeemGiftCertificateResult> {
  const supabase = createServerServiceClient();

  const { data: certificateRow, error: certificateError } = await supabase
    .from('gift_certificates')
    .select('*')
    .eq('id', certificateId)
    .maybeSingle();

  if (certificateError) {
    console.error('gift_certificates: redemption lookup failed', certificateError.message);
    throw new GiftCertificateError('not_found');
  }
  if (!certificateRow) {
    throw new GiftCertificateError('not_found');
  }

  const certificate = mapCertificateRow(certificateRow as Record<string, unknown>);
  if (effectiveGiftCertificateStatus(certificate) !== 'active') {
    throw new GiftCertificateError('invalid_state');
  }

  const { data: patientRow, error: patientError } = await supabase
    .from('patients')
    .select('paciente_id, nombre_completo')
    .eq('paciente_id', input.patientId)
    .maybeSingle();
  if (patientError || !patientRow) {
    throw new GiftCertificateError('patient_not_found');
  }

  const { data: treatmentRow, error: treatmentError } = await supabase
    .from('tratamientos')
    .select('id, nombre, codigo, precio, moneda, activo, default_specialist_split_mode, default_specialist_split_value')
    .eq('id', input.treatmentId)
    .maybeSingle();
  if (treatmentError || !treatmentRow || treatmentRow.activo === false) {
    throw new GiftCertificateError('treatment_not_found');
  }
  if (certificate.coverage_type === 'treatment' && Number(treatmentRow.id) !== certificate.treatment_id) {
    throw new GiftCertificateError('treatment_mismatch');
  }

  const { data: doctorRow, error: doctorError } = await supabase
    .from('doctors')
    .select('id, name, is_owner, default_fee_percentage')
    .eq('id', input.doctorId)
    .maybeSingle();
  if (doctorError || !doctorRow) {
    throw new GiftCertificateError('doctor_not_found');
  }

  const conversion = await currencyConversionService.convertAmount(
    Number(treatmentRow.precio),
    treatmentRow.moneda ?? 'HNL',
    'HNL',
  );
  const totalHnl = Math.round(conversion.convertedAmount * 100) / 100;
  if (!Number.isFinite(totalHnl) || totalHnl <= 0) {
    throw new GiftCertificateError('invalid_configuration');
  }

  const treatmentDefaultMode = String(treatmentRow.default_specialist_split_mode || '').toLowerCase();
  const treatmentDefaultValue = Number(treatmentRow.default_specialist_split_value);
  const treatmentDefault =
    (treatmentDefaultMode === 'percentage' || treatmentDefaultMode === 'fixed_amount') &&
    Number.isFinite(treatmentDefaultValue) &&
    treatmentDefaultValue > 0
      ? { mode: treatmentDefaultMode as 'percentage' | 'fixed_amount', value: treatmentDefaultValue }
      : null;

  const { appliedAmountHnl } = calculateGiftRedemption(certificate.coverage_amount_hnl, totalHnl);
  const splits = computeGiftCertificateFeeSplits({
    doctor: {
      id: String(doctorRow.id),
      name: String(doctorRow.name),
      is_owner: doctorRow.is_owner === true,
      default_fee_percentage: Number(doctorRow.default_fee_percentage) || 0,
    },
    treatmentDefault,
    appliedAmountHnl,
  });

  const { data, error } = await supabase.rpc('redeem_gift_certificate', {
    p_certificate_id: certificateId,
    p_actor_id: actorId,
    p_patient_id: input.patientId,
    p_treatment_catalog_id: input.treatmentId,
    p_doctor_id: input.doctorId,
    p_treatment_total_hnl: totalHnl,
    p_fee_splits: splits[0] ?? null,
  });

  if (error) {
    console.error('gift_certificates: redemption failed', error.message);
    throw translateRpcError(error.message);
  }

  return {
    certificateId: String(data.certificate_id),
    treatmentId: String(data.treatment_id),
    paymentId: String(data.payment_id),
    appliedAmountHnl: Number(data.applied_amount_hnl),
    excessCreditHnl: Number(data.excess_credit_hnl),
  };
}
