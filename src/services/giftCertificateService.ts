import type { GiftCertificateRecord, PublicGiftCertificate } from '../lib/giftCertificates/types';
import type { IssueGiftCertificateInput } from '../lib/giftCertificates/validation';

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

  static async verify(token: string): Promise<PublicGiftCertificate> {
    const response = await fetch(`/api/gift-certificates/verify/${encodeURIComponent(token)}`, {
      cache: 'no-store',
    });
    const payload = await parseGiftCertificateResponse(response);
    return payload.certificate as PublicGiftCertificate;
  }
}
