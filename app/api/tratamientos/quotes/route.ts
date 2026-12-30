
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createClerkClient } from '@clerk/backend';
import { createClient } from '@/lib/supabase/server';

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

function isDoctorAllowed(treatment: { doctor_id?: string | null }, userId: string): boolean {
  return treatment.doctor_id === null || treatment.doctor_id === userId;
}

const supabase = createClient();

// Prevent static generation for this API route
export const revalidate = 0;

export async function GET(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search');
    const especialidad = searchParams.get('especialidad');

    let query = supabase
      .from('tratamientos')
      .select('*')
      .eq('activo', true); // Only get active treatments

    // Doctor-scoped visibility: doctors see only their own treatments plus
    // global (doctor_id IS NULL) legacy treatments. Admin and tech_support see all.
    if (currentUser.role === 'doctor') {
      query = query.or(`doctor_id.is.null,doctor_id.eq.${currentUser.userId}`);
    }

    // Apply filters if provided
    if (search) {
      query = query.or(`nombre.ilike.%${search}%,codigo.ilike.%${search}%,especialidad.ilike.%${search}%`);
    }

    if (especialidad) {
      query = query.eq('especialidad', especialidad);
    }

    const { data: treatments, error } = await query.order('especialidad, nombre', { ascending: true });

    if (error) {
      console.error('Error fetching treatments for quotes:', error);
      // Check if it's a "relation does not exist" error
      if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
        console.log('tratamientos table does not exist, returning empty array');
        return NextResponse.json({ treatments: [] }, { headers: { 'Cache-Control': 'no-store' } });
      }
      return NextResponse.json({ error: 'Failed to fetch treatments' }, { status: 500 });
    }

    // Apply additional client-side filtering for doctors (belt and suspenders)
    let filteredTreatments = treatments || [];
    if (currentUser.role === 'doctor') {
      filteredTreatments = treatments.filter((t: any) => isDoctorAllowed(t, currentUser.userId));
    }

    // Get unique specialties for filtering
    const { data: specialtiesData, error: specialtiesError } = await supabase
      .from('tratamientos')
      .select('especialidad')
      .eq('activo', true);

    let specialties: string[] = [];
    if (!specialtiesError && specialtiesData) {
      specialties = [...new Set(specialtiesData.map(t => t.especialidad))].sort();
    }

    return NextResponse.json({ 
      treatments: filteredTreatments,
      specialties: specialties
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Error in GET /api/tratamientos/quotes:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
