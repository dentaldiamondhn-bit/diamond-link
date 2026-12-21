'use client';

import { AlarmClock, Ban, CalendarPlus, CheckCircle2, Eye, Gift, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  canCancelGiftCertificate,
  canExtendGiftCertificate,
  effectiveGiftCertificateStatus,
  formatGiftAmount,
  formatGiftCertificateDate,
  formatGiftCertificateDateShort,
} from '@/lib/giftCertificates/domain';
import { GIFT_CERTIFICATE_STATUS_LABELS } from '@/lib/giftCertificates/constants';
import type { GiftCertificateRecord, GiftCertificateStatus } from '@/lib/giftCertificates/types';

const GIFT_STATUS_BADGE_STYLES: Record<GiftCertificateStatus, string> = {
  active: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  redeemed: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
  expired: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  cancelled: 'bg-slate-200 text-slate-700 dark:bg-slate-700/60 dark:text-slate-300',
};

const GIFT_STATUS_ICONS: Record<GiftCertificateStatus, React.ReactNode> = {
  active: <CheckCircle2 size={14} aria-hidden />,
  redeemed: <Gift size={14} aria-hidden />,
  expired: <AlarmClock size={14} aria-hidden />,
  cancelled: <XCircle size={14} aria-hidden />,
};

export function GiftCertificateStatusBadge({ status }: { status: GiftCertificateStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        GIFT_STATUS_BADGE_STYLES[status],
      )}
    >
      {GIFT_STATUS_ICONS[status]}
      {GIFT_CERTIFICATE_STATUS_LABELS[status]}
    </span>
  );
}

function coverageLabel(record: GiftCertificateRecord): string {
  if (record.coverage_type === 'treatment') {
    return record.treatment_name ? `Tratamiento: ${record.treatment_name}` : 'Tratamiento';
  }
  return 'Monto fijo';
}

interface GiftCertificateTableProps {
  records: GiftCertificateRecord[];
  onPreview: (record: GiftCertificateRecord) => void;
  onRedeem: (record: GiftCertificateRecord) => void;
  onExtend: (record: GiftCertificateRecord) => void;
  onCancel: (record: GiftCertificateRecord) => void;
}

const ACTION_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 dark:border-white/[0.08] dark:bg-slate-900/60 dark:text-slate-200 dark:hover:bg-slate-800';

function ActionButtons({
  record,
  onPreview,
  onRedeem,
  onExtend,
  onCancel,
}: { record: GiftCertificateRecord } & Omit<GiftCertificateTableProps, 'records'>) {
  const effective = effectiveGiftCertificateStatus(record);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={ACTION_BUTTON_CLASS} onClick={() => onPreview(record)}>
        <Eye size={15} aria-hidden />
        Vista previa
      </button>
      {effective === 'active' && (
        <button type="button" className={ACTION_BUTTON_CLASS} onClick={() => onRedeem(record)}>
          <Gift size={15} aria-hidden />
          Canjear
        </button>
      )}
      {canExtendGiftCertificate(record) && (
        <button type="button" className={ACTION_BUTTON_CLASS} onClick={() => onExtend(record)}>
          <CalendarPlus size={15} aria-hidden />
          Extender
        </button>
      )}
      {canCancelGiftCertificate(record) && (
        <button type="button" className={ACTION_BUTTON_CLASS} onClick={() => onCancel(record)}>
          <Ban size={15} aria-hidden />
          Cancelar
        </button>
      )}
    </div>
  );
}

const ROW_ICON_BUTTON_CLASS =
  'inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 dark:border-white/[0.08] dark:bg-slate-900/60 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200';

const ROW_PRIMARY_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 px-3 text-sm font-medium text-teal-700 transition-colors hover:bg-teal-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 dark:border-teal-800 dark:bg-teal-900/30 dark:text-teal-300 dark:hover:bg-teal-900/50';

/**
 * Compact single-row action group for the desktop table: one tinted primary
 * action plus quiet icon-only buttons with tooltips and accessible names.
 * Mobile cards keep the full labeled buttons.
 */
function CompactRowActions({
  record,
  onPreview,
  onRedeem,
  onExtend,
  onCancel,
}: { record: GiftCertificateRecord } & Omit<GiftCertificateTableProps, 'records'>) {
  const effective = effectiveGiftCertificateStatus(record);
  return (
    <div className="flex items-center gap-1.5">
      {effective === 'active' && (
        <button type="button" className={ROW_PRIMARY_BUTTON_CLASS} onClick={() => onRedeem(record)}>
          Canjear
        </button>
      )}
      <button
        type="button"
        className={ROW_ICON_BUTTON_CLASS}
        title="Vista previa"
        aria-label={`Vista previa de ${record.folio}`}
        onClick={() => onPreview(record)}
      >
        <Eye size={16} aria-hidden />
      </button>
      {canExtendGiftCertificate(record) && (
        <button
          type="button"
          className={ROW_ICON_BUTTON_CLASS}
          title="Extender"
          aria-label={`Extender ${record.folio}`}
          onClick={() => onExtend(record)}
        >
          <CalendarPlus size={16} aria-hidden />
        </button>
      )}
      {canCancelGiftCertificate(record) && (
        <button
          type="button"
          className={ROW_ICON_BUTTON_CLASS}
          title="Cancelar"
          aria-label={`Cancelar ${record.folio}`}
          onClick={() => onCancel(record)}
        >
          <Ban size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}

export function GiftCertificateTable({
  records,
  onPreview,
  onRedeem,
  onExtend,
  onCancel,
}: GiftCertificateTableProps) {
  return (
    <>
      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/[0.08] dark:bg-slate-900/50 md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-tight text-slate-500 dark:border-white/[0.08] dark:text-slate-400">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Folio</th>
              <th scope="col" className="px-4 py-3 font-medium">Beneficiario</th>
              <th scope="col" className="px-4 py-3 font-medium">Cobertura</th>
              <th scope="col" className="px-4 py-3 font-medium">Valor</th>
              <th scope="col" className="px-4 py-3 font-medium">Emitida</th>
              <th scope="col" className="px-4 py-3 font-medium">Vence</th>
              <th scope="col" className="px-4 py-3 font-medium">Estado</th>
              <th scope="col" className="px-4 py-3 font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {records.map((record) => (
              <tr key={record.id} className="align-top">
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">{record.folio}</td>
                <td className="px-4 py-3 text-slate-900 dark:text-slate-100">{record.beneficiary_name}</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{coverageLabel(record)}</td>
                <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatGiftAmount(record.coverage_amount_hnl)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-400">
                  {formatGiftCertificateDateShort(record.issued_at)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-400">
                  {formatGiftCertificateDateShort(record.expires_at)}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <GiftCertificateStatusBadge status={effectiveGiftCertificateStatus(record)} />
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <CompactRowActions
                    record={record}
                    onPreview={onPreview}
                    onRedeem={onRedeem}
                    onExtend={onExtend}
                    onCancel={onCancel}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked cards */}
      <div className="space-y-3 md:hidden">
        {records.map((record) => (
          <div
            key={record.id}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-slate-900/50"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{record.folio}</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {record.beneficiary_name}
                </p>
              </div>
              <GiftCertificateStatusBadge status={effectiveGiftCertificateStatus(record)} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Cobertura</dt>
                <dd className="text-slate-700 dark:text-slate-300">{coverageLabel(record)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Valor</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatGiftAmount(record.coverage_amount_hnl)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Emitida</dt>
                <dd className="text-slate-700 dark:text-slate-300">
                  {formatGiftCertificateDate(record.issued_at)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Vence</dt>
                <dd className="text-slate-700 dark:text-slate-300">
                  {formatGiftCertificateDate(record.expires_at)}
                </dd>
              </div>
            </dl>
            <div className="mt-3">
              <ActionButtons
                record={record}
                onPreview={onPreview}
                onRedeem={onRedeem}
                onExtend={onExtend}
                onCancel={onCancel}
              />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
