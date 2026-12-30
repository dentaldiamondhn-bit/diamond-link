import { NextRequest, NextResponse } from 'next/server';
import { TreatmentService } from '@/services/treatmentService';

export async function GET(request: NextRequest) {
  try {
    const orders = await TreatmentService.getLaboratoriosOrders();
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
    const orderData = await request.json();

    const newOrder = await TreatmentService.createLaboratoriosOrder(orderData);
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
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') || '';

    const orderData = await request.json();
    const updatedOrder = await TreatmentService.updateLaboratoriosOrder(id, orderData);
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
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') || '';

    await TreatmentService.deleteLaboratoriosOrder(id);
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
