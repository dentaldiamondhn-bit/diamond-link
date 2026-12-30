import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clinicLocationsService,
  ClinicLocationError,
} from '../src/services/clinicLocationsService.ts';
import { resolveAdminGate } from '../src/lib/apiSecurity.ts';

function capturedFetch(response: Response) {
  let last: { url: string; init: RequestInit } | null = null;
  const fetcher = async (url: string, init: RequestInit) => {
    last = { url, init };
    return response;
  };
  return { fetcher, last: () => last! };
}

describe('clinicLocationsService', () => {
  test('list() GETs /api/clinic-locations and returns parsed locations', async () => {
    const locations = [
      {
        id: 'a',
        name: 'Sede Principal',
        address: 'Calle 1',
        phone_country: '+504',
        phone_number: '2222-2222',
        logo_url: null,
        logo_dark_url: null,
        cubicles: [{ id: 1, name: 'Cubículo 1', color: '#06b6d4', is_active: true }],
        business_hours: null,
        rtn: null,
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];
    const { fetcher, last } = capturedFetch(
      new Response(JSON.stringify({ locations }), { status: 200 })
    );
    const data = await clinicLocationsService.list(fetcher as any);
    assert.deepEqual(data, locations);
    assert.equal(last().url, '/api/clinic-locations');
  });

  test('create() POSTs with phone_country and phone_number kept separate', async () => {
    const created = { id: 'b', name: 'Sede Norte' };
    const { fetcher, last } = capturedFetch(
      new Response(JSON.stringify({ location: created }), { status: 201 })
    );
    await clinicLocationsService.create(
      {
        name: 'Sede Norte',
        phone_country: '+504',
        phone_number: '2222-3333',
        cubicles: [{ id: 1, name: 'C1', color: '#06b6d4', is_active: true }],
      } as any,
      fetcher as any
    );
    assert.equal(last().init.method, 'POST');
    const body = JSON.parse(String(last().init.body));
    assert.equal(body.phone_country, '+504');
    assert.equal(body.phone_number, '2222-3333');
    assert.equal(body.name, 'Sede Norte');
    assert.equal(Array.isArray(body.cubicles), true);
  });

  test('update() PATCHes the given id', async () => {
    const { fetcher, last } = capturedFetch(
      new Response(JSON.stringify({ location: { id: 'c' } }), { status: 200 })
    );
    await clinicLocationsService.update('c', { is_active: false }, fetcher as any);
    assert.equal(last().init.method, 'PATCH');
    assert.equal(last().url, '/api/clinic-locations/c');
    const body = JSON.parse(String(last().init.body));
    assert.equal(body.is_active, false);
  });

  test('remove() DELETEs the given id', async () => {
    const { fetcher, last } = capturedFetch(new Response(null, { status: 204 }));
    await clinicLocationsService.remove('d', fetcher as any);
    assert.equal(last().init.method, 'DELETE');
    assert.equal(last().url, '/api/clinic-locations/d');
  });

  test('throws ClinicLocationError on non-ok responses', async () => {
    const { fetcher } = capturedFetch(
      new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 })
    );
    await assert.rejects(
      () => clinicLocationsService.list(fetcher as any),
      (error: any) =>
        error instanceof ClinicLocationError &&
        error.status === 403 &&
        error.message === 'Forbidden'
    );
  });
});

describe('resolveAdminGate (role gating)', () => {
  test('allows exact admin role', () => {
    assert.equal(resolveAdminGate({ userId: 'u1', role: 'admin' }), 'allow');
  });

  test('forbids non-admin roles', () => {
    assert.equal(resolveAdminGate({ userId: 'u1', role: 'doctor' }), 'forbidden');
    assert.equal(resolveAdminGate({ userId: 'u1', role: 'staff' }), 'forbidden');
  });

  test('unauthorized when no userId', () => {
    assert.equal(resolveAdminGate({ userId: null, role: 'admin' }), 'unauthorized');
  });
});
