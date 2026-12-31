import Link from 'next/link';
import { AlarmClock, CalendarCheck, CheckCircle2, Gift, MessageCircle, XCircle } from 'lucide-react';
import { formatGiftAmount, formatGiftCertificateDate } from '@/lib/giftCertificates/domain';
import type { GiftCertificateStatus, PublicGiftCertificate } from '@/lib/giftCertificates/types';
import { getClinicLogo, getClinicName, getClinicWhatsAppHref, formatClinicPhone } from '@/lib/clinicDisplay';
import type { ClinicLocationDisplay } from '@/lib/clinicDisplay';

const STATUS_STYLES: Record<GiftCertificateStatus, { label: string; className: string; icon: React.ReactNode }> = {
  active: {
    label: 'Activa',
    className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    icon: <CheckCircle2 size={16} aria-hidden />,
  },
  redeemed: {
    label: 'Redimida',
    className: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
    icon: <Gift size={16} aria-hidden />,
  },
  expired: {
    label: 'Vencida',
    className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    icon: <AlarmClock size={16} aria-hidden />,
  },
  cancelled: {
    label: 'Cancelada',
    className: 'bg-slate-200 text-slate-700 dark:bg-slate-700/60 dark:text-slate-300',
    icon: <XCircle size={16} aria-hidden />,
  },
};

interface PublicGiftCertificateCardProps {
  certificate: PublicGiftCertificate;
  location?: ClinicLocationDisplay | null;
  termsHref?: string;
}

export function PublicGiftCertificateCard({
  certificate,
  location,
  termsHref = '/verificar/gift/terminos',
}: PublicGiftCertificateCardProps) {
  const status = STATUS_STYLES[certificate.status];
  const clinicName = getClinicName(location);
  const lightLogo = getClinicLogo(location, 'light');
  const darkLogo = getClinicLogo(location, 'dark');
  const whatsappHref = getClinicWhatsAppHref(location);
  const phoneDisplay = formatClinicPhone(location);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/[0.08] dark:bg-slate-900 sm:p-8">
        <img
          src={lightLogo}
          alt={clinicName}
          className="mx-auto block h-[60px] w-auto object-contain dark:hidden"
        />
        <img
          src={darkLogo}
          alt={clinicName}
          className="mx-auto hidden h-[60px] w-auto object-contain dark:block"
        />
        <h1 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-100 sm:text-2xl">
          Verificación de Tarjeta de Regalo
        </h1>

        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="font-mono text-sm text-slate-500 dark:text-slate-400">{certificate.folio}</span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${status.className}`}
          >
            {status.icon}
            {status.label}
          </span>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Beneficiario</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              {certificate.beneficiaryName}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Cobertura</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              {certificate.coverageType === 'treatment'
                ? certificate.treatmentName
                  ? `Tratamiento: ${certificate.treatmentName}`
                  : 'Tratamiento'
                : 'Monto fijo'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Valor</dt>
            <dd className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
              {formatGiftAmount(certificate.coverageAmountHnl)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Emitida</dt>
            <dd className="mt-0.5 text-slate-700 dark:text-slate-300">
              {formatGiftCertificateDate(certificate.issuedAt)}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-slate-500 dark:text-slate-400">Vencimiento</dt>
            <dd className="mt-0.5 text-slate-700 dark:text-slate-300">
              {formatGiftCertificateDate(certificate.expiresAt)}
            </dd>
          </div>
        </dl>

        {certificate.status === 'active' && (
          <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <p className="flex items-center gap-2 text-sm font-medium text-emerald-800 dark:text-emerald-300">
              <CalendarCheck size={16} aria-hidden />
              Válida hasta el {formatGiftCertificateDate(certificate.expiresAt)}
            </p>
            <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-400">
              Para canjear tu tarjeta, agenda tu cita por WhatsApp y presenta el código QR de tu
              tarjeta el día de la cita.
            </p>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
            >
              <MessageCircle size={16} aria-hidden />
              Agendar por WhatsApp
            </a>
          </div>
        )}

        {certificate.status === 'redeemed' && (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900/60 dark:bg-rose-950/30">
            <p className="text-sm font-medium text-rose-800 dark:text-rose-300">
              Canjeada el {certificate.redeemedAt ? formatGiftCertificateDate(certificate.redeemedAt) : '—'}
            </p>
            {(certificate.redeemedPatientName || certificate.redeemedTreatmentName) && (
              <p className="mt-1 text-sm text-rose-700 dark:text-rose-400">
                {certificate.redeemedPatientName}
                {certificate.redeemedPatientName && certificate.redeemedTreatmentName ? ' · ' : ''}
                {certificate.redeemedTreatmentName}
              </p>
            )}
          </div>
        )}

        {certificate.status === 'expired' && (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
            <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Tarjeta vencida</p>
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
              Esta tarjeta ya no es válida para canje. Contacta a la clínica si tienes dudas.
            </p>
          </div>
        )}

        {certificate.status === 'cancelled' && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-100 p-4 dark:border-white/[0.08] dark:bg-slate-800/60">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Tarjeta cancelada</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Esta tarjeta fue cancelada y no puede utilizarse.
            </p>
          </div>
        )}

        <section
          aria-labelledby="gift-terms-summary-heading"
          className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-slate-800/40"
        >
          <h2
            id="gift-terms-summary-heading"
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Términos y Condiciones de Uso
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <li>Válida por 3 meses (90 días) desde la fecha de emisión.</li>
            <li>No reembolsable ni canjeable por efectivo.</li>
            <li>Requiere cita previa vía WhatsApp al {phoneDisplay}.</li>
            <li>Válido únicamente con código QR activo y verificado.</li>
            <li>Transferible a familiares y amigos antes de su canje.</li>
          </ul>
          <Link
            href={termsHref}
            className="mt-2 inline-flex min-h-11 items-center rounded-lg text-sm font-medium text-teal-700 transition-colors hover:text-teal-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 dark:text-teal-300 dark:hover:text-teal-200"
          >
            Ver políticas completas →
          </Link>
        </section>

      </div>
    </main>
  );
}
