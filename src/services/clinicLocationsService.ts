export interface Cubicle {
  id: number | string;
  name: string;
  color: string;
  is_active: boolean;
}

export interface AssignedClinicUser {
  id: string;
  first_name: string;
  last_name: string;
  name: string;
  email: string;
  profileImageUrl: string | null;
}

export interface ClinicLocation {
  id: string;
  name: string;
  address: string | null;
  phone_country: string;
  phone_number: string | null;
  logo_url: string | null;
  logo_dark_url: string | null;
  cubicles: Cubicle[];
  business_hours: Record<string, unknown> | null;
  rtn: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  /** Present for admin callers only. */
  assigned_users?: AssignedClinicUser[];
}

export interface ClinicLocationInput {
  name: string;
  address?: string | null;
  phone_country: string;
  phone_number?: string | null;
  logo_url?: string | null;
  logo_dark_url?: string | null;
  cubicles?: Cubicle[];
  business_hours?: Record<string, unknown> | null;
  rtn?: string | null;
  is_active?: boolean;
}

type JsonRecord = Record<string, unknown>;

export class ClinicLocationError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ClinicLocationError';
    this.status = status;
  }
}

async function clinicRequest<T>(
  url: string,
  init: RequestInit = {},
  fetcher: typeof fetch = globalThis.fetch
): Promise<T> {
  const headers = new Headers(init.headers);
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;

  if (
    init.body !== undefined &&
    init.body !== null &&
    !isFormData &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetcher(url, { ...init, headers, cache: 'no-store' });

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const body = payload as { error?: string; message?: string } | null;
    const message = body?.message || body?.error || response.statusText || 'Request failed';
    throw new ClinicLocationError(message, response.status);
  }

  return payload as T;
}

export const clinicLocationsService = {
  async list(fetcher: typeof fetch = globalThis.fetch): Promise<ClinicLocation[]> {
    const body = await clinicRequest<{ locations: ClinicLocation[] }>(
      '/api/clinic-locations',
      {},
      fetcher
    );
    return body.locations;
  },

  async get(
    id: string,
    fetcher: typeof fetch = globalThis.fetch
  ): Promise<ClinicLocation | null> {
    const body = await clinicRequest<{ location: ClinicLocation | null }>(
      `/api/clinic-locations/${encodeURIComponent(id)}`,
      {},
      fetcher
    );
    return body.location;
  },

  async create(
    input: ClinicLocationInput,
    fetcher: typeof fetch = globalThis.fetch
  ): Promise<ClinicLocation> {
    const body = await clinicRequest<{ location: ClinicLocation }>('/api/clinic-locations', {
      method: 'POST',
      body: JSON.stringify(input),
    }, fetcher);
    return body.location;
  },

  async update(
    id: string,
    patch: JsonRecord,
    fetcher: typeof fetch = globalThis.fetch
  ): Promise<ClinicLocation> {
    const body = await clinicRequest<{ location: ClinicLocation }>(
      `/api/clinic-locations/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
      fetcher
    );
    return body.location;
  },

  remove(id: string, fetcher: typeof fetch = globalThis.fetch): Promise<void> {
    return clinicRequest<void>(
      `/api/clinic-locations/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      fetcher
    );
  },
};
