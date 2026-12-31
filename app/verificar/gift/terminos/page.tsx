import type { Metadata } from 'next';
import { TermsBackLink } from '@/components/gift-certificates/TermsBackLink';
import { getActiveClinicLocationForUser } from '@/lib/server/clinicLocation';
import { getClinicLogo, getClinicName, getClinicAddress, getClinicWhatsAppHref, formatClinicPhone } from '@/lib/clinicDisplay';

const SECTIONS_HEADINGS = [
  'Vigencia y vencimiento',
  'Cobertura y valor',
  'Canje y citas',
  'Transferibilidad y uso único',
  'No reembolsable',
  'Verificación y seguridad',
];

function getSectionBody(heading: string, phoneDisplay: string): React.ReactNode {
  switch (heading) {
    case 'Vigencia y vencimiento':
      return (
        <div>
          Cada tarjeta es válida por <strong>90 días calendario</strong> desde su fecha de emisión. Se
          permite una única extensión de cortesía de 30 días, que queda a criterio administrativo de la
          clínica.
        </div>
      );
    case 'Cobertura y valor':
      return (
        <div>
          Las tarjetas cubren un tratamiento específico o un monto fijo en Lempiras (L). Si el
          tratamiento elegido requiere una evaluación previa, esta se incluye sin costo. Si el valor de
          la tarjeta supera el costo del tratamiento, la diferencia queda como saldo a favor del
          paciente para su próxima visita.
        </div>
      );
    case 'Canje y citas':
      return (
        <div>
          El canje requiere <strong>cita previa vía WhatsApp al {phoneDisplay}</strong> y presentación
          del código QR activo de la tarjeta el día de la cita.
        </div>
      );
    case 'Transferibilidad y uso único':
      return (
        <div>
          La tarjeta es transferible a familiares y amigos antes de su canje. Es de{' '}
          <strong>un solo uso</strong> y no es acumulable con otras promociones, salvo indicación
          expresa.
        </div>
      );
    case 'No reembolsable':
      return <div>La tarjeta no es reembolsable ni canjeable por efectivo.</div>;
    case 'Verificación y seguridad':
      return (
        <div>
          La tarjeta es válida únicamente al verificar su código QR oficial en{' '}
          <span className="font-medium">www.dentaldiamondhn.com</span> o{' '}
          <span className="font-medium">app.dentaldiamondhn.com</span>. Ante cualquier duda, confirme
          con la clínica antes de realizar el pago.
        </div>
      );
    default:
      return null;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  let clinicName = 'Clínica Dental Diamond';
  let address = 'San Pedro Sula, Honduras';
  try {
    const location = await getActiveClinicLocationForUser('');
    clinicName = location.name;
    address = location.address?.split(',')[0] ?? 'San Pedro Sula';
  } catch {
    // Use defaults
  }
  return {
    title: `Términos de Uso — Tarjetas de Regalo | ${clinicName}`,
    description: `Términos y condiciones de uso de las Tarjetas de Regalo Digitales de ${clinicName}, ${address}.`,
  };
}

export default async function GiftCertificateTermsPage() {
  let location = null;
  try {
    location = await getActiveClinicLocationForUser('');
  } catch {
    // Use defaults
  }

  const clinicName = getClinicName(location);
  const clinicAddress = getClinicAddress(location);
  const lightLogo = getClinicLogo(location, 'light');
  const darkLogo = getClinicLogo(location, 'dark');
  const whatsappHref = getClinicWhatsAppHref(location);
  const phoneDisplay = formatClinicPhone(location);
  const city = clinicAddress.split(',')[0] || 'San Pedro Sula';

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/[0.08] dark:bg-slate-900 sm:p-8">
        <TermsBackLink />

        <div className="mt-4">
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
        </div>

        <h1 className="mt-4 text-center text-xl font-semibold text-slate-900 dark:text-slate-100 sm:text-2xl">
          Términos de Uso — Tarjetas de Regalo Digitales
        </h1>
        <p className="mt-1 text-center text-sm text-slate-500 dark:text-slate-400">
          {clinicName} · {city}
        </p>

        <div className="mt-8 space-y-6">
          {SECTIONS_HEADINGS.map((heading, index) => (
            <section key={heading} aria-labelledby={`terms-heading-${index}`}>
              <h2
                id={`terms-heading-${index}`}
                className="text-sm font-semibold uppercase tracking-tight text-teal-700 dark:text-teal-300"
              >
                {index + 1}. {heading}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {getSectionBody(heading, phoneDisplay)}
              </p>
            </section>
          ))}

          <section aria-labelledby="terms-heading-contact" className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-slate-800/40">
            <h2
              id="terms-heading-contact"
              className="text-sm font-semibold uppercase tracking-tight text-teal-700 dark:text-teal-300"
            >
              7. Contacto
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {clinicName} · {city} · WhatsApp{' '}
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-teal-700 underline-offset-2 hover:underline dark:text-teal-300"
              >
                {phoneDisplay}
              </a>{' '}
              ·{' '}
              <a
                href="https://www.dentaldiamondhn.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-teal-700 underline-offset-2 hover:underline dark:text-teal-300"
              >
                www.dentaldiamondhn.com
              </a>
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}