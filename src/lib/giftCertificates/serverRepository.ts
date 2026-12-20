import 'server-only';
import { createServerServiceClient } from '../supabase/server';
import { currencyConversionService } from '../../services/currencyConversionService';
import { GiftCertificateError } from './errors.ts';
import { createGiftCertificateToken, isGiftCertificateToken } from './token.ts';
import { toPublicGiftCertificate } from './domain.ts';
import type { IssueGiftCertificateInput } from './validation.ts';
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
    dedication: nullableString(row.dedication),
    payment_method: row.payment_method as GiftCertificatePaymentMethod,
    issued_by: String(row.issued_by),
    issued_at: String(row.issued_at),
    expires_at: String(row.expires_at),
    issuance_payment_id: String(row.issuance_payment_id),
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

  const supabase = createServerServiceClient();
  await expireCertificates(supabase);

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

  const { data, error } = await supabase.rpc('issue_gift_certificate', {
    p_token: token,
    p_coverage_type: coverageType,
    p_treatment_id: treatmentId,
    p_treatment_name: treatmentName,
    p_coverage_amount_hnl: coverageAmountHnl,
    p_beneficiary_name: input.beneficiaryName,
    p_purchaser_name: input.purchaserName,
    p_dedication: input.dedication ?? null,
    p_payment_method: input.paymentMethod,
    p_actor_id: actorId,
    p_issued_at: issuedAt,
  });

  if (error) {
    console.error('gift_certificates: issuance failed', error.message);
    throw translateRpcError(error.message);
  }

  return mapCertificateRow(data as Record<string, unknown>);
}
