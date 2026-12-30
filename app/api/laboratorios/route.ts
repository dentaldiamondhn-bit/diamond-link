import { NextRequest, NextResponse } from 'next/server';
import { TreatmentService } from '@/services/treatmentService';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search');

    if (search) {
      const laboratorios = await TreatmentService.searchLaboratorios(search);
      return NextResponse.json(laboratorios, { headers: { 'Cache-Control': 'no-store' } });
    } else {
      const laboratorios = await TreatmentService.getLaboratorios();
      return NextResponse.json(laboratorios, { headers: { 'Cache-Control': 'no-store' } });
    }
  } catch (error) {
    console.error('Error in GET /api/laboratorios:', error);
    if (error instanceof Error && error.message.includes('does not exist')) {
      return NextResponse.json([], { status: 200, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json(
      {
        error: 'Failed to fetch laboratorios',
        message: error instanceof Error ? error.message : 'Unknown error',
        details: error
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const laboratorioData = await request.json();

    const newLaboratorio = await TreatmentService.createLaboratorio(laboratorioData);
    return NextResponse.json(newLaboratorio, { status: 201 });
  } catch (error) {
    console.error('Error in POST /api/laboratorios:', error);
    return NextResponse.json(
      {
        error: 'Failed to create laboratorio',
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

    const laboratorioData = await request.json();
    const updatedLaboratorio = await TreatmentService.updateLaboratorio(id, laboratorioData);
    return NextResponse.json(updatedLaboratorio);
  } catch (error) {
    console.error('Error in PUT /api/laboratorios:', error);
    return NextResponse.json(
      {
        error: 'Failed to update laboratorio',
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

    await TreatmentService.deleteLaboratorio(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/laboratorios:', error);
    return NextResponse.json(
      {
        error: 'Failed to delete laboratorio',
        message: error instanceof Error ? error.message : 'Unknown error',
        details: error
      },
      { status: 500 }
    );
  }
}
