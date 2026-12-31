import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  attachConsentClinicSnapshot,
  resolveConsentClinicLocation,
  type ConsentClinicLocation,
} from '../src/lib/consentClinic.ts';

const diamond: ConsentClinicLocation = {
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

const hp: ConsentClinicLocation = {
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

describe('consent clinic resolution', () => {
  test('legacy consent keeps its original clinic even when another clinic is active', () => {
    const content = 'CONSENTIMIENTO INFORMADO GENERAL\nCLÍNICA DENTAL DIAMOND\n\nYo...';
    const resolved = resolveConsentClinicLocation(content, [diamond, hp], hp);
    assert.equal(resolved.id, 'diamond-id');
    assert.equal(resolved.logo_url, '/diamond-light.svg');
  });

  test('legacy pediatric consent without clinic name falls back to oldest clinic', () => {
    const content = 'CONSENTIMIENTO INFORMADO PEDIATRICO\n\nYo, {{REPRESENTANTE_LEGAL}}...';
    const resolved = resolveConsentClinicLocation(content, [diamond, hp], hp);
    assert.equal(resolved.id, 'diamond-id');
    assert.equal(resolved.logo_url, '/diamond-light.svg');
  });

  test('legacy pediatric template placeholder resolves from historical clinic', () => {
    const content = 'CONSENTIMIENTO INFORMADO\n\n{{CURRENT_DATE}}\n... en {{CLINIC_NAME}}...';
    const resolved = resolveConsentClinicLocation(content, [diamond, hp], hp);
    assert.equal(resolved.id, 'diamond-id');
    assert.equal(resolved.name, 'Clinica Dental Diamond');
  });

  test('new consent snapshot stays immutable after active clinic changes', () => {
    const content = attachConsentClinicSnapshot(
      'CONSENTIMIENTO INFORMADO GENERAL\n{{CLINIC_NAME}}\n\nYo...',
      hp
    );
    const resolvedFromDiamond = resolveConsentClinicLocation(content, [diamond, hp], diamond);
    assert.equal(resolvedFromDiamond.id, 'hp-id');
    assert.equal(resolvedFromDiamond.logo_url, '/hp-light.png');

    const resolvedWithoutLocations = resolveConsentClinicLocation(content, [], diamond);
    assert.equal(resolvedWithoutLocations.id, 'hp-id');
    assert.equal(resolvedWithoutLocations.logo_url, '/hp-light.png');
  });

  test('attaching a snapshot replaces any previous snapshot without changing visible content', () => {
    const original = 'CONSENTIMIENTO INFORMADO GENERAL\nHP Dental\n\nYo...';
    const withSnapshot = attachConsentClinicSnapshot(original, hp);
    assert.ok(withSnapshot.startsWith(original));
    const again = attachConsentClinicSnapshot(withSnapshot, hp);
    assert.equal(
      again.match(/<!--DL_CONSENT_CLINIC:/g)?.length,
      1
    );
  });
});
