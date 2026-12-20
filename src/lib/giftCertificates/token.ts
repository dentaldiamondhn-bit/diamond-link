import { randomBytes } from 'node:crypto';

const GIFT_CERTIFICATE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function createGiftCertificateToken(): string {
  return randomBytes(32).toString('base64url');
}

export function isGiftCertificateToken(value: string): boolean {
  return typeof value === 'string' && GIFT_CERTIFICATE_TOKEN_PATTERN.test(value);
}
