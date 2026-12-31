import {
  GIFT_CERTIFICATE_EXPIRY_DAYS,
} from './constants.ts';
import {
  buildGiftCertificateVerificationUrl,
  formatGiftAmount,
  formatGiftCertificateDate,
} from './domain.ts';
import type { GiftCertificateRecord, GiftCertificateRenderModel } from './types.ts';
import { getClinicLogo, getClinicName, getClinicFooter, getClinicWhatsAppHref, formatClinicPhone, type ClinicLocationDisplay } from '@/lib/clinicDisplay';

const DRAFT_FOLIO = 'CDD-GIFT-••••-••••';
const DRAFT_BENEFICIARY_PLACEHOLDER = 'Nombre del beneficiario';
const DRAFT_PURCHASER_PLACEHOLDER = 'Nombre del comprador';
const DRAFT_AMOUNT_PLACEHOLDER = 'L ----';

function trimmedOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function getLegalCopy(phoneDisplay: string): string {
  return `No reembolsable ni canjeable por efectivo. Requiere cita previa vía WhatsApp al ${phoneDisplay}. Válido únicamente con código QR activo. Si el tratamiento elegido requiere una evaluación previa, esta se incluirá sin costo.`;
}

function getContact(phoneDisplay: string): string {
  return `WhatsApp ${phoneDisplay} · www.dentaldiamondhn.com`;
}

export function buildGiftCertificateRenderModel(
  record: GiftCertificateRecord,
  options: { qrDataUrl?: string | null; baseUrl?: string; location?: ClinicLocationDisplay | null } = {},
): GiftCertificateRenderModel {
  const isTreatment = record.coverage_type === 'treatment';
  const location = options.location ?? null;
  const clinicName = getClinicName(location);
  const clinicFooter = getClinicFooter(location);
  const phoneDisplay = formatClinicPhone(location);
  const whatsappHref = getClinicWhatsAppHref(location);
  const lightLogo = getClinicLogo(location, 'light');

  return {
    isDraft: false,
    folio: record.folio,
    beneficiaryName: record.beneficiary_name,
    purchaserName: record.purchaser_name,
    coverageTitle: isTreatment ? 'TRATAMIENTO' : 'VALOR',
    coverageName: isTreatment ? trimmedOrNull(record.treatment_name) : null,
    amountText: formatGiftAmount(record.coverage_amount_hnl),
    issuedDateText: formatGiftCertificateDate(record.issued_at),
    expiresDateText: formatGiftCertificateDate(record.expires_at),
    dedication: trimmedOrNull(record.dedication),
    legalCopy: getLegalCopy(phoneDisplay),
    footer: clinicFooter,
    contact: getContact(phoneDisplay),
    verificationUrl: buildGiftCertificateVerificationUrl(record.token, options.baseUrl),
    qrDataUrl: options.qrDataUrl ?? null,
    logoUrl: lightLogo,
  };
}

export function buildDraftGiftCertificateRenderModel(
  draft: {
    beneficiaryName?: string;
    purchaserName?: string;
    coverageName?: string | null;
    amountHnl?: number | null;
    dedication?: string;
  },
  now: Date = new Date(),
  location?: ClinicLocationDisplay | null,
): GiftCertificateRenderModel {
  const expiresAt = new Date(now.getTime() + GIFT_CERTIFICATE_EXPIRY_DAYS * 86_400_000);
  const coverageName = trimmedOrNull(draft.coverageName);
  const amountHnl = typeof draft.amountHnl === 'number' && Number.isFinite(draft.amountHnl) && draft.amountHnl > 0
    ? draft.amountHnl
    : null;

  const clinicName = getClinicName(location);
  const clinicFooter = getClinicFooter(location);
  const phoneDisplay = formatClinicPhone(location);
  const lightLogo = getClinicLogo(location, 'light');

  return {
    isDraft: true,
    folio: DRAFT_FOLIO,
    beneficiaryName: trimmedOrNull(draft.beneficiaryName) ?? DRAFT_BENEFICIARY_PLACEHOLDER,
    purchaserName: trimmedOrNull(draft.purchaserName) ?? DRAFT_PURCHASER_PLACEHOLDER,
    coverageTitle: coverageName ? 'TRATAMIENTO' : 'VALOR',
    coverageName,
    amountText: amountHnl === null ? DRAFT_AMOUNT_PLACEHOLDER : formatGiftAmount(amountHnl),
    issuedDateText: formatGiftCertificateDate(now),
    expiresDateText: formatGiftCertificateDate(expiresAt),
    dedication: trimmedOrNull(draft.dedication),
    legalCopy: getLegalCopy(phoneDisplay),
    footer: clinicFooter,
    contact: getContact(phoneDisplay),
    verificationUrl: '',
    qrDataUrl: null,
    logoUrl: lightLogo,
  };
}

export function buildGiftWhatsAppMessage(record: GiftCertificateRecord, verificationUrl: string, location?: ClinicLocationDisplay | null): string {
  const clinicName = getClinicName(location);
  const phoneDisplay = formatClinicPhone(location);

  const lines = [
    `¡Hola! Te comparto una Tarjeta de Regalo Digital de ${clinicName}.`,
    '',
    `Para: ${record.beneficiary_name}`,
  ];

  if (record.coverage_type === 'treatment' && record.treatment_name) {
    lines.push(`Tratamiento: ${record.treatment_name}`);
  }

  lines.push(`Valor: ${formatGiftAmount(record.coverage_amount_hnl)}`);
  lines.push(`Folio: ${record.folio}`);
  lines.push(`Válida hasta: ${formatGiftCertificateDate(record.expires_at)}`);
  lines.push(`Verifica aquí: ${verificationUrl}`);

  return lines.join('\n');
}

/**
 * WhatsApp share link. When the purchaser phone is present and usable
 * (at least 6 digits after stripping formatting), pre-fill the recipient;
 * otherwise fall back to the phone-less picker.
 */
export function buildGiftWhatsAppShareUrl(message: string, phone?: string | null): string {
  const text = encodeURIComponent(message);
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length >= 6) {
    return `https://wa.me/${digits}?text=${text}`;
  }
  return `https://wa.me/?text=${text}`;
}

export function buildGiftCertificateFilename(folio: string, extension: 'jpg' | 'pdf'): string {
  const sanitized = folio.replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  return `tarjeta-regalo-${sanitized}.${extension}`;
}
