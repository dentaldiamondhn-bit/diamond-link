import type { GiftCertificatePaymentMethod, GiftCertificateStatus } from './types.ts';

export const GIFT_CERTIFICATE_EXPIRY_DAYS = 90;
export const GIFT_CERTIFICATE_EXTENSION_DAYS = 30;
export const GIFT_CERTIFICATE_PAYMENT_METHODS: readonly GiftCertificatePaymentMethod[] = [
  'efectivo',
  'transferencia',
  'tarjeta_pos',
];
export const GIFT_CERTIFICATE_DEFAULT_BASE_URL = 'https://app.dentaldiamondhn.com';
export const GIFT_CERTIFICATE_REDEMPTION_METHOD = 'gift_certificate';
export const GIFT_CERTIFICATE_TIME_ZONE = 'America/Tegucigalpa';
export const GIFT_CERTIFICATE_WIDTH = 1080;
export const GIFT_CERTIFICATE_HEIGHT = 1920;
export const GIFT_CERTIFICATE_MAX_AMOUNT_HNL = 99999999.99;
export const GIFT_CERTIFICATE_STATUS_LABELS = {
  active: 'Activa',
  redeemed: 'Redimida',
  expired: 'Vencida',
  cancelled: 'Cancelada',
} satisfies Record<GiftCertificateStatus, string>;

/**
 * @deprecated Use dynamic clinic data from lib/clinicDisplay.ts instead.
 * These constants are kept for backward compatibility with existing code
 * that hasn't been migrated to use the clinic location system.
 */
export const GIFT_CERTIFICATE_LEGAL_COPY =
  'No reembolsable ni canjeable por efectivo. Requiere cita previa vía WhatsApp al +504 9498-5346. Válido únicamente con código QR activo. Si el tratamiento elegido requiere una evaluación previa, esta se incluirá sin costo.';
export const GIFT_CERTIFICATE_FOOTER = 'Clínica Dental Diamond · San Pedro Sula, Honduras';
export const GIFT_CERTIFICATE_CONTACT = 'WhatsApp +504 9498-5346 · www.dentaldiamondhn.com';
