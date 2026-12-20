'use client';

import { useEffect, useRef, useState } from 'react';
import { renderGiftCertificate } from '@/lib/giftCertificates/canvasRenderer';
import type { GiftCertificateRenderModel } from '@/lib/giftCertificates/types';

export interface GiftCertificateCanvasProps {
  model: GiftCertificateRenderModel;
  onRenderStateChange?: (state: 'ready' | 'error') => void;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  className?: string;
}

export function GiftCertificateCanvas({
  model,
  onRenderStateChange,
  onCanvasReady,
  className,
}: GiftCertificateCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    onCanvasReady?.(canvasRef.current);
    return () => onCanvasReady?.(null);
  }, [onCanvasReady]);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    renderGiftCertificate(canvas, model)
      .then(() => {
        if (cancelled) return;
        setRenderError(null);
        onRenderStateChange?.('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setRenderError('No se pudo generar la vista previa de la tarjeta de regalo');
        onRenderStateChange?.('error');
      });

    return () => {
      cancelled = true;
    };
  }, [model, onRenderStateChange]);

  return (
    <div className={className}>
      <div className="relative w-full">
        <canvas
          ref={canvasRef}
          width={1080}
          height={1920}
          aria-label="Vista previa de la tarjeta de regalo"
          className="block h-auto w-full rounded-2xl shadow-xl"
        />
        {renderError && (
          <div
            role="alert"
            className="absolute inset-x-4 top-4 rounded-lg bg-amber-100/95 px-3 py-2 text-sm text-amber-900 shadow"
          >
            {renderError}
          </div>
        )}
      </div>
    </div>
  );
}
