import { NextRequest, NextResponse } from 'next/server';
import { PaymentService } from '@/services/paymentService';
import { isPayoutMethod, parseFeeSplitPayoutUpdate } from '@/lib/feeSplitPayout';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const tratamientoCompletadoId = searchParams.get('tratamiento_completado_id');
    const action = searchParams.get('action');

    if (action === 'treating_doctors') {
      if (!tratamientoCompletadoId) {
        return NextResponse.json(
          { error: 'tratamiento_completado_id is required' },
          { status: 400 }
        );
      }
      const doctors = await PaymentService.getTreatingDoctorsForTreatment(tratamientoCompletadoId);
      return NextResponse.json(doctors);
    }

    if (!tratamientoCompletadoId) {
      return NextResponse.json(
        { error: 'tratamiento_completado_id is required' },
        { status: 400 }
      );
    }

    const payments = await PaymentService.getPaymentsByTreatmentId(tratamientoCompletadoId);
    return NextResponse.json(payments);
  } catch (error) {
    console.error('Error in GET /api/payments:', error);
    return NextResponse.json(
      { error: 'Failed to fetch payments' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Validate required fields
    const requiredFields = ['tratamiento_completado_id', 'monto_pago', 'metodo_pago'];
    for (const field of requiredFields) {
      if (!body[field]) {
        return NextResponse.json(
          { error: `Missing required field: ${field}` },
          { status: 400 }
        );
      }
    }

    // Validate payment amount
    if (body.monto_pago <= 0) {
      return NextResponse.json(
        { error: 'Payment amount must be greater than 0' },
        { status: 400 }
      );
    }

    // Validate fee splits if provided; keep them out of the payments row
    const { fee_splits: feeSplits, ...paymentData } = body;
    if (feeSplits && feeSplits.length > 0) {
      // Validate each split
      for (const split of feeSplits) {
        if (!split.doctor_id || !split.doctor_name) {
          return NextResponse.json(
            { error: 'Each fee split must have doctor_id and doctor_name' },
            { status: 400 }
          );
        }
        if (split.specialist_amount_hnl < 0 || split.clinic_amount_hnl < 0) {
          return NextResponse.json(
            { error: 'Split amounts cannot be negative' },
            { status: 400 }
          );
        }
        if (split.percentage < 0 || split.percentage > 100) {
          return NextResponse.json(
            { error: 'Percentage must be between 0 and 100' },
            { status: 400 }
          );
        }
        if (!['percentage', 'fixed_amount'].includes(split.split_mode)) {
          return NextResponse.json(
            { error: 'Split mode must be "percentage" or "fixed_amount"' },
            { status: 400 }
          );
        }
        if (!isPayoutMethod(split.payout_method)) {
          return NextResponse.json(
            { error: 'Payout method must be "efectivo", "transferencia", or "pendiente"' },
            { status: 400 }
          );
        }
        const payoutUpdate = parseFeeSplitPayoutUpdate({
          payout_status: split.payout_status,
          payout_method: split.payout_method,
          notes: split.notes,
        });
        if ('error' in payoutUpdate) {
          return NextResponse.json({ error: payoutUpdate.error }, { status: 400 });
        }
      }
    }

    const result = await PaymentService.addPayment(paymentData, feeSplits);
    return NextResponse.json(result);
  } catch (error) {
    console.error('Error in POST /api/payments:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to add payment' },
      { status: 500 }
    );
  }
}
