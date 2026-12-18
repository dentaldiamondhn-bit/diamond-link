'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle, AlertCircle, XCircle, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

type ConfirmationType = 'success' | 'error' | 'warning' | 'info';

interface ConfirmationModalProps {
  open: boolean;
  onClose: () => void;
  type: ConfirmationType;
  title: string;
  message: string;
  detail?: React.ReactNode;
  onConfirm?: () => void;
  confirmText?: string;
  cancelText?: string;
  showCancel?: boolean;
}

const ICONS: Record<ConfirmationType, React.ReactNode> = {
  success: <CheckCircle className="h-6 w-6 text-emerald-400" />,
  error: <AlertCircle className="h-6 w-6 text-rose-400" />,
  warning: <AlertCircle className="h-6 w-6 text-amber-400" />,
  info: <Info className="h-6 w-6 text-sky-400" />,
};

const COLORS: Record<ConfirmationType, { bg: string; border: string; iconBg: string; text: string }> = {
  success: {
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/30',
    iconBg: 'bg-emerald-500/15',
    text: 'text-emerald-300',
  },
  error: {
    bg: 'bg-rose-500/10',
    border: 'border-rose-500/30',
    iconBg: 'bg-rose-500/15',
    text: 'text-rose-300',
  },
  warning: {
    bg: 'bg-amber-500/10',
    border: 'border-amber-500/30',
    iconBg: 'bg-amber-500/15',
    text: 'text-amber-300',
  },
  info: {
    bg: 'bg-sky-500/10',
    border: 'border-sky-500/30',
    iconBg: 'bg-sky-500/15',
    text: 'text-sky-300',
  },
};

const TITLES: Record<ConfirmationType, string> = {
  success: 'Éxito',
  error: 'Error',
  warning: 'Advertencia',
  info: 'Información',
};

export default function ConfirmationModal({
  open,
  onClose,
  type = 'info',
  title,
  message,
  detail,
  onConfirm,
  confirmText = 'Entendido',
  cancelText = 'Cancelar',
  showCancel = false,
}: ConfirmationModalProps) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!open) return null;

  const colors = COLORS[type];
  const defaultTitle = TITLES[type];

  const handleConfirm = () => {
    onConfirm?.();
    onClose();
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title || defaultTitle}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md mx-auto">
        <div
          className={cn(
            'animate-in fade-in rounded-2xl border shadow-2xl shadow-black/50 backdrop-blur-xl duration-200',
            colors.border,
            colors.bg,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-800/80 px-5 pb-4 pt-5">
            <div className="flex items-center gap-3">
              <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', colors.iconBg)}>
                {ICONS[type]}
              </span>

              <div className="min-w-0">
                <h3 className="truncate text-lg font-semibold text-white">{title || defaultTitle}</h3>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="shrink-0 rounded-full p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500/50"
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="px-5 py-5">
            <p className="text-base text-slate-200">{message}</p>
            {detail && (
              <div className="mt-2 text-sm text-slate-400">{detail}</div>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-slate-800/80 px-5 py-4">
            {showCancel && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-600 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              >
                {cancelText}
              </button>
            )}
            <button
              type="button"
              onClick={handleConfirm}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
                type === 'error' || type === 'warning'
                  ? 'bg-rose-500 text-white hover:bg-rose-600'
                  : type === 'success'
                  ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                  : 'bg-sky-500 text-white hover:bg-sky-600'
              )}
            >
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
}

