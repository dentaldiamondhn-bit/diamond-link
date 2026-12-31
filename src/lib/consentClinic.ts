import type { ClinicLocationDisplay } from './clinicDisplay';

export interface ConsentClinicLocation extends ClinicLocationDisplay {
  created_at?: string;
}

const SNAPSHOT_PATTERN = /<!--DL_CONSENT_CLINIC:([\s\S]*?)-->/;

const DEFAULT_DISPLAY: ClinicLocationDisplay = {
  id: '',
  name: '',
  address: null,
  phone_country: '+504',
  phone_number: null,
  logo_url: '/Logo.svg',
  logo_dark_url: null,
  rtn: null,
  is_active: true,
};

function normalizeDisplay(
  location: Partial<ClinicLocationDisplay> | null | undefined
): ClinicLocationDisplay {
  if (!location) return DEFAULT_DISPLAY;
  return {
    id: location.id ?? '',
    name: location.name ?? '',
    address: location.address ?? null,
    phone_country: location.phone_country ?? DEFAULT_DISPLAY.phone_country,
    phone_number: location.phone_number ?? null,
    logo_url: location.logo_url ?? DEFAULT_DISPLAY.logo_url,
    logo_dark_url: location.logo_dark_url ?? null,
    rtn: location.rtn ?? null,
    is_active: location.is_active ?? true,
  };
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildConsentClinicSnapshot(
  location: ClinicLocationDisplay | null | undefined
): string {
  const display = normalizeDisplay(location);
  if (!display.id && !display.name) return '';
  const encoded = encodeURIComponent(JSON.stringify(display)).replace(/-/g, '%2D');
  return `<!--DL_CONSENT_CLINIC:${encoded}-->`;
}

export function attachConsentClinicSnapshot(
  content: string,
  location: ClinicLocationDisplay | null | undefined
): string {
  if (!content) return content;
  const snapshot = buildConsentClinicSnapshot(location);
  if (!snapshot) return content;
  const cleanContent = content.replace(SNAPSHOT_PATTERN, '').trimEnd();
  return `${cleanContent}\n${snapshot}`;
}

export function readConsentClinicSnapshot(
  content: string | null | undefined
): ClinicLocationDisplay | null {
  if (!content) return null;
  const match = content.match(SNAPSHOT_PATTERN);
  if (!match) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(match[1]));
    if (!parsed || typeof parsed !== 'object' || typeof parsed.name !== 'string') {
      return null;
    }
    return normalizeDisplay(parsed as Partial<ClinicLocationDisplay>);
  } catch {
    return null;
  }
}

/**
 * Resolves the clinic identity that belongs to a stored consent.
 * - New consents carry an immutable snapshot inside their content.
 * - Legacy consents are matched against the clinic name present in their
 *   stored content; legacy pediatric records without a name fall back to the
 *   oldest clinic location (the historical single-clinic location).
 */
export function resolveConsentClinicLocation(
  content: string | null | undefined,
  locations: ConsentClinicLocation[] | null | undefined,
  fallback?: ClinicLocationDisplay | null
): ClinicLocationDisplay {
  const snapshot = readConsentClinicSnapshot(content);
  if (snapshot) return snapshot;

  const candidates = (locations ?? []).filter((loc) => !!loc && !!loc.name?.trim());

  if (content && candidates.length > 0) {
    const normalizedContent = normalizeText(content);
    const matches = candidates
      .map((loc) => ({
        loc,
        index: normalizedContent.indexOf(normalizeText(loc.name)),
      }))
      .filter((entry) => entry.index >= 0)
      .sort((a, b) => {
        if (a.index !== b.index) return a.index - b.index;
        return b.loc.name.length - a.loc.name.length;
      });
    if (matches.length > 0) {
      return normalizeDisplay(matches[0].loc);
    }
  }

  if (candidates.length > 0) {
    const oldest = [...candidates].sort((a, b) => {
      const aTime = a.created_at ?? '';
      const bTime = b.created_at ?? '';
      if (aTime && bTime) return aTime.localeCompare(bTime);
      if (aTime) return -1;
      if (bTime) return 1;
      return 0;
    })[0];
    return normalizeDisplay(oldest);
  }

  return normalizeDisplay(fallback);
}
