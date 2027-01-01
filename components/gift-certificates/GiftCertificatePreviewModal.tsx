'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, Download, FileDown, Loader2, MessageCircle, RefreshCw, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  buildGiftCertificateRenderModel,
  buildGiftWhatsAppMessage,
  buildGiftWhatsAppShareUrl,
} from '@/lib/giftCertificates/presentation';
import { buildGiftCertificateVerificationUrl, formatGiftAmount, formatGiftCertificateDate } from '@/lib/giftCertificates/domain';
import { createGiftCertificateQrDataUrl } from '@/lib/giftCertificates/qr';
import { exportGiftCertificateJpg, exportGiftCertificatePdf } from '@/lib/giftCertificates/download';
import { GiftCertificateCanvas } from '@/components/gift-certificates/GiftCertificateCanvas';
import { useActiveClinicLocation } from '@/hooks/useActiveClinicLocation';
import { resolveDocumentClinicLocation } from '@/lib/documentClinic';
import type { GiftCertificateRenderModel, GiftCertificateRecord } from '@/lib/giftCertificates/types';

type QrState = 'idle' | 'loading' | 'ready' | 'error';

interface GiftCertificatePreviewModalProps {
  record: GiftCertificateRecord | null;
  onClose: () => void;
}

const DIALOG_CONTENT_CLASS =
  'fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(100vw-2rem,1040px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl focus:outline-none dark:border-white/[0.08] dark:bg-slate-900 sm:p-6';

const ACTION_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 disabled:cursor-not-allowed disabled:opacity-50';

export function GiftCertificatePreviewModal({ record, onClose }: GiftCertificatePreviewModalProps) {
  const { location, locations, loading: locationLoading } = useActiveClinicLocation();
  const [qrState, setQrState] = useState<QrState>('idle');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [renderReady, setRenderReady] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<'jpg' | 'pdf' | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || undefined;

  const verificationUrl = useMemo(() => {
    if (!record) return '';
    return buildGiftCertificateVerificationUrl(record.token, baseUrl);
  }, [record, baseUrl]);

  useEffect(() => {
    if (!record) {
      setQrState('idle');
      setQrDataUrl(null);
      setRenderReady(false);
      setDownloadError(null);
      return;
    }

    let cancelled = false;
    setQrState('loading');
    setQrDataUrl(null);
    setRenderReady(false);
    setDownloadError(null);

    createGiftCertificateQrDataUrl(verificationUrl)
      .then((dataUrl) => {
        if (cancelled) return;
        setQrDataUrl(dataUrl);
        setQrState('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setQrState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [record, verificationUrl]);

  // A saved certificate keeps the clinic that issued it, regardless of the
  // active location selected in Configuración.
  const certificateClinic = useMemo(
    () => (record ? resolveDocumentClinicLocation(record.clinic_location_id, locations, location) : location),
    [record, locations, location]
  );

  const renderModel: GiftCertificateRenderModel | null = useMemo(() => {
    if (!record || !qrDataUrl) return null;
    return buildGiftCertificateRenderModel(record, { qrDataUrl, baseUrl, location: certificateClinic });
  }, [record, qrDataUrl, baseUrl, certificateClinic]);

  useEffect(() => {
    setRenderReady(false);
  }, [renderModel]);

  const retryQr = () => {
    if (!record) return;
    setQrState('loading');
    createGiftCertificateQrDataUrl(verificationUrl)
      .then((dataUrl) => {
        setQrDataUrl(dataUrl);
        setQrState('ready');
      })
      .catch(() => setQrState('error'));
  };

  const handleDownload = async (format: 'jpg' | 'pdf') => {
    const canvas = canvasRef.current;
    if (!canvas || !record) return;
    setDownloading(format);
    setDownloadError(null);
    try {
      if (format === 'jpg') {
        await exportGiftCertificateJpg(canvas, record.folio);
      } else {
        await exportGiftCertificatePdf(canvas, record.folio);
      }
    } catch {
      setDownloadError('No se pudo descargar la tarjeta. Intenta de nuevo.');
    } finally {
      setDownloading(null);
    }
  };

  const handleRenderStateChange = useCallback((state: 'ready' | 'error') => {
    setRenderReady(state === 'ready');
  }, []);

  const handleCanvasReady = useCallback((canvas: HTMLCanvasElement | null) => {
    canvasRef.current = canvas;
    if (!canvas) setRenderReady(false);
  }, []);

  const downloadsEnabled =
    Boolean(record) && !locationLoading && qrState === 'ready' && renderReady && Boolean(qrDataUrl);

  const whatsappMessage = record ? buildGiftWhatsAppMessage(record, verificationUrl, certificateClinic) : '';
  const whatsappUrl = record ? buildGiftWhatsAppShareUrl(whatsappMessage, record.purchaser_phone) : '#';

  return (
    <Dialog.Root open={Boolean(record)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm" />
        <Dialog.Content className={DIALOG_CONTENT_CLASS} aria-describedby="gift-preview-description">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Tarjeta de regalo
              </Dialog.Title>
              <Dialog.Description id="gift-preview-description" className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {record ? `${record.folio} · ${record.beneficiary_name}` : ''}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Cerrar"
              className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X size={20} aria-hidden />
            </Dialog.Close>
          </div>

          {record && (
            <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
              <div className="mx-auto w-full max-w-[420px]">
                {qrState === 'loading' && (
                  <div
                    className="flex aspect-[9/16] w-full items-center justify-center rounded-2xl border border-dashed border-slate-300 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400"
                    role="status"
                  >
                    <Loader2 size={18} className="mr-2 animate-spin" aria-hidden />
                    Generando código QR…
                  </div>
                )}
                {qrState === 'error' && (
                  <div className="flex aspect-[9/16] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center dark:border-rose-900/60 dark:bg-rose-950/30">
                    <AlertTriangle size={22} className="text-rose-500" aria-hidden />
                    <p className="text-sm text-rose-700 dark:text-rose-300">
                      No se pudo generar el código QR de verificación.
                    </p>
                    <button
                      type="button"
                      onClick={retryQr}
                      className={cn(ACTION_BUTTON_CLASS, 'border border-rose-300 bg-white text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/50')}
                    >
                      <RefreshCw size={15} aria-hidden />
                      Reintentar
                    </button>
                  </div>
                )}
                {renderModel && (
                  <GiftCertificateCanvas
                    model={renderModel}
                    onRenderStateChange={handleRenderStateChange}
                    onCanvasReady={handleCanvasReady}
                  />
                )}
              </div>

              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Folio</dt>
                    <dd className="font-mono text-slate-900 dark:text-slate-100">{record.folio}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Beneficiario</dt>
                    <dd className="text-slate-900 dark:text-slate-100">{record.beneficiary_name}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Valor</dt>
                    <dd className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatGiftAmount(record.coverage_amount_hnl)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Vence</dt>
                    <dd className="text-slate-900 dark:text-slate-100">
                      {formatGiftCertificateDate(record.expires_at)}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!downloadsEnabled || downloading !== null}
                    onClick={() => handleDownload('jpg')}
                    className={cn(ACTION_BUTTON_CLASS, 'bg-teal-600 text-white hover:bg-teal-500')}
                  >
                    {downloading === 'jpg' ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Download size={15} aria-hidden />}
                    Descargar JPG
                  </button>
                  <button
                    type="button"
                    disabled={!downloadsEnabled || downloading !== null}
                    onClick={() => handleDownload('pdf')}
                    className={cn(ACTION_BUTTON_CLASS, 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800')}
                  >
                    {downloading === 'pdf' ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <FileDown size={15} aria-hidden />}
                    Descargar PDF
                  </button>
                </div>
                {downloadError && (
                  <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{downloadError}</p>
                )}

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-slate-800/40">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(ACTION_BUTTON_CLASS, 'w-full bg-emerald-600 text-white hover:bg-emerald-500')}
                  >
                    <MessageCircle size={16} aria-hidden />
                    Compartir por WhatsApp
                  </a>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Al compartir, adjunta la imagen JPG descargada para que el beneficiario reciba la tarjeta con su código QR.
                  </p>
                </div>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
