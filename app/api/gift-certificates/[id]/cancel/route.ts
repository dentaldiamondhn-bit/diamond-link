import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/apiClerk';
import { cancelGiftCertificateSchema } from '@/lib/giftCertificates/validation';
import { cancelGiftCertificate } from '@/lib/giftCertificates/serverRepository';
import { toGiftCertificateHttpError } from '@/lib/giftCertificates/errors';

export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (gate.ok === false) return gate.response;

  try {
    const { id } = await params;
    if (!UUID_PATTERN.test(id)) {
      return NextResponse.json({ error: 'Tarjeta de regalo no encontrada' }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const parsed = cancelGiftCertificateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Motivo de cancelación inválido' }, { status: 400 });
    }

    const certificate = await cancelGiftCertificate(id, gate.userId, parsed.data.reason);
    return NextResponse.json({ certificate });
  } catch (error) {
    const { status, message } = toGiftCertificateHttpError(error);
    return NextResponse.json({ error: message }, { status });
  }
}
