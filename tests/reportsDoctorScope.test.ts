import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOptionalLocationFilter,
  dedupeById,
  fetchDoctorAssociatedTreatmentIds,
  fetchTreatmentsByIds,
} from '../src/lib/reports/doctorScope.ts';

type Row = Record<string, unknown>;
type QueryError = { code: string; message: string };

class FakeQuery implements PromiseLike<{ data: Row[] | null; error: QueryError | null }> {
  private readonly table: string;
  private readonly rowsByTable: Record<string, Row[]>;
  private readonly errorsByTable: Record<string, QueryError | undefined>;
  private selectFields = '';
  private filters: Array<[string, unknown]> = [];
  private inFilters: Array<[string, string[]]> = [];
  private inTooLarge = false;
  private rangeArgs: [number, number] | null = null;

  constructor(
    table: string,
    rowsByTable: Record<string, Row[]>,
    errorsByTable: Record<string, QueryError | undefined>,
  ) {
    this.table = table;
    this.rowsByTable = rowsByTable;
    this.errorsByTable = errorsByTable;
  }

  select(fields: string) {
    this.selectFields = fields;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push([column, value]);
    return this;
  }

  in(column: string, values: string[]) {
    if (values.length > 50) this.inTooLarge = true;
    this.inFilters.push([column, values]);
    return this;
  }

  order() {
    return this;
  }

  range(from: number, to: number) {
    this.rangeArgs = [from, to];
    return this;
  }

  then<TResult1 = { data: Row[] | null; error: QueryError | null }, TResult2 = never>(
    onfulfilled?: ((value: { data: Row[] | null; error: QueryError | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    const error = this.errorsByTable[this.table] ?? (this.inTooLarge
      ? { code: 'PGRST000', message: 'Bad Request' }
      : undefined);
    if (error) {
      return Promise.resolve({ data: null, error }).then(onfulfilled, onrejected);
    }

    const usesEmbeddedPatients = this.filters.some(([column]) => column.startsWith('patients.'));
    if (this.table === 'tratamientos_completados' && usesEmbeddedPatients && !this.selectFields.includes('patients!inner')) {
      return Promise.resolve({
        data: null,
        error: {
          code: 'PGRST108',
          message: "'patients' is not an embedded resource in this request",
        },
      }).then(onfulfilled, onrejected);
    }

    const matchingRows = (this.rowsByTable[this.table] || []).filter((row) =>
      this.filters.every(([column, value]) => !(column in row) || row[column] === value)
      && this.inFilters.every(([column, values]) => !(column in row) || values.includes(String(row[column]))),
    );
    const [from, to] = this.rangeArgs ?? [0, 999];
    return Promise.resolve({ data: matchingRows.slice(from, to + 1), error: null }).then(onfulfilled, onrejected);
  }
}

function createClient(rowsByTable: Record<string, Row[]>, errorsByTable: Record<string, QueryError | undefined> = {}) {
  return {
    from: (table: string) => new FakeQuery(table, rowsByTable, errorsByTable),
  };
}

describe('doctor scope queries', () => {
  test('includes primary-doctor treatments beyond the first PostgREST page and paginates treatment items', async () => {
    const primaryTreatments = Array.from({ length: 1001 }, (_, i) => ({
      id: `primary-${String(i + 1).padStart(4, '0')}`,
    }));
    const itemTreatments = Array.from({ length: 1005 }, (_, i) => ({
      id: `item-${i + 1}`,
      tratamiento_completado_id: i < 5 ? `primary-${String(i + 1).padStart(4, '0')}` : `item-treatment-${i + 1}`,
    }));
    const client = createClient({
      tratamientos_completados: primaryTreatments,
      vista_tratamientos_realizados_detalles: itemTreatments,
    });

    const ids = await fetchDoctorAssociatedTreatmentIds(
      client as unknown as Parameters<typeof fetchDoctorAssociatedTreatmentIds>[0],
      'Dra. Sully Calix',
    );

    assert.equal(ids.length, 2001);
    assert.ok(ids.includes('primary-1001'));
    assert.ok(ids.includes('item-treatment-1005'));
  });

  test('surfaces the embedded-relation error instead of returning partial data', async () => {
    const client = createClient(
      {
        tratamientos_completados: [],
        vista_tratamientos_realizados_detalles: [],
      },
      {
        tratamientos_completados: { code: 'PGRST108', message: 'embedded resource missing' },
      },
    );

    await assert.rejects(
      fetchDoctorAssociatedTreatmentIds(
        client as unknown as Parameters<typeof fetchDoctorAssociatedTreatmentIds>[0],
        'Dra. Sully Calix',
      ),
      (error: { code?: string; message?: string }) =>
        error.code === 'PGRST108' && error.message === 'embedded resource missing',
    );
  });

  test('applies location filtering only when a location is selected', () => {
    const calls: Array<[string, unknown]> = [];
    const query = {
      eq(column: string, value: unknown) {
        calls.push([column, value]);
        return this;
      },
    };

    applyOptionalLocationFilter(query, null);
    applyOptionalLocationFilter(query, undefined);
    assert.deepEqual(calls, []);

    applyOptionalLocationFilter(query, 'location-1');
    assert.deepEqual(calls, [['location_id', 'location-1']]);
  });


  test('deduplicates payments merged from treatment and fee-split paths', () => {
    const rows = [
      { id: 'payment-1', amount: 100 },
      { id: 'payment-1', amount: 100 },
      { id: 'payment-2', amount: 250 },
      { id: null, amount: 75 },
    ];

    assert.deepEqual(dedupeById(rows), [
      { id: 'payment-1', amount: 100 },
      { id: 'payment-2', amount: 250 },
      { id: null, amount: 75 },
    ]);
  });

  test('fetches doctor treatments in bounded ID batches', async () => {
    const treatmentIds = Array.from({ length: 120 }, (_, i) => `treatment-${i + 1}`);
    const client = createClient({
      tratamientos_completados: treatmentIds.map((id, i) => ({
        id,
        total_final: 100 + i,
        monto_pagado: 50 + i,
        paciente_id: `patient-${i + 1}`,
      })),
    });

    const rows = await fetchTreatmentsByIds(
      client as unknown as Parameters<typeof fetchTreatmentsByIds>[0],
      treatmentIds,
      null,
    );

    assert.equal(rows.length, 120);
    assert.equal(rows[0].total_final, 100);
    assert.equal(rows[119].paciente_id, 'patient-120');
  });
});
