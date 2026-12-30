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

/** Doctor-scoped visibility rule applied server-side. */
function isDoctorAllowed(order: { doctor_id?: string | null }, userId: string): boolean {
  return order.doctor_id === null || order.doctor_id === userId;
}

export async function GET(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const orders = await TreatmentService.getLaboratoriosOrders({
      doctorId: currentUser.role === 'doctor' ? currentUser.userId : undefined,
      role: currentUser.role,
    });

    // Enforce per-doctor gating for doctors. Admin and tech_support see all.
    if (currentUser.role === 'doctor') {
      const filtered = orders.filter((o: any) => isDoctorAllowed(o, currentUser.userId));
      return NextResponse.json(filtered, { headers: { 'Cache-Control': 'no-store' } });
    }

    return NextResponse.json(orders, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Error in GET /api/laboratorios-ordenes:', error);
    if (error instanceof Error && error.message.includes('does not exist')) {
      return NextResponse.json([], { status: 200, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json(
      {
        error: 'Failed to fetch laboratorio orders',
        message: error instanceof Error ? error.message : 'Unknown error',
        details: error
      },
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

    // Only admin, doctor, and tech_support may create laboratory orders.
    if (!['admin', 'doctor', 'tech_support'].includes(currentUser.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const orderData = await request.json();

    // Doctors can only create orders owned by themselves.
    if (currentUser.role === 'doctor') {
      orderData.doctor_id = currentUser.userId;
    }

    const newOrder = await TreatmentService.createLaboratoriosOrder(orderData, currentUser.role === 'doctor' ? currentUser.userId : undefined);
    return NextResponse.json(newOrder, { status: 201 });
  } catch (error) {
    console.error('Error in POST /api/laboratorios-ordenes:', error);
    return NextResponse.json(
      {
        error: 'Failed to create laboratorio order',
        message: error instanceof Error ? error.message : 'Unknown error',
        details: error
      },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') || '';

    const orderData = await request.json();
    const updatedOrder = await TreatmentService.updateLaboratoriosOrder(id, orderData, currentUser.role === 'doctor' ? currentUser.userId : undefined, currentUser.role);
    return NextResponse.json(updatedOrder);
  } catch (error) {
    console.error('Error in PUT /api/laboratorios-ordenes:', error);
    return NextResponse.json(
      {
        error: 'Failed to update laboratorio order',
        message: error instanceof Error ? error.message : 'Unknown error',
        details: error
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') || '';

    await TreatmentService.deleteLaboratoriosOrder(id, currentUser.role === 'doctor' ? currentUser.userId : undefined, currentUser.role);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/laboratorios-ordenes:', error);
    return NextResponse.json(
      {
        error: 'Failed to delete laboratorio order',
        message: error instanceof Error ? error.message : 'Unknown error',
        details: error
      },
      { status: 500 }
    );
  }
}
