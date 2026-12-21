export const DEFAULT_COMPLETED_TREATMENTS_PAGE_SIZE = 25;
export const MAX_COMPLETED_TREATMENTS_PAGE_SIZE = 100;

export const COMPLETED_TREATMENT_SORT_KEYS = [
  'paciente',
  'fecha',
  'doctor',
  'total',
  'estado',
  'tratamientos',
] as const;

export type CompletedTreatmentSortKey = (typeof COMPLETED_TREATMENT_SORT_KEYS)[number];

export const COMPLETED_TREATMENT_PAYMENT_STATUSES = [
  'pendiente',
  'parcialmente_pagado',
  'pagado',
] as const;

export type CompletedTreatmentPaymentStatus = (typeof COMPLETED_TREATMENT_PAYMENT_STATUSES)[number];

export type CompletedTreatmentSortDir = 'asc' | 'desc';

export interface NormalizedPagination {
  page: number;
  pageSize: number;
  from: number;
  to: number;
}

export interface CompletedTreatmentsPageRequest {
  page: number;
  pageSize: number;
  search?: string;
  doctorId?: string;
  paymentStatus?: CompletedTreatmentPaymentStatus;
  startDate?: string;
  endDate?: string;
  pacienteId?: string;
  sortBy: CompletedTreatmentSortKey;
  sortDir: CompletedTreatmentSortDir;
}

export type ParseCompletedTreatmentsPageQueryResult =
  | { ok: true; params: CompletedTreatmentsPageRequest }
  | { ok: false; error: string };

export type CompletedTreatmentSortSpec =
  | {
      kind: 'column';
      column: string;
      foreignTable?: string;
      ascending: boolean;
    }
  | { kind: 'status'; ascending: boolean }
  | { kind: 'itemCount'; ascending: boolean };

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toPositiveInteger(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function normalizePagination(
  pageInput?: unknown,
  pageSizeInput?: unknown,
): NormalizedPagination {
  const page = toPositiveInteger(pageInput) ?? 1;
  const parsedSize = toPositiveInteger(pageSizeInput) ?? DEFAULT_COMPLETED_TREATMENTS_PAGE_SIZE;
  const pageSize = Math.min(parsedSize, MAX_COMPLETED_TREATMENTS_PAGE_SIZE);
  const from = (page - 1) * pageSize;
  return { page, pageSize, from, to: from + pageSize - 1 };
}

export function calculateTotalPages(totalCount: number, pageSize: number): number {
  if (!Number.isFinite(totalCount) || totalCount <= 0 || pageSize <= 0) return 0;
  return Math.ceil(totalCount / pageSize);
}

export function isValidClinicDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function addDaysToClinicDateKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function resolveClinicDateBounds(input: {
  startDate?: string | null;
  endDate?: string | null;
}): { startIso?: string; endExclusiveIso?: string } {
  const bounds: { startIso?: string; endExclusiveIso?: string } = {};
  const startDate = String(input.startDate || '').trim();
  const endDate = String(input.endDate || '').trim();
  if (isValidClinicDateKey(startDate)) {
    bounds.startIso = new Date(`${startDate}T06:00:00.000Z`).toISOString();
  }
  if (isValidClinicDateKey(endDate)) {
    bounds.endExclusiveIso = new Date(`${addDaysToClinicDateKey(endDate, 1)}T06:00:00.000Z`).toISOString();
  }
  return bounds;
}

export function resolveSortSpec(
  sortBy: CompletedTreatmentSortKey | string | null | undefined,
  sortDir: CompletedTreatmentSortDir | string | null | undefined,
): CompletedTreatmentSortSpec {
  const ascending = String(sortDir || 'desc').toLowerCase() === 'asc';
  switch (sortBy) {
    case 'paciente':
      return { kind: 'column', column: 'nombre_completo', foreignTable: 'patients', ascending };
    case 'doctor':
      return { kind: 'column', column: 'doctor', foreignTable: 'patients', ascending };
    case 'total':
      return { kind: 'column', column: 'total_final', ascending };
    case 'estado':
      return { kind: 'status', ascending };
    case 'tratamientos':
      return { kind: 'itemCount', ascending };
    case 'fecha':
    default:
      return { kind: 'column', column: 'fecha_cita', ascending };
  }
}

export function sanitizeSearchTerm(value?: string | null): string {
  return String(value || '')
    .replace(/[,()"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

export function isUuidLike(value: string): boolean {
  return UUID_RE.test(value.trim());
}

function pickParam(searchParams: URLSearchParams, camel: string, snake: string): string | null {
  return searchParams.get(camel) ?? searchParams.get(snake);
}

export function parseCompletedTreatmentsPageQuery(
  searchParams: URLSearchParams,
): ParseCompletedTreatmentsPageQueryResult {
  const pageRaw = pickParam(searchParams, 'page', 'page');
  let page = 1;
  if (pageRaw !== null && pageRaw.trim() !== '') {
    const parsedPage = toPositiveInteger(pageRaw);
    if (parsedPage === null) return { ok: false, error: 'Invalid page parameter' };
    page = parsedPage;
  }

  const pageSizeRaw = pickParam(searchParams, 'pageSize', 'page_size');
  let pageSize = DEFAULT_COMPLETED_TREATMENTS_PAGE_SIZE;
  if (pageSizeRaw !== null && pageSizeRaw.trim() !== '') {
    const parsedPageSize = toPositiveInteger(pageSizeRaw);
    if (parsedPageSize === null) return { ok: false, error: 'Invalid pageSize parameter' };
    pageSize = Math.min(parsedPageSize, MAX_COMPLETED_TREATMENTS_PAGE_SIZE);
  }

  const paymentStatusRaw = pickParam(searchParams, 'paymentStatus', 'payment_status')?.trim();
  let paymentStatus: CompletedTreatmentPaymentStatus | undefined;
  if (paymentStatusRaw) {
    if (!COMPLETED_TREATMENT_PAYMENT_STATUSES.includes(paymentStatusRaw as CompletedTreatmentPaymentStatus)) {
      return { ok: false, error: 'Invalid paymentStatus parameter' };
    }
    paymentStatus = paymentStatusRaw as CompletedTreatmentPaymentStatus;
  }

  const sortByRaw = pickParam(searchParams, 'sortBy', 'sort_by')?.trim();
  let sortBy: CompletedTreatmentSortKey = 'fecha';
  if (sortByRaw) {
    if (!COMPLETED_TREATMENT_SORT_KEYS.includes(sortByRaw as CompletedTreatmentSortKey)) {
      return { ok: false, error: 'Invalid sortBy parameter' };
    }
    sortBy = sortByRaw as CompletedTreatmentSortKey;
  }

  const sortDirRaw = pickParam(searchParams, 'sortDir', 'sort_dir')?.trim().toLowerCase();
  let sortDir: CompletedTreatmentSortDir = 'desc';
  if (sortDirRaw) {
    if (sortDirRaw !== 'asc' && sortDirRaw !== 'desc') {
      return { ok: false, error: 'Invalid sortDir parameter' };
    }
    sortDir = sortDirRaw;
  }

  const startDateRaw = pickParam(searchParams, 'startDate', 'start_date')?.trim();
  let startDate: string | undefined;
  if (startDateRaw) {
    if (!isValidClinicDateKey(startDateRaw)) return { ok: false, error: 'Invalid startDate parameter' };
    startDate = startDateRaw;
  }

  const endDateRaw = pickParam(searchParams, 'endDate', 'end_date')?.trim();
  let endDate: string | undefined;
  if (endDateRaw) {
    if (!isValidClinicDateKey(endDateRaw)) return { ok: false, error: 'Invalid endDate parameter' };
    endDate = endDateRaw;
  }

  if (startDate && endDate && startDate > endDate) {
    return { ok: false, error: 'Invalid date range' };
  }

  const search = pickParam(searchParams, 'search', 'search')?.trim();
  const doctorId = pickParam(searchParams, 'doctorId', 'doctor_id')?.trim();
  const pacienteId = pickParam(searchParams, 'pacienteId', 'paciente_id')?.trim();

  const params: CompletedTreatmentsPageRequest = {
    page,
    pageSize,
    sortBy,
    sortDir,
  };
  if (search) params.search = search;
  if (doctorId) params.doctorId = doctorId;
  if (paymentStatus) params.paymentStatus = paymentStatus;
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  if (pacienteId) params.pacienteId = pacienteId;

  return { ok: true, params };
}
