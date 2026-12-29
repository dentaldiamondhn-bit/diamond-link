import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createClerkClient } from '@clerk/backend';
import { TreatmentService } from '@/services/treatmentService';
import { Treatment } from '@/types/treatment';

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
function isDoctorAllowed(treatment: { doctor_id?: string | null }, userId: string): boolean {
  return treatment.doctor_id === null || treatment.doctor_id === userId;
}

export async function GET(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search');

    let treatments;
    if (search) {
      treatments = await TreatmentService.searchTreatments(search);
    } else {
      treatments = await TreatmentService.getTreatments({
        doctorId: currentUser.role === 'doctor' ? currentUser.userId : undefined,
        role: currentUser.role,
      });
    }

    // Enforce per-doctor gating for doctors. Admin and tech_support see all.
    if (currentUser.role === 'doctor') {
      treatments = treatments.filter((t: Treatment) => isDoctorAllowed(t, currentUser.userId));
    }

    return NextResponse.json(treatments);
  } catch (error) {
    console.error('Error in GET /api/tratamientos:', error);
    return NextResponse.json(
      { error: 'Failed to fetch treatments', message: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admin, doctor, and tech_support may create treatments.
    if (!['admin', 'doctor', 'tech_support'].includes(currentUser.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const treatmentData = await request.json();

    // Generate code if not provided
    if (!treatmentData.codigo) {
      const timestamp = Date.now().toString().slice(-3);
      treatmentData.codigo = `T${timestamp}`;
    }

    // Doctors can only create treatments owned by themselves.
    if (currentUser.role === 'doctor') {
      treatmentData.doctor_id = currentUser.userId;
    }

    const newTreatment = await TreatmentService.createTreatment(treatmentData);
    return NextResponse.json(newTreatment, { status: 201 });
  } catch (error) {
    console.error('Error in POST /api/tratamientos:', error);
    return NextResponse.json(
      { error: 'Failed to create treatment', message: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
