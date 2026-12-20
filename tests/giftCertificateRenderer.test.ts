import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveGiftCertificateQrCardSize,
  wrapTextSimple,
} from '../src/lib/giftCertificates/canvasRenderer.ts';

interface FakeContext {
  font: string;
  measureText(text: string): { width: number };
}

function createFakeContext(charWidthRatio = 0.55): FakeContext {
  let fontSize = 16;
  return {
    set font(value: string) {
      const match = /(\d+(?:\.\d+)?)px/.exec(value);
      if (match) fontSize = Number(match[1]);
    },
    get font() {
      return `${fontSize}px fake`;
    },
    measureText(text: string) {
      return { width: text.length * fontSize * charWidthRatio };
    },
  };
}

const wrap = (
  ctx: FakeContext,
  text: string,
  maxWidth: number,
  maxLines: number,
  startSize: number,
  minSize: number,
) =>
  wrapTextSimple(
    ctx as unknown as CanvasRenderingContext2D,
    text,
    maxWidth,
    maxLines,
    startSize,
    minSize,
    'Arial, sans-serif',
  );

describe('gift certificate artwork layout', () => {
  test('keeps the full text when it fits within the line budget', () => {
    const ctx = createFakeContext();
    const result = wrap(ctx, 'María López', 600, 2, 64, 34);
    assert.equal(result.truncated, false);
    assert.equal(result.lines.join(' '), 'María López');
  });

  test('ellipsizes instead of silently dropping words when text cannot fit', () => {
    const ctx = createFakeContext();
    const text = Array.from({ length: 60 }, (_, index) => `palabra${index}`).join(' ');
    const result = wrap(ctx, text, 200, 2, 20, 16);

    assert.equal(result.truncated, true);
    assert.equal(result.lines.length, 2);
    const lastLine = result.lines[result.lines.length - 1];
    assert.ok(lastLine.endsWith('…'), 'final line must signal truncation');

    const visible = result.lines.join(' ').replace(/…$/, '');
    assert.ok(
      text.startsWith(visible.trim()),
      'visible text must be an exact prefix of the source text',
    );
  });

  test('compresses the QR card so the legal-copy band always fits', () => {
    // Reviewer scenario: worst-case content ends at y=1202, legal copy needs
    // 160px, footer line sits at y=1768.
    const size = resolveGiftCertificateQrCardSize({
      contentBottomY: 1202,
      legalHeight: 160,
      footerTop: 1768,
    });
    assert.ok(size < 380, 'QR card must shrink from its maximum');
    assert.ok(1202 + size + 30 + 160 <= 1768 - 20, 'legal band must fit above the footer');
  });

  test('keeps the maximum QR card size when there is room', () => {
    const size = resolveGiftCertificateQrCardSize({
      contentBottomY: 500,
      legalHeight: 160,
      footerTop: 1768,
    });
    assert.equal(size, 380);
  });

  test('returns the minimum QR size when even compression cannot fit', () => {
    const size = resolveGiftCertificateQrCardSize({
      contentBottomY: 1700,
      legalHeight: 200,
      footerTop: 1768,
    });
    assert.equal(size, 280);
  });
});
