import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('src/lib/giftCertificates/serverRepository.ts', 'utf8');

function extractFunctionBody(name: string): string {
  const start = source.indexOf(`export async function ${name}`);
  assert.notEqual(start, -1, `${name} not found in serverRepository.ts`);
  const braceStart = source.indexOf('{', start);
  assert.notEqual(braceStart, -1, `${name} has no body`);
  let depth = 0;
  for (let i = braceStart; i < source.length; i++) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(braceStart, i + 1);
    }
  }
  throw new Error(`unbalanced braces while extracting ${name}`);
}

test('public token lookup never triggers the expiry write sweep', () => {
  const body = extractFunctionBody('getPublicGiftCertificateByToken');
  assert.ok(
    !body.includes('expireCertificates'),
    'unauthenticated public lookups must not run the expiry UPDATE sweep',
  );
});

test('admin list keeps the expiry sweep', () => {
  const body = extractFunctionBody('listGiftCertificates');
  assert.ok(
    body.includes('expireCertificates'),
    'the admin list should still refresh stored expiry status before selecting',
  );
});
