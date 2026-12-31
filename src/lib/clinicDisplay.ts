import type { ClinicLocation } from '@/lib/server/clinicLocation';

export interface ClinicLocationDisplay {
  id: string;
  name: string;
  address: string | null;
  phone_country: string;
  phone_number: string | null;
  logo_url: string | null;
  logo_dark_url: string | null;
  rtn: string | null;
  is_active: boolean;
}

const DEFAULT_DISPLAY: ClinicLocationDisplay = {
  id: '',
  name: 'Clínica Dental Diamond',
  address: 'Bo. Guamilito 6ta calle entre 9 y 10 avenida, Plaza INSOLH local A3, San Pedro Sula, Honduras',
  phone_country: '+504',
  phone_number: '9498-5346',
  logo_url: '/Logo.svg',
  logo_dark_url: null,
  rtn: null,
  is_active: true,
};

function normalizeLocation(loc: ClinicLocation | ClinicLocationDisplay | null | undefined): ClinicLocationDisplay {
  if (!loc) return DEFAULT_DISPLAY;
  return {
    id: loc.id ?? '',
    name: loc.name ?? DEFAULT_DISPLAY.name,
    address: loc.address ?? DEFAULT_DISPLAY.address,
    phone_country: loc.phone_country ?? DEFAULT_DISPLAY.phone_country,
    phone_number: loc.phone_number ?? DEFAULT_DISPLAY.phone_number,
    logo_url: loc.logo_url ?? DEFAULT_DISPLAY.logo_url,
    logo_dark_url: loc.logo_dark_url ?? DEFAULT_DISPLAY.logo_dark_url,
    rtn: loc.rtn ?? DEFAULT_DISPLAY.rtn,
    is_active: loc.is_active ?? true,
  };
}

export function formatClinicPhone(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  const country = loc.phone_country?.replace('+', '') ?? '504';
  const number = loc.phone_number?.replace(/\D/g, '') ?? '94985346';
  const formatted = number.length === 8 ? `${number.slice(0, 4)}-${number.slice(4)}` : number;
  return `+${country} ${formatted}`;
}

export function getClinicLogo(
  location: ClinicLocation | ClinicLocationDisplay | null | undefined,
  theme: 'light' | 'dark' = 'light'
): string {
  const loc = normalizeLocation(location);
  if (theme === 'dark' && loc.logo_dark_url) {
    return loc.logo_dark_url;
  }
  return loc.logo_url ?? DEFAULT_DISPLAY.logo_url;
}

export function getClinicAddress(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  return loc.address ?? DEFAULT_DISPLAY.address;
}

export function getClinicName(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  return loc.name;
}

export function replaceLegacyClinicName(content: string, clinicName: string): string {
  if (!content || !clinicName) return content;
  return content.replace(/cl[ií]nica dental diamond/gi, clinicName);
}

export function getClinicRTN(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  return loc.rtn ?? '';
}

export function getClinicFooter(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  const parts = [loc.name];
  if (loc.address) parts.push(loc.address.split(',')[0]);
  parts.push(formatClinicPhone(loc));
  return parts.join(' · ');
}

export function getClinicShortAddress(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  if (!loc.address) return 'San Pedro Sula, Honduras';
  const parts = loc.address.split(',');
  return parts.slice(0, 2).join(', ').trim() || 'San Pedro Sula, Honduras';
}

export function getClinicCity(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  if (!loc.address) return 'San Pedro Sula';
  const parts = loc.address.split(',');
  const cityPart = parts.find((p) => p.trim().toLowerCase().includes('san pedro') || p.trim().toLowerCase().includes('sula'));
  return cityPart?.trim() ?? 'San Pedro Sula';
}

export function getClinicWhatsAppHref(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  const country = loc.phone_country?.replace('+', '') ?? '504';
  const number = loc.phone_number?.replace(/\D/g, '') ?? '94985346';
  return `https://wa.me/${country}${number}`;
}

export function formatClinicPhoneForTel(location: ClinicLocation | ClinicLocationDisplay | null | undefined): string {
  const loc = normalizeLocation(location);
  const country = loc.phone_country?.replace('+', '') ?? '504';
  const number = loc.phone_number?.replace(/\D/g, '') ?? '94985346';
  return `+${country}${number}`;
}

export function getDisplayLocation(location: ClinicLocation | ClinicLocationDisplay | null | undefined): ClinicLocationDisplay {
  return normalizeLocation(location);
}