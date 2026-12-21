import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_COMPLETED_TREATMENTS_PAGE_SIZE,
  MAX_COMPLETED_TREATMENTS_PAGE_SIZE,
  calculateTotalPages,
  normalizePagination,
  parseCompletedTreatmentsPageQuery,
  resolveClinicDateBounds,
  resolveSortSpec,
  sanitizeSearchTerm,
} from '../src/lib/treatments/completedTreatmentPagination.ts';

describe('completed treatment pagination helpers', () => {
  test('normalizes page and page size with defaults and bounds', () => {
    assert.deepEqual(normalizePagination(undefined, undefined), {
      page: 1,
      pageSize: DEFAULT_COMPLETED_TREATMENTS_PAGE_SIZE,
      from: 0,
      to: DEFAULT_COMPLETED_TREATMENTS_PAGE_SIZE - 1,
    });

    assert.deepEqual(normalizePagination('3', '50'), {
      page: 3,
      pageSize: 50,
      from: 100,
      to: 149,
    });

    assert.equal(normalizePagination(-2, 0).page, 1);
    assert.equal(normalizePagination('abc', 'nope').pageSize, DEFAULT_COMPLETED_TREATMENTS_PAGE_SIZE);
    assert.equal(normalizePagination(1, 5000).pageSize, MAX_COMPLETED_TREATMENTS_PAGE_SIZE);
  });

  test('calculates total pages', () => {
    assert.equal(calculateTotalPages(0, 25), 0);
    assert.equal(calculateTotalPages(25, 25), 1);
    assert.equal(calculateTotalPages(26, 25), 2);
    assert.equal(calculateTotalPages(1394, 25), 56);
  });

  test('parses paginated query params', () => {
    const parsed = parseCompletedTreatmentsPageQuery(
      new URLSearchParams(
        'page=2&pageSize=10&search=ana&doctorId=doc-1&paymentStatus=parcialmente_pagado&startDate=2026-01-01&endDate=2026-01-31&sortBy=total&sortDir=asc&paciente_id=p-1',
      ),
    );

    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.deepEqual(parsed.params, {
      page: 2,
      pageSize: 10,
      search: 'ana',
      doctorId: 'doc-1',
      paymentStatus: 'parcialmente_pagado',
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      pacienteId: 'p-1',
      sortBy: 'total',
      sortDir: 'asc',
    });
  });

  test('accepts snake_case aliases and applies defaults', () => {
    const parsed = parseCompletedTreatmentsPageQuery(
      new URLSearchParams('page_size=50&doctor_id=abc&payment_status=pagado&start_date=2026-02-01&end_date=2026-02-28&sort_by=fecha&sort_dir=desc'),
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.params.page, 1);
    assert.equal(parsed.params.pageSize, 50);
    assert.equal(parsed.params.doctorId, 'abc');
    assert.equal(parsed.params.paymentStatus, 'pagado');
    assert.equal(parsed.params.startDate, '2026-02-01');
    assert.equal(parsed.params.endDate, '2026-02-28');
    assert.equal(parsed.params.sortBy, 'fecha');
    assert.equal(parsed.params.sortDir, 'desc');
  });

  test('rejects invalid enum and date params', () => {
    assert.equal(parseCompletedTreatmentsPageQuery(new URLSearchParams('paymentStatus=unknown')).ok, false);
    assert.equal(parseCompletedTreatmentsPageQuery(new URLSearchParams('sortBy=unknown')).ok, false);
    assert.equal(parseCompletedTreatmentsPageQuery(new URLSearchParams('sortDir=sideways')).ok, false);
    assert.equal(parseCompletedTreatmentsPageQuery(new URLSearchParams('page=0')).ok, false);
    assert.equal(parseCompletedTreatmentsPageQuery(new URLSearchParams('pageSize=-5')).ok, false);
    assert.equal(parseCompletedTreatmentsPageQuery(new URLSearchParams('startDate=2026-02-30')).ok, false);
    assert.equal(parseCompletedTreatmentsPageQuery(new URLSearchParams('startDate=2026-03-01&endDate=2026-02-01')).ok, false);
  });

  test('converts clinic-local date keys to UTC boundaries at UTC-6', () => {
    assert.deepEqual(resolveClinicDateBounds({ startDate: '2026-12-21', endDate: '2026-12-21' }), {
      startIso: '2026-12-21T06:00:00.000Z',
      endExclusiveIso: '2026-12-22T06:00:00.000Z',
    });

    assert.deepEqual(resolveClinicDateBounds({ startDate: '2026-12-31', endDate: '' }), {
      startIso: '2026-12-31T06:00:00.000Z',
    });

    assert.deepEqual(resolveClinicDateBounds({ startDate: '', endDate: '2026-01-01' }), {
      endExclusiveIso: '2026-01-02T06:00:00.000Z',
    });

    assert.deepEqual(resolveClinicDateBounds({ startDate: '', endDate: '' }), {});
  });

  test('maps sort keys to database columns and special sorts', () => {
    assert.deepEqual(resolveSortSpec('fecha', 'desc'), {
      kind: 'column',
      column: 'fecha_cita',
      ascending: false,
    });
    assert.deepEqual(resolveSortSpec('total', 'asc'), {
      kind: 'column',
      column: 'total_final',
      ascending: true,
    });
    assert.deepEqual(resolveSortSpec('paciente', 'asc'), {
      kind: 'column',
      column: 'nombre_completo',
      foreignTable: 'patients',
      ascending: true,
    });
    assert.deepEqual(resolveSortSpec('doctor', 'desc'), {
      kind: 'column',
      column: 'doctor',
      foreignTable: 'patients',
      ascending: false,
    });
    assert.deepEqual(resolveSortSpec('estado', 'asc'), { kind: 'status', ascending: true });
    assert.deepEqual(resolveSortSpec('tratamientos', 'desc'), { kind: 'itemCount', ascending: false });
  });

  test('sanitizes search terms that would break PostgREST or filters', () => {
    assert.equal(sanitizeSearchTerm('  Ana, (Lopez) "x"  '), 'Ana Lopez x');
    assert.equal(sanitizeSearchTerm('   '), '');
    assert.equal(sanitizeSearchTerm(undefined), '');
    assert.equal(sanitizeSearchTerm('a'.repeat(200)).length, 100);
  });
});
