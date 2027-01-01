import { GIFT_CERTIFICATE_HEIGHT, GIFT_CERTIFICATE_WIDTH } from './constants.ts';
import type { GiftCertificateRenderModel } from './types.ts';

const SAFE_INSET = 56;
const CONTENT_WIDTH = GIFT_CERTIFICATE_WIDTH - SAFE_INSET * 2;

const GOLD = '#D4AF37';
const GOLD_LIGHT = '#E9C766';
const TEAL_GLOW = 'rgba(45, 212, 191, 0.10)';
const TEXT_PRIMARY = 'rgba(255, 255, 255, 0.92)';
const TEXT_MUTED = 'rgba(255, 255, 255, 0.68)';

const DISPLAY_FONT = 'Georgia, serif';
const UI_FONT = 'Arial, sans-serif';

function isCrossOrigin(src: string): boolean {
  if (src.startsWith('data:')) return false;
  if (src.startsWith('/')) return false;
  try {
    const url = new URL(src);
    return url.origin !== window.location.origin;
  } catch {
    return true;
  }
}

export async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    if (isCrossOrigin(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image failed to load'));
    img.src = src;
  });

  // SVGs (e.g. /Logo.svg) can report a successful load while still rasterizing
  // lazily, and SVGs without intrinsic size report naturalWidth 0 and would
  // draw invisibly. Await decode() when available and require real dimensions
  // so callers only drawImage() fully rasterized artwork.
  if (typeof image.decode === 'function') {
    try {
      await image.decode();
    } catch {
      // decode() rejection is non-fatal when the image already reports size.
    }
  }
  if (!(image.naturalWidth > 0) || !(image.naturalHeight > 0)) {
    throw new Error('Image has no intrinsic dimensions');
  }
  return image;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function setLetterSpacing(ctx: CanvasRenderingContext2D, value: string): void {
  try {
    (ctx as unknown as { letterSpacing?: string }).letterSpacing = value;
  } catch {
    // letterSpacing is unsupported; fall back to normal spacing.
  }
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  centerX: number,
  topY: number,
  maxWidth: number,
  maxHeight: number,
): number {
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  ctx.drawImage(image, centerX - width / 2, topY, width, height);
  return height;
}

function measureText(ctx: CanvasRenderingContext2D, text: string): number {
  return ctx.measureText(text).width;
}

function shrinkToFitSingleLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  family: string,
  weight = '400',
): { fontSize: number } {
  let fontSize = startSize;
  while (fontSize > minSize) {
    ctx.font = `${weight} ${fontSize}px ${family}`;
    if (measureText(ctx, text) <= maxWidth) break;
    fontSize -= 1;
  }
  ctx.font = `${weight} ${fontSize}px ${family}`;
  return { fontSize };
}

/**
 * Greedy word wrap that shrinks from `startSize` toward `minSize` before
 * truncating. When the text still cannot fit, the final visible line is
 * ellipsized — words are never silently dropped from the artwork. Exported
 * for layout unit tests with a fake 2D context.
 */
export function wrapTextSimple(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  startSize: number,
  minSize: number,
  family: string,
  weight = '400',
  style = 'normal',
): { lines: string[]; fontSize: number; lineHeight: number; truncated: boolean } {
  const fontFor = (size: number) =>
    style !== 'normal' ? `${style} ${weight} ${size}px ${family}` : `${weight} ${size}px ${family}`;

  const buildLines = (fontSize: number): { lines: string[]; dropped: boolean } => {
    ctx.font = fontFor(fontSize);
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = '';
    let dropped = false;

    for (let i = 0; i < words.length; i += 1) {
      const word = words[i];
      const candidate = current ? `${current} ${word}` : word;
      if (measureText(ctx, candidate) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) {
        lines.push(current);
        current = word;
      } else {
        // Single word longer than the line: place it; the ellipsize pass trims it.
        lines.push(word);
        current = '';
      }
      if (lines.length >= maxLines) {
        if (i < words.length - 1 || current) dropped = true;
        break;
      }
    }
    if (!dropped && current) lines.push(current);
    return { lines, dropped };
  };

  let fontSize = startSize;
  let { lines, dropped } = buildLines(fontSize);
  while (dropped && fontSize > minSize) {
    fontSize -= 1;
    ({ lines, dropped } = buildLines(fontSize));
  }

  // Fit-or-ellipsize: never silently drop words from the artwork.
  ctx.font = fontFor(fontSize);
  const ellipsize = (index: number): void => {
    let trimmed = lines[index];
    while (trimmed.length > 0 && measureText(ctx, `${trimmed}…`) > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    lines[index] = `${trimmed}…`;
  };
  for (let i = 0; i < lines.length; i += 1) {
    if (measureText(ctx, lines[i]) > maxWidth) {
      ellipsize(i);
      dropped = true;
    }
  }
  if (dropped && lines.length > 0) {
    const lastIndex = lines.length - 1;
    if (!lines[lastIndex].endsWith('…')) ellipsize(lastIndex);
  }

  return { lines, fontSize, lineHeight: Math.round(fontSize * 1.4), truncated: dropped };
}

/**
 * Shrinks the QR card in fixed steps until the legal-copy band fits between
 * the content and the footer. Returns the minimum size when even that cannot
 * fit; the caller must then shrink the legal font and fail the render rather
 * than emit a certificate missing its legal copy.
 */
export function resolveGiftCertificateQrCardSize(input: {
  contentBottomY: number;
  legalHeight: number;
  footerTop: number;
  gap?: number;
  maxSize?: number;
  minSize?: number;
  step?: number;
}): number {
  const { contentBottomY, legalHeight, footerTop } = input;
  const gap = input.gap ?? 30;
  const maxSize = input.maxSize ?? 380;
  const minSize = input.minSize ?? 280;
  const step = input.step ?? 20;
  const legalBudgetTop = footerTop - 20;

  let size = maxSize;
  while (contentBottomY + size + gap + legalHeight > legalBudgetTop && size > minSize) {
    size -= step;
  }
  return size;
}

function drawCenteredLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  color: string,
  font: string,
): void {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, centerX, y);
}

function drawClinicMonogram(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  topY: number,
  label: string,
): number {
  const size = 64;
  ctx.save();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(centerX, topY);
  ctx.lineTo(centerX + size / 2, topY + size * 0.38);
  ctx.lineTo(centerX, topY + size);
  ctx.lineTo(centerX - size / 2, topY + size * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const text = label.trim().toUpperCase();
  if (!text) return size + 12;

  setLetterSpacing(ctx, '8px');
  const maxWidth = CONTENT_WIDTH - 140;
  const { fontSize } = shrinkToFitSingleLine(ctx, text, maxWidth, 30, 16, DISPLAY_FONT, '600');
  drawCenteredLine(ctx, text, centerX, topY + size + 44, GOLD_LIGHT, `600 ${fontSize}px ${DISPLAY_FONT}`);
  setLetterSpacing(ctx, '0px');
  return size + 56;
}

function drawBackground(ctx: CanvasRenderingContext2D): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, GIFT_CERTIFICATE_HEIGHT);
  gradient.addColorStop(0, '#0B0F17');
  gradient.addColorStop(1, '#111827');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, GIFT_CERTIFICATE_WIDTH, GIFT_CERTIFICATE_HEIGHT);

  const topGlow = ctx.createRadialGradient(
    GIFT_CERTIFICATE_WIDTH / 2, 240, 40,
    GIFT_CERTIFICATE_WIDTH / 2, 240, 620,
  );
  topGlow.addColorStop(0, 'rgba(212, 175, 55, 0.14)');
  topGlow.addColorStop(1, 'rgba(212, 175, 55, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, GIFT_CERTIFICATE_WIDTH, 900);

  const bottomGlow = ctx.createRadialGradient(
    GIFT_CERTIFICATE_WIDTH / 2, GIFT_CERTIFICATE_HEIGHT - 260, 40,
    GIFT_CERTIFICATE_WIDTH / 2, GIFT_CERTIFICATE_HEIGHT - 260, 640,
  );
  bottomGlow.addColorStop(0, TEAL_GLOW);
  bottomGlow.addColorStop(1, 'rgba(45, 212, 191, 0)');
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(0, GIFT_CERTIFICATE_HEIGHT - 900, GIFT_CERTIFICATE_WIDTH, 900);
}

function drawFrames(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  roundedRectPath(ctx, SAFE_INSET, SAFE_INSET, CONTENT_WIDTH, GIFT_CERTIFICATE_HEIGHT - SAFE_INSET * 2, 28);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1;
  roundedRectPath(
    ctx,
    SAFE_INSET + 12,
    SAFE_INSET + 12,
    CONTENT_WIDTH - 24,
    GIFT_CERTIFICATE_HEIGHT - (SAFE_INSET + 12) * 2,
    20,
  );
  ctx.stroke();
  ctx.restore();
}

function drawValuePanel(
  ctx: CanvasRenderingContext2D,
  model: GiftCertificateRenderModel,
  centerX: number,
  topY: number,
  width: number,
): number {
  const paddingX = 40;
  const paddingY = 36;
  const innerWidth = width - paddingX * 2;

  // Measure content first so the panel height fits.
  const isTreatment = model.coverageTitle === 'TRATAMIENTO' && Boolean(model.coverageName);
  const labelFont = `600 26px ${UI_FONT}`;
  const nameResult = isTreatment
    ? wrapTextSimple(ctx, model.coverageName ?? '', innerWidth, 2, 44, 26, DISPLAY_FONT, '600')
    : null;
  const amountFont = isTreatment ? `700 54px ${DISPLAY_FONT}` : `700 96px ${DISPLAY_FONT}`;

  let contentHeight = 0;
  ctx.font = labelFont;
  setLetterSpacing(ctx, '4px');
  contentHeight += 34;
  setLetterSpacing(ctx, '0px');

  if (nameResult) {
    contentHeight += nameResult.lines.length * nameResult.lineHeight + 14;
  }
  contentHeight += isTreatment ? 66 : 116;

  const panelHeight = contentHeight + paddingY * 2;

  ctx.save();
  roundedRectPath(ctx, centerX - width / 2, topY, width, panelHeight, 24);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.4)';
  ctx.lineWidth = 2;
  roundedRectPath(ctx, centerX - width / 2, topY, width, panelHeight, 24);
  ctx.stroke();
  ctx.restore();

  let cursorY = topY + paddingY;

  setLetterSpacing(ctx, '4px');
  drawCenteredLine(ctx, model.coverageTitle, centerX, cursorY + 24, GOLD_LIGHT, labelFont);
  setLetterSpacing(ctx, '0px');
  cursorY += 34;

  if (nameResult) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = TEXT_PRIMARY;
    ctx.font = `600 ${nameResult.fontSize}px ${DISPLAY_FONT}`;
    for (const line of nameResult.lines) {
      cursorY += nameResult.lineHeight;
      ctx.fillText(line, centerX, cursorY);
    }
    cursorY += 14;
  }

  ctx.font = amountFont;
  ctx.fillStyle = TEXT_PRIMARY;
  ctx.textAlign = 'center';
  ctx.fillText(model.amountText, centerX, cursorY + (isTreatment ? 48 : 84));

  return panelHeight;
}

function drawQrCard(
  ctx: CanvasRenderingContext2D,
  model: GiftCertificateRenderModel,
  qrImage: HTMLImageElement | null,
  centerX: number,
  topY: number,
  cardSize: number,
): number {
  const quietZone = 24;
  const left = centerX - cardSize / 2;

  ctx.save();
  roundedRectPath(ctx, left, topY, cardSize, cardSize, 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  if (qrImage) {
    const qrSize = cardSize - quietZone * 2;
    ctx.drawImage(qrImage, centerX - qrSize / 2, topY + quietZone, qrSize, qrSize);
  } else {
    ctx.save();
    ctx.setLineDash([14, 10]);
    ctx.strokeStyle = 'rgba(11, 15, 23, 0.5)';
    ctx.lineWidth = 3;
    roundedRectPath(ctx, left + quietZone, topY + quietZone, cardSize - quietZone * 2, cardSize - quietZone * 2, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    drawCenteredLine(
      ctx,
      'QR / AL EMITIR',
      centerX,
      topY + cardSize / 2 + 10,
      'rgba(11, 15, 23, 0.75)',
      `600 30px ${UI_FONT}`,
    );
  }

  return cardSize;
}

export async function renderGiftCertificate(
  canvas: HTMLCanvasElement,
  model: GiftCertificateRenderModel,
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gift certificate canvas could not create a 2D context');
  }

  canvas.width = GIFT_CERTIFICATE_WIDTH;
  canvas.height = GIFT_CERTIFICATE_HEIGHT;

  try {
    await (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
  } catch {
    // Font loading is best-effort; system fonts remain available.
  }

  const centerX = GIFT_CERTIFICATE_WIDTH / 2;

  drawBackground(ctx);
  drawFrames(ctx);

  let logoImage: HTMLImageElement | null = null;
  try {
    logoImage = await loadImage(model.logoUrl);
  } catch {
    logoImage = null;
  }

  let qrImage: HTMLImageElement | null = null;
  if (model.qrDataUrl) {
    // A declared QR that fails to decode is a render error, not a fallback.
    qrImage = await loadImage(model.qrDataUrl);
  }

  let cursorY = SAFE_INSET + 36;

  if (logoImage) {
    cursorY += drawImageContain(ctx, logoImage, centerX, cursorY, 320, 120) + 30;
  } else {
    cursorY += drawClinicMonogram(ctx, centerX, cursorY, model.clinicName) + 30;
  }

  setLetterSpacing(ctx, '6px');
  const titleFit = shrinkToFitSingleLine(
    ctx,
    'TARJETA DE REGALO DIGITAL',
    CONTENT_WIDTH - 40,
    42,
    24,
    DISPLAY_FONT,
    '600',
  );
  setLetterSpacing(ctx, '0px');
  drawCenteredLine(ctx, 'TARJETA DE REGALO DIGITAL', centerX, cursorY + titleFit.fontSize, GOLD, `600 ${titleFit.fontSize}px ${DISPLAY_FONT}`);
  cursorY += titleFit.fontSize + 26;

  ctx.save();
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX - 150, cursorY);
  ctx.lineTo(centerX + 150, cursorY);
  ctx.stroke();
  ctx.restore();
  cursorY += 40;

  setLetterSpacing(ctx, '5px');
  drawCenteredLine(ctx, 'PARA', centerX, cursorY, 'rgba(45, 212, 191, 0.9)', `600 26px ${UI_FONT}`);
  setLetterSpacing(ctx, '0px');
  cursorY += 44;

  const beneficiary = wrapTextSimple(
    ctx,
    model.beneficiaryName,
    CONTENT_WIDTH - 80,
    2,
    64,
    34,
    DISPLAY_FONT,
    '600',
  );
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = TEXT_PRIMARY;
  ctx.font = `600 ${beneficiary.fontSize}px ${DISPLAY_FONT}`;
  for (const line of beneficiary.lines) {
    cursorY += beneficiary.lineHeight;
    ctx.fillText(line, centerX, cursorY);
  }
  cursorY += beneficiary.lineHeight + 26;

  const panelWidth = CONTENT_WIDTH - 80;
  cursorY += drawValuePanel(ctx, model, centerX, cursorY, panelWidth) + 30;

  if (model.dedication) {
    const dedication = wrapTextSimple(
      ctx,
      model.dedication,
      CONTENT_WIDTH - 140,
      3,
      32,
      22,
      DISPLAY_FONT,
      '400',
      'italic',
    );
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.font = `italic 400 ${dedication.fontSize}px ${DISPLAY_FONT}`;
    for (const line of dedication.lines) {
      cursorY += dedication.lineHeight;
      ctx.fillText(line, centerX, cursorY);
    }
    cursorY += dedication.lineHeight + 24;
  }

  const metaFont = `400 26px ${UI_FONT}`;
  drawCenteredLine(ctx, `Folio: ${model.folio}`, centerX, cursorY, TEXT_MUTED, metaFont);
  cursorY += 38;
  drawCenteredLine(ctx, `Válida hasta: ${model.expiresDateText}`, centerX, cursorY, TEXT_MUTED, metaFont);
  cursorY += 38 + 28;

  // Reserve a guaranteed legal-copy band above the footer: compress the QR
  // card first, then the legal font. Fail the render rather than emit a
  // certificate missing its exact legal copy.
  const footerTop = GIFT_CERTIFICATE_HEIGHT - SAFE_INSET - 96;
  const legalBudgetTop = footerTop - 20;
  let legal = wrapTextSimple(ctx, model.legalCopy, CONTENT_WIDTH - 90, 6, 23, 14, UI_FONT);
  let legalHeight = legal.lines.length * legal.lineHeight;

  const qrCardSize = resolveGiftCertificateQrCardSize({
    contentBottomY: cursorY,
    legalHeight,
    footerTop,
  });

  while (
    cursorY + qrCardSize + 30 + legalHeight > legalBudgetTop &&
    legal.fontSize > 14
  ) {
    legal = wrapTextSimple(
      ctx,
      model.legalCopy,
      CONTENT_WIDTH - 90,
      6,
      legal.fontSize - 2,
      14,
      UI_FONT,
    );
    legalHeight = legal.lines.length * legal.lineHeight;
  }

  if (legal.truncated || cursorY + qrCardSize + 30 + legalHeight > legalBudgetTop) {
    throw new Error('Gift certificate artwork could not fit the legal copy');
  }

  cursorY += drawQrCard(ctx, model, qrImage, centerX, cursorY, qrCardSize) + 30;

  ctx.textAlign = 'center';
  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `400 ${legal.fontSize}px ${UI_FONT}`;
  let legalY = cursorY;
  for (const line of legal.lines) {
    legalY += legal.lineHeight;
    ctx.fillText(line, centerX, legalY);
  }

  drawCenteredLine(ctx, model.footer, centerX, footerTop, 'rgba(255, 255, 255, 0.8)', `600 24px ${UI_FONT}`);
  drawCenteredLine(ctx, model.contact, centerX, footerTop + 36, TEXT_MUTED, `400 22px ${UI_FONT}`);

  if (model.isDraft) {
    ctx.save();
    ctx.fillStyle = 'rgba(212, 175, 55, 0.85)';
    roundedRectPath(ctx, centerX - 130, SAFE_INSET + 18, 260, 44, 22);
    ctx.fill();
    drawCenteredLine(ctx, 'VISTA PREVIA', centerX, SAFE_INSET + 48, '#0B0F17', `700 24px ${UI_FONT}`);
    ctx.restore();
  }
}
