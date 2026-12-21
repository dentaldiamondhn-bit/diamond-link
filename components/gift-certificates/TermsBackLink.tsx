'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

/**
 * "Volver" for the public terms page: goes back in history when the visitor
 * arrived from a certificate, and falls back to the clinic home page when the
 * terms page was opened directly (no in-app history).
 */
export function TermsBackLink() {
  return (
    <Link
      href="/"
      onClick={(event) => {
        if (typeof window !== 'undefined' && window.history.length > 1) {
          event.preventDefault();
          window.history.back();
        }
      }}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 dark:border-white/[0.08] dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      <ArrowLeft size={16} aria-hidden />
      Volver
    </Link>
  );
}
