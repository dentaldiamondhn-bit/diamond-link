import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/apiClerk';
import { issueGiftCertificateSchema } from '@/lib/giftCertificates/validation';
import { listGiftCertificates, issueGiftCertificate } from '@/lib/giftCertificates/serverRepository';
import { toGiftCertificateHttpError } from '@/lib/giftCertificates/errors';

export const dynamic = 'force-dynamic';

export async function GET() {
  const gate = await requireAdmin();
  if (gate.ok === false) return gate.response;

  try {
    const certificates = await listGiftCertificates();
    return NextResponse.json({ certificates });
  } catch (error) {
    const { status, message } = toGiftCertificateHttpError(error);
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.ok === false) return gate.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = issueGiftCertificateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Datos de la tarjeta de regalo inválidos' }, { status: 400 });
    }

    const certificate = await issueGiftCertificate(parsed.data, gate.userId);
    return NextResponse.json({ certificate }, { status: 201 });
  } catch (error) {
    const { status, message } = toGiftCertificateHttpError(error);
    return NextResponse.json({ error: message }, { status });
  }
}
