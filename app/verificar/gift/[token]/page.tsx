import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getPublicGiftCertificateByToken } from '@/lib/giftCertificates/serverRepository';
import { PublicGiftCertificateCard } from '@/components/gift-certificates/PublicGiftCertificateCard';
import type { PublicGiftCertificate } from '@/lib/giftCertificates/types';
import { getClinicLocationForCertificate } from '@/lib/server/clinicLocation';
import { getClinicName } from '@/lib/clinicDisplay';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  let clinicName = '';
  try {
    const cert = await getPublicGiftCertificateByToken(token);
    if (cert) {
      const location = await getClinicLocationForCertificate(cert);
      clinicName = getClinicName(location);
    }
  } catch {
    // Fall back to a generic title.
  }
  return {
    title: clinicName ? `Verificar Tarjeta de Regalo | ${clinicName}` : 'Verificar Tarjeta de Regalo',
  };
}

export default async function VerificarGiftCertificatePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  let certificate: PublicGiftCertificate | null = null;
  try {
    certificate = await getPublicGiftCertificateByToken(token);
  } catch {
    certificate = null;
  }

  if (!certificate) {
    notFound();
  }

  let location = null;
  try {
    location = await getClinicLocationForCertificate(certificate);
  } catch {
    // Use defaults
  }

  return (
    <PublicGiftCertificateCard
      certificate={certificate}
      location={location}
      termsHref={`/verificar/gift/terminos?token=${encodeURIComponent(token)}`}
    />
  );
}
