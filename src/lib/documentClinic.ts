import type { ClinicLocationDisplay } from './clinicDisplay';

export interface DocumentClinicLocation extends ClinicLocationDisplay {
  created_at?: string;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDisplay(
  location: Partial<ClinicLocationDisplay> | null | undefined
): ClinicLocationDisplay {
  return {
    id: location?.id ?? '',
    name: location?.name ?? '',
    address: location?.address ?? null,
    phone_country: location?.phone_country ?? '+504',
    phone_number: location?.phone_number ?? null,
    logo_url: location?.logo_url ?? '/Logo.svg',
    logo_dark_url: location?.logo_dark_url ?? null,
    rtn: location?.rtn ?? null,
    is_active: location?.is_active ?? true,
  };
}

export function oldestClinicLocation(
  locations: DocumentClinicLocation[] | null | undefined
): DocumentClinicLocation | null {
  const candidates = (locations ?? []).filter((loc) => !!loc && !!loc.name?.trim());
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => {
    const aTime = a.created_at ?? '';
    const bTime = b.created_at ?? '';
    if (aTime && bTime) return aTime.localeCompare(bTime);
    if (aTime) return -1;
    if (bTime) return 1;
    return 0;
  })[0];
}

/**
 * Resolves the clinic identity that belongs to a saved document.
 * - Documents stamped with a clinic location id resolve to that location.
 * - Unknown or missing ids fall back to the oldest clinic location (the
 *   historical single-clinic era), then to the provided fallback (the active
 *   location) so unsaved/new documents still render with current settings.
 */
export function resolveDocumentClinicLocation(
  locationId: string | null | undefined,
  locations: DocumentClinicLocation[] | null | undefined,
  fallback?: ClinicLocationDisplay | null
): ClinicLocationDisplay {
  const list = locations ?? [];
  if (locationId) {
    const byId = list.find((loc) => loc?.id === locationId);
    if (byId) return normalizeDisplay(byId);
    const nameMatch = list.find(
      (loc) => loc?.name && normalizeText(loc.name) === normalizeText(locationId)
    );
    if (nameMatch) return normalizeDisplay(nameMatch);
  }
  const oldest = oldestClinicLocation(list);
  if (oldest) return normalizeDisplay(oldest);
  return normalizeDisplay(fallback);
}
