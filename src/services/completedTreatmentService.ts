import { supabase } from '../lib/supabase';
import { fetchAllPages } from '../lib/supabase/pagination';
import { DoctorValidator } from '../utils/doctorValidator';
import { Currency } from '../utils/currencyUtils';
import { Patient } from '../types/patient';
import { normalizeDoctorName } from '../lib/treatments/completedTreatmentFilters';
import { normalizeDoctorNameForMatch } from '../lib/reports/doctorPerformance';
import { comparePaymentStatus, paymentStatusFor } from '../lib/treatments/completedTreatmentSort';
import {
  calculateTotalPages,
  isUuidLike,
  normalizePagination,
  resolveClinicDateBounds,
  resolveSortSpec,
  sanitizeSearchTerm,
  type CompletedTreatmentPaymentStatus,
  type CompletedTreatmentSortDir,
  type CompletedTreatmentSortKey,
} from '../lib/treatments/completedTreatmentPagination';

interface DoctorStatistics {
  total_treatments: number;
  total_revenue: number;
  treatments_by_status: {
    pendiente_firma: number;
    firmado: number;
    pagado: number;
  };
  average_treatment_value: number;
  total_discount_given: number;
}

interface PatientTreatmentStatistics {
  total_treatments: number;
  total_amount_paid: number;
  total_amount_billed: number;
  total_discount: number;
  average_treatment_value: number;
  treatments_by_status: {
    pendiente_firma: number;
    firmado: number;
    pagado: number;
  };
  latest_treatment_date: string | null;
  currency: string;
}

interface CompletedTreatmentRow {
  id: string;
  paciente_id: string;
  fecha_cita: string;
  total_final: number | string;
  total_descuento: number | string;
  monto_pagado?: number | string;
  moneda: string;
  estado: string;
  notas_doctor?: string;
  beneficiario_nombre_completo?: string;
  beneficiario_numero_identidad?: string;
  beneficiario_telefono?: string;
  beneficiario_email?: string;
  [key: string]: unknown;
}

interface CompletedTreatmentJoinRow {
  id: string;
  paciente_id: string;
  fecha_cita: string;
  total_final: number | string;
  monto_pagado?: number | string;
  moneda: string;
  estado: string;
  patients?: Patient | null;
  vista_tratamientos_realizados_detalles?: TreatmentItem[];
  [key: string]: unknown;
}

export interface InventarioEnTratamiento {
  id: string;
  tratamiento_completado_id: string;
  inventario_id: string;
  nombre: string;
  codigo?: string;
  cantidad: number;
  precio: number;
  moneda: Currency;
  imagen_url?: string;
  notas?: string;
  created_at: string;
}

export interface CompletedTreatment {
  id: string;
  paciente_id: string;
  paciente_beneficiario_id?: string;
  tipo_participacion: 'individual' | 'pagador' | 'beneficiario';
  tratamiento_padre_id?: string;
  fecha_cita: string;
  total_original: number;
  total_descuento: number;
  total_final: number;
  moneda: Currency; // Currency field
  tipo_descuento: 'monto' | 'porcentaje' | 'ninguno';
  valor_descuento: number;
  notas_doctor?: string;
  firma_paciente_url?: string;
  especialidad?: string;
  estado: 'pendiente_firma' | 'firmado' | 'pagado';
  monto_pagado?: number; // Amount paid so far
  saldo_pendiente?: number; // Remaining balance (calculated)
  estado_pago?: 'pendiente' | 'parcialmente_pagado' | 'pagado'; // Payment status
  creado_en: string;
  actualizado_en: string;
  paciente?: Patient | null;
  paciente_beneficiario?: Patient | null;
  tratamientos_realizados?: TreatmentItem[];
  tratamientos_inventario?: InventarioEnTratamiento[];
}

export interface TreatmentItem {
  id: string;
  tratamiento_completado_id: string;
  tratamiento_id: number | string;
  nombre_tratamiento: string;
  codigo_tratamiento: string;
  precio_original: number;
  precio_final: number;
  moneda: Currency; // Currency field
  cantidad: number;
  notas?: string;
  doctor_id?: string;
  doctor_name?: string;
  tratamiento?: {
    id: number;
    nombre: string;
    precio: number;
    codigo: string;
    especialidad?: string;
    moneda: Currency; // Currency field
  };
}

export interface CreateCompletedTreatmentData {
  paciente_id: string;
  fecha_cita: string;
  total_original: number;
  total_descuento: number;
  total_final: number;
  moneda: Currency; // Currency field
  tipo_descuento: 'monto' | 'porcentaje' | 'ninguno';
  valor_descuento: number;
  notas_doctor?: string;
  firma_paciente_url?: string;
  // Removed doctor signature field
  especialidad?: string; // Added especialidad field
  estado: 'pendiente_firma' | 'firmado' | 'pagado';
  tratamientos_realizados: Omit<TreatmentItem, 'id' | 'tratamiento_completado_id' | 'creado_en' | 'actualizado_en'>[];
}

export interface CompletedTreatmentsPageParams {
  page?: number;
  pageSize?: number;
  search?: string;
  doctorId?: string;
  paymentStatus?: CompletedTreatmentPaymentStatus | '';
  startDate?: string;
  endDate?: string;
  pacienteId?: string;
  paciente_id?: string;
  sortBy?: CompletedTreatmentSortKey;
  sortDir?: CompletedTreatmentSortDir;
}

export interface CompletedTreatmentsPageResult {
  rows: CompletedTreatment[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface ResolvedPageFilters {
  pacienteId?: string;
  searchTerm: string;
  doctor?: { id: string | null; name: string };
  paymentStatus?: CompletedTreatmentPaymentStatus;
  dateBounds: { startIso?: string; endExclusiveIso?: string };
}

const PAGE_BASE_SELECT = `
  id,
  paciente_id,
  fecha_cita,
  total_original,
  total_descuento,
  total_final,
  tipo_descuento,
  valor_descuento,
  notas_doctor,
  firma_paciente_url,
  especialidad,
  estado,
  monto_pagado,
  moneda,
  creado_en,
  actualizado_en,
  patients!left (
    paciente_id,
    nombre_completo,
    numero_identidad,
    telefono,
    codigopais,
    doctor
  ),
  vista_tratamientos_realizados_detalles!left (
    id,
    tratamiento_completado_id,
    nombre_tratamiento,
    codigo_tratamiento,
    doctor_name,
    doctor_id,
    precio_final,
    cantidad,
    creado_en
  )
`;

function buildPageSelect(aliases: string[]): string {
  return [PAGE_BASE_SELECT, ...aliases].join(',\n');
}

function buildFilterAliases(doctor?: { id: string | null; name: string }, searchTerm?: string): {
  aliases: string[];
  hasDoctorIdAlias: boolean;
} {
  const aliases: string[] = [];
  let hasDoctorIdAlias = false;
  if (doctor) {
    aliases.push('patient_doctor_filter:patients(doctor)');
    aliases.push('item_doctor_name_filter:vista_tratamientos_realizados_detalles(doctor_name)');
    if (doctor.id) {
      aliases.push('item_doctor_id_filter:vista_tratamientos_realizados_detalles(doctor_id)');
      hasDoctorIdAlias = true;
    }
  }
  if (searchTerm) {
    aliases.push('patient_search:patients(paciente_id,nombre_completo,numero_identidad,telefono)');
    aliases.push('item_search:vista_tratamientos_realizados_detalles(nombre_tratamiento,codigo_tratamiento)');
  }
  return { aliases, hasDoctorIdAlias };
}

function applyPageFilters(query: any, filters: ResolvedPageFilters, hasDoctorIdAlias: boolean): any {
  let filtered = query;
  if (filters.pacienteId) {
    filtered = filtered.eq('paciente_id', filters.pacienteId);
  }
  if (filters.dateBounds.startIso) {
    filtered = filtered.gte('fecha_cita', filters.dateBounds.startIso);
  }
  if (filters.dateBounds.endExclusiveIso) {
    filtered = filtered.lt('fecha_cita', filters.dateBounds.endExclusiveIso);
  }
  if (filters.doctor) {
    filtered = filtered
      .ilike('patient_doctor_filter.doctor', filters.doctor.name)
      .ilike('item_doctor_name_filter.doctor_name', filters.doctor.name);
    const doctorParts = [
      'patient_doctor_filter.not.is.null',
      'item_doctor_name_filter.not.is.null',
    ];
    if (hasDoctorIdAlias && filters.doctor.id) {
      filtered = filtered.eq('item_doctor_id_filter.doctor_id', filters.doctor.id);
      doctorParts.push('item_doctor_id_filter.not.is.null');
    }
    filtered = filtered.or(doctorParts.join(','));
  }
  if (filters.searchTerm) {
    const term = filters.searchTerm;
    filtered = filtered
      .or(
        `nombre_completo.ilike.%${term}%,numero_identidad.ilike.%${term}%,telefono.ilike.%${term}%`,
        { referencedTable: 'patient_search' },
      )
      .or(
        `nombre_tratamiento.ilike.%${term}%,codigo_tratamiento.ilike.%${term}%`,
        { referencedTable: 'item_search' },
      );
    const searchParts = ['patient_search.not.is.null', 'item_search.not.is.null'];
    if (isUuidLike(term)) {
      searchParts.push(`id.eq.${term}`, `paciente_id.eq.${term}`);
    }
    filtered = filtered.or(searchParts.join(','));
  }
  if (filters.paymentStatus === 'pendiente') {
    filtered = filtered
      .gt('total_final', 0)
      .or('monto_pagado.is.null,monto_pagado.lte.0');
  } else if (filters.paymentStatus === 'parcialmente_pagado') {
    filtered = filtered.gt('monto_pagado', 0).gt('saldo_pendiente', 0);
  } else if (filters.paymentStatus === 'pagado') {
    filtered = filtered.lte('saldo_pendiente', 0);
  }
  return filtered;
}

function mapCompletedTreatmentPageRow(treatment: any): CompletedTreatment {
  const totalFinal = Number(treatment.total_final || 0);
  const totalPaid = Number(treatment.monto_pagado || 0);
  const totalOriginal = Number(treatment.total_original || 0);
  const totalDiscount = Number(treatment.total_descuento || 0);
  const valorDescuento = Number(treatment.valor_descuento || 0);
  const items = treatment.vista_tratamientos_realizados_detalles || [];
  const paymentStatus = paymentStatusFor(totalFinal, totalPaid);

  return {
    id: treatment.id,
    paciente_id: treatment.paciente_id,
    paciente_beneficiario_id: undefined,
    tipo_participacion: 'individual' as const,
    tratamiento_padre_id: undefined,
    fecha_cita: treatment.fecha_cita,
    total_original: totalOriginal || totalFinal,
    total_descuento: totalDiscount,
    total_final: totalFinal,
    moneda: (treatment.moneda || 'HNL') as Currency,
    tipo_descuento: (treatment.tipo_descuento || 'ninguno') as CompletedTreatment['tipo_descuento'],
    valor_descuento: valorDescuento,
    notas_doctor: treatment.notas_doctor ?? undefined,
    firma_paciente_url: treatment.firma_paciente_url ?? undefined,
    especialidad: treatment.especialidad ?? undefined,
    estado: (treatment.estado || 'pendiente_firma') as CompletedTreatment['estado'],
    monto_pagado: totalPaid,
    saldo_pendiente: totalFinal - totalPaid,
    estado_pago: paymentStatus,
    creado_en: treatment.creado_en || treatment.fecha_cita,
    actualizado_en: treatment.actualizado_en || treatment.fecha_cita,
    paciente: treatment.patients || null,
    paciente_beneficiario: null,
    tratamientos_realizados: items,
  } as CompletedTreatment;
}

function compareSpecialSortTieBreak(
  a: { id?: string; fecha_cita?: string },
  b: { id?: string; fecha_cita?: string },
  ascending: boolean,
): number {
  const timeA = new Date(a.fecha_cita || 0).getTime();
  const timeB = new Date(b.fecha_cita || 0).getTime();
  if (timeA !== timeB) return ascending ? timeA - timeB : timeB - timeA;
  return String(b.id || '').localeCompare(String(a.id || ''));
}

function treatmentItemCountFromAggregate(row: any): number {
  const embedded = row?.vista_tratamientos_realizados_detalles;
  if (Array.isArray(embedded)) {
    if (embedded.length === 0) return 0;
    return Number(embedded[0]?.count || 0) || 0;
  }
  return Number(embedded?.count || 0) || 0;
}

export class CompletedTreatmentService {
  // ========================================
  // CRUD Operations
  // ========================================

  static async getAllCompletedTreatments(): Promise<CompletedTreatment[]> {
    try {
      // Use single query with joins to avoid N+1 performance issue.
      // Supabase caps a single response at 1000 rows, so page through with a
      // stable order until every row has been fetched.
      const data = await fetchAllPages<CompletedTreatmentJoinRow>(async (from, to) => {
        const { data: page, error } = await supabase
          .from('tratamientos_completados')
          .select(`
            id,
            paciente_id,
            fecha_cita,
            total_final,
            monto_pagado,
            moneda,
            estado,
            patients!left (
              paciente_id,
              nombre_completo,
              numero_identidad,
              telefono,
              doctor
            ),
            vista_tratamientos_realizados_detalles (
              id,
              tratamiento_completado_id,
              nombre_tratamiento,
              doctor_name,
              precio_final,
              cantidad,
              creado_en
            )
          `)
          .order('fecha_cita', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Error fetching completed treatments:', error);
          throw error;
        }

        return (page as unknown as CompletedTreatmentJoinRow[]) || [];
      });

      // Process the joined data efficiently
      return data.map((treatment: CompletedTreatmentJoinRow) => {
        // Group treatment items by treatment
        const treatmentItems = treatment.vista_tratamientos_realizados_detalles || [];
        
        return {
          id: treatment.id,
          paciente_id: treatment.paciente_id,
          paciente_beneficiario_id: undefined,
          tipo_participacion: 'individual' as const,
          tratamiento_padre_id: undefined,
          fecha_cita: treatment.fecha_cita,
          total_original: Number(treatment.total_final || 0),
          total_descuento: 0,
          total_final: Number(treatment.total_final || 0),
          moneda: (treatment.moneda || 'HNL') as Currency,
          tipo_descuento: 'ninguno' as const,
          valor_descuento: 0,
          notas_doctor: undefined,
          firma_paciente_url: undefined,
          especialidad: undefined,
          estado: (treatment.estado || 'pendiente_firma') as CompletedTreatment['estado'],
          monto_pagado: Number(treatment.monto_pagado || 0),
          saldo_pendiente: Number(treatment.total_final || 0) - Number(treatment.monto_pagado || 0),
          estado_pago: treatment.estado === 'pagado' ? 'pagado' as const : 'pendiente' as const,
          creado_en: treatment.fecha_cita,
          actualizado_en: treatment.fecha_cita,
          paciente: treatment.patients || null,
          paciente_beneficiario: null,
          tratamientos_realizados: treatmentItems
        };
      }) as CompletedTreatment[];
    } catch (error) {
      console.error('Error fetching completed treatments:', error);
      return [];
    }
  }

  static async resolveDoctorSelector(
    value: string,
  ): Promise<{ id: string | null; name: string } | null> {
    const raw = String(value || '').trim();
    if (!raw) return null;
    const { data, error } = await supabase
      .from('doctors')
      .select('id, name')
      .order('name', { ascending: true });
    if (error) {
      console.error('Error resolving doctor selector:', error);
      throw error;
    }
    const rows = (data || []) as Array<{ id: string; name: string }>;
    const byId = rows.find((doctor) => doctor.id === raw);
    if (byId) return { id: byId.id, name: byId.name };
    const normalized = normalizeDoctorName(raw);
    const byName = rows.find((doctor) => normalizeDoctorName(doctor.name) === normalized);
    if (byName) return { id: byName.id, name: byName.name };
    const looseNormalized = normalizeDoctorNameForMatch(raw);
    if (looseNormalized) {
      const byLooseName = rows.find((doctor) => normalizeDoctorNameForMatch(doctor.name) === looseNormalized);
      if (byLooseName) return { id: byLooseName.id, name: byLooseName.name };
    }
    if (isUuidLike(raw)) return null;
    return { id: null, name: raw };
  }

  static async resolveDoctorByIdentity(input: {
    email?: string | null;
    userId?: string | null;
  }): Promise<{ id: string; name: string; isOwner: boolean } | null> {
    const { data, error } = await supabase
      .from('doctors')
      .select('id, name, is_owner, user_email, user_id');
    if (error) {
      console.error('Error resolving doctor identity:', error);
      throw error;
    }
    const rows = (data || []) as Array<{
      id: string;
      name: string;
      is_owner?: boolean | null;
      user_email?: string | null;
      user_id?: string | null;
    }>;
    const email = String(input.email || '').trim().toLowerCase();
    let row = email
      ? rows.find((doctor) => String(doctor.user_email || '').trim().toLowerCase() === email)
      : undefined;
    if (!row) {
      const userId = String(input.userId || '').trim();
      if (userId) {
        row = rows.find((doctor) => String(doctor.user_id || '').trim() === userId);
      }
    }
    if (!row) return null;
    return { id: row.id, name: row.name, isOwner: row.is_owner === true };
  }

  static async getCompletedTreatmentsPage(
    params: CompletedTreatmentsPageParams = {},
  ): Promise<CompletedTreatmentsPageResult> {
    const { page, pageSize, from, to } = normalizePagination(params.page, params.pageSize);
    const emptyResult = (): CompletedTreatmentsPageResult => ({
      rows: [],
      totalCount: 0,
      page,
      pageSize,
      totalPages: 0,
    });

    const startDate = String(params.startDate || '').trim();
    const endDate = String(params.endDate || '').trim();
    if (startDate && endDate && startDate > endDate) return emptyResult();

    const doctorIdRaw = String(params.doctorId || '').trim();
    let doctor: { id: string | null; name: string } | undefined;
    if (doctorIdRaw) {
      const resolvedDoctor = await this.resolveDoctorSelector(doctorIdRaw);
      if (!resolvedDoctor) return emptyResult();
      doctor = resolvedDoctor;
    }

    const paymentStatusRaw = String(params.paymentStatus || '').trim();
    const paymentStatus: CompletedTreatmentPaymentStatus | undefined =
      paymentStatusRaw === 'pendiente' ||
      paymentStatusRaw === 'parcialmente_pagado' ||
      paymentStatusRaw === 'pagado'
        ? paymentStatusRaw
        : undefined;

    const filters: ResolvedPageFilters = {
      pacienteId: String(params.pacienteId || params.paciente_id || '').trim() || undefined,
      searchTerm: sanitizeSearchTerm(params.search),
      doctor,
      paymentStatus,
      dateBounds: resolveClinicDateBounds({ startDate, endDate }),
    };

    const { aliases, hasDoctorIdAlias } = buildFilterAliases(doctor, filters.searchTerm);
    const sortSpec = resolveSortSpec(params.sortBy, params.sortDir);

    let totalCountUpperBound: number | null = null;
    try {
      const countQuery = applyPageFilters(
        supabase
          .from('tratamientos_completados')
          .select(buildPageSelect(aliases), { count: 'exact', head: true }),
        filters,
        hasDoctorIdAlias,
      );
      const { count: counted, error: countError } = await countQuery;
      if (countError) {
        console.error('Error counting completed treatments:', countError);
        throw countError;
      }
      totalCountUpperBound = typeof counted === 'number' ? counted : null;
    } catch (error) {
      console.error('Error counting completed treatments:', error);
      throw error;
    }

    if (totalCountUpperBound !== null && from >= totalCountUpperBound) {
      return {
        rows: [],
        totalCount: totalCountUpperBound,
        page,
        pageSize,
        totalPages: calculateTotalPages(totalCountUpperBound, pageSize),
      };
    }

    if (sortSpec.kind === 'column') {
      const select = buildPageSelect(aliases);
      let query: any = supabase
        .from('tratamientos_completados')
        .select(select, { count: 'exact' });
      query = applyPageFilters(query, filters, hasDoctorIdAlias);
      const orderOptions: { ascending: boolean; foreignTable?: string } = {
        ascending: sortSpec.ascending,
      };
      if (sortSpec.foreignTable) orderOptions.foreignTable = sortSpec.foreignTable;
      query = query.order(sortSpec.column, orderOptions).order('id', { ascending: false });
      const effectiveTo = totalCountUpperBound === null ? to : Math.min(to, totalCountUpperBound - 1);
      const { data, error, count } = await query.range(from, effectiveTo);
      if (error) {
        console.error('Error fetching paginated completed treatments:', error);
        throw error;
      }
      const rows = ((data || []) as any[]).map(mapCompletedTreatmentPageRow);
      const totalCount = typeof count === 'number' ? count : totalCountUpperBound ?? rows.length;
      return {
        rows,
        totalCount,
        page,
        pageSize,
        totalPages: calculateTotalPages(totalCount, pageSize),
      };
    }

    const scanBase =
      sortSpec.kind === 'status'
        ? 'id, fecha_cita, total_final, monto_pagado'
        : 'id, fecha_cita, vista_tratamientos_realizados_detalles(count)';
    const scanSelect = [scanBase, ...aliases].join(',\n');
    const maxScanTo = totalCountUpperBound === null ? Infinity : totalCountUpperBound - 1;
    const scanRows = await fetchAllPages<any>(async (scanFrom, scanTo) => {
      if (scanFrom >= maxScanTo) return [];
      const cappedTo = Math.min(scanTo, maxScanTo);
      let scanQuery: any = supabase.from('tratamientos_completados').select(scanSelect);
      scanQuery = applyPageFilters(scanQuery, filters, hasDoctorIdAlias);
      const { data, error } = await scanQuery
        .order('id', { ascending: true })
        .range(scanFrom, cappedTo);
      if (error) {
        console.error('Error scanning completed treatments for sort:', error);
        throw error;
      }
      return (data || []) as any[];
    });

    const direction = sortSpec.ascending ? 'asc' : 'desc';
    const sortedRows = [...scanRows].sort((a, b) => {
      let comparison = 0;
      if (sortSpec.kind === 'status') {
        const statusA = paymentStatusFor(a.total_final, a.monto_pagado);
        const statusB = paymentStatusFor(b.total_final, b.monto_pagado);
        comparison = comparePaymentStatus(statusA, statusB, direction);
      } else {
        comparison = treatmentItemCountFromAggregate(a) - treatmentItemCountFromAggregate(b);
        if (!sortSpec.ascending) comparison = -comparison;
      }
      if (comparison !== 0) return comparison;
      return compareSpecialSortTieBreak(a, b, sortSpec.ascending);
    });

    const totalCount = sortedRows.length;
    const pageScanRows = sortedRows.slice(from, from + pageSize);
    const pageIds = pageScanRows.map((row) => row.id).filter(Boolean);
    if (pageIds.length === 0) {
      return {
        rows: [],
        totalCount,
        page,
        pageSize,
        totalPages: calculateTotalPages(totalCount, pageSize),
      };
    }

    const { data: pageData, error: pageError } = await supabase
      .from('tratamientos_completados')
      .select(buildPageSelect([]))
      .in('id', pageIds);
    if (pageError) {
      console.error('Error loading paginated treatment rows:', pageError);
      throw pageError;
    }
    const mappedRows = ((pageData || []) as any[]).map(mapCompletedTreatmentPageRow);
    const rowsById = new Map(mappedRows.map((row) => [row.id, row]));
    const rows = pageIds
      .map((id) => rowsById.get(id))
      .filter((row): row is CompletedTreatment => Boolean(row));

    return {
      rows,
      totalCount,
      page,
      pageSize,
      totalPages: calculateTotalPages(totalCount, pageSize),
    };
  }

  static async getCompletedTreatmentById(id: string): Promise<CompletedTreatment | null> {
    try {
      // First get the treatment details
      const { data, error } = await supabase
        .from('tratamientos_completados')
        .select('*')
        .eq('id', id)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return null; // Not found
        }
        console.error('Error fetching completed treatment:', error);
        throw error;
      }

      // Then get the patient data separately to include all fields
      const { data: patientData, error: patientError } = await supabase
        .from('patients')
        .select('nombre_completo, numero_identidad, telefono, codigopais, fecha_nacimiento, edad, sexo')
        .eq('paciente_id', data.paciente_id)
        .single();

      if (patientError) {
        console.error('Error fetching patient data:', patientError);
        // Return treatment data without patient details if patient fetch fails
        return {
          ...data,
          paciente: {
            nombre_completo: data.nombre_completo,
            telefono: data.telefono,
            codigopais: data.codigopais,
            fecha_nacimiento: data.fecha_nacimiento,
            edad: data.edad,
            sexo: data.sexo
          }
        };
      }

      // Fetch treatment items
      const { data: items, error: itemsError } = await supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('*')
        .eq('tratamiento_completado_id', id)
        .order('creado_en', { ascending: true });

      // Combine treatment data with complete patient data
      const result = {
        ...data,
        paciente: patientData,
        tratamientos_realizados: items || []  // Add this line!
      };

      // Also fetch inventory items from tratamientos_inventario
      const { data: invItems, error: invError } = await supabase
        .from('tratamientos_inventario')
        .select('*, inventario:inventario(imagen_url)')
        .eq('tratamiento_completado_id', id);

      if (!invError && invItems) {
        const mapped = invItems.map(item => ({
          ...item,
          imagen_url: item.inventario?.imagen_url || null,
          inventario: undefined,
        })) as InventarioEnTratamiento[];
        (result as CompletedTreatment).tratamientos_inventario = mapped;
      }

      return result;
    } catch (error) {
      console.error('Unexpected error fetching completed treatment:', error);
      throw error;
    }
  }

  static async getCompletedTreatmentsByPatientId(pacienteId: string): Promise<CompletedTreatment[]> {
    try {
      // Fetch treatments where patient is the main patient
      const mainTreatments = await fetchAllPages<CompletedTreatmentRow>(async (from, to) => {
        const { data, error } = await supabase
          .from('tratamientos_completados')
          .select('*')
          .eq('paciente_id', pacienteId)
          .order('fecha_cita', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Error fetching completed treatments by patient:', error);
          throw error;
        }

        return data || [];
      });

      // Also check if there are separate treatment records where patient is beneficiary
      const separateBeneficiaryTreatments = await fetchAllPages<CompletedTreatmentRow>(async (from, to) => {
        const { data, error } = await supabase
          .from('tratamientos_completados')
          .select('*')
          .eq('paciente_id', pacienteId)  // Look for treatments where beneficiary is the main patient
          .eq('estado', 'completado')  // Beneficiary treatments are marked as completed
          .ilike('notas_doctor', '%beneficiario%')  // Check if notes mention beneficiary
          .order('fecha_cita', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Error fetching completed treatments by patient:', error);
          throw error;
        }

        return data || [];
      });

      // Combine both sets of treatments
      const allTreatments = [...mainTreatments, ...separateBeneficiaryTreatments];
      
      // Remove duplicates by ID
      const uniqueTreatments = allTreatments.filter((treatment, index, self) =>
        index === self.findIndex((t) => t.id === treatment.id)
      );

      // Batch-fetch treatment items for ALL treatments at once
      const treatmentIds = uniqueTreatments.map((t: CompletedTreatmentRow) => t.id);
      const { data: allItems } = await supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('*')
        .in('tratamiento_completado_id', treatmentIds)
        .order('creado_en', { ascending: true });

      // Batch-fetch inventory items for ALL treatments
      const { data: allInvItems } = await supabase
        .from('tratamientos_inventario')
        .select('*')
        .in('tratamiento_completado_id', treatmentIds);

      const itemsByTreatment: Record<string, TreatmentItem[]> = {};
      if (allItems) {
        for (const item of allItems) {
          if (!itemsByTreatment[item.tratamiento_completado_id]) itemsByTreatment[item.tratamiento_completado_id] = [];
          itemsByTreatment[item.tratamiento_completado_id].push(item);
        }
      }

      const invItemsByTreatment: Record<string, InventarioEnTratamiento[]> = {};
      if (allInvItems) {
        for (const item of allInvItems) {
          if (!invItemsByTreatment[item.tratamiento_completado_id]) invItemsByTreatment[item.tratamiento_completado_id] = [];
          invItemsByTreatment[item.tratamiento_completado_id].push(item);
        }
      }

      // Batch-fetch patient data for ALL unique pacientes
      const pacienteIds = [...new Set(uniqueTreatments.map((t: CompletedTreatmentRow) => t.paciente_id).filter(Boolean))];
      const { data: allPatients } = await supabase
        .from('patients')
        .select('*')
        .in('paciente_id', pacienteIds);

      const patientMap: Record<string, Patient> = {};
      if (allPatients) {
        for (const p of allPatients) {
          patientMap[p.paciente_id] = p;
        }
      }

      const treatmentsWithItems = uniqueTreatments.map((treatment: CompletedTreatmentRow) => ({
        ...treatment,
        tratamientos_realizados: itemsByTreatment[treatment.id] || [],
        tratamientos_inventario: invItemsByTreatment[treatment.id] || [],
        paciente: patientMap[treatment.paciente_id] || null,
        paciente_beneficiario: treatment.beneficiario_nombre_completo ? {
          nombre_completo: treatment.beneficiario_nombre_completo,
          numero_identidad: treatment.beneficiario_numero_identidad,
          telefono: treatment.beneficiario_telefono,
          email: treatment.beneficiario_email
        } : null
      })) as CompletedTreatment[];

      return treatmentsWithItems;
    } catch (error) {
      console.error('Unexpected error fetching completed treatments by patient:', error);
      throw error;
    }
  }

  static async createCompletedTreatment(treatmentData: CreateCompletedTreatmentData): Promise<CompletedTreatment> {
    try {
      // Create the completed treatment record directly
      const { data, error } = await supabase
        .from('tratamientos_completados')
        .insert([{
          paciente_id: treatmentData.paciente_id,
          fecha_cita: treatmentData.fecha_cita,
          total_original: treatmentData.total_original,
          total_descuento: treatmentData.total_descuento,
          total_final: treatmentData.total_final,
          moneda: treatmentData.moneda,
          tipo_descuento: treatmentData.tipo_descuento,
          valor_descuento: treatmentData.valor_descuento,
          notas_doctor: treatmentData.notas_doctor,
          firma_paciente_url: treatmentData.firma_paciente_url,
          especialidad: treatmentData.especialidad,
          estado: treatmentData.estado || 'pendiente_firma',
          creado_en: new Date().toISOString(),
          actualizado_en: new Date().toISOString()
        }])
        .select()
        .single();

      if (error) {
        console.error('Error creating completed treatment:', error);
        throw error;
      }

      // Extract treatment_id from the response
      const treatmentId = data?.id;
      if (!treatmentId) {
        throw new Error('No treatment ID returned from database');
      }

      // Filter out inventory-only items (they use inv_ prefix as tratamiento_id)
      const realTreatmentItems = treatmentData.tratamientos_realizados?.filter(
        item => !String(item.tratamiento_id).startsWith('inv_')
      ) ?? [];

      // Insert treatment items into tratamientos_realizados table
      if (realTreatmentItems.length > 0) {
        // Validate all doctor IDs in treatment items
        for (const item of realTreatmentItems) {
          if (item.doctor_id) {
            const doctorValidation = await DoctorValidator.validateDoctorId(item.doctor_id);
            if (!doctorValidation.isValid) {
              throw new Error(`Invalid doctor ID in treatment item "${item.nombre_tratamiento}": ${doctorValidation.error}`);
            }
          }
        }

        const treatmentItems = realTreatmentItems.map(item => ({
          tratamiento_completado_id: treatmentId,
          tratamiento_id: item.tratamiento_id,
          nombre_tratamiento: item.nombre_tratamiento,
          codigo_tratamiento: item.codigo_tratamiento,
          precio_original: item.precio_original,
          precio_final: item.precio_final,
          moneda: item.moneda,
          cantidad: item.cantidad,
          notas: item.notas,
          doctor_id: item.doctor_id || null,
          doctor_name: item.doctor_name,
          creado_en: new Date().toISOString(),
          actualizado_en: new Date().toISOString()
        }));

        const { error: itemsError } = await supabase
          .from('tratamientos_realizados')
          .insert(treatmentItems);

        if (itemsError) {
          console.error('Error creating treatment items:', itemsError);
          // Don't throw error here - the main treatment was created successfully
          // But we should log it for debugging
        }
      }

      // Increment promotion counters for any promotion items
      for (const item of treatmentData.tratamientos_realizados) {
        if (String(item.tratamiento_id).startsWith('inv_')) continue;
        // Check if this item is a promotion (by checking if it has promotion-like characteristics)
        if (item.notas && item.notas.includes('Promoción:')) {
          try {
            // This is a promotion item, increment its counter
            await fetch(`/api/promociones/${item.tratamiento_id}/increment`, {
              method: 'POST',
            });
          } catch (promoError) {
            console.warn('Failed to increment promotion counter:', promoError);
            // Don't throw error, just log it - the treatment was created successfully
          }
        }
      }

      // Insert inventory items into tratamientos_inventario table
      const inventarioItems = treatmentData.tratamientos_realizados?.filter(
        item => String(item.tratamiento_id).startsWith('inv_')
      ) ?? [];

      if (inventarioItems.length > 0) {
        const inventarioInserts = await Promise.all(inventarioItems.map(async (item) => {
          const inventarioId = String(item.tratamiento_id).replace('inv_', '');
          return {
            tratamiento_completado_id: treatmentId,
            inventario_id: inventarioId,
            nombre: item.nombre_tratamiento,
            codigo: item.codigo_tratamiento,
            cantidad: item.cantidad,
            precio: item.precio_final,
            moneda: item.moneda,
            notas: item.notas,
            created_at: new Date().toISOString(),
          };
        }));

        const { error: invError } = await supabase
          .from('tratamientos_inventario')
          .insert(inventarioInserts);

        // Decrement stock and register the movement atomically
        for (const invItem of inventarioItems) {
          const inventarioId = String(invItem.tratamiento_id).replace('inv_', '');
          const cantidad = invItem.cantidad || 1;

          const { error: movementError } = await supabase.rpc('register_inventory_movement', {
            p_inventario_id: inventarioId,
            p_tipo: 'salida',
            p_cantidad: cantidad,
            p_precio_unitario: null,
            p_notas: `Venta: ${invItem.nombre_tratamiento}`,
            p_created_by: null,
            p_precio: null,
            p_precio_compra: null,
            p_fecha_compra: null,
          });
          if (movementError) {
            console.warn(`Could not register inventory exit for ${inventarioId}:`, movementError);
          }
        }
      }

      // Fetch the complete treatment with items
      const createdTreatment = await this.getCompletedTreatmentById(treatmentId);
      if (!createdTreatment) {
        throw new Error('Failed to retrieve created treatment');
      }

      return createdTreatment;
    } catch (error) {
      console.error('Unexpected error creating completed treatment:', error);
      throw error;
    }
  }

  static async updateCompletedTreatment(id: string, updates: Partial<CompletedTreatment>): Promise<CompletedTreatment> {
    try {
      const { data, error } = await supabase
        .from('tratamientos_completados')
        .update({
          ...updates,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('Error updating completed treatment:', error);
        throw error;
      }

      // Fetch the complete updated treatment
      const updatedTreatment = await this.getCompletedTreatmentById(id);
      if (!updatedTreatment) {
        throw new Error('Failed to retrieve updated treatment');
      }

      return updatedTreatment;
    } catch (error) {
      console.error('Unexpected error updating completed treatment:', error);
      throw error;
    }
  }

  static async deleteCompletedTreatment(id: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('tratamientos_completados')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Error deleting completed treatment:', error);
        throw error;
      }

      return true;
    } catch (error) {
      console.error('Unexpected error deleting completed treatment:', error);
      throw error;
    }
  }

  // ========================================
  // Treatment Items Operations
  // ========================================

  static async addTreatmentItem(completedTreatmentId: string, itemData: Omit<TreatmentItem, 'id' | 'tratamiento_completado_id' | 'creado_en' | 'actualizado_en'>): Promise<TreatmentItem> {
    try {
      const { data, error } = await supabase
        .from('tratamientos_realizados')
        .insert({
          ...itemData,
          tratamiento_completado_id: completedTreatmentId,
          creado_en: new Date().toISOString(),
          actualizado_en: new Date().toISOString()
        })
        .select()
        .single();

      if (error) {
        console.error('Error adding treatment item:', error);
        throw error;
      }

      return data;
    } catch (error) {
      console.error('Unexpected error adding treatment item:', error);
      throw error;
    }
  }

  static async updateTreatmentItem(id: string, updates: Partial<TreatmentItem>): Promise<TreatmentItem> {
    try {
      const { data, error } = await supabase
        .from('tratamientos_realizados')
        .update({
          ...updates,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('Error updating treatment item:', error);
        throw error;
      }

      return data;
    } catch (error) {
      console.error('Unexpected error updating treatment item:', error);
      throw error;
    }
  }

  static async removeTreatmentItem(id: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('tratamientos_realizados')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Error removing treatment item:', error);
        throw error;
      }

      return true;
    } catch (error) {
      console.error('Unexpected error removing treatment item:', error);
      throw error;
    }
  }

  // ========================================
  // Search and Filter Operations
  // ========================================

  static async searchCompletedTreatments(query: string): Promise<CompletedTreatment[]> {
    try {
      type CompletedTreatmentWithItems = CompletedTreatmentRow & {
        vista_tratamientos_realizados_detalles?: TreatmentItem[];
      };

      const data = await fetchAllPages<CompletedTreatmentWithItems>(async (from, to) => {
        const { data: page, error } = await supabase
          .from('tratamientos_completados')
          .select('*, vista_tratamientos_realizados_detalles(*)')
          .or(`nombre_completo.ilike.%${query}%,numero_identidad.ilike.%${query}%,telefono.ilike.%${query}%`)
          .order('fecha_cita', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Error searching completed treatments:', error);
          throw error;
        }

        return (page as unknown as CompletedTreatmentWithItems[]) || [];
      });

      const treatmentsWithItems = data.map(({ vista_tratamientos_realizados_detalles, ...treatment }) => ({
        ...treatment,
        tratamientos_realizados: vista_tratamientos_realizados_detalles || []
      })) as CompletedTreatment[];

      return treatmentsWithItems;
    } catch (error) {
      console.error('Unexpected error searching completed treatments:', error);
      throw error;
    }
  }

  static async getCompletedTreatmentsByDateRange(startDate: string, endDate: string): Promise<CompletedTreatment[]> {
    try {
      type CompletedTreatmentWithItems = CompletedTreatmentRow & {
        vista_tratamientos_realizados_detalles?: TreatmentItem[];
      };

      const data = await fetchAllPages<CompletedTreatmentWithItems>(async (from, to) => {
        const { data: page, error } = await supabase
          .from('tratamientos_completados')
          .select('*, vista_tratamientos_realizados_detalles(*)')
          .gte('fecha_cita', startDate)
          .lte('fecha_cita', endDate)
          .order('fecha_cita', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Error fetching completed treatments by date range:', error);
          throw error;
        }

        return (page as unknown as CompletedTreatmentWithItems[]) || [];
      });

      const treatmentsWithItems = data.map(({ vista_tratamientos_realizados_detalles, ...treatment }) => ({
        ...treatment,
        tratamientos_realizados: vista_tratamientos_realizados_detalles || []
      })) as CompletedTreatment[];

      return treatmentsWithItems;
    } catch (error) {
      console.error('Unexpected error fetching completed treatments by date range:', error);
      throw error;
    }
  }

  // ========================================
  // Statistics and Analytics
  // ========================================

  static async getDoctorRevenue(doctorName: string): Promise<number> {
    try {
      // Join with treatment items to get doctor information
      const data = await fetchAllPages<{ id: string; total_final: number }>(async (from, to) => {
        const { data: page, error } = await supabase
          .from('tratamientos_completados')
          .select(`
            id,
            total_final,
            vista_tratamientos_realizados_detalles!inner (
              doctor_name
            )
          `)
          .eq('vista_tratamientos_realizados_detalles.doctor_name', doctorName)
          .eq('estado', 'pagado')
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Error fetching doctor revenue:', error);
          throw error;
        }

        return page || [];
      });

      return data.reduce((sum, treatment) => sum + treatment.total_final, 0) || 0;
    } catch (error) {
      console.error('Unexpected error fetching doctor revenue:', error);
      throw error;
    }
  }

  static async getDoctorAverageRevenue(doctorName: string): Promise<number> {
    try {
      // Join with treatment items to get doctor information
      const data = await fetchAllPages<{ id: string; total_final: number }>(async (from, to) => {
        const { data: page, error } = await supabase
          .from('tratamientos_completados')
          .select(`
            id,
            total_final,
            vista_tratamientos_realizados_detalles!inner (
              doctor_name
            )
          `)
          .eq('vista_tratamientos_realizados_detalles.doctor_name', doctorName)
          .eq('estado', 'pagado')
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Error fetching doctor average revenue:', error);
          throw error;
        }

        return page || [];
      });

      if (data.length === 0) return 0;
      const total = data.reduce((sum, treatment) => sum + treatment.total_final, 0);
      return total / data.length;
    } catch (error) {
      console.error('Unexpected error fetching doctor average revenue:', error);
      throw error;
    }
  }

  static async getDoctorStatistics(): Promise<DoctorStatistics> {
    try {
      const treatments = await fetchAllPages<CompletedTreatmentRow>(async (from, to) => {
        const { data: page, error } = await supabase
          .from('tratamientos_completados')
          .select('*')
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Error fetching treatment statistics:', error);
          throw error;
        }

        return page || [];
      });
      
      return {
        total_treatments: treatments.length,
        total_revenue: treatments.reduce((sum, t) => sum + Number(t.total_final || 0), 0),
        treatments_by_status: {
          pendiente_firma: treatments.filter(t => t.estado === 'pendiente_firma').length,
          firmado: treatments.filter(t => t.estado === 'firmado').length,
          pagado: treatments.filter(t => t.estado === 'pagado').length
        },
        average_treatment_value: treatments.length > 0 
          ? treatments.reduce((sum, t) => sum + Number(t.total_final || 0), 0) / treatments.length 
          : 0,
        total_discount_given: treatments.reduce((sum, t) => sum + Number(t.total_descuento || 0), 0)
      };
    } catch (error) {
      console.error('Unexpected error fetching treatment statistics:', error);
      throw error;
    }
  }

  static async getPatientTreatmentStatistics(pacienteId: string): Promise<PatientTreatmentStatistics> {
    try {
      // Fetch treatments for the specific patient
      const treatments = await fetchAllPages<CompletedTreatmentRow>(async (from, to) => {
        const { data: page, error } = await supabase
          .from('tratamientos_completados')
          .select('*')
          .eq('paciente_id', pacienteId)
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Error fetching patient treatment statistics:', error);
          throw error;
        }

        return page || [];
      });

      const treatmentIds = treatments.map(t => t.id);
      
      // Fetch payments for these treatments to calculate cash-only paid amount
      // (exclude saldo_positivo credit applications)
      let cashPaid = 0;
      if (treatmentIds.length > 0) {
        const { data: payments } = await supabase
          .from('payments')
          .select('monto_pago, moneda, monto_convertido, moneda_conversion, tasa_conversion, metodo_pago')
          .in('tratamiento_completado_id', treatmentIds);
        
        if (payments) {
          cashPaid = payments.reduce((sum, p: any) => {
            // Exclude saldo_positivo (credit applications) from cash total
            if (p.metodo_pago?.toLowerCase() === 'saldo_positivo') return sum;
            const amt = parseFloat((p.monto_convertido ?? p.monto_pago).toString());
            return sum + (isNaN(amt) ? 0 : amt);
          }, 0);
        }
      }
      
      // Calculate statistics
      const totalTreatments = treatments.length;
      const totalAmountPaid = cashPaid; // Cash-only paid amount
      const totalAmountBilled = treatments.reduce((sum, t) => sum + Number(t.total_final || 0), 0);
      const totalDiscount = treatments.reduce((sum, t) => sum + Number(t.total_descuento || 0), 0);
      
      const treatmentsByStatus = {
        pendiente_firma: treatments.filter(t => t.estado === 'pendiente_firma').length,
        firmado: treatments.filter(t => t.estado === 'firmado').length,
        pagado: treatments.filter(t => t.estado === 'pagado').length
      };

      const averageTreatmentValue = totalTreatments > 0 ? totalAmountBilled / totalTreatments : 0;
      
      // Get latest treatment date
      const latestTreatmentDate = treatments.length > 0 
        ? treatments.reduce((latest, current) => {
            const latestDate = new Date(latest.fecha_cita);
            const currentDate = new Date(current.fecha_cita);
            return currentDate > latestDate ? current : latest;
          }).fecha_cita
        : null;
      
      return {
        total_treatments: totalTreatments,
        total_amount_paid: totalAmountPaid,
        total_amount_billed: totalAmountBilled,
        total_discount: totalDiscount,
        average_treatment_value: averageTreatmentValue,
        treatments_by_status: treatmentsByStatus,
        latest_treatment_date: latestTreatmentDate,
        currency: treatments.length > 0 ? treatments[0].moneda : 'USD'
      };
    } catch (error) {
      console.error('Unexpected error fetching patient treatment statistics:', error);
      throw error;
    }
  }

  static async getIndividualTreatmentsCountByDoctor(doctorName: string): Promise<number> {
    try {
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth();
      const firstOfMonth = new Date(year, month, 1);
      const firstOfNextMonth = new Date(year, month + 1, 1);
      
      const { count, error } = await supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('id', { count: 'exact', head: true })
        .eq('doctor_name', doctorName)
        .gte('creado_en', firstOfMonth.toISOString())
        .lt('creado_en', firstOfNextMonth.toISOString());

      if (error) {
        console.error('Error fetching individual treatments count:', error);
        return 0;
      }

      return count || 0;
    } catch (error) {
      console.error('Unexpected error fetching individual treatments count:', error);
      return 0;
    }
  }

  static async getCompletedTreatmentsCountByDoctor(doctorName: string): Promise<number> {
    try {
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth();
      const firstOfMonth = new Date(year, month, 1);
      const firstOfNextMonth = new Date(year, month + 1, 1);
      
      const data = await fetchAllPages<{ id: string }>(async (from, to) => {
        const { data: page, error } = await supabase
          .from('tratamientos_completados')
          .select(`
            id,
            fecha_cita,
            vista_tratamientos_realizados_detalles!inner (
              doctor_name
            )
          `)
          .eq('vista_tratamientos_realizados_detalles.doctor_name', doctorName)
          .gte('fecha_cita', firstOfMonth.toISOString().split('T')[0])
          .lt('fecha_cita', firstOfNextMonth.toISOString().split('T')[0])
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Error fetching completed treatments count:', error);
          throw error;
        }

        return page || [];
      });

      return data.length;
    } catch (error) {
      console.error('Unexpected error fetching completed treatments count:', error);
      return 0;
    }
  }
}
