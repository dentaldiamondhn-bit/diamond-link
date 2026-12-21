import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHART_HEIGHT,
  CHART_WIDTH,
  buildExportChartSpecs,
  loadClinicLogoPng,
  renderExportCharts,
} from '../src/lib/reports/exportChartImages.ts';
import { USD_TO_HNL_FALLBACK_RATE } from '../src/lib/reports/exportStudio.ts';

describe('buildExportChartSpecs', () => {
  test('overview renders daily income and billed series, converting to USD', () => {
    const specs = buildExportChartSpecs(
      'overview',
      {
        overviewSummary: {
          series: [
            { date: '2026-12-01', ingresos: 2683, facturado: 5366 },
            { date: '2026-12-02', ingresos: 5366, facturado: 2683 },
          ],
        },
      },
      { currencyMode: 'usd' },
    );

    assert.equal(specs.length, 1);
    const [spec] = specs;
    assert.equal(spec.title, 'Serie Diaria');
    assert.equal(spec.kind, 'line');
    assert.deepEqual(spec.labels, ['01/12', '02/12']);
    assert.deepEqual(
      spec.series.map((series) => series.label),
      ['Ingresos (USD)', 'Facturado (USD)'],
    );
    assert.deepEqual(spec.series[0].values, [100, 200]);
    assert.deepEqual(spec.series[1].values, [200, 100]);
    assert.equal(spec.valueFormat, 'usd');
    assert.equal(spec.width, CHART_WIDTH);
    assert.equal(spec.height, CHART_HEIGHT);
  });

  test('doctors charts cap at eight doctors and include honorarios', () => {
    const doctors = Array.from({ length: 10 }, (_, index) => ({
      name: `Dr. ${index + 1}`,
      facturado: (index + 1) * 1000,
      cobrado: (index + 1) * 800,
      honorariosTotalHnl: (index + 1) * 100,
    }));

    const specs = buildExportChartSpecs('doctors', { doctorPerformance: doctors });
    assert.equal(specs.length, 1);
    const [spec] = specs;
    assert.equal(spec.kind, 'groupedBar');
    assert.equal(spec.labels.length, 8);
    assert.deepEqual(
      spec.series.map((series) => series.label),
      ['Facturado', 'Cobrado', 'Honorarios'],
    );
    assert.equal(spec.series[2].values[7], 800);
  });

  test('patients charts cover new/recurrent, gender and age buckets', () => {
    const specs = buildExportChartSpecs('patients', {
      patientAnalytics: [
        { totalTreatments: 1, sexo: 'Femenino', edad: 17 },
        { totalTreatments: 3, sexo: 'Masculino', edad: 30 },
        { totalTreatments: 0, sexo: '', edad: null },
      ],
    });

    const byId = Object.fromEntries(specs.map((spec) => [spec.id, spec]));
    assert.deepEqual(byId['patients-nuevos-recurrentes'].labels, ['Nuevos', 'Recurrentes']);
    assert.deepEqual(byId['patients-nuevos-recurrentes'].series[0].values, [1, 1]);
    assert.deepEqual(byId['patients-genero'].labels, ['Femenino', 'Masculino', 'No especificado']);
    assert.deepEqual(byId['patients-genero'].series[0].values, [1, 1, 1]);
    assert.deepEqual(byId['patients-edad'].labels, ['<18', '18-29', '30-44', '45-59', '60+', 'N/D']);
    assert.deepEqual(byId['patients-edad'].series[0].values, [1, 0, 1, 0, 0, 1]);
  });

  test('treatments charts sort revenue and count independently', () => {
    const specs = buildExportChartSpecs(
      'treatments',
      {
        treatmentTypes: [
          { name: 'Limpieza', count: 20, revenue: 3000 },
          { name: 'Ortodoncia', count: 2, revenue: 50000 },
          { name: 'Endodoncia', count: 10, revenue: 12000 },
        ],
      },
      { currencyMode: 'usd' },
    );

    const byId = Object.fromEntries(specs.map((spec) => [spec.id, spec]));
    assert.deepEqual(byId['treatments-revenue'].labels, ['Ortodoncia', 'Endodoncia', 'Limpieza']);
    assert.equal(byId['treatments-revenue'].valueFormat, 'usd');
    assert.ok(
      Math.abs(
        byId['treatments-revenue'].series[0].values[0] - 50000 / USD_TO_HNL_FALLBACK_RATE,
      ) < 0.01,
    );
    assert.deepEqual(byId['treatments-count'].labels, ['Limpieza', 'Endodoncia', 'Ortodoncia']);
    assert.deepEqual(byId['treatments-count'].series[0].values, [20, 10, 2]);
  });

  test('financial charts aggregate cash by month and exclude saldo positivo', () => {
    const specs = buildExportChartSpecs('financial', {
      financialTransactions: [
        { fecha: '2026-11-05', totalPagado: 1000 },
        { fecha: '2026-11-20', totalPagado: 500 },
        { fecha: '2026-12-01', totalPagado: 2000 },
        { fecha: '2026-12-02', totalPagado: 9999, esSaldoPositivo: true },
      ],
    });

    assert.equal(specs.length, 1);
    assert.deepEqual(specs[0].labels, ['11/2026', '12/2026']);
    assert.deepEqual(specs[0].series[0].values, [1500, 2000]);
  });

  test('empty or unsupported sections return no charts', () => {
    assert.deepEqual(buildExportChartSpecs('overview', {}), []);
    assert.deepEqual(buildExportChartSpecs('doctors', {}), []);
    assert.deepEqual(buildExportChartSpecs('patients', {}), []);
    assert.deepEqual(buildExportChartSpecs('treatments', {}), []);
    assert.deepEqual(buildExportChartSpecs('financial', {}), []);
    assert.deepEqual(buildExportChartSpecs('promotions', { patientAnalytics: [{ edad: 30 }] }), []);
  });
});

describe('client-only chart helpers', () => {
  test('renderExportCharts and loadClinicLogoPng are safe outside the browser', async () => {
    assert.deepEqual(renderExportCharts('overview', {}), []);
    assert.equal(await loadClinicLogoPng(), null);
  });
});
