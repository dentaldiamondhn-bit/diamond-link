import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import type { Cell } from 'exceljs';
import {
  applyExportCurrencyMode,
  applyExportPrivacy,
  buildPrintHtml,
  buildStudioFileName,
  buildStudioSheets,
  buildStudioShareSummary,
  countStudioRows,
  formatSheetCellText,
  getSectionKpis,
  sheetsToCsvString,
  withSheetTotals,
  CSV_BOM,
  USD_TO_HNL_FALLBACK_RATE,
  type StudioPrintSection,
} from '../src/lib/reports/exportStudio.ts';
import {
  buildReportExcelBlob,
  CURRENCY_FORMAT,
  USD_CURRENCY_FORMAT,
  type ReportExcelExportOptions,
  type ReportExportSheet,
} from '../src/lib/utils/exportReportToExcel.ts';

const testLocation = {
  id: 'loc-test',
  name: 'Clínica Dental Diamond',
  address: 'Bo. Guamilito 6ta calle entre 9 y 10 avenida, Plaza INSOLH local A3, San Pedro Sula, Honduras',
  phone_country: '+504',
  phone_number: '9498-5346',
  logo_url: '/clinic-light.png',
  logo_dark_url: null,
  rtn: null,
  is_active: true,
};

function sampleSheet(): ReportExportSheet {
  return {
    name: 'Pacientes',
    columns: [
      { header: 'Paciente', key: 'paciente' },
      { header: 'Identidad', key: 'identidad', pii: true },
      { header: 'Teléfono', key: 'telefono', pii: true },
      { header: 'Gasto Total (L.)', key: 'gastoTotal', currency: true, sum: true },
      { header: 'Honorarios (L.)', key: 'honorarios', currency: true, margin: true, sum: true },
      { header: '% Pago', key: 'porcentajePago', percent: true },
    ],
    rows: [
      { paciente: 'María "La Gira" Pérez', identidad: '0801-1990-12345', telefono: '9999-1111', gastoTotal: 1500, honorarios: 300, porcentajePago: 66.666 },
      { paciente: 'José Óscar Núñez', identidad: '0801-1980-54321', telefono: '8888-2222', gastoTotal: 2500, honorarios: 500, porcentajePago: 100 },
    ],
  };
}

describe('applyExportPrivacy', () => {
  test('drops PII and margin columns only when requested', () => {
    const sheet = sampleSheet();
    assert.deepEqual(applyExportPrivacy(sheet, {}).columns.map((c) => c.key), sheet.columns.map((c) => c.key));

    const noPii = applyExportPrivacy(sheet, { hidePii: true });
    assert.equal(noPii.columns.some((c) => c.pii), false);
    assert.equal(noPii.columns.some((c) => c.key === 'gastoTotal'), true);
    assert.equal(noPii.rows.length, 2);

    const noMargins = applyExportPrivacy(sheet, { hideMargins: true });
    assert.equal(noMargins.columns.some((c) => c.margin), false);
    assert.equal(noMargins.columns.some((c) => c.key === 'identidad'), true);

    const both = applyExportPrivacy(sheet, { hidePii: true, hideMargins: true });
    assert.deepEqual(both.columns.map((c) => c.key), ['paciente', 'gastoTotal', 'porcentajePago']);
  });
});

describe('applyExportCurrencyMode', () => {
  test('usd converts values, renames headers and flags the USD format', () => {
    const sheet = sampleSheet();
    const out = applyExportCurrencyMode(sheet, 'usd', USD_TO_HNL_FALLBACK_RATE);
    const gasto = out.columns.find((c) => c.key === 'gastoTotal')!;
    assert.match(gasto.header, /\(USD\)/);
    assert.equal(gasto.currencyFormat, '"$"#,##0.00');
    assert.ok(Math.abs((out.rows[0].gastoTotal as number) - 1500 / USD_TO_HNL_FALLBACK_RATE) < 1e-9);
  });

  test('dual duplicates each currency column with converted USD values', () => {
    const sheet = sampleSheet();
    const out = applyExportCurrencyMode(sheet, 'dual', 10);
    const keys = out.columns.map((c) => c.key);
    assert.deepEqual(keys, ['paciente', 'identidad', 'telefono', 'gastoTotal', 'gastoTotal__usd', 'honorarios', 'honorarios__usd', 'porcentajePago']);
    assert.equal(out.rows[0].gastoTotal__usd, 150);
    assert.equal(out.rows[0].gastoTotal, 1500);
  });

  test('hnl leaves the sheet untouched', () => {
    const sheet = sampleSheet();
    assert.equal(applyExportCurrencyMode(sheet, 'hnl'), sheet);
  });

  test('usd converts only row-format currency cells and marks them usd', () => {
    const sheet: ReportExportSheet = {
      name: 'Resumen',
      columns: [
        { header: 'Indicador', key: 'indicador' },
        { header: 'Valor', key: 'valor' },
      ],
      rows: [
        { indicador: 'Ingresos (L.)', valor: 2683 },
        { indicador: 'Pacientes', valor: 10 },
      ],
      rowFormats: [{ valor: 'currency' }, { valor: 'integer' }],
    };
    const out = applyExportCurrencyMode(sheet, 'usd', 26.83);
    assert.equal(out.rows[0].valor, 100);
    assert.equal(out.rows[1].valor, 10);
    assert.equal(out.rowFormats?.[0]?.valor, 'usd');
    assert.equal(out.rowFormats?.[1]?.valor, 'integer');
  });

  test('dual duplicates mixed row-format columns with USD values only for currency rows', () => {
    const sheet: ReportExportSheet = {
      name: 'Resumen',
      columns: [
        { header: 'Indicador', key: 'indicador' },
        { header: 'Valor', key: 'valor' },
      ],
      rows: [
        { indicador: 'Ingresos (L.)', valor: 2683 },
        { indicador: 'Pacientes', valor: 10 },
      ],
      rowFormats: [{ valor: 'currency' }, { valor: 'integer' }],
    };
    const out = applyExportCurrencyMode(sheet, 'dual', 10);
    assert.deepEqual(out.columns.map((column) => column.key), ['indicador', 'valor', 'valor__usd']);
    assert.equal(out.columns[2].header, 'Valor (USD)');
    assert.equal(out.columns[2].currency, true);
    assert.equal(out.rows[0].valor, 2683);
    assert.equal(out.rows[0].valor__usd, 268.3);
    assert.equal(out.rows[1].valor, 10);
    assert.equal(out.rows[1].valor__usd, undefined);
  });
});

describe('withSheetTotals', () => {
  test('sums flagged columns and skips sheets with explicit totals', () => {
    const sheet = sampleSheet();
    const out = withSheetTotals(sheet);
    assert.equal(out.totals?.label, 'TOTAL');
    assert.equal(out.totals?.values.gastoTotal, 4000);
    assert.equal(out.totals?.values.honorarios, 800);

    const explicit = { ...sheet, totals: { label: 'TOTAL:', values: { gastoTotal: 9 } } };
    assert.equal(withSheetTotals(explicit).totals?.values.gastoTotal, 9);
  });
});

describe('buildStudioSheets', () => {
  const ctx = {
    patientAnalytics: [
      { nombre: 'Ana García', identidad: '0001', telefono: '1111', totalSpent: 100, outstandingBalance: 50, status: 'Con Saldo' },
    ],
    doctorPerformance: [
      { name: 'Dra. X', facturado: 1000, cobrado: 800, honorariosTotalHnl: 200, retencionClinicaHnl: 600 },
      { name: 'Dra. Y', facturado: 500, cobrado: 500, honorariosTotalHnl: 0, retencionClinicaHnl: 500 },
    ],
    dateRange: { startDate: '2026-12-01', endDate: '2026-12-18' },
  };

  test('bundles multiple sections into one deduped sheet list with transforms applied', () => {
    const sheets = buildStudioSheets(['doctors', 'patients'], ctx, { hidePii: true, currencyMode: 'usd' });
    const names = sheets.map((s) => s.name);
    assert.equal(new Set(names).size, names.length);
    const patients = sheets.find((s) => s.name.startsWith('Pacientes'))!;
    assert.equal(patients.columns.some((c) => c.pii), false);
    const doctors = sheets.find((s) => s.name.startsWith('Doctores'))!;
    assert.equal(doctors.columns.some((c) => c.margin), true, 'margins kept when hideMargins is off');
    assert.ok(doctors.columns.some((c) => c.currencyFormat === '"$"#,##0.00'));
    assert.equal(countStudioRows(sheets), 3);
  });

  test('hideMargins removes doctor honorarios columns', () => {
    const sheets = buildStudioSheets(['doctors'], ctx, { hideMargins: true });
    const doctors = sheets[0];
    assert.equal(doctors.columns.some((c) => c.key === 'honorarios'), false);
    assert.equal(doctors.columns.some((c) => c.key === 'retencionClinica'), false);
    assert.equal(doctors.columns.some((c) => c.key === 'facturado'), true);
  });
});

describe('buildStudioFileName', () => {
  test('joins section labels and follows the format extension', () => {
    assert.equal(
      buildStudioFileName(['overview', 'doctors'], { startDate: '2026-12-01', endDate: '2026-12-18' }, 'xlsx'),
      'Reporte_RESUMEN+DOCTORES_2026-12-01_2026-12-18.xlsx',
    );
    assert.equal(
      buildStudioFileName(['patients'], { startDate: '2026-01-01', endDate: '2026-01-31' }, 'csv'),
      'Reporte_PACIENTES_2026-01-01_2026-01-31.csv',
    );
    assert.match(buildStudioFileName([], undefined, 'pdf'), /^Reporte_REPORTE_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/);
  });
});

describe('sheetsToCsvString', () => {
  test('escapes commas/quotes, marks sheets and appends the totals row', () => {
    const csv = sheetsToCsvString([withSheetTotals(sampleSheet())]);
    assert.equal(csv.startsWith(CSV_BOM), false, 'BOM is prepended by the caller, not the string builder');
    assert.match(csv, /^# Pacientes\n/);
    assert.match(csv, /"María ""La Gira"" Pérez"/);
    assert.match(csv, /TOTAL,,,4000,800,/);
  });
});

describe('getSectionKpis', () => {
  test('doctors KPIs sum facturado, cobrado, honorarios and retención', () => {
    const kpis = getSectionKpis('doctors', {
      doctorPerformance: [
        { name: 'A', facturado: 1000, cobrado: 800, honorariosTotalHnl: 200, retencionClinicaHnl: 600 },
        { name: 'B', facturado: 500, cobrado: 500, honorariosTotalHnl: 100, retencionClinicaHnl: 400 },
      ],
    });
    const byLabel = Object.fromEntries(kpis.map((k) => [k.label, k.value]));
    assert.equal(byLabel['Facturado'], 1500);
    assert.equal(byLabel['Cobrado'], 1300);
    assert.equal(byLabel['Honorarios'], 300);
    assert.equal(byLabel['Retención Clínica'], 1000);
  });

  test('financial KPIs exclude saldo_positivo rows', () => {
    const kpis = getSectionKpis('financial', {
      financialTransactions: [
        { fecha: '2026-12-01', totalPagado: 1000, totalNeto: 970 },
        { fecha: '2026-12-02', totalPagado: 8500, totalNeto: 8500, esSaldoPositivo: true },
      ],
    });
    const byLabel = Object.fromEntries(kpis.map((k) => [k.label, k.value]));
    assert.equal(byLabel['Ingresos'], 1000);
    assert.equal(byLabel['Ingresos Netos'], 970);
    assert.equal(byLabel['Egresos / Comisiones'], 30);
    assert.equal(byLabel['Transacciones'], 1);
  });
});

describe('formatSheetCellText', () => {
  test('formats currency, USD, percent and raw cells', () => {
    assert.equal(formatSheetCellText({ header: 'Monto (L.)', key: 'm', currency: true }, 1500), 'L 1,500.00');
    assert.equal(
      formatSheetCellText({ header: 'Monto (USD)', key: 'm', currency: true, currencyFormat: '"$"#,##0.00' }, 55.91),
      '$ 55.91',
    );
    assert.equal(formatSheetCellText({ header: '%', key: 'p', percent: true }, 66.666), '66.7%');
    assert.equal(formatSheetCellText({ header: 'Nombre', key: 'n' }, 'Ana'), 'Ana');
    assert.equal(formatSheetCellText({ header: 'Nombre', key: 'n' }, null), '');
  });

  test('honors per-row currency, usd, integer and text overrides', () => {
    const column = { header: 'Valor', key: 'valor' };
    assert.equal(formatSheetCellText(column, 1135593.25, 'currency'), 'L 1,135,593.25');
    assert.equal(formatSheetCellText(column, 100, 'usd'), '$ 100.00');
    assert.equal(formatSheetCellText(column, 7650, 'integer'), '7,650');
    assert.equal(formatSheetCellText(column, 1234.5, 'text'), '1234.5');
  });
});

describe('buildPrintHtml', () => {
  const sections: StudioPrintSection[] = [
    {
      section: 'patients',
      label: 'Pacientes',
      kpis: [{ label: 'Pacientes', value: 1, kind: 'number' }],
      sheets: [withSheetTotals(sampleSheet())],
    },
  ];

  test('escapes user data, repeats thead across pages and includes brand + audit footer', () => {
    const html = buildPrintHtml({
      sections,
      rangeLabel: '01/12/2026 – 18/12/2026',
      generatedAt: '18/12/2026, 10:00',
      auditLine: 'Generado por Admin (admin@dental.diamond) · Clínica Dental Diamond · 18/12/2026, 10:00',
      location: testLocation,
    });
    assert.equal(html.includes('<script'), false);
    assert.match(html, /María &quot;La Gira&quot; Pérez/, 'quotes escaped');
    assert.match(html, /thead \{ display: table-header-group; \}/);
    assert.match(html, /Clínica Dental Diamond/);
    assert.match(html, /\+504 9498-5346/);
    assert.match(html, /San Pedro Sula, Honduras/);
    assert.match(html, /class="audit"/);
    assert.match(html, /class="totals"/);
    assert.match(html, /#1e293b/);
  });

  test('renders row formats, chart figures and the optional clinic logo', () => {
    const chart = {
      title: 'Serie <Diaria>',
      base64Png: 'data:image/png;base64,AAAA',
      width: 720,
      height: 260,
    };
    const html = buildPrintHtml({
      sections: [
        {
          section: 'overview',
          label: 'Resumen General',
          kpis: [],
          charts: [chart],
          sheets: [
            {
              name: 'Resumen',
              columns: [
                { header: 'Indicador', key: 'indicador' },
                { header: 'Valor', key: 'valor' },
              ],
              rows: [
                { indicador: 'Ingresos (L.)', valor: 1135593.25 },
                { indicador: 'Pacientes', valor: 87 },
              ],
              rowFormats: [{ valor: 'currency' }, { valor: 'integer' }],
            },
          ],
        },
      ],
      rangeLabel: '01/12/2026 – 18/12/2026',
      generatedAt: '18/12/2026, 10:00',
      auditLine: 'Generado por Admin · Clínica Dental Diamond',
      logoBase64: 'data:image/png;base64,BBBB',
      location: testLocation,
    });

    assert.match(html, /<img class="logo" src="data:image\/png;base64,BBBB"/);
    assert.match(html, /<figure class="chart"><img src="data:image\/png;base64,AAAA" alt="Serie &lt;Diaria&gt;" \/><\/figure>/);
    assert.match(html, /<td class="num">L 1,135,593\.25<\/td>/);
    assert.match(html, /<td class="num">87<\/td>/);
  });
});

describe('buildStudioShareSummary', () => {
  test('includes section KPIs and range', () => {
    const summary = buildStudioShareSummary({
      rangeLabel: '01/12/2026 – 18/12/2026',
      generatedAt: '18/12/2026, 10:00',
      entries: [{ label: 'Doctores / Honorarios', kpis: getSectionKpis('doctors', { doctorPerformance: [{ name: 'A', cobrado: 800 }] }) }],
      location: testLocation,
    });
    assert.match(summary, /Clínica Dental Diamond/);
    assert.match(summary, /Periodo: 01\/12\/2026 – 18\/12\/2026/);
    assert.match(summary, /Cobrado: L 800\.00/);
  });
});

describe('buildReportExcelBlob', () => {
  const fillArgb = (cell: Cell): string | undefined =>
    cell.fill?.type === 'pattern' ? cell.fill.fgColor?.argb?.toString() : undefined;

  async function loadWorkbook(sheet: ReportExportSheet, options: ReportExcelExportOptions) {
    const blob = await buildReportExcelBlob([sheet], options);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    return workbook.getWorksheet(sheet.name)!;
  }

  test('writes branded header, KPI strip, styled table, totals, footer and print setup', async () => {
    const sheet = withSheetTotals(sampleSheet());
    const worksheet = await loadWorkbook(sheet, {
      rangeLabel: '01/12/2026 – 18/12/2026',
      generatedAt: '18/12/2026, 10:00',
      userName: 'Admin',
      userEmail: 'admin@dental.diamond',
      clinicName: 'Clínica Dental Diamond',
      clinicLocation: 'San Pedro Sula, Honduras · +504 9498-5346',
      sheetMetadata: {
        Pacientes: {
          sectionTitle: 'Pacientes',
          kpis: [
            { label: 'Ingresos', value: 'L 139,305.00' },
            { label: 'Pacientes', value: '64' },
            { label: 'Tratamientos', value: '77' },
            { label: 'Cuentas por Cobrar', value: 'L 7,650.00' },
          ],
        },
      },
    });

    assert.equal(worksheet.getCell('A1').value, 'Clínica Dental Diamond');
    assert.equal(worksheet.getCell('A1').font.bold, true);
    assert.ok((worksheet.getCell('A1').font.size ?? 0) >= 14);
    assert.match(String(worksheet.getCell('A1').font.color?.argb), /0F172A$/i);
    assert.match(String(worksheet.getCell('A1').border?.bottom?.color?.argb), /0D9488$/i);

    const subtitleValues: unknown[] = [];
    for (let column = 1; column <= 6; column++) {
      subtitleValues.push(worksheet.getCell(2, column).value);
    }
    assert.ok(subtitleValues.includes('San Pedro Sula, Honduras · +504 9498-5346'));
    assert.ok(subtitleValues.includes('Reporte del sistema · Pacientes'));

    assert.equal(
      worksheet.getCell('A3').value,
      'Pacientes · Período: 01/12/2026 – 18/12/2026 · Generado: 18/12/2026, 10:00',
    );
    assert.equal(worksheet.getCell('A4').value, null);

    const kpiLabels: unknown[] = [];
    const kpiValues: unknown[] = [];
    for (let column = 1; column <= 6; column++) {
      kpiLabels.push(worksheet.getCell(5, column).value);
      kpiValues.push(worksheet.getCell(6, column).value);
    }
    assert.ok(kpiLabels.includes('INGRESOS'));
    assert.ok(kpiLabels.includes('CUENTAS POR COBRAR'));
    assert.ok(kpiValues.includes('L 139,305.00'));
    assert.match(String(fillArgb(worksheet.getCell(5, 1))), /F8FAFC$/i);
    assert.match(String(worksheet.getCell(5, 1).border?.top?.color?.argb), /E2E8F0$/i);
    assert.equal(worksheet.getCell(7, 1).value, null);

    assert.equal(worksheet.getCell('A8').value, 'Paciente');
    assert.equal(fillArgb(worksheet.getCell('A8')), '1E293B');
    assert.equal(worksheet.getCell('A8').font.bold, true);
    assert.equal(worksheet.getRow(8).height, 24);

    assert.equal(worksheet.getCell('A9').value, 'María "La Gira" Pérez');
    assert.equal(fillArgb(worksheet.getCell('A9')), 'FFFFFF');
    assert.equal(fillArgb(worksheet.getCell('A10')), 'F8FAFC');
    assert.equal(worksheet.getCell('D9').numFmt, CURRENCY_FORMAT);
    assert.equal(worksheet.getCell('E9').numFmt, CURRENCY_FORMAT);
    assert.equal(worksheet.getCell('F9').numFmt, '0.0"%"');
    assert.match(String(worksheet.getCell('A9').border?.bottom?.color?.argb), /E2E8F0$/i);

    assert.equal(worksheet.getCell('A11').value, 'TOTAL');
    assert.equal(worksheet.getCell('D11').value, 4000);
    assert.equal(worksheet.getCell('A11').font.bold, true);
    assert.equal(fillArgb(worksheet.getCell('A11')), 'F1F5F9');
    assert.match(String(worksheet.getCell('A11').border?.top?.color?.argb), /CBD5E1$/i);

    assert.equal(
      worksheet.getCell('A13').value,
      'Generado por Admin (admin@dental.diamond) · Clínica Dental Diamond · 18/12/2026, 10:00',
    );
    assert.match(String(worksheet.getCell('A13').font.color?.argb), /64748B$/i);
    assert.ok((worksheet.getCell('A13').font.size ?? 0) <= 9);

    assert.equal(worksheet.pageSetup.orientation, 'landscape');
    assert.equal(worksheet.pageSetup.fitToPage, true);
    assert.equal(worksheet.pageSetup.fitToWidth, 1);
    assert.equal(worksheet.pageSetup.fitToHeight, 0);
    assert.equal(worksheet.pageSetup.paperSize, 1);
    assert.equal(worksheet.pageSetup.printTitlesRow, '8:8');
  });

  test('formats integer and USD columns and starts the table at row 5 without KPIs', async () => {
    const sheet = withSheetTotals({
      name: 'Conteos',
      columns: [
        { header: 'Paciente', key: 'paciente' },
        { header: 'Tratamientos', key: 'tratamientos', sum: true },
        { header: 'Monto (USD)', key: 'monto', currency: true, currencyFormat: USD_CURRENCY_FORMAT, sum: true },
      ],
      rows: [{ paciente: 'Ana', tratamientos: 2, monto: 55.91 }],
    });
    const worksheet = await loadWorkbook(sheet, {
      startDate: '2026-12-01',
      endDate: '2026-12-18',
      generatedAt: '18/12/2026, 10:00',
      sectionTitle: 'Conteos',
      userName: 'Admin',
      userEmail: 'admin@dental.diamond',
      clinicName: 'Clínica Dental Diamond',
      clinicLocation: 'San Pedro Sula, Honduras · +504 9498-5346',
    });

    assert.equal(worksheet.getCell('A3').value, 'Conteos · Período: 2026-12-01 – 2026-12-18 · Generado: 18/12/2026, 10:00');
    assert.equal(worksheet.getCell('A5').value, 'Paciente');
    assert.equal(fillArgb(worksheet.getCell('A5')), '1E293B');
    assert.equal(worksheet.getCell('B6').numFmt, '#,##0');
    assert.equal(worksheet.getCell('C6').numFmt, USD_CURRENCY_FORMAT);
    assert.equal(worksheet.getCell('C7').value, 55.91);
    assert.equal(worksheet.pageSetup.printTitlesRow, '5:5');
    assert.equal(
      worksheet.getCell('A9').value,
      'Generado por Admin (admin@dental.diamond) · Clínica Dental Diamond · 18/12/2026, 10:00',
    );
  });

  test('applies mixed row-format overrides to Resumen values', async () => {
    const sheet: ReportExportSheet = {
      name: 'Resumen',
      columns: [
        { header: 'Indicador', key: 'indicador' },
        { header: 'Valor', key: 'valor' },
      ],
      rows: [
        { indicador: 'Ingresos (L.)', valor: 1135593.25 },
        { indicador: 'Pacientes', valor: 87 },
      ],
      rowFormats: [{ valor: 'currency' }, { valor: 'integer' }],
    };
    const worksheet = await loadWorkbook(sheet, {
      rangeLabel: '01/12/2026 – 18/12/2026',
      generatedAt: '18/12/2026, 10:00',
      userName: 'Admin',
      userEmail: 'admin@dental.diamond',
    });

    assert.equal(worksheet.getCell('B6').numFmt, CURRENCY_FORMAT);
    assert.equal(worksheet.getCell('B6').alignment?.horizontal, 'right');
    assert.equal(worksheet.getCell('B7').numFmt, '#,##0');
    assert.equal(worksheet.getCell('B7').alignment?.horizontal, 'right');
  });

  test('embeds chart PNGs above the table and the optional logo', async () => {
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const sheet: ReportExportSheet = {
      name: 'Graficos',
      columns: [{ header: 'Paciente', key: 'paciente' }],
      rows: [{ paciente: 'Ana' }],
      charts: [{ title: 'Serie Diaria', base64Png: png, width: 720, height: 260 }],
    };
    const blob = await buildReportExcelBlob([sheet], {
      rangeLabel: '01/12/2026 – 18/12/2026',
      generatedAt: '18/12/2026, 10:00',
      userName: 'Admin',
      userEmail: 'admin@dental.diamond',
      logoBase64: png,
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const worksheet = workbook.getWorksheet('Graficos')!;

    assert.equal(worksheet.getImages().length, 2, 'logo plus chart image');
    assert.equal(worksheet.getCell('A19').value, 'Paciente');
    assert.equal(worksheet.pageSetup.printTitlesRow, '19:19');
  });
});