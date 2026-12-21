import type { FeeSplitMode } from '../feeSplitDefaults.ts';
import type { FeeSplitComputationRow } from '../feeSplitPayout.ts';

export interface TreatmentProcedureLine {
  id?: string | null;
  tratamiento_id: number | string | null;
  nombre_tratamiento?: string | null;
  precio_final: number | string | null;
  cantidad?: number | string | null;
  doctor_id: string | null;
  doctor_name?: string | null;
}

export interface TreatmentDoctorInfo {
  doctor_id: string;
  doctor_name?: string | null;
  specialty?: string | null;
  is_owner?: boolean | null;
  default_fee_percentage?: number | string | null;
}

export interface CatalogFeeSplitRule {
  tratamiento_id: number | string;
  mode: FeeSplitMode | null;
  value: number | string | null;
}

export interface RecordedFeeSplit {
  doctor_id: string;
  specialist_amount_hnl?: number | string | null;
}

export interface FeeSplitOverride {
  split_mode: FeeSplitMode;
  percentage?: number | string | null;
  specialist_amount_hnl?: number | string | null;
}

export type FeeSplitSkippedReason = 'missing_doctor' | 'owner' | 'no_rule' | null;

export interface ProcedureFeeSplitBreakdown {
  procedureId: string | null;
  tratamientoId: number | string | null;
  nombre: string;
  doctorId: string | null;
  doctorName: string;
  cantidad: number;
  lineTotal: number;
  discountedLineShare: number;
  ruleMode: FeeSplitMode | null;
  ruleValue: number | null;
  specialistEntitlement: number;
  specialistAmountHnl: number;
  skippedReason: FeeSplitSkippedReason;
}

export interface ComputedTreatmentFeeSplit extends FeeSplitComputationRow {
  payout_status: 'pendiente';
  payout_method: 'pendiente';
}

export interface TreatmentFeeSplitValidation {
  valid: boolean;
  error?: string;
}

export interface ComputeTreatmentFeeSplitsInput {
  totalFinal: number | string | null;
  totalOriginal?: number | string | null;
  paymentHnl: number;
  saldoPendienteHnl?: number | string | null;
  procedures: readonly TreatmentProcedureLine[];
  doctors: readonly TreatmentDoctorInfo[];
  catalogRules?: readonly CatalogFeeSplitRule[];
  existingSplits?: readonly RecordedFeeSplit[];
  overrides?: Record<string, FeeSplitOverride>;
}

export interface ComputeTreatmentFeeSplitsResult {
  splits: ComputedTreatmentFeeSplit[];
  breakdown: ProcedureFeeSplitBreakdown[];
  applicablePaymentHnl: number;
  totalSpecialist: number;
  totalClinic: number;
  validation: TreatmentFeeSplitValidation;
}

const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

const toFinite = (value: unknown, fallback: number): number => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
};

const normalizeMode = (mode: unknown): FeeSplitMode | null =>
  mode === 'percentage' || mode === 'fixed_amount' ? mode : null;

const normalizeQuantity = (value: unknown): number => {
  if (value === null || value === undefined || value === '') return 1;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return numeric;
};

const distributeAmount = (total: number, weights: readonly number[]): number[] => {
  if (weights.length === 0) return [];
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (!(totalWeight > 0)) {
    const amounts = weights.map(() => 0);
    amounts[0] = round2(total);
    return amounts;
  }

  const amounts = weights.map((weight) => round2(total * (weight / totalWeight)));
  const difference = round2(total - amounts.reduce((sum, amount) => sum + amount, 0));
  amounts[amounts.length - 1] = round2(amounts[amounts.length - 1] + difference);
  return amounts;
};

export function computeTreatmentFeeSplits(
  input: ComputeTreatmentFeeSplitsInput,
): ComputeTreatmentFeeSplitsResult {
  const doctorsById = new Map<string, TreatmentDoctorInfo>();
  for (const doctor of input.doctors || []) {
    if (doctor?.doctor_id) doctorsById.set(doctor.doctor_id, doctor);
  }

  const rulesByTreatment = new Map<string, { mode: FeeSplitMode; value: number }>();
  for (const rule of input.catalogRules || []) {
    if (!rule || rule.tratamiento_id === null || rule.tratamiento_id === undefined) continue;
    const mode = normalizeMode(rule.mode);
    const value = toFinite(rule.value, NaN);
    if (mode && Number.isFinite(value) && value > 0) {
      rulesByTreatment.set(String(rule.tratamiento_id), { mode, value });
    }
  }

  const existingByDoctor = new Map<string, number>();
  for (const split of input.existingSplits || []) {
    const doctorId = split?.doctor_id;
    if (!doctorId) continue;
    const amount = Math.max(0, toFinite(split.specialist_amount_hnl, 0));
    existingByDoctor.set(doctorId, (existingByDoctor.get(doctorId) || 0) + amount);
  }

  const rawProcedures = (input.procedures || []).map((procedure, index) => {
    const cantidad = normalizeQuantity(procedure.cantidad);
    const precioFinal = Math.max(0, toFinite(procedure.precio_final, 0));
    return {
      ...procedure,
      index,
      cantidad,
      precioFinal,
      lineTotal: round2(precioFinal * cantidad),
      doctorId: procedure.doctor_id || null,
      doctorName: procedure.doctor_name || '',
    };
  });

  const sumLineTotals = round2(rawProcedures.reduce((sum, procedure) => sum + procedure.lineTotal, 0));
  const declaredTotalFinal = input.totalFinal === null || input.totalFinal === undefined || input.totalFinal === ''
    ? NaN
    : Number(input.totalFinal);
  const treatmentTotal = Number.isFinite(declaredTotalFinal)
    ? Math.max(0, round2(declaredTotalFinal))
    : sumLineTotals;
  const declaredTotalOriginal = input.totalOriginal === null || input.totalOriginal === undefined || input.totalOriginal === ''
    ? NaN
    : Number(input.totalOriginal);
  const discountBase = sumLineTotals > 0
    ? sumLineTotals
    : Number.isFinite(declaredTotalOriginal)
      ? Math.max(0, Number(declaredTotalOriginal))
      : 0;
  const discountRatio = discountBase > 0 ? treatmentTotal / discountBase : 1;
  const progressTotal = treatmentTotal > 0 ? treatmentTotal : sumLineTotals;

  const paymentHnl = Math.max(0, round2(toFinite(input.paymentHnl, 0)));
  const remainingBalance = input.saldoPendienteHnl === null || input.saldoPendienteHnl === undefined || input.saldoPendienteHnl === ''
    ? null
    : Math.max(0, round2(toFinite(input.saldoPendienteHnl, 0)));
  const applicablePaymentHnl = round2(
    remainingBalance === null ? paymentHnl : Math.min(paymentHnl, remainingBalance),
  );

  const normalizedProcedures: Array<{
    procedureId: string | null;
    tratamientoId: number | string | null;
    nombre: string;
    doctorId: string | null;
    doctorName: string;
    cantidad: number;
    lineTotal: number;
    discountedLineShare: number;
    ruleMode: FeeSplitMode | null;
    ruleValue: number | null;
    specialistEntitlement: number;
    skippedReason: FeeSplitSkippedReason;
  }> = [];
  const accumulatorByDoctor = new Map<string, {
    doctor_id: string;
    doctor_name: string;
    fullEntitlement: number;
    ruleModes: Set<FeeSplitMode>;
    lineIndexes: number[];
  }>();

  for (const procedure of rawProcedures) {
    const discountedLineShare = round2(procedure.lineTotal * discountRatio);
    const doctor = procedure.doctorId ? doctorsById.get(procedure.doctorId) : undefined;
    const doctorName = doctor?.doctor_name || procedure.doctorName || procedure.doctorId || 'Especialista';

    let skippedReason: FeeSplitSkippedReason = null;
    let ruleMode: FeeSplitMode | null = null;
    let ruleValue: number | null = null;
    let specialistEntitlement = 0;

    if (!procedure.doctorId || !doctor) {
      skippedReason = 'missing_doctor';
    } else if (doctor.is_owner) {
      skippedReason = 'owner';
    } else {
      const catalogRule = procedure.tratamiento_id === null || procedure.tratamiento_id === undefined
        ? undefined
        : rulesByTreatment.get(String(procedure.tratamiento_id));
      if (catalogRule) {
        ruleMode = catalogRule.mode;
        ruleValue = catalogRule.value;
      } else {
        const doctorPercentage = Math.min(
          100,
          Math.max(0, toFinite(doctor.default_fee_percentage, 0)),
        );
        if (doctorPercentage > 0) {
          ruleMode = 'percentage';
          ruleValue = doctorPercentage;
        } else {
          skippedReason = 'no_rule';
        }
      }

      if (ruleMode && ruleValue !== null) {
        if (ruleMode === 'percentage') {
          specialistEntitlement = round2(
            discountedLineShare * (Math.min(100, Math.max(0, ruleValue)) / 100),
          );
        } else {
          specialistEntitlement = round2(Math.max(0, ruleValue) * procedure.cantidad);
        }

        let accumulator = accumulatorByDoctor.get(doctor.doctor_id);
        if (!accumulator) {
          accumulator = {
            doctor_id: doctor.doctor_id,
            doctor_name: doctorName,
            fullEntitlement: 0,
            ruleModes: new Set<FeeSplitMode>(),
            lineIndexes: [],
          };
          accumulatorByDoctor.set(doctor.doctor_id, accumulator);
        }
        accumulator.fullEntitlement = round2(accumulator.fullEntitlement + specialistEntitlement);
        accumulator.ruleModes.add(ruleMode);
        accumulator.lineIndexes.push(normalizedProcedures.length);
      }
    }

    normalizedProcedures.push({
      procedureId: procedure.id ?? null,
      tratamientoId: procedure.tratamiento_id ?? null,
      nombre: procedure.nombre_tratamiento || 'Procedimiento',
      doctorId: procedure.doctorId,
      doctorName,
      cantidad: procedure.cantidad,
      lineTotal: procedure.lineTotal,
      discountedLineShare,
      ruleMode,
      ruleValue,
      specialistEntitlement,
      skippedReason,
    });
  }

  const normalizedOverrides = new Map<string, FeeSplitOverride>();
  for (const [doctorId, override] of Object.entries(input.overrides || {})) {
    const mode = normalizeMode(override?.split_mode);
    if (!doctorId || !mode) continue;
    normalizedOverrides.set(doctorId, { ...override, split_mode: mode });
  }

  const rawRows = Array.from(accumulatorByDoctor.values()).map((accumulator) => {
    const override = normalizedOverrides.get(accumulator.doctor_id);
    const fullEntitlement = round2(accumulator.fullEntitlement);

    if (override) {
      let amount = 0;
      if (override.split_mode === 'percentage') {
        const percentage = Math.min(100, Math.max(0, toFinite(override.percentage, 0)));
        amount = round2((applicablePaymentHnl * percentage) / 100);
      } else {
        const requested = Math.max(0, toFinite(override.specialist_amount_hnl, 0));
        amount = round2(Math.min(applicablePaymentHnl, requested));
      }
      return {
        accumulator,
        fullEntitlement,
        mode: override.split_mode,
        amount,
      };
    }

    let amount = 0;
    if (applicablePaymentHnl > 0) {
      const alreadyPaidBefore = remainingBalance === null
        ? 0
        : Math.max(0, round2(progressTotal - remainingBalance));
      const cumulativePaid = Math.min(
        progressTotal,
        round2(alreadyPaidBefore + applicablePaymentHnl),
      );
      const progressRatio = progressTotal > 0 ? cumulativePaid / progressTotal : 1;
      const cumulativeEntitlement = round2(fullEntitlement * progressRatio);
      const alreadyRecorded = round2(existingByDoctor.get(accumulator.doctor_id) || 0);
      amount = round2(Math.max(0, cumulativeEntitlement - alreadyRecorded));
    }

    const mode: FeeSplitMode = accumulator.ruleModes.size === 1
      ? Array.from(accumulator.ruleModes)[0]
      : 'fixed_amount';

    return {
      accumulator,
      fullEntitlement,
      mode,
      amount,
    };
  });

  const rawTotalSpecialist = round2(rawRows.reduce((sum, row) => sum + row.amount, 0));
  let validation: TreatmentFeeSplitValidation = { valid: true };
  let rows = rawRows;

  if (rawTotalSpecialist > applicablePaymentHnl + 0.005) {
    validation = {
      valid: false,
      error: `Los honorarios de especialistas (L ${rawTotalSpecialist.toFixed(2)}) superan el monto aplicable del pago (L ${applicablePaymentHnl.toFixed(2)})`,
    };

    const scale = rawTotalSpecialist > 0 ? applicablePaymentHnl / rawTotalSpecialist : 0;
    let remainingCapacity = applicablePaymentHnl;
    rows = rawRows.map((row, index) => {
      if (index === rawRows.length - 1) {
        const amount = round2(Math.max(0, remainingCapacity));
        remainingCapacity = 0;
        return { ...row, amount };
      }
      const scaled = round2(row.amount * scale);
      const amount = Math.min(scaled, remainingCapacity);
      remainingCapacity = round2(Math.max(0, remainingCapacity - amount));
      return { ...row, amount };
    });
  }

  const totalSpecialist = round2(rows.reduce((sum, row) => sum + row.amount, 0));
  const totalClinic = round2(Math.max(0, applicablePaymentHnl - totalSpecialist));

  const clinicByDoctor = new Map<string, number>();
  if (rows.length > 0) {
    if (totalSpecialist > 0) {
      let allocated = 0;
      rows.forEach((row, index) => {
        const clinicAmount = index === rows.length - 1
          ? round2(totalClinic - allocated)
          : round2(totalClinic * (row.amount / totalSpecialist));
        allocated = round2(allocated + clinicAmount);
        clinicByDoctor.set(row.accumulator.doctor_id, clinicAmount);
      });
    } else {
      clinicByDoctor.set(rows[0].accumulator.doctor_id, totalClinic);
    }
  }

  const splits: ComputedTreatmentFeeSplit[] = rows.map((row) => {
    const specialistAmount = round2(row.amount);
    const clinicAmount = round2(clinicByDoctor.get(row.accumulator.doctor_id) || 0);
    const percentage = applicablePaymentHnl > 0
      ? (specialistAmount / applicablePaymentHnl) * 100
      : progressTotal > 0
        ? (row.fullEntitlement / progressTotal) * 100
        : 0;

    return {
      doctor_id: row.accumulator.doctor_id,
      doctor_name: row.accumulator.doctor_name,
      split_mode: row.mode,
      percentage: Math.min(100, Math.max(0, round2(percentage))),
      specialist_amount_hnl: specialistAmount,
      clinic_amount_hnl: clinicAmount,
      payout_status: 'pendiente',
      payout_method: 'pendiente',
    };
  });

  const specialistAmountByProcedure = normalizedProcedures.map(() => 0);
  for (const row of rows) {
    const lineIndexes = row.accumulator.lineIndexes;
    const weights = lineIndexes.map(
      (index) => normalizedProcedures[index].specialistEntitlement,
    );
    const amounts = distributeAmount(round2(row.amount), weights);
    lineIndexes.forEach((procedureIndex, weightIndex) => {
      specialistAmountByProcedure[procedureIndex] = amounts[weightIndex] ?? 0;
    });
  }

  const breakdown: ProcedureFeeSplitBreakdown[] = normalizedProcedures.map((procedure, index) => ({
    procedureId: procedure.procedureId,
    tratamientoId: procedure.tratamientoId,
    nombre: procedure.nombre,
    doctorId: procedure.doctorId,
    doctorName: procedure.doctorName,
    cantidad: procedure.cantidad,
    lineTotal: procedure.lineTotal,
    discountedLineShare: procedure.discountedLineShare,
    ruleMode: procedure.ruleMode,
    ruleValue: procedure.ruleValue,
    specialistEntitlement: procedure.specialistEntitlement,
    specialistAmountHnl: specialistAmountByProcedure[index] || 0,
    skippedReason: procedure.skippedReason,
  }));

  return {
    splits,
    breakdown,
    applicablePaymentHnl,
    totalSpecialist,
    totalClinic,
    validation,
  };
}
