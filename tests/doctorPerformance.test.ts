import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateDoctorPerformance,
  buildDoctorShares,
  countTodayActivityPerDoctor,
  normalizeDoctorNameForMatch,
} from '../src/lib/reports/doctorPerformance.ts';

const hnl = (amount: number) => amount;

describe('aggregateDoctorPerformance', () => {
  test('aggregates real totals, appointments, procedures, and filters doctors without activity', () => {
    const result = aggregateDoctorPerformance(
      [
        {
          id: 't1',
          paciente_id: 'p1',
          total_final: 250,
          moneda: 'HNL',
          vista_tratamientos_realizados_detalles: [
            { doctor_name: 'Dra. Karen Pacheco', precio_final: 100, cantidad: 1, nombre_tratamiento: 'Limpieza' },
            { doctor_name: 'Dra. Karen Pacheco', precio_final: 50, cantidad: 2, nombre_tratamiento: 'Blanqueamiento' },
          ],
        },
        {
          id: 't2',
          paciente_id: 'p1',
          total_final: 300,
          moneda: 'HNL',
          vista_tratamientos_realizados_detalles: [
            { doctor_name: 'Dra. Karen Pacheco', precio_final: 300, cantidad: 2, nombre_tratamiento: 'Limpieza' },
          ],
        },
        {
          id: 't3',
          paciente_id: 'p2',
          total_final: 200,
          moneda: 'HNL',
          vista_tratamientos_realizados_detalles: [
            { doctor_name: 'Dra. Karen Pacheco', precio_final: 200, cantidad: 1, nombre_tratamiento: 'Endodoncia' },
          ],
        },
      ],
      [
        { tratamiento_completado_id: 't1', amountHNL: 100 },
        { tratamiento_completado_id: 't2', amountHNL: 300 },
        { tratamiento_completado_id: null, amountHNL: 999 },
      ],
      [
        { date: '2026-12-01', status: 'completed', dentist: 'Dra. Karen Pacheco' },
        { date: '2026-12-02', status: 'attended', dentist: 'Dra. Karen Pacheco' },
        { date: '2026-12-03', status: 'cancelled', dentist: 'Dra. Karen Pacheco' },
        { date: '2026-12-04', status: 'confirmed', dentist: 'Dra. Karen Pacheco' },
        { date: '2026-12-05', status: 'cancelled', dentist: 'Dr. Sin Datos' },
        { date: '2026-12-06', status: 'scheduled', dentist: '' },
      ],
      [
        { name: 'Dra. Karen Pacheco', specialty: 'Odontología' },
        { name: 'Dr. Sin Datos', specialty: 'General' },
        { name: 'Dra. Cero Actividad', specialty: 'General' },
      ],
      hnl
    );

    assert.equal(result.length, 2);
    assert.deepEqual(result[0], {
      name: 'Dra. Karen Pacheco',
      specialty: 'Odontología',
      pacientes: 2,
      tratamientos: 3,
      facturado: 750,
      cobrado: 400,
      pendiente: 350,
      citasAsignadas: 4,
      citasCompletadas: 2,
      citasCanceladas: 1,
      tasaCumplimiento: 50,
      ticketPromedio: 375,
      topProcedimiento: 'Limpieza',
      participacionPct: 100,
    });
    assert.equal(result[1].name, 'Dr. Sin Datos');
    assert.equal(result[1].citasAsignadas, 1);
    assert.equal(result[1].citasCanceladas, 1);
    assert.equal(result[1].tasaCumplimiento, 0);
    assert.equal(result[1].topProcedimiento, '—');
  });

  test('allocates shared treatment totals and payments by doctor line share and keeps unassigned details as a fallback', () => {
    const result = aggregateDoctorPerformance(
      [
        {
          id: 'shared',
          paciente_id: 'p3',
          total_final: 1000,
          moneda: 'HNL',
          vista_tratamientos_realizados_detalles: [
            { doctor_name: 'Dra. Karen Pacheco', precio_final: 500, cantidad: 1, nombre_tratamiento: 'Linea A' },
            { doctor_name: 'Dra. Sully Calix', precio_final: 500, cantidad: 1, nombre_tratamiento: 'Linea B' },
          ],
        },
        {
          id: 'no-details',
          paciente_id: 'p4',
          total_final: 100,
          moneda: 'HNL',
          vista_tratamientos_realizados_detalles: [],
        },
      ],
      [{ tratamiento_completado_id: 'shared', amountHNL: 500 }],
      [],
      [
        { name: 'Dra. Karen Pacheco', specialty: 'Odontología' },
        { name: 'Dra. Sully Calix', specialty: 'Odontología' },
      ],
      hnl
    );

    const karen = result.find((doctor) => doctor.name === 'Dra. Karen Pacheco');
    const sully = result.find((doctor) => doctor.name === 'Dra. Sully Calix');
    const unassigned = result.find((doctor) => doctor.name === 'Sin Doctor Asignado');

    assert.equal(karen?.pacientes, 1);
    assert.equal(karen?.tratamientos, 1);
    assert.equal(karen?.facturado, 500);
    assert.equal(karen?.cobrado, 250);
    assert.equal(karen?.pendiente, 250);
    assert.equal(karen?.participacionPct, 45.5);
    assert.equal(sully?.pacientes, 1);
    assert.equal(sully?.tratamientos, 1);
    assert.equal(sully?.facturado, 500);
    assert.equal(sully?.cobrado, 250);
    assert.equal(sully?.pendiente, 250);
    assert.equal(sully?.participacionPct, 45.5);
    assert.equal(unassigned?.pacientes, 1);
    assert.equal(unassigned?.tratamientos, 1);
    assert.equal(unassigned?.facturado, 100);
    assert.equal(unassigned?.topProcedimiento, '—');
    assert.equal(unassigned?.participacionPct, 9.1);
  });

  test('uses payment-linked out-of-period treatments for cobrado without counting them as period treatments', () => {
    const result = aggregateDoctorPerformance(
      [
        {
          id: 'period',
          paciente_id: 'p5',
          total_final: 100,
          moneda: 'HNL',
          vista_tratamientos_realizados_detalles: [
            { doctor_name: 'Dra. Karen Pacheco', precio_final: 100, cantidad: 1, nombre_tratamiento: 'Limpieza' },
          ],
        },
      ],
      [{ tratamiento_completado_id: 'prior', amountHNL: 60 }],
      [],
      [{ name: 'Dra. Karen Pacheco', specialty: 'Odontología' }],
      hnl,
      {
        paymentTreatments: [
          {
            id: 'prior',
            paciente_id: 'p0',
            total_final: 500,
            moneda: 'HNL',
            vista_tratamientos_realizados_detalles: [
              { doctor_name: 'Dra. Karen Pacheco', precio_final: 500, cantidad: 1, nombre_tratamiento: 'Endodoncia' },
            ],
          },
        ],
      }
    );

    assert.equal(result.length, 1);
    assert.equal(result[0].tratamientos, 1);
    assert.equal(result[0].facturado, 100);
    assert.equal(result[0].cobrado, 60);
    assert.equal(result[0].pendiente, 40);
    assert.equal(result[0].topProcedimiento, 'Limpieza');
  });
});

describe('buildDoctorShares fallback', () => {
  test('routes items with no performing doctor to the parent doctor fallback', () => {
    const shares = buildDoctorShares(
      {
        id: 't1',
        total_final: 3000,
        moneda: 'HNL',
        vista_tratamientos_realizados_detalles: [
          { doctor_name: '', precio_final: 1500, cantidad: 1, nombre_tratamiento: 'A' },
          { doctor_name: 'Dra. Sully Calix', precio_final: 1500, cantidad: 1, nombre_tratamiento: 'B' },
        ],
      },
      hnl,
      'Dra. Amelia Yanes'
    );

    assert.equal(shares.get('Dra. Amelia Yanes'), 0.5);
    assert.equal(shares.get('Dra. Sully Calix'), 0.5);
    assert.equal(shares.has('Sin Doctor Asignado'), false);
  });

  test('gives the whole treatment to the parent doctor when there are no items', () => {
    const shares = buildDoctorShares(
      { id: 't2', total_final: 1000, moneda: 'HNL', vista_tratamientos_realizados_detalles: [] },
      hnl,
      'Dra. Amelia Yanes'
    );

    assert.equal(shares.get('Dra. Amelia Yanes'), 1);
  });

  test('falls back to Sin Doctor Asignado when no parent doctor is provided', () => {
    const shares = buildDoctorShares(
      { id: 't3', total_final: 500, moneda: 'HNL', vista_tratamientos_realizados_detalles: [] },
      hnl,
      null
    );

    assert.equal(shares.get('Sin Doctor Asignado'), 1);
  });
});

describe('normalizeDoctorNameForMatch', () => {
  test('is case-insensitive, trims, collapses whitespace, and ignores Dr./Dra. prefixes', () => {
    assert.equal(normalizeDoctorNameForMatch('  Dra.  Sully   Calix '), 'sully calix');
    assert.equal(normalizeDoctorNameForMatch('DRA. SULLY CALIX'), 'sully calix');
    assert.equal(normalizeDoctorNameForMatch('Dr. Gustavo Urtecho'), 'gustavo urtecho');
    assert.equal(normalizeDoctorNameForMatch('Sully Calix'), 'sully calix');
    assert.equal(normalizeDoctorNameForMatch('Dra.Sully Calix'), 'sully calix');
  });

  test('matches the same doctor across prefix and casing variants', () => {
    const a = normalizeDoctorNameForMatch('Dra. Amelia Yanes');
    const b = normalizeDoctorNameForMatch('amelia yanes');
    assert.equal(a, b);
    assert.notEqual(a, normalizeDoctorNameForMatch('Dra. Sully Calix'));
  });

  test('returns empty string for blank input', () => {
    assert.equal(normalizeDoctorNameForMatch(''), '');
    assert.equal(normalizeDoctorNameForMatch('   '), '');
    assert.equal(normalizeDoctorNameForMatch(null), '');
    assert.equal(normalizeDoctorNameForMatch(undefined), '');
  });
});

describe('countTodayActivityPerDoctor', () => {
  const sully = 'Dra. Sully Calix';

  test('counts distinct treatments, not procedure item rows', () => {
    // 18/12 real shape: 5 items across 4 treatments (Nora has 2 items in one).
    const counts = countTodayActivityPerDoctor(
      [
        { tratamiento_completado_id: 't-nora', doctor_name: sully, paciente_id: 'p1' },
        { tratamiento_completado_id: 't-nora', doctor_name: sully, paciente_id: 'p1' },
        { tratamiento_completado_id: 't-emerson', doctor_name: sully, paciente_id: 'p2' },
        { tratamiento_completado_id: 't-nolver', doctor_name: sully, paciente_id: 'p3' },
        { tratamiento_completado_id: 't-francisco', doctor_name: sully, paciente_id: 'p4' },
      ],
      []
    );
    assert.equal(counts.get(normalizeDoctorNameForMatch(sully)), 4);
  });

  test('counts a distinct treatment once per doctor when shared across doctors', () => {
    const counts = countTodayActivityPerDoctor(
      [
        { tratamiento_completado_id: 't1', doctor_name: 'Dra. A', paciente_id: 'p1' },
        { tratamiento_completado_id: 't1', doctor_name: 'Dra. B', paciente_id: 'p1' },
      ],
      []
    );
    assert.equal(counts.get('a'), 1);
    assert.equal(counts.get('b'), 1);
  });

  test('adds non-cancelled calendar events for the doctor', () => {
    const counts = countTodayActivityPerDoctor([], [
      { dentist: sully, patient_id: 'p9', status: 'scheduled' },
      { dentist: sully, patient_id: 'p10', status: 'completed' },
      { dentist: sully, patient_id: null, status: 'scheduled' },
    ]);
    assert.equal(counts.get(normalizeDoctorNameForMatch(sully)), 3);
  });

  test('dedupes an event against a treatment of the same patient-slot for that doctor', () => {
    const counts = countTodayActivityPerDoctor(
      [{ tratamiento_completado_id: 't1', doctor_name: sully, paciente_id: 'p1' }],
      [
        { dentist: sully, patient_id: 'p1', status: 'completed' }, // same visit -> deduped
        { dentist: sully, patient_id: 'p2', status: 'scheduled' }, // different patient -> counted
      ]
    );
    assert.equal(counts.get(normalizeDoctorNameForMatch(sully)), 2);
  });

  test('does not dedupe an event when the treatment belongs to another doctor', () => {
    const counts = countTodayActivityPerDoctor(
      [{ tratamiento_completado_id: 't1', doctor_name: 'Dra. Other', paciente_id: 'p1' }],
      [{ dentist: sully, patient_id: 'p1', status: 'completed' }]
    );
    assert.equal(counts.get(normalizeDoctorNameForMatch(sully)), 1);
    assert.equal(counts.get('other'), 1);
  });

  test('skips events with no dentist and cancelled/canceled events', () => {
    const counts = countTodayActivityPerDoctor([], [
      { dentist: '', patient_id: 'p1', status: 'scheduled' },
      { dentist: null, patient_id: 'p2', status: 'scheduled' },
      { dentist: sully, patient_id: 'p3', status: 'cancelled' },
      { dentist: sully, patient_id: 'p4', status: 'canceled' },
      { dentist: sully, patient_id: 'p5', status: 'scheduled' },
    ]);
    assert.equal(counts.get(normalizeDoctorNameForMatch(sully)), 1);
  });

  test('matches doctors across Dr./Dra. and casing variants between items and events', () => {
    const counts = countTodayActivityPerDoctor(
      [{ tratamiento_completado_id: 't1', doctor_name: 'DRA.  MELISSA  ESCALANTE', paciente_id: 'p1' }],
      [{ dentist: 'dra. melissa escalante', patient_id: 'p2', status: 'scheduled' }]
    );
    assert.equal(counts.get('melissa escalante'), 2);
  });

  test('ignores items with no performing doctor and events with no patient link still count', () => {
    const counts = countTodayActivityPerDoctor(
      [{ tratamiento_completado_id: 't1', doctor_name: '  ', paciente_id: 'p1' }],
      [{ dentist: sully, patient_id: '', status: 'scheduled' }]
    );
    assert.equal(counts.has(''), false);
    assert.equal(counts.get(normalizeDoctorNameForMatch(sully)), 1);
  });
});
