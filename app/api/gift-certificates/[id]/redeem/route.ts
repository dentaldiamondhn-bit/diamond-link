import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/apiClerk';
import { redeemGiftCertificateSchema } from '@/lib/giftCertificates/validation';
import { redeemGiftCertificate } from '@/lib/giftCertificates/serverRepository';
import { toGiftCertificateHttpError } from '@/lib/giftCertificates/errors';

export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (gate.ok === false) return gate.response;

  try {
    const { id } = await params;
    if (!UUID_PATTERN.test(id)) {
      return NextResponse.json({ error: 'Datos de canje inválidos' }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsed = redeemGiftCertificateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Datos de canje inválidos' }, { status: 400 });
    }

    const result = await redeemGiftCertificate(id, parsed.data, gate.userId);
    return NextResponse.json({ result });
  } catch (error) {
    const { status, message } = toGiftCertificateHttpError(error);
    return NextResponse.json({ error: message }, { status });
  }
}
