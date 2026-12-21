'use client';

import Link from 'next/link';

/**
 * "← Volver" for the public terms page: goes back in history when the visitor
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
      className="inline-flex min-h-11 items-center rounded-lg text-sm font-medium text-teal-700 transition-colors hover:text-teal-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 dark:text-teal-300 dark:hover:text-teal-200"
    >
      ← Volver
    </Link>
  );
}
