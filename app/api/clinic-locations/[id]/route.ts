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

/** GET /api/clinic-locations/[id] — get one clinic location (authenticated users). */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const supabase = createServerServiceClient();
  const { data, error } = await supabase
    .from('clinic_locations')
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: 'Clinic location not found' }, { status: 404 });
  }

  return NextResponse.json({ location: data });
}

/** PATCH /api/clinic-locations/[id] — update a clinic location (Administrador only). */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (gate.ok === false) return gate.response;

  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const patch = body as Record<string, unknown>;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return NextResponse.json({ error: 'Body must be an object' }, { status: 400 });
  }

  const updatable: Record<string, unknown> = {};
  const allowed: (keyof Record<string, unknown>)[] = [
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
  ];

  for (const key of allowed) {
    if (key in patch) {
      updatable[key] = patch[key];
    }
  }

  if (Object.keys(updatable).length === 0) {
    return NextResponse.json({ error: 'No updatable fields provided' }, { status: 400 });
  }

  if ('name' in updatable && (typeof updatable.name !== 'string' || !updatable.name.trim())) {
    return NextResponse.json({ error: 'name must be a non-empty string' }, { status: 400 });
  }
  if (
    'phone_country' in updatable &&
    typeof updatable.phone_country !== 'string'
  ) {
    return NextResponse.json({ error: 'phone_country must be a string' }, { status: 400 });
  }

  const supabase = createServerServiceClient();
  const { data, error } = await supabase
    .from('clinic_locations')
    .update({ ...updatable, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select(COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: 'Clinic location not found' }, { status: 404 });
  }

  return NextResponse.json({ location: data });
}

/** DELETE /api/clinic-locations/[id] — soft-delete (is_active = false) (Administrador only). */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (gate.ok === false) return gate.response;

  const { id } = await params;
  const supabase = createServerServiceClient();
  const { error } = await supabase
    .from('clinic_locations')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .limit(1);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
