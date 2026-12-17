import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateDoctorPerformance } from '../src/lib/reports/doctorPerformance.ts';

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
