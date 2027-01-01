import { supabase } from '../lib/supabase';
import { Currency } from '../utils/currencyUtils';
import { currencyConversionService, ConversionResult } from './currencyConversionService';
import { PatientCreditService, PatientCreditSummary, PatientCredit } from './patientCreditService';
import { ReportsService } from './reportsService';
import {
  PaymentProcessingMode,
  processPaymentWithAdvance
} from './paymentAdvance';
import {
  resolvePayoutMethodForDisplay,
  type PayoutMethod,
  type PayoutStatus,
} from '../lib/feeSplitPayout';
import type {
  CatalogFeeSplitRule,
  RecordedFeeSplit,
  TreatmentDoctorInfo,
  TreatmentProcedureLine,
} from '../lib/payments/computeTreatmentFeeSplits';

export type { PayoutMethod, PayoutStatus } from '../lib/feeSplitPayout';

export interface Payment {
  id: string;
  tratamiento_completado_id: string | null;
  paciente_id?: string;
  monto_pago: number;
  moneda: Currency;
  monto_original?: number;
  moneda_original?: Currency;
  monto_convertido?: number;
  moneda_conversion?: Currency;
  tasa_conversion?: number;
  fecha_pago: string;
  metodo_pago: string;
  notas_pago?: string;
  creado_por?: string;
  creado_en: string;
  actualizado_en: string;
  fee_splits?: DoctorFeeSplit[];
}

export interface PaymentSummary {
  monto_pagado: number;
  saldo_pendiente: number;
  estado_pago: 'pendiente' | 'parcialmente_pagado' | 'pagado';
  pagos: Payment[];
  moneda_principal?: Currency;
  total_tratamiento?: number;
  credito_disponible?: PatientCreditSummary;
}

export interface AdvancePaymentInfo {
  monto: number;
  moneda: Currency;
  credito: PatientCredit;
}

export interface AddPaymentResult {
  payment: Payment | null;
  advance: AdvancePaymentInfo | null;
  cashEntryCreated: boolean;
  mode: PaymentProcessingMode;
}

export interface TreatmentFeeSplitContext {
  totalFinal: number;
  totalOriginal: number;
  saldoPendienteHnl: number | null;
  procedures: TreatmentProcedureLine[];
  doctors: TreatmentDoctorInfo[];
  catalogRules: CatalogFeeSplitRule[];
  existingSplits: RecordedFeeSplit[];
}

// Doctor Fee Split types
export type SplitMode = 'percentage' | 'fixed_amount';

export interface DoctorFeeSplitInput {
  doctor_id: string;
  doctor_name: string;
  split_mode: SplitMode;
  percentage: number;
  specialist_amount_hnl: number;
  clinic_amount_hnl: number;
  payout_status: PayoutStatus;
  payout_method: PayoutMethod;
  notes?: string;
}

export interface DoctorFeeSplit {
  id: string;
  payment_id: string;
  tratamiento_completado_id: string | null;
  doctor_id: string;
  doctor_name: string;
  split_mode: SplitMode;
  percentage: number;
  specialist_amount_hnl: number;
  clinic_amount_hnl: number;
  payout_status: PayoutStatus;
  payout_method: PayoutMethod;
  paid_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export class PaymentService {
  /**
   * Centralized: Calculate payment status from total and paid amounts
   */
  static calculatePaymentStatus(totalFinal: number, totalPaid: number): 'pendiente' | 'parcialmente_pagado' | 'pagado' {
    if (totalFinal <= 0) return 'pagado';
    if (totalPaid >= totalFinal) return 'pagado';
    if (totalPaid > 0) return 'parcialmente_pagado';
    return 'pendiente';
  }

  /**
   * Centralized: Calculate pending balance (never negative)
   */
  static calculatePendingBalance(totalFinal: number, totalPaid: number): number {
    return Math.max(0, totalFinal - totalPaid);
  }
  // Get all payments for a completed treatment
  static async getPaymentsByTreatmentId(tratamientoCompletadoId: string): Promise<Payment[]> {
    try {
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('tratamiento_completado_id', tratamientoCompletadoId)
        .order('fecha_pago', { ascending: false });

      if (error) {
        console.error('Error fetching payments:', error);
        throw error;
      }

      const payments = (data || []) as Payment[];
      if (payments.length === 0) return payments;

      const paymentIds = payments.map((payment) => payment.id);
      const { data: splitRows, error: splitError } = await supabase
        .from('doctor_fee_splits')
        .select('*')
        .in('payment_id', paymentIds)
        .order('created_at', { ascending: true });

      if (splitError) {
        if (splitError.code === '42P01') {
          console.warn('doctor_fee_splits table not found; returning payments without fee splits');
          return payments.map((payment) => ({ ...payment, fee_splits: [] }));
        }
        console.error('Error fetching fee splits for payments:', splitError);
        throw splitError;
      }

      const splitsByPayment = new Map<string, DoctorFeeSplit[]>();
      for (const row of splitRows || []) {
        const split = this.normalizeFeeSplitRow(row);
        const list = splitsByPayment.get(split.payment_id) || [];
        list.push(split);
        splitsByPayment.set(split.payment_id, list);
      }

      return payments.map((payment) => ({
        ...payment,
        fee_splits: splitsByPayment.get(payment.id) || [],
      }));
    } catch (error) {
      console.error('Unexpected error fetching payments:', error);
      throw error;
    }
  }

  // Get all standalone advance payments for a patient (no treatment linked)
  static async getAdvancePaymentsByPatientId(pacienteId: string): Promise<Payment[]> {
    try {
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('paciente_id', pacienteId)
        .is('tratamiento_completado_id', null)
        .order('fecha_pago', { ascending: false });

      if (error) {
        console.error('Error fetching advance payments:', error);
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Unexpected error fetching advance payments:', error);
      throw error;
    }
  }

  // Add a new payment with automatic currency conversion.
  // The full amount received is recorded as a cash entry on the receipt date;
  // any overpayment is captured automatically as a patient credit by the DB
  // trigger `handle_overpayment_credit` and surfaced in the result for the UI.
  static async addPayment(
    payment: Omit<Payment, 'id' | 'creado_en' | 'actualizado_en' | 'monto_original' | 'moneda_original' | 'monto_convertido' | 'moneda_conversion' | 'tasa_conversion'>,
    treatmentCurrency?: Currency,
    feeSplits?: Array<{
      doctor_id: string;
      doctor_name: string;
      split_mode: 'percentage' | 'fixed_amount';
      percentage: number;
      specialist_amount_hnl: number;
      clinic_amount_hnl: number;
      payout_status: PayoutStatus;
      payout_method: PayoutMethod;
      notes?: string;
    }>,
    applicablePaymentHnl?: number
  ): Promise<AddPaymentResult> {
    try {
      let treatmentPacienteId: string | null = null;

      const processed = await processPaymentWithAdvance<Payment, PatientCredit>(
        {
          getTreatment: async (tratamientoCompletadoId: string) => {
            const { data, error } = await supabase
              .from('tratamientos_completados')
              .select('id, total_final, moneda, paciente_id')
              .eq('id', tratamientoCompletadoId)
              .maybeSingle();

            if (error) {
              console.error('Error fetching treatment for payment:', error);
              return null;
            }
            if (!data) return null;

            treatmentPacienteId = data.paciente_id ?? null;

            return {
              id: data.id,
              total_final: Number(data.total_final) || 0,
              moneda: data.moneda,
              paciente_id: data.paciente_id
            };
          },
          getExistingPayments: async (tratamientoCompletadoId: string) => {
            const { data, error } = await supabase
              .from('payments')
              .select('monto_pago, monto_convertido')
              .eq('tratamiento_completado_id', tratamientoCompletadoId);

            if (error) {
              console.error('Error fetching existing payments for split:', error);
              return null;
            }
            return data || [];
          },
          insertPayment: async (row: Record<string, any>) => {
            const paymentRow = { ...row };
            delete paymentRow.fee_splits;
            // Populate paciente_id from the linked treatment so treatment-linked
            // payments carry the patient directly (not only via a join).
            if (treatmentPacienteId && paymentRow.paciente_id == null) {
              paymentRow.paciente_id = treatmentPacienteId;
            }
            const { data, error } = await supabase
              .from('payments')
              .insert([paymentRow])
              .select()
              .single();

            if (error) {
              console.error('Error adding payment:', error);
              throw error;
            }
            return data as Payment;
          },
          fetchAdvanceCredit: async (input) =>
            PatientCreditService.getCreditByPaymentId(input.origen_pago_id),
          convertAmount: async (amount: number, from: string, to: string) => {
            try {
              const conversion: ConversionResult = await currencyConversionService.convertAmount(amount, from, to);
              return {
                convertedAmount: conversion.convertedAmount,
                exchangeRate: conversion.exchangeRate
              };
            } catch (conversionError) {
              console.warn('Currency conversion failed:', conversionError);
              return null;
            }
          }
        },
        payment as any,
        treatmentCurrency
      );

      // After payment is created, insert fee splits if provided
      if (processed.payment && feeSplits && feeSplits.length > 0) {
        // Calculate payment amount in HNL using same logic as ReportsService,
        // reading conversion fields off the persisted payment row.
        const paymentHnl = this.paymentToHNL(
          processed.payment.monto_pago,
          processed.payment.moneda,
          processed.payment.monto_convertido,
          processed.payment.moneda_conversion,
          processed.payment.tasa_conversion
        );

        // Prepare fee splits for insertion
        const splitsToInsert = feeSplits.map(split => ({
          doctor_id: split.doctor_id,
          doctor_name: split.doctor_name,
          split_mode: split.split_mode,
          percentage: split.percentage,
          specialist_amount_hnl: split.specialist_amount_hnl,
          clinic_amount_hnl: split.clinic_amount_hnl,
          payout_status: split.payout_status,
          payout_method: split.payout_method,
          notes: split.notes,
          tratamiento_completado_id: payment.tratamiento_completado_id
        }));

        const hasApplicableBase = applicablePaymentHnl !== undefined
          && applicablePaymentHnl !== null
          && Number.isFinite(Number(applicablePaymentHnl));
        const splitPaymentHnl = hasApplicableBase
          ? Math.min(paymentHnl, Math.max(0, Number(applicablePaymentHnl)))
          : paymentHnl;

        await this.insertFeeSplits(processed.payment.id, splitPaymentHnl, splitsToInsert);
      }

      return {
        payment: processed.payment,
        advance: processed.advance
          ? {
              monto: processed.advance.monto,
              moneda: processed.advance.moneda as Currency,
              credito: processed.advance.credit
            }
          : null,
        cashEntryCreated: Boolean(processed.payment),
        mode: processed.mode
      };
    } catch (error) {
      console.error('Unexpected error adding payment:', error);
      throw error;
    }
  }

  /**
   * Register a standalone "Pago Adelantado" for a patient — the money is recorded
   * as a cash payment on the receipt date (it counts as income now, cash-basis)
   * and the FULL amount is stored as a patient credit (saldo positivo) available
   * to be applied against a future treatment.
   *
   * No completed treatment is required: the payment is stored with
   * tratamiento_completado_id = NULL and paciente_id set, and the credit is
   * created here (the DB overpayment trigger only creates credits for
   * treatment-linked overpayments).
   */
  static async addAdvancePayment(
    input: {
      paciente_id: string;
      monto_pago: number;
      moneda: Currency;
      metodo_pago: string;
      notas_pago?: string;
    }
  ): Promise<{ payment: Payment; credit: PatientCredit }> {
    try {
      if (!input.paciente_id) {
        throw new Error('Se requiere el paciente para registrar el pago adelantado');
      }
      const monto = Number(input.monto_pago) || 0;
      if (monto <= 0) {
        throw new Error('El monto del pago adelantado debe ser mayor que cero');
      }

      const now = new Date().toISOString();
      const notas = input.notas_pago || 'Pago adelantado (sin tratamiento asociado)';

      const { data: payment, error: paymentError } = await supabase
        .from('payments')
        .insert([{
          tratamiento_completado_id: null,
          paciente_id: input.paciente_id,
          monto_pago: monto,
          moneda: input.moneda,
          metodo_pago: input.metodo_pago,
          notas_pago: notas,
          fecha_pago: now,
          creado_por: 'system',
          creado_en: now,
          actualizado_en: now
        }])
        .select()
        .single();

      if (paymentError) {
        console.error('Error adding advance payment:', paymentError);
        throw paymentError;
      }

      const { data: credit, error: creditError } = await supabase
        .from('patient_credits')
        .insert([{
          paciente_id: input.paciente_id,
          monto,
          moneda: input.moneda,
          estado: 'disponible',
          origen_pago_id: payment.id,
          notas,
          creado_en: now,
          actualizado_en: now
        }])
        .select()
        .single();

      if (creditError) {
        console.error('Error creating advance credit:', creditError);
        throw creditError;
      }

      return { payment, credit };
    } catch (error) {
      console.error('Unexpected error adding advance payment:', error);
      throw error;
    }
  }

  // Update a payment
  static async updatePayment(id: string, updates: Partial<Payment>): Promise<Payment> {
    try {
      const { data, error } = await supabase
        .from('payments')
        .update({
          ...updates,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('Error updating payment:', error);
        throw error;
      }

      return data;
    } catch (error) {
      console.error('Unexpected error updating payment:', error);
      throw error;
    }
  }

  // Delete a payment
  static async deletePayment(id: string): Promise<void> {
    try {
      // First confirm the payment exists
      const { data: existing, error: selectError } = await supabase
        .from('payments')
        .select('id')
        .eq('id', id)
        .maybeSingle();

      if (selectError) {
        console.error('Error checking payment:', selectError);
        throw selectError;
      }

       if (!existing) {
         console.warn('Attempted to delete payment that does not exist:', id);
         return;
       }

      // Clean up associated patient credits BEFORE deleting the payment row.
      // The payments->patient_credits FK uses ON DELETE SET NULL, so once the
      // payment is gone the credit's origen/usado reference is nulled and the
      // DB cleanup trigger can no longer match it, leaving orphaned credits.
      //  - Credits generated by this payment (overpayment/advance origin) are
      //    deleted: the money they represented no longer exists. Must run while
      //    origen_pago_id still points at this payment.
      //  - Credits consumed by this saldo-positivo payment are released back to
      //    "disponible" (that overpayment still belongs to the patient).
      const { error: releaseError } = await supabase
        .from('patient_credits')
        .update({ estado: 'disponible', usado_en_pago_id: null, actualizado_en: new Date().toISOString() })
        .eq('usado_en_pago_id', id)
        .eq('estado', 'usado');

      if (releaseError) {
        console.error('Error releasing consumed patient credits:', releaseError);
        throw releaseError;
      }

      const { error: deleteCreditsError } = await supabase
        .from('patient_credits')
        .delete()
        .eq('origen_pago_id', id);

      if (deleteCreditsError) {
        console.error('Error deleting generated patient credits:', deleteCreditsError);
        throw deleteCreditsError;
      }

      // Delete fee splits for this payment
      await this.deleteFeeSplitsForPayment(id);


      // Now delete it
      const { error } = await supabase
        .from('payments')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Supabase delete error:', error);
        throw error;
      }

      // Verify deletion by trying to select again
      const { data: check, error: checkError } = await supabase
        .from('payments')
        .select('id')
        .eq('id', id)
        .maybeSingle();

      if (checkError) {
        console.error('Error verifying payment deletion:', checkError);
      }

      if (check) {
        throw new Error('Payment deletion failed - payment still exists');
      }
    } catch (error) {
      console.error('Unexpected error deleting payment:', error);
      throw error;
    }
  }

  // Get payment summary for a treatment
  static async getPaymentSummary(tratamientoCompletadoId: string): Promise<PaymentSummary> {
    try {
      const { data: treatment } = await supabase
        .from('tratamientos_completados')
        .select('total_final, moneda, monto_pagado, estado_pago, saldo_pendiente, paciente_id')
        .eq('id', tratamientoCompletadoId)
        .single();

      const payments = await this.getPaymentsByTreatmentId(tratamientoCompletadoId);

      // Calculate cash-only paid amount (exclude saldo_positivo credit applications)
      const cashPaid = payments.reduce((sum, p) => {
        if (String(p.metodo_pago || '').toLowerCase() === 'saldo_positivo') return sum;
        const amt = parseFloat((p.monto_convertido ?? p.monto_pago).toString());
        return sum + (isNaN(amt) ? 0 : amt);
      }, 0);
      const totalPaid = cashPaid || treatment?.monto_pagado || 0;
      const totalFinal = treatment?.total_final || 0;
      const saldoPendiente = this.calculatePendingBalance(totalFinal, totalPaid);
      const estadoPago = this.calculatePaymentStatus(totalFinal, totalPaid);

      // Get available patient credit if treatment has a paciente_id
      let creditoDisponible: PatientCreditSummary | undefined;
      if (treatment?.paciente_id) {
        try {
          creditoDisponible = await PatientCreditService.getCreditSummary(treatment.paciente_id);
        } catch (creditError) {
          console.warn('Could not load patient credit info:', creditError);
        }
      }

      return {
        monto_pagado: totalPaid,
        saldo_pendiente: saldoPendiente,
        estado_pago: estadoPago,
        pagos: payments,
        moneda_principal: treatment?.moneda,
        total_tratamiento: totalFinal,
        credito_disponible: creditoDisponible
      };
    } catch (error) {
      console.error('Error getting payment summary:', error);
      throw error;
    }
  }

  // Get payment methods
  static getPaymentMethods(): string[] {
    return [
      'efectivo',
      'tarjeta_credito',
      'tarjeta_debito',
      'transferencia',
      'saldo_positivo',
      'extra_bac_6meses',
      'extra_bac_3meses',
      'extra_bac_9meses',
      'otro'
    ];
  }

  static formatPaymentMethod(method: string): string {
    if (!method) return 'Otro';

    const normalizedMethod = method.toLowerCase();

    const methodMap: { [key: string]: string } = {
      'efectivo': 'Efectivo',
      'tarjeta_credito': 'Tarjeta de Crédito',
      'tarjeta_debito': 'Tarjeta de Débito',
      'transferencia': 'Transferencia Bancaria',
      'paypal': 'PayPal',
      'saldo_positivo': 'Saldo Positivo',
      'gift_certificate': 'Tarjeta de Regalo',
      'tarjeta_pos': 'Tarjeta / POS',
      'otro': 'Otro',
      'extra_bac_6meses': 'Extra BAC 6meses',
      'extra_bac_3meses': 'Extra BAC 3meses',
      'extra_bac_9meses': 'Extra BAC 9meses'
    };

    if (methodMap[normalizedMethod]) {
      return methodMap[normalizedMethod];
    }

    if (normalizedMethod.includes('extra') && normalizedMethod.includes('bac')) {
      if (normalizedMethod.includes('3meses')) {
        return 'Extra BAC 3meses';
      }
      if (normalizedMethod.includes('9meses')) {
        return 'Extra BAC 9meses';
      }
      return 'Extra BAC 6meses';
    }
    if (normalizedMethod.includes('deposito') || normalizedMethod.includes('depósito')) {
      return 'Extra BAC 6meses';
    }

    return method;
  }

  // Get payment status badge styling
  static getPaymentStatusBadge(status: string): string {
    const statusMap: { [key: string]: string } = {
      'pendiente': 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900 dark:text-yellow-200 dark:border-yellow-700',
      'parcialmente_pagado': 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900 dark:text-blue-200 dark:border-blue-700',
      'pagado': 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900 dark:text-green-200 dark:border-green-700'
    };
    return statusMap[status] || 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-900 dark:text-gray-200 dark:border-gray-700';
  }

  // Get payment status text
  static getPaymentStatusText(status: string): string {
    const statusMap: { [key: string]: string } = {
      'pendiente': 'Pendiente',
      'parcialmente_pagado': 'Parcialmente Pagado',
      'pagado': 'Pagado'
    };
    return statusMap[status] || status;
  }

  // ===== Doctor Fee Splits (Honorarios / Egresos) =====

  /**
   * Convert payment amount to HNL using the same logic as ReportsService
   */
  static paymentToHNL(
    montoPago: number,
    moneda?: string,
    montoConvertido?: number,
    monedaConversion?: string,
    tasaConversion?: number
  ): number {
    return ReportsService['paymentToHNL'](montoPago, moneda, montoConvertido, monedaConversion, tasaConversion);
  }

  /**
   * Get treating doctors for a completed treatment with their fee configuration
   * Returns doctors from vista_tratamientos_realizados_detalles joined with doctors table
   */
  static async getTreatingDoctorsForTreatment(
    tratamientoCompletadoId: string
  ): Promise<Array<{
    doctor_id: string;
    doctor_name: string;
    specialty: string | null;
    is_owner: boolean;
    default_fee_percentage: number;
  }>> {
    try {
      const { data: detailRows, error: detailError } = await supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('doctor_id')
        .eq('tratamiento_completado_id', tratamientoCompletadoId);

      if (detailError) {
        console.error('Error fetching treating doctors:', detailError);
        throw detailError;
      }

      const doctorIds = Array.from(
        new Set(
          (detailRows || [])
            .map((row) => (row as { doctor_id?: string | null }).doctor_id)
            .filter((id): id is string => Boolean(id)),
        ),
      );

      if (doctorIds.length === 0) return [];

      const { data: doctors, error: doctorsError } = await supabase
        .from('doctors')
        .select('id, name, specialty, is_owner, default_fee_percentage')
        .in('id', doctorIds);

      if (doctorsError) {
        console.error('Error fetching treating doctors:', doctorsError);
        throw doctorsError;
      }

      return (doctors || []).map((row) => {
        const doctor = row as {
          id: string;
          name: string;
          specialty: string | null;
          is_owner: boolean | null;
          default_fee_percentage: number | string | null;
        };
        return {
          doctor_id: doctor.id,
          doctor_name: doctor.name,
          specialty: doctor.specialty,
          is_owner: doctor.is_owner || false,
          default_fee_percentage: Number(doctor.default_fee_percentage) || 0,
        };
      });
    } catch (error) {
      console.error('Error fetching treating doctors:', error);
      throw error;
    }
  }

  /**
   * Get the optional default specialist fee split configured on the catalog
   * treatment(s) linked to a completed treatment. Returns null when no
   * treatment-level default is configured or the columns are unavailable.
   */
  static async getTreatmentDefaultFeeSplit(
    tratamientoCompletadoId: string
  ): Promise<{ mode: 'percentage' | 'fixed_amount'; value: number } | null> {
    try {
      const { data: detailRows, error: detailError } = await supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('tratamiento_id')
        .eq('tratamiento_completado_id', tratamientoCompletadoId);

      if (detailError) {
        console.error('Error fetching treatment items for default fee split:', detailError);
        return null;
      }

      const tratamientoIds = Array.from(
        new Set(
          (detailRows || [])
            .map((row) => Number((row as { tratamiento_id?: number | string | null }).tratamiento_id))
            .filter((id) => Number.isFinite(id)),
        ),
      );

      if (tratamientoIds.length === 0) return null;

      const { data: catalogRows, error: catalogError } = await supabase
        .from('tratamientos')
        .select('id, default_specialist_split_mode, default_specialist_split_value')
        .in('id', tratamientoIds);

      if (catalogError) {
        console.error('Error fetching treatment default fee split:', catalogError);
        return null;
      }

      const configured = (catalogRows || []).find((row) => {
        const mode = (row as { default_specialist_split_mode?: string | null }).default_specialist_split_mode;
        const value = Number((row as { default_specialist_split_value?: number | string | null }).default_specialist_split_value);
        return (mode === 'percentage' || mode === 'fixed_amount') && Number.isFinite(value) && value > 0;
      }) as
        | { default_specialist_split_mode: 'percentage' | 'fixed_amount'; default_specialist_split_value: number | string }
        | undefined;

      if (!configured) return null;

      return {
        mode: configured.default_specialist_split_mode,
        value: Number(configured.default_specialist_split_value),
      };
    } catch (error) {
      console.error('Error fetching treatment default fee split:', error);
      return null;
    }
  }

  /**
   * Load everything needed to compute per-procedure, per-specialist fee splits:
   * treatment totals, performed procedures, doctors, catalog rules, and splits
   * already recorded on previous payments.
   */
  static async getTreatmentFeeSplitContext(
    tratamientoCompletadoId: string,
  ): Promise<TreatmentFeeSplitContext> {
    try {
      const [treatmentResult, proceduresResult, doctors, existingSplits] = await Promise.all([
        supabase
          .from('tratamientos_completados')
          .select('total_final, total_original, saldo_pendiente')
          .eq('id', tratamientoCompletadoId)
          .maybeSingle(),
        supabase
          .from('vista_tratamientos_realizados_detalles')
          .select('id, tratamiento_id, nombre_tratamiento, precio_final, cantidad, doctor_id, doctor_name')
          .eq('tratamiento_completado_id', tratamientoCompletadoId),
        this.getTreatingDoctorsForTreatment(tratamientoCompletadoId),
        this.getFeeSplitsForTreatment(tratamientoCompletadoId).catch((error) => {
          console.warn('Could not load existing fee splits for treatment:', error);
          return [];
        }),
      ]);

      if (treatmentResult.error) {
        console.error('Error fetching treatment for fee split context:', treatmentResult.error);
        throw treatmentResult.error;
      }
      if (proceduresResult.error) {
        console.error('Error fetching procedure lines for fee split context:', proceduresResult.error);
        throw proceduresResult.error;
      }
      if (!treatmentResult.data) {
        throw new Error('Tratamiento completado no encontrado');
      }

      const procedures: TreatmentProcedureLine[] = (proceduresResult.data || []).map((row) => {
        const record = row as Record<string, unknown>;
        const rawQuantity = record.cantidad;
        const quantity = rawQuantity === null || rawQuantity === undefined || rawQuantity === ''
          ? 1
          : Number(rawQuantity);
        return {
          id: record.id === null || record.id === undefined ? null : String(record.id),
          tratamiento_id: record.tratamiento_id === null || record.tratamiento_id === undefined
            ? null
            : (record.tratamiento_id as number | string),
          nombre_tratamiento: record.nombre_tratamiento === null || record.nombre_tratamiento === undefined
            ? null
            : String(record.nombre_tratamiento),
          precio_final: Number(record.precio_final) || 0,
          cantidad: Number.isFinite(quantity) ? quantity : 1,
          doctor_id: record.doctor_id === null || record.doctor_id === undefined
            ? null
            : String(record.doctor_id),
          doctor_name: record.doctor_name === null || record.doctor_name === undefined
            ? null
            : String(record.doctor_name),
        };
      });

      const tratamientoIds = Array.from(
        new Set(
          procedures
            .map((procedure) => Number(procedure.tratamiento_id))
            .filter((id) => Number.isFinite(id)),
        ),
      );

      let catalogRules: CatalogFeeSplitRule[] = [];
      if (tratamientoIds.length > 0) {
        const { data: catalogRows, error: catalogError } = await supabase
          .from('tratamientos')
          .select('id, default_specialist_split_mode, default_specialist_split_value')
          .in('id', tratamientoIds);

        if (catalogError) {
          console.warn('Could not load treatment fee split rules:', catalogError);
        } else {
          catalogRules = (catalogRows || []).map((row) => {
            const record = row as {
              id: number | string;
              default_specialist_split_mode: string | null;
              default_specialist_split_value: number | string | null;
            };
            return {
              tratamiento_id: record.id,
              mode: record.default_specialist_split_mode as CatalogFeeSplitRule['mode'],
              value: record.default_specialist_split_value,
            };
          });
        }
      }

      const saldoRaw = treatmentResult.data.saldo_pendiente;
      const saldoNumber = saldoRaw === null || saldoRaw === undefined ? NaN : Number(saldoRaw);
      const totalFinal = Number(treatmentResult.data.total_final) || 0;
      const totalOriginalRaw = treatmentResult.data.total_original;

      return {
        totalFinal,
        totalOriginal: Number(totalOriginalRaw ?? totalFinal) || totalFinal,
        saldoPendienteHnl: Number.isFinite(saldoNumber) ? saldoNumber : null,
        procedures,
        doctors: doctors.map((doctor) => ({
          doctor_id: doctor.doctor_id,
          doctor_name: doctor.doctor_name,
          specialty: doctor.specialty,
          is_owner: doctor.is_owner,
          default_fee_percentage: doctor.default_fee_percentage,
        })),
        catalogRules,
        existingSplits: existingSplits.map((split) => ({
          doctor_id: split.doctor_id,
          specialist_amount_hnl: split.specialist_amount_hnl,
        })),
      };
    } catch (error) {
      console.error('Error building treatment fee split context:', error);
      throw error;
    }
  }

  /**
   * Insert doctor fee splits for a payment
   * Validates amounts match the HNL-normalized payment amount
   */
  static async insertFeeSplits(
    paymentId: string,
    paymentHnl: number,
    feeSplits: Array<{
      doctor_id: string;
      doctor_name: string;
      split_mode: 'percentage' | 'fixed_amount';
      percentage: number;
      specialist_amount_hnl: number;
      clinic_amount_hnl: number;
      payout_status: PayoutStatus;
      payout_method: PayoutMethod;
      notes?: string;
      tratamiento_completado_id?: string;
    }>,
    applicablePaymentHnl?: number,
  ): Promise<void> {
    if (!feeSplits || feeSplits.length === 0) return;

    // Validate total amounts match the applicable payment base when provided
    // (for overpayments the split base is capped at the outstanding balance).
    const totalSpecialist = feeSplits.reduce((sum, s) => sum + s.specialist_amount_hnl, 0);
    const totalClinic = feeSplits.reduce((sum, s) => sum + s.clinic_amount_hnl, 0);
    const hasApplicableBase = applicablePaymentHnl !== undefined
      && applicablePaymentHnl !== null
      && Number.isFinite(Number(applicablePaymentHnl));
    const expectedTotal = hasApplicableBase
      ? Math.min(paymentHnl, Math.max(0, Number(applicablePaymentHnl)))
      : paymentHnl;
    const actualTotal = totalSpecialist + totalClinic;
    const tolerance = 0.05; // Allow 5 centavos rounding difference

    if (Math.abs(actualTotal - expectedTotal) > tolerance) {
      throw new Error(
        `Fee split amounts don't match payment: specialist (${totalSpecialist}) + clinic (${totalClinic}) = ${actualTotal}, expected ${expectedTotal}`
      );
    }

    // Validate each split
    for (const split of feeSplits) {
      if (split.specialist_amount_hnl < 0 || split.clinic_amount_hnl < 0) {
        throw new Error('Split amounts cannot be negative');
      }
      if (split.percentage < 0 || split.percentage > 100) {
        throw new Error('Percentage must be between 0 and 100');
      }
      if (split.payout_method !== 'efectivo' && split.payout_method !== 'transferencia' && split.payout_method !== 'pendiente') {
        throw new Error('Payout method must be "efectivo", "transferencia", or "pendiente"');
      }
      if (split.payout_status === 'pagado' && !['efectivo', 'transferencia'].includes(split.payout_method)) {
        throw new Error('Pagado fee split requires payout_method "efectivo" or "transferencia"');
      }
    }

    // Insert all splits
    const now = new Date().toISOString();
    const splitsToInsert = feeSplits.map(split => {
      const payoutStatus: PayoutStatus = split.payout_status === 'pagado' ? 'pagado' : 'pendiente';
      const payoutMethod: PayoutMethod = payoutStatus === 'pendiente' ? 'pendiente' : split.payout_method;
      return {
        payment_id: paymentId,
        tratamiento_completado_id: split.tratamiento_completado_id || null,
        doctor_id: split.doctor_id,
        doctor_name: split.doctor_name,
        split_mode: split.split_mode,
        percentage: split.percentage,
        specialist_amount_hnl: split.specialist_amount_hnl,
        clinic_amount_hnl: split.clinic_amount_hnl,
        payout_status: payoutStatus,
        payout_method: payoutMethod,
        paid_at: payoutStatus === 'pagado' ? now : null,
        notes: split.notes || null,
        created_at: now,
        updated_at: now
      };
    });

    const { error } = await supabase
      .from('doctor_fee_splits')
      .upsert(splitsToInsert, { onConflict: 'payment_id,doctor_id' });

    if (error) {
      console.error('Error inserting fee splits:', error);
      throw error;
    }
  }

  static normalizeFeeSplitRow(row: unknown): DoctorFeeSplit {
    const record = row as Record<string, unknown>;
    const status: PayoutStatus = record.payout_status === 'pagado' ? 'pagado' : 'pendiente';
    return {
      ...(record as unknown as DoctorFeeSplit),
      payout_status: status,
      payout_method: resolvePayoutMethodForDisplay(status, record.payout_method),
    };
  }

  /**
   * Get fee splits for a payment
   */
  static async getFeeSplitsForPayment(paymentId: string): Promise<DoctorFeeSplit[]> {
    try {
      const { data, error } = await supabase
        .from('doctor_fee_splits')
        .select('*')
        .eq('payment_id', paymentId)
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Error fetching fee splits:', error);
        throw error;
      }

      return (data || []).map((row) => this.normalizeFeeSplitRow(row));
    } catch (error) {
      console.error('Error fetching fee splits:', error);
      throw error;
    }
  }

  /**
   * Update fee split payout status and method
   */
  static async updateFeeSplitPayout(
    splitId: string,
    updates: {
      payout_status?: PayoutStatus;
      payout_method?: PayoutMethod;
      notes?: string | null;
    }
  ): Promise<DoctorFeeSplit> {
    try {
      const { data: current, error: fetchError } = await supabase
        .from('doctor_fee_splits')
        .select('id, payout_status, payout_method, paid_at, notes')
        .eq('id', splitId)
        .maybeSingle();

      if (fetchError) {
        console.error('Error fetching fee split:', fetchError);
        throw fetchError;
      }
      if (!current) {
        throw new Error('Fee split not found');
      }

      const currentStatus: PayoutStatus = current.payout_status === 'pagado' ? 'pagado' : 'pendiente';
      const status = updates.payout_status ?? currentStatus;

      if (status !== 'pendiente' && status !== 'pagado') {
        throw new Error('Payout status must be "pendiente" or "pagado"');
      }

      let method: PayoutMethod;
      if (status === 'pendiente') {
        method = 'pendiente';
      } else {
        const candidate = updates.payout_method ?? current.payout_method;
        if (candidate !== 'efectivo' && candidate !== 'transferencia') {
          throw new Error('Pagado fee split requires payout_method "efectivo" or "transferencia"');
        }
        method = candidate;
      }

      const notes = updates.notes === undefined
        ? (current.notes ?? null)
        : (typeof updates.notes === 'string' && updates.notes.trim() ? updates.notes.trim() : null);

      const now = new Date().toISOString();
      const updateData = {
        payout_status: status,
        payout_method: method,
        paid_at: status === 'pagado' ? (current.paid_at ?? now) : null,
        notes,
        updated_at: now,
      };

      const { data, error } = await supabase
        .from('doctor_fee_splits')
        .update(updateData)
        .eq('id', splitId)
        .select()
        .single();

      if (error) {
        console.error('Error updating fee split:', error);
        throw error;
      }

      return this.normalizeFeeSplitRow(data);
    } catch (error) {
      console.error('Error updating fee split:', error);
      throw error;
    }
  }

  /**
   * Get fee splits for a treatment (all payments for that treatment)
   */
  static async getFeeSplitsForTreatment(
    tratamientoCompletadoId: string
  ): Promise<DoctorFeeSplit[]> {
    try {
      const { data, error } = await supabase
        .from('doctor_fee_splits')
        .select('*')
        .eq('tratamiento_completado_id', tratamientoCompletadoId)
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Error fetching fee splits for treatment:', error);
        throw error;
      }

      return (data || []).map((row) => this.normalizeFeeSplitRow(row));
    } catch (error) {
      console.error('Error fetching fee splits for treatment:', error);
      throw error;
    }
  }

  /**
   * Delete fee splits for a payment (used when deleting payment)
   */
  static async deleteFeeSplitsForPayment(paymentId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('doctor_fee_splits')
        .delete()
        .eq('payment_id', paymentId);

      if (error) {
        console.error('Error deleting fee splits:', error);
        throw error;
      }
    } catch (error) {
      console.error('Error deleting fee splits:', error);
      throw error;
    }
  }
}
