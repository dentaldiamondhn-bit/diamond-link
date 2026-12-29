import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createClerkClient } from '@clerk/backend';
import { TreatmentService } from '@/services/treatmentService';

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

async function authorizeTreatmentAccess(
  currentUser: { userId: string; role: string },
  treatment: { doctor_id?: string | null } | null
): Promise<boolean> {
  if (!treatment) return false;
  // Admin and tech_support see any treatment.
  if (currentUser.role === 'admin' || currentUser.role === 'tech_support') {
    return true;
  }
  // Doctors only see their own treatments or global (doctor_id IS NULL) ones.
  if (currentUser.role === 'doctor') {
    return treatment.doctor_id === null || treatment.doctor_id === currentUser.userId;
  }
  return false;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: rawId } = await params;
    const id = parseInt(rawId);
    const treatment = await TreatmentService.getTreatmentById(id);

    if (!authorizeTreatmentAccess(currentUser, treatment)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.json(treatment);
  } catch (error) {
    console.error('Error in GET /api/tratamientos/[id]:', error);
    return NextResponse.json({ error: 'Failed to fetch treatment' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: rawId } = await params;
    const id = parseInt(rawId);
    const updates = await request.json();

    const existing = await TreatmentService.getTreatmentById(id);
    if (!authorizeTreatmentAccess(currentUser, existing)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Doctors cannot reassign ownership of a treatment.
    if (currentUser.role === 'doctor') {
      delete updates.doctor_id;
    }

    const updatedTreatment = await TreatmentService.updateTreatment(id, updates);
    return NextResponse.json(updatedTreatment);
  } catch (error) {
    console.error('Error in PUT /api/tratamientos/[id]:', error);
    return NextResponse.json({ error: 'Failed to update treatment' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: rawId } = await params;
    const id = parseInt(rawId);
    const existing = await TreatmentService.getTreatmentById(id);

    if (!authorizeTreatmentAccess(currentUser, existing)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await TreatmentService.deleteTreatment(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/tratamientos/[id]:', error);
    return NextResponse.json({ error: 'Failed to delete treatment' }, { status: 500 });
  }
}
