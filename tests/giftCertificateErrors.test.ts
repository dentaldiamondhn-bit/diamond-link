import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GiftCertificateError, toGiftCertificateHttpError } from '../src/lib/giftCertificates/errors.ts';

test('maps known admin errors without leaking internals', () => {
  assert.deepEqual(toGiftCertificateHttpError(new GiftCertificateError('invalid_state')), {
    status: 409,
    message: 'El estado de la tarjeta no permite esta acción',
  });
  assert.deepEqual(toGiftCertificateHttpError(new GiftCertificateError('treatment_not_found')), {
    status: 404,
    message: 'Tratamiento no encontrado',
  });
  assert.deepEqual(toGiftCertificateHttpError(new Error('password=secret stack')), {
    status: 500,
    message: 'No se pudo procesar la solicitud',
  });
});

test('public lookup always masks invalid and missing tokens as 404', () => {
  assert.deepEqual(toGiftCertificateHttpError(new GiftCertificateError('invalid_token'), true), {
    status: 404,
    message: 'Tarjeta de regalo no encontrada',
  });
  assert.deepEqual(toGiftCertificateHttpError(new GiftCertificateError('not_found'), true), {
    status: 404,
    message: 'Tarjeta de regalo no encontrada',
  });
  assert.deepEqual(toGiftCertificateHttpError(new Error('database details'), true), {
    status: 500,
    message: 'No se pudo procesar la solicitud',
  });
});
