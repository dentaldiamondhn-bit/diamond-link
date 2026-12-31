import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createClerkClient } from '@clerk/backend';
import { createClient } from '@/lib/supabase/server';
import { getActiveClinicLocationForUser } from '@/lib/server/clinicLocation';

// Prevent static generation for this API route
export const revalidate = 0;

const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

async function getCurrentUser(): Promise<{ userId: string; role: string } | null> {
  try {
    const { userId } = await auth();
    if (!userId || !process.env.CLERK_SECRET_KEY) return null;
    const user = await clerk.users.getUser(userId);
    const role = (user.publicMetadata?.role || 'staff') as string;
    return { userId, role: role.toLowerCase() };
  } catch {
    return null;
  }
}

/** Doctor-scoped visibility rule applied server-side. */
function isDoctorAllowed(quote: { doctor_id?: string | null }, userId: string): boolean {
  return quote.doctor_id === null || quote.doctor_id === userId;
}

const supabase = createClient();

export async function GET(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const patient_id = searchParams.get('patient_id');

    if (!patient_id) {
      return NextResponse.json({ error: 'Patient ID is required' }, { status: 400 });
    }

    // Check for expired quotes and update their status
    const now = new Date().toISOString();
    await supabase
      .from('presupuestos')
      .update({ status: 'expired' })
      .eq('patient_id', patient_id)
      .eq('status', 'pending')
      .lt('expires_at', now);

    // Fetch quotes for patient
    let query = supabase
      .from('presupuestos')
      .select('*')
      .eq('patient_id', patient_id)
      .order('quote_date', { ascending: false });

    // Doctor-scoped visibility: doctors see only their own quotes plus
    // global (doctor_id IS NULL) legacy quotes. Admin and tech_support see all.
    if (currentUser.role === 'doctor') {
      query = query.or(`doctor_id.is.null,doctor_id.eq.${currentUser.userId}`);
    }

    const { data: quotes, error } = await query;

    if (error) {
      console.error('Error fetching quotes:', error);
      return NextResponse.json({ error: 'Failed to fetch quotes' }, { status: 500 });
    }

    return NextResponse.json({ quotes: quotes || [] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Error in GET /api/presupuestos:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admin, doctor, and tech_support may create quotes.
    if (!['admin', 'doctor', 'tech_support'].includes(currentUser.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const {
      patient_id,
      patient_name,
      treatment_description,
      notes,
      quote_date,
      items,
      total_amount,
      doctor_name
    } = body;

    // Validate required fields
    if (!patient_id || !patient_name || !items || !total_amount || !doctor_name) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Calculate expiration date from quote_date (or current date if no quote_date)
    const quoteDate = quote_date ? new Date(quote_date) : new Date();
    const expires_at = new Date(quoteDate.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString();

    // Use quote_date as created_at if provided (for legacy data), otherwise use current time
    const created_at = quote_date ? new Date(quote_date).toISOString() : new Date().toISOString();

    console.log('Creating quote with data:', {
      patient_id,
      patient_name,
      treatment_description,
      notes,
      quote_date,
      items,
      total_amount,
      doctor_name,
      expires_at,
      created_at
    });

    // Doctors can only create quotes owned by themselves.
    const insertData: any = {
      patient_id,
      patient_name,
      treatment_description: treatment_description && treatment_description.trim() ? treatment_description : null,
      notes: notes || null,
      quote_date: quote_date ? new Date(quote_date).toISOString() : new Date().toISOString(),
      items,
      total_amount,
      doctor_name,
      status: 'pending',
      expires_at,
      created_at,
    };

    if (currentUser.role === 'doctor') {
      insertData.doctor_id = currentUser.userId;
    }

    // Saved quotes are pinned to the clinic location active at creation time;
    // switching the active location later must not change this document.
    try {
      const clinicLocation = await getActiveClinicLocationForUser(currentUser.userId);
      insertData.clinic_location_id = clinicLocation?.id || null;
    } catch (clinicError) {
      console.error('Error resolving clinic location for quote:', clinicError);
      insertData.clinic_location_id = null;
    }

    const { data: quote, error } = await supabase
      .from('presupuestos')
      .insert([insertData])
      .select()
      .single();

    if (error) {
      console.error('Error creating quote:', error);
      console.error('Error details:', JSON.stringify(error, null, 2));
      return NextResponse.json({ 
        error: 'Failed to create quote',
        details: error.details || error.message 
      }, { status: 500 });
    }

    return NextResponse.json({ 
      message: 'Quote created successfully',
      quote 
    });
  } catch (error) {
    console.error('Error in POST /api/presupuestos:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { quote_id, status } = body;

    if (!quote_id || !status) {
      return NextResponse.json({ error: 'Quote ID and status are required' }, { status: 400 });
    }

    const updateData: any = { status };

    if (status === 'accepted') {
      updateData.accepted_at = new Date().toISOString();
    }

    let query = supabase
      .from('presupuestos')
      .update(updateData)
      .eq('id', quote_id);

    // Doctor-scoped visibility: doctors can only update their own quotes
    if (currentUser.role === 'doctor') {
      query = query.or(`doctor_id.is.null,doctor_id.eq.${currentUser.userId}`);
    }

    const { data: quote, error } = await query.select().single();

    if (error) {
      console.error('Error updating quote:', error);
      return NextResponse.json({ error: 'Failed to update quote' }, { status: 500 });
    }

    return NextResponse.json({ 
      message: 'Quote updated successfully',
      quote 
    });
  } catch (error) {
    console.error('Error in PUT /api/presupuestos:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
