import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROMOTION_ROWS,
  buildReportExport,
  filterPatientAnalytics,
  type PatientAnalyticsRow,
} from '../src/lib/reports/reportExports.ts';

const patient = (over: Partial<PatientAnalyticsRow> = {}): PatientAnalyticsRow => ({
  nombre: 'Ana García',
  identidad: '0801-1990-12345',
  telefono: '9999-1111',
  totalTreatments: 3,
  totalSpent: 5000,
  totalPaid: 5000,
  outstandingBalance: 0,
  paymentPercentage: 100,
  lastVisit: '2026-12-01',
  status: 'Al Día',
  ...over,
});

const noFilters = { selectedLetter: null, searchQuery: '', filterStatus: 'all' as const };

describe('filterPatientAnalytics', () => {
  test('returns every row when no filter is active', () => {
    const rows = [patient(), patient({ nombre: 'Luis Peralta' })];
    assert.equal(filterPatientAnalytics(rows, noFilters).length, 2);
  });

  test('letter filter normalizes diacritics (current behavior: Ñ strips to N)', () => {
    const rows = [patient({ nombre: 'Ñandú López' }), patient({ nombre: 'Ana García' })];
    // 'Ñ' decomposes to N + combining tilde, which the strip removes — so the
    // Ñ rail button matches nothing today and 'N' matches Ñ-names. This test
    // pins the behavior the table has always had; change it only deliberately.
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, selectedLetter: 'Ñ' }).length, 0);
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, selectedLetter: 'N' }).length, 1);
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, selectedLetter: 'A' })[0].nombre, 'Ana García');
  });

  test('letter filter # matches non-alphabetic first characters and drops empty names', () => {
    const rows = [patient({ nombre: '99 Unnamed' }), patient({ nombre: '' }), patient({ nombre: 'Ana' })];
    const result = filterPatientAnalytics(rows, { ...noFilters, selectedLetter: '#' });
    assert.equal(result.length, 1);
    assert.equal(result[0].nombre, '99 Unnamed');
  });

  test('search matches nombre, identidad and telefono case-insensitively', () => {
    const rows = [patient(), patient({ nombre: 'Otra', identidad: 'XXXX', telefono: '5555-7777' })];
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, searchQuery: 'garcía' }).length, 1);
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, searchQuery: '0801' }).length, 1);
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, searchQuery: '5555' }).length, 1);
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, searchQuery: 'nobody' }).length, 0);
  });

  test('status filter maps Nuevos/Recurrentes by treatment count and others by status', () => {
    const rows = [
      patient({ nombre: 'Uno', totalTreatments: 1, status: 'Al Día' }),
      patient({ nombre: 'Varias', totalTreatments: 4, status: 'Con Saldo' }),
      patient({ nombre: 'Nada', totalTreatments: 0, status: 'Sin Tratamientos' }),
    ];
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, filterStatus: 'Nuevos' })[0].nombre, 'Uno');
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, filterStatus: 'Recurrentes' })[0].nombre, 'Varias');
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, filterStatus: 'Con Saldo' })[0].nombre, 'Varias');
    assert.equal(filterPatientAnalytics(rows, { ...noFilters, filterStatus: 'Sin Tratamientos' })[0].nombre, 'Nada');
  });

  test('combines letter, search and status filters', () => {
    const rows = [
      patient({ nombre: 'Ana García', totalTreatments: 2, status: 'Al Día' }),
      patient({ nombre: 'Ana Pérez', totalTreatments: 1, status: 'Con Saldo' }),
    ];
    const result = filterPatientAnalytics(rows, {
      selectedLetter: 'A',
      searchQuery: 'garcía',
      filterStatus: 'Al Día',
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].nombre, 'Ana García');
  });
});

describe('PROMOTION_ROWS', () => {
  test('promotion rows match the table content', () => {
    assert.equal(PROMOTION_ROWS.length, 5);
    assert.equal(PROMOTION_ROWS[0].promocion, 'Limpieza Dental');
  });
});

describe('buildReportExport', () => {
  const ctx = {
    doctorPerformance: [
      {
        name: 'Dra. Melissa Escalante',
        specialty: 'Endodoncia',
        pacientes: 10,
        tratamientos: 12,
        facturado: 20000,
        cobrado: 15000,
        pendiente: 5000,
        citasAsignadas: 14,
        citasCompletadas: 12,
        tasaCumplimiento: 85.7,
        participacionPct: 33.3,
        honorariosTotalHnl: 5000,
        honorariosPagadoHnl: 5000,
        honorariosPendienteHnl: 0,
        retencionClinicaHnl: 3500,
      },
    ],
    patientAnalytics: [patient()],
    reportData: [{ date: '2026-12-01', patients: 5, treatments: 8, revenue: 12000, doctors: 3 }],
    treatmentTypes: [{ name: 'Limpieza', count: 20, revenue: 30000, percentage: 45 }],
    overviewSummary: {
      kpis: {
        ingresos: { value: 150000, deltaPercent: 12.5 },
        pacientes: { value: 87, deltaPercent: null },
        tratamientos: { value: 120, deltaPercent: 3, promedio: 1250 },
        outstandingBalances: { value: 22000, totalOutstandingHNL: 22000, patientsWithBalance: 14 },
      },
      series: [
        { date: '2026-12-01', ingresos: 5000, facturado: 6000, pacientesAtendidos: 9, tratamientosCompletados: 11 },
      ],
      insights: [{ type: 'opportunity', title: 'Cita', description: 'Descripción' }],
    },
    dateRange: { startDate: '2026-12-01', endDate: '2026-12-31' },
  };

  test('financial bundles cash-only daily, monthly and yearly sheets', () => {
    const result = buildReportExport('financial', {
      ...ctx,
      financialTransactions: [
        { fecha: '2026-12-05T14:00:00.000Z', paciente: 'Ana García', tratamiento: 'Limpieza', metodoPago: 'efectivo', totalPagado: 1500, totalNeto: 1455 },
        { fecha: '2026-12-06T14:00:00.000Z', paciente: 'Luis Peralta', tratamiento: 'Endodoncia', metodoPago: 'saldo_positivo', totalPagado: 8500, totalNeto: 8500, esSaldoPositivo: true },
      ],
    });
    assert.ok(result);
    assert.match(result.fileName, /^Reporte_FINANCIERO_Clinica_Dental_2026-12-01_2026-12-31\.xlsx$/);
    assert.deepEqual(result.sheets.map((s) => s.name), ['Finanzas Diarias', 'Finanzas Mensuales', 'Finanzas Anuales']);
    const [daily, monthly, yearly] = result.sheets;
    // Security rule: saldo_positivo credit applications never count as cash income.
    assert.equal(daily.rows.length, 1);
    assert.equal(daily.rows[0].fecha, '2026-12-05');
    assert.equal(daily.rows[0].monto, 1500);
    assert.equal(daily.rows[0].metodo, 'Efectivo');
    assert.equal(daily.totals?.values.monto, 1500);
    assert.equal(monthly.rows.length, 1);
    assert.equal(monthly.rows[0].mes, '2026-12');
    assert.equal(monthly.rows[0].bruto, 1500);
    assert.equal(monthly.rows[0].egresos, 45);
    assert.equal(monthly.rows[0].neto, 1455);
    assert.equal(yearly.rows[0].ano, '2026');
    assert.equal(yearly.rows[0].ingresos, 1500);
    assert.equal(yearly.rows[0].gastos, 45);
    assert.equal(yearly.rows[0].neto, 1455);
  });

  test('unknown tabs return null', () => {
    assert.equal(buildReportExport('nope', ctx), null);
  });

  test('doctors export includes honorarios columns with the live values', () => {
    const result = buildReportExport('doctors', ctx);
    assert.ok(result);
    assert.match(result.fileName, /^Reporte_DOCTORES_Clinica_Dental_2026-12-01_2026-12-31\.xlsx$/);
    const sheet = result.sheets[0];
    assert.equal(sheet.name, 'Doctores');
    const honorariosCol = sheet.columns.find((c) => c.key === 'honorarios');
    assert.ok(honorariosCol?.currency);
    assert.equal(sheet.rows[0].honorarios, 5000);
    assert.equal(sheet.rows[0].honorariosPagados, 5000);
    assert.equal(sheet.rows[0].retencionClinica, 3500);
  });

  test('patients export uses the rows it is given (caller applies filters)', () => {
    const filtered = [patient({ nombre: 'Solo Ana' })];
    const result = buildReportExport('patients', { ...ctx, patientAnalytics: filtered });
    assert.ok(result);
    assert.match(result.fileName, /PACIENTES/);
    assert.equal(result.sheets[0].rows.length, 1);
    assert.equal(result.sheets[0].rows[0].paciente, 'Solo Ana');
    const gastoCol = result.sheets[0].columns.find((c) => c.key === 'gastoTotal');
    assert.ok(gastoCol?.currency);
  });

  test('overview export builds KPI, series and insight sheets, null-safe', () => {
    const result = buildReportExport('overview', ctx);
    assert.ok(result);
    assert.equal(result.sheets.length, 3);
    const [resumen, serie, insights] = result.sheets;
    assert.equal(resumen.name, 'Resumen');
    assert.ok(result.sheets.every((sheet) => sheet.sectionTitle === 'Resumen General'));
    assert.ok(resumen.rows.some((r) => r.indicador === 'Ingresos (L.)' && r.valor === 150000));
    assert.equal(serie.name, 'Serie Diaria');
    assert.equal(serie.rows.length, 1);
    assert.equal(insights.name, 'Insights');
    assert.equal(insights.rows[0].tipo, 'Oportunidad');

    const empty = buildReportExport('overview', { ...ctx, overviewSummary: null });
    assert.ok(empty);
    assert.ok(empty.sheets.every((s) => s.rows.length === 0));
  });

  test('overview Resumen flags mixed currency and integer row formats', () => {
    const result = buildReportExport('overview', ctx);
    assert.ok(result);
    const resumen = result.sheets[0];
    assert.deepEqual(
      resumen.rows.map((row) => row.indicador),
      [
        'Ingresos (L.)',
        'Pacientes',
        'Tratamientos',
        'Promedio por Tratamiento (L.)',
        'Cuentas por Cobrar (L.)',
        'Pacientes con Saldo',
      ],
    );
    assert.deepEqual(
      resumen.rowFormats?.map((rowFormat) => rowFormat?.valor),
      ['currency', 'integer', 'integer', 'currency', 'currency', 'integer'],
    );
  });

  test('treatments export builds volume and popular-treatment sheets', () => {
    const result = buildReportExport('treatments', ctx);
    assert.ok(result);
    assert.equal(result.sheets.length, 2);
    assert.equal(result.sheets[0].name, 'Volumen Diario');
    assert.equal(result.sheets[0].rows[0].tratamientos, 8);
    assert.equal(result.sheets[1].name, 'Tratamientos Populares');
    assert.equal(result.sheets[1].rows[0].tratamiento, 'Limpieza');
  });

  test('promotions export mirrors the promotion rows', () => {
    const result = buildReportExport('promotions', ctx);
    assert.ok(result);
    assert.equal(result.sheets[0].rows.length, PROMOTION_ROWS.length);
  });

  test('fileName falls back to today when the date range is missing', () => {
    const result = buildReportExport('patients', { ...ctx, dateRange: undefined });
    assert.ok(result);
    assert.match(result.fileName, /_\d{4}-\d{2}-\d{2}\.xlsx$/);
  });
});