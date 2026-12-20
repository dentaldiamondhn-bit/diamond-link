import { NextRequest, NextResponse } from 'next/server';
import { getPublicGiftCertificateByToken } from '@/lib/giftCertificates/serverRepository';
import { toGiftCertificateHttpError } from '@/lib/giftCertificates/errors';

export const dynamic = 'force-dynamic';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const certificate = await getPublicGiftCertificateByToken(token);

    if (!certificate) {
      return NextResponse.json({ error: 'Tarjeta de regalo no encontrada' }, { status: 404 });
    }

    return NextResponse.json({ certificate });
  } catch (error) {
    const { status, message } = toGiftCertificateHttpError(error, true);
    return NextResponse.json({ error: message }, { status });
  }
}
