import Link from 'next/link';

export default function GiftCertificateNotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-white/[0.08] dark:bg-slate-900">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Tarjeta de regalo no encontrada
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Verifica que el enlace sea correcto o contacta a la clínica para más información.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500"
        >
          Ir al inicio
        </Link>
      </div>
    </main>
  );
}
