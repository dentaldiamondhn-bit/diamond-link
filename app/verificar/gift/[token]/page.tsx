import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getPublicGiftCertificateByToken } from '@/lib/giftCertificates/serverRepository';
import { PublicGiftCertificateCard } from '@/components/gift-certificates/PublicGiftCertificateCard';
import type { PublicGiftCertificate } from '@/lib/giftCertificates/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Verificar Tarjeta de Regalo | Clínica Dental Diamond',
};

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
    // Fail closed: invalid tokens, missing rows, and lookup errors all render
    // the same friendly not-found page without leaking internals.
    certificate = null;
  }

  if (!certificate) {
    notFound();
  }

  return <PublicGiftCertificateCard certificate={certificate} />;
}
