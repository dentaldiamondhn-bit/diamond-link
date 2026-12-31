import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveDocumentClinicLocation,
  oldestClinicLocation,
  type DocumentClinicLocation,
} from '../src/lib/documentClinic.ts';

const diamond: DocumentClinicLocation = {
  id: 'diamond-id',
  name: 'Clinica Dental Diamond',
  address: 'Bo. Guamilito',
  phone_country: '+504',
  phone_number: '9498-5346',
  logo_url: '/diamond-light.svg',
  logo_dark_url: '/diamond-dark.svg',
  rtn: '0501-1991-078008',
  is_active: true,
  created_at: '2026-12-30T19:57:30Z',
};

const hp: DocumentClinicLocation = {
  id: 'hp-id',
  name: 'HP Dental',
  address: 'Col Tepeyac',
  phone_country: '+504',
  phone_number: '3233-0848',
  logo_url: '/hp-light.png',
  logo_dark_url: '/hp-dark.png',
  rtn: null,
  is_active: true,
  created_at: '2026-12-31T02:35:32Z',
};

describe('document clinic resolution', () => {
  test('stamped documents resolve to their own location regardless of active location', () => {
    const stamped = resolveDocumentClinicLocation('hp-id', [diamond, hp], diamond);
    assert.equal(stamped.id, 'hp-id');
    assert.equal(stamped.logo_url, '/hp-light.png');

    const legacy = resolveDocumentClinicLocation('diamond-id', [hp, diamond], hp);
    assert.equal(legacy.id, 'diamond-id');
  });

  test('documents without a stamp fall back to the oldest location (legacy era)', () => {
    const unstamped = resolveDocumentClinicLocation(null, [hp, diamond], hp);
    assert.equal(unstamped.id, 'diamond-id');

    const unknownId = resolveDocumentClinicLocation('deleted-location', [diamond, hp], hp);
    assert.equal(unknownId.id, 'diamond-id');
  });

  test('with no locations available the active fallback is used', () => {
    const fallbackOnly = resolveDocumentClinicLocation(null, [], hp);
    assert.equal(fallbackOnly.id, 'hp-id');
  });

  test('name matching accepts a location name passed as id', () => {
    const byName = resolveDocumentClinicLocation('HP Dental', [diamond, hp], diamond);
    assert.equal(byName.id, 'hp-id');
  });

  test('oldestClinicLocation picks the earliest created location', () => {
    assert.equal(oldestClinicLocation([hp, diamond])?.id, 'diamond-id');
    assert.equal(oldestClinicLocation([]), null);
  });
});
