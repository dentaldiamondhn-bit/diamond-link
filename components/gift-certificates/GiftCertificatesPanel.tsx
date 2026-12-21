'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CalendarPlus, Gift, Loader2, Plus, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { filterGiftCertificates, summarizeGiftCertificates, type GiftCertificateCoverageFilter, type GiftCertificateStatusFilter } from '@/lib/giftCertificates/dashboard';
import { calculateGiftCertificateExtensionExpiry, formatGiftCertificateDate } from '@/lib/giftCertificates/domain';
import { GiftCertificateService } from '@/services/giftCertificateService';
import { GiftCertificateStats } from '@/components/gift-certificates/GiftCertificateStats';
import { GiftCertificateTable } from '@/components/gift-certificates/GiftCertificateTable';
import { IssueGiftCertificateModal } from '@/components/gift-certificates/IssueGiftCertificateModal';
import { GiftCertificatePreviewModal } from '@/components/gift-certificates/GiftCertificatePreviewModal';
import { RedeemGiftCertificateModal } from '@/components/gift-certificates/RedeemGiftCertificateModal';
import { CancelGiftCertificateModal } from '@/components/gift-certificates/CancelGiftCertificateModal';
import type { GiftCertificateRecord } from '@/lib/giftCertificates/types';

const SELECT_CLASS =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:w-auto';

const DIALOG_CONTENT_CLASS =
  'fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(100vw-2rem,480px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl focus:outline-none dark:border-white/[0.08] dark:bg-slate-900 sm:p-6';

export function GiftCertificatesPanel() {
  const [records, setRecords] = useState<GiftCertificateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<GiftCertificateStatusFilter>('all');
  const [coverageFilter, setCoverageFilter] = useState<GiftCertificateCoverageFilter>('all');

  const [issueOpen, setIssueOpen] = useState(false);
  const [previewRecord, setPreviewRecord] = useState<GiftCertificateRecord | null>(null);
  const [redeemRecord, setRedeemRecord] = useState<GiftCertificateRecord | null>(null);
  const [cancelRecord, setCancelRecord] = useState<GiftCertificateRecord | null>(null);
  const [extendRecord, setExtendRecord] = useState<GiftCertificateRecord | null>(null);
  const [extending, setExtending] = useState(false);
  const [extendError, setExtendError] = useState<string | null>(null);
  const extendingRef = useRef(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await GiftCertificateService.list();
      setRecords(list);
    } catch (error) {
      setRecords([]);
      setLoadError(error instanceof Error ? error.message : 'No se pudieron cargar las tarjetas de regalo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const summary = useMemo(() => summarizeGiftCertificates(records), [records]);
  const filtered = useMemo(
    () => filterGiftCertificates(records, { query, status: statusFilter, coverage: coverageFilter }),
    [records, query, statusFilter, coverageFilter],
  );

  const handleIssued = useCallback((record: GiftCertificateRecord) => {
    setIssueOpen(false);
    setActionMessage(`Tarjeta ${record.folio} emitida correctamente`);
    void loadList();
    setPreviewRecord(record);
  }, [loadList]);

  const handleRedeemed = useCallback(() => {
    setActionMessage('Canje completado correctamente');
    void loadList();
  }, [loadList]);

  const handleCancelled = useCallback(() => {
    setActionMessage('Tarjeta cancelada correctamente');
    void loadList();
  }, [loadList]);

  const dismissStatusMessage = () => {
    setLoadError(null);
    setActionMessage(null);
  };

  const handleExtendConfirm = async () => {
    if (!extendRecord || extendingRef.current) return;
    extendingRef.current = true;
    setExtending(true);
    setExtendError(null);
    try {
      await GiftCertificateService.extend(extendRecord.id);
      setActionMessage(`Tarjeta ${extendRecord.folio} extendida por 30 días`);
      setExtendRecord(null);
      void loadList();
    } catch (error) {
      setExtendError(error instanceof Error ? error.message : 'No se pudo extender la tarjeta de regalo.');
    } finally {
      extendingRef.current = false;
      setExtending(false);
    }
  };

  return (
    <section aria-label="Tarjetas de Regalo" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Tarjetas de Regalo</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Emite, verifica y administra las tarjetas de regalo digitales de la clínica.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIssueOpen(true)}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3.5 text-sm font-medium text-white transition-colors hover:bg-teal-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500"
        >
          <Plus size={15} aria-hidden />
          Emitir tarjeta
        </button>
      </div>

      <GiftCertificateStats summary={summary} loading={loading} />

      {/* Status pill floats over the content (fixed, dismissible) so it never
          shifts the table; the live region itself stays mounted and empty. */}
      <div aria-live={loadError ? 'assertive' : 'polite'} aria-atomic="true">
        {(loadError || actionMessage) && (
          <div
            className={cn(
              'fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm shadow-lg dark:bg-slate-900 dark:shadow-black/30',
              loadError
                ? 'border-rose-200 text-rose-700 dark:border-rose-900/60 dark:text-rose-300'
                : 'border-emerald-200 text-emerald-700 dark:border-emerald-900/60 dark:text-emerald-300',
            )}
          >
            <p className="min-w-0 flex-1">{loadError ?? actionMessage}</p>
            <button
              type="button"
              onClick={dismissStatusMessage}
              aria-label="Cerrar mensaje"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-current opacity-60 transition-opacity hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-500"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="gift-search" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
            Buscar por folio, beneficiario o comprador
          </label>
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              id="gift-search"
              className={cn(SELECT_CLASS, 'pl-9')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Ej. CDD-GIFT-2026 o María"
            />
          </div>
        </div>
        <div>
          <label htmlFor="gift-status-filter" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
            Estado
          </label>
          <select
            id="gift-status-filter"
            className={SELECT_CLASS}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as GiftCertificateStatusFilter)}
          >
            <option value="all">Todas</option>
            <option value="active">Activas</option>
            <option value="redeemed">Redimidas</option>
            <option value="expired">Vencidas</option>
            <option value="cancelled">Canceladas</option>
          </select>
        </div>
        <div>
          <label htmlFor="gift-coverage-filter" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
            Cobertura
          </label>
          <select
            id="gift-coverage-filter"
            className={SELECT_CLASS}
            value={coverageFilter}
            onChange={(event) => setCoverageFilter(event.target.value as GiftCertificateCoverageFilter)}
          >
            <option value="all">Todos</option>
            <option value="fixed_amount">Monto fijo</option>
            <option value="treatment">Tratamiento</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500 dark:border-white/[0.08] dark:bg-slate-900/50 dark:text-slate-400" role="status">
          <Loader2 size={18} className="mr-2 animate-spin" aria-hidden />
          Cargando tarjetas de regalo…
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900/50">
          <Gift size={22} className="text-slate-400" aria-hidden />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {records.length === 0 ? 'Aún no hay tarjetas de regalo emitidas.' : 'Ninguna tarjeta coincide con los filtros.'}
          </p>
          {records.length === 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Usa «Emitir tarjeta» para crear la primera.
            </p>
          )}
        </div>
      ) : (
        <GiftCertificateTable
          records={filtered}
          onPreview={setPreviewRecord}
          onRedeem={setRedeemRecord}
          onExtend={(record) => {
            setExtendError(null);
            setExtendRecord(record);
          }}
          onCancel={setCancelRecord}
        />
      )}

      <IssueGiftCertificateModal
        open={issueOpen}
        onClose={() => setIssueOpen(false)}
        onIssued={handleIssued}
      />

      <GiftCertificatePreviewModal
        record={previewRecord}
        onClose={() => setPreviewRecord(null)}
      />

      <RedeemGiftCertificateModal
        record={redeemRecord}
        onClose={() => setRedeemRecord(null)}
        onRedeemed={handleRedeemed}
      />

      <CancelGiftCertificateModal
        record={cancelRecord}
        onClose={() => setCancelRecord(null)}
        onCancelled={handleCancelled}
      />

      <Dialog.Root
        open={Boolean(extendRecord)}
        onOpenChange={(open) => {
          if (!open && !extendingRef.current) setExtendRecord(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm" />
          <Dialog.Content className={DIALOG_CONTENT_CLASS} aria-describedby="extend-gift-description">
            <div className="flex items-start justify-between gap-4">
              <div>
                <Dialog.Title className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Extender tarjeta de regalo
                </Dialog.Title>
                <Dialog.Description id="extend-gift-description" className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {extendRecord ? `${extendRecord.folio} · ${extendRecord.beneficiary_name}` : ''}
                </Dialog.Description>
              </div>
              <Dialog.Close
                type="button"
                aria-label="Cerrar"
                disabled={extending}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X size={20} aria-hidden />
              </Dialog.Close>
            </div>

            {extendRecord && (
              <div className="mt-4 space-y-4">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Se agregará un único cortesía de 30 días. Nueva fecha de vencimiento:{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatGiftCertificateDate(calculateGiftCertificateExtensionExpiry(extendRecord.expires_at))}
                  </span>
                  .
                </p>
                {extendError && (
                  <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
                    {extendError}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setExtendRecord(null)}
                    disabled={extending}
                    className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    onClick={handleExtendConfirm}
                    disabled={extending}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {extending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <CalendarPlus size={16} aria-hidden />}
                    {extending ? 'Extendiendo…' : 'Extender 30 días'}
                  </button>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
