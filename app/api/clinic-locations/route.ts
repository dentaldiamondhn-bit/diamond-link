import { NextRequest, NextResponse } from 'next/server';
import { createServerServiceClient } from '@/lib/supabase/server';
import { auth } from '@clerk/nextjs/server';
import { requireAdmin } from '@/lib/apiClerk';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COLUMNS = [
  'id',
  'name',
  'address',
  'phone_country',
  'phone_number',
  'logo_url',
  'logo_dark_url',
  'cubicles',
  'business_hours',
  'rtn',
  'is_active',
  'created_at',
  'updated_at',
].join(',');

/** GET /api/clinic-locations — list all clinic locations (authenticated users). */
export async function GET() {
  const session = await auth();
  if (!session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createServerServiceClient();
  const { data, error } = await supabase
    .from('clinic_locations')
    .select(COLUMNS)
    .order('name', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ locations: (data as any[]) ?? [] });
}

/** POST /api/clinic-locations — create a clinic location (Administrador only). */
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.ok === false) return gate.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return NextResponse.json({ error: 'Body must be an object' }, { status: 400 });
  }
  if (typeof input.name !== 'string' || !input.name.trim()) {
    return NextResponse.json({ error: 'name is required' }, { status: 400 });
  }

  const phoneCountry = typeof input.phone_country === 'string' ? input.phone_country : '+504';
  const cubicles = Array.isArray(input.cubicles) ? input.cubicles : [
    { id: 1, name: 'Cubículo 1', color: '#06b6d4', is_active: true },
  ];

  const payload: Record<string, unknown> = {
    name: input.name.trim(),
    address: typeof input.address === 'string' ? input.address : null,
    phone_country: phoneCountry,
    phone_number:
      typeof input.phone_number === 'string' ? input.phone_number : null,
    logo_url: typeof input.logo_url === 'string' ? input.logo_url : null,
    logo_dark_url:
      typeof input.logo_dark_url === 'string' ? input.logo_dark_url : null,
    cubicles,
    business_hours:
      input.business_hours !== null && input.business_hours !== undefined
        ? input.business_hours
        : null,
    rtn: typeof input.rtn === 'string' ? input.rtn : null,
    is_active: input.is_active !== false,
  };

  const supabase = createServerServiceClient();
  const { data, error } = await supabase
    .from('clinic_locations')
    .insert(payload)
    .select(COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ location: data }, { status: 201 });
}
