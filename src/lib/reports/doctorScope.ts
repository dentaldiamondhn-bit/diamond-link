import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllPages } from '../supabase/pagination.ts';

type DbClient = Pick<SupabaseClient, 'from'>;

export interface TreatmentStatusRow {
  total_final: number | null;
  monto_pagado: number | null;
  paciente_id: string | null;
}

const TREATMENT_ID_BATCH_SIZE = 50;

export function dedupeById<T extends { id?: string | null }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (!row.id) return true;
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

export async function fetchTreatmentsByIds(
  client: DbClient,
  treatmentIds: string[],
  locationId?: string | null,
): Promise<TreatmentStatusRow[]> {
  const rows: TreatmentStatusRow[] = [];
  for (let index = 0; index < treatmentIds.length; index += TREATMENT_ID_BATCH_SIZE) {
    const batch = treatmentIds.slice(index, index + TREATMENT_ID_BATCH_SIZE);
    let query = client
      .from('tratamientos_completados')
      .select('total_final, monto_pagado, paciente_id')
      .in('id', batch);
    if (locationId) query = query.eq('location_id', locationId);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...((data || []) as unknown as TreatmentStatusRow[]));
  }
  return rows;
}

export function applyOptionalLocationFilter<T>(query: T, locationId?: string | null): T {
  if (!locationId) return query;
  return (query as { eq: (column: string, value: string) => T }).eq('location_id', locationId);
}

export async function fetchDoctorAssociatedTreatmentIds(
  client: DbClient,
  doctorName?: string | null,
): Promise<string[]> {
  if (!doctorName) return [];
  const ids = new Set<string>();

  const primaryTreatments = await fetchAllPages<{ id: string }>(async (from, to) => {
    const { data, error } = await client
      .from('tratamientos_completados')
      .select('id, patients!inner(doctor)')
      .eq('patients.doctor', doctorName)
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw error;
    return (data || []) as unknown as { id: string }[];
  });
  for (const treatment of primaryTreatments) {
    if (treatment.id) ids.add(treatment.id);
  }

  const itemTreatments = await fetchAllPages<{ tratamiento_completado_id: string | null }>(async (from, to) => {
    const { data, error } = await client
      .from('vista_tratamientos_realizados_detalles')
      .select('id, tratamiento_completado_id')
      .eq('doctor_name', doctorName)
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw error;
    return (data || []) as unknown as { tratamiento_completado_id: string | null }[];
  });
  for (const row of itemTreatments) {
    if (row.tratamiento_completado_id) ids.add(row.tratamiento_completado_id);
  }

  return Array.from(ids);
}

export async function fetchDoctorAssociatedPaymentIds(
  client: DbClient,
  doctorId?: string | null,
): Promise<string[]> {
  if (!doctorId) return [];

  const splits = await fetchAllPages<{ payment_id: string | null }>(async (from, to) => {
    const { data, error } = await client
      .from('doctor_fee_splits')
      .select('id, payment_id')
      .eq('doctor_id', doctorId)
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw error;
    return (data || []) as unknown as { payment_id: string | null }[];
  });

  return Array.from(new Set(splits.map((split) => split.payment_id).filter((id): id is string => Boolean(id))));
}
