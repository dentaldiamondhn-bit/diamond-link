import type { GiftCertificateRecord, PublicGiftCertificate } from '../lib/giftCertificates/types';
import type { IssueGiftCertificateInput, RedeemGiftCertificateInput } from '../lib/giftCertificates/validation';
import type { RedeemGiftCertificateResult } from '../lib/giftCertificates/serverRepository';

const GENERIC_ERROR_MESSAGE = 'No se pudo procesar la solicitud';

async function parseGiftCertificateResponse(response: Response): Promise<Record<string, unknown>> {
  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const message = typeof payload?.error === 'string' && payload.error ? payload.error : GENERIC_ERROR_MESSAGE;
    throw new Error(message);
  }
  return payload ?? {};
}

export class GiftCertificateService {
  static async list(): Promise<GiftCertificateRecord[]> {
    const response = await fetch('/api/gift-certificates', { cache: 'no-store' });
    const payload = await parseGiftCertificateResponse(response);
    return (payload.certificates ?? []) as GiftCertificateRecord[];
  }

  static async issue(input: IssueGiftCertificateInput): Promise<GiftCertificateRecord> {
    const response = await fetch('/api/gift-certificates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      cache: 'no-store',
    });
    const payload = await parseGiftCertificateResponse(response);
    return payload.certificate as GiftCertificateRecord;
  }

  static async redeem(id: string, input: RedeemGiftCertificateInput): Promise<RedeemGiftCertificateResult> {
    const response = await fetch(`/api/gift-certificates/${encodeURIComponent(id)}/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      cache: 'no-store',
    });
    const payload = await parseGiftCertificateResponse(response);
    return payload.result as RedeemGiftCertificateResult;
  }

  static async extend(id: string): Promise<GiftCertificateRecord> {
    const response = await fetch(`/api/gift-certificates/${encodeURIComponent(id)}/extend`, {
      method: 'POST',
      cache: 'no-store',
    });
    const payload = await parseGiftCertificateResponse(response);
    return payload.certificate as GiftCertificateRecord;
  }

  static async cancel(id: string, reason: string): Promise<GiftCertificateRecord> {
    const response = await fetch(`/api/gift-certificates/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
      cache: 'no-store',
    });
    const payload = await parseGiftCertificateResponse(response);
    return payload.certificate as GiftCertificateRecord;
  }

  static async verify(token: string): Promise<PublicGiftCertificate> {
    const response = await fetch(`/api/gift-certificates/verify/${encodeURIComponent(token)}`, {
      cache: 'no-store',
    });
    const payload = await parseGiftCertificateResponse(response);
    return payload.certificate as PublicGiftCertificate;
  }
}
