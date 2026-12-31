'use client';

import { useCallback, useEffect, useState } from 'react';
import { useUserPreferences } from './useUserPreferences';

export interface ClinicLocation {
  id: string;
  name: string;
  address: string | null;
  phone_country: string;
  phone_number: string | null;
  logo_url: string | null;
  logo_dark_url: string | null;
  cubicles: any[];
  business_hours: any | null;
  rtn: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface UseActiveClinicLocationReturn {
  location: ClinicLocation | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

const DEFAULT_LOCATION: ClinicLocation = {
  id: '',
  name: 'Clínica Dental Diamond',
  address: 'Bo. Guamilito 6ta calle entre 9 y 10 avenida, Plaza INSOLH local A3, San Pedro Sula, Honduras',
  phone_country: '+504',
  phone_number: '9498-5346',
  logo_url: '/Logo.svg',
  logo_dark_url: null,
  cubicles: [{ id: 1, name: 'Cubículo 1', color: '#06b6d4', is_active: true }],
  business_hours: null,
  rtn: null,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export function useActiveClinicLocation(): UseActiveClinicLocationReturn {
  const { preferences, loading: prefsLoading, refreshPreferences } = useUserPreferences();
  const [location, setLocation] = useState<ClinicLocation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLocations = useCallback(async (): Promise<ClinicLocation[]> => {
    const res = await fetch('/api/clinic-locations', { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to fetch clinic locations');
    const json = await res.json();
    return (json.locations as ClinicLocation[]) ?? [];
  }, []);

  const resolveActiveLocation = useCallback(async () => {
    if (prefsLoading) return;

    try {
      setLoading(true);
      setError(null);

      const locations = await fetchLocations();
      const activeLocations = locations.filter((l) => l.is_active);

      if (activeLocations.length === 0) {
        setLocation(DEFAULT_LOCATION);
        return;
      }

      const activeLocationId = preferences?.active_location_id ?? null;
      let selectedLocation = activeLocations.find((l) => l.id === activeLocationId);

      if (!selectedLocation) {
        selectedLocation = activeLocations[0];
      }

      setLocation(selectedLocation);
    } catch (err) {
      console.error('Error resolving active clinic location:', err);
      setError('Failed to load clinic location');
      setLocation(DEFAULT_LOCATION);
    } finally {
      setLoading(false);
    }
  }, [preferences?.active_location_id, prefsLoading, fetchLocations]);

  useEffect(() => {
    void resolveActiveLocation();
  }, [resolveActiveLocation]);

  const refetch = useCallback(async () => {
    await refreshPreferences();
    await resolveActiveLocation();
  }, [refreshPreferences, resolveActiveLocation]);

  return { location, loading, error, refetch };
}

export function getDefaultClinicLocation(): ClinicLocation {
  return DEFAULT_LOCATION;
}