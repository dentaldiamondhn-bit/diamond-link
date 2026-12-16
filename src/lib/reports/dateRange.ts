export const CLINIC_TIME_ZONE = 'America/Tegucigalpa';

export type ReportPreset = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
export type ReportDatePreset = Exclude<ReportPreset, 'custom'>;

export interface ReportDateRange {
  startDate: string;
  endDate: string;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidReportDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function getClinicTodayKey(now: Date = new Date()): string {
  try {
    return now.toLocaleDateString('en-CA', { timeZone: CLINIC_TIME_ZONE });
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function getPresetDateRange(
  preset: ReportDatePreset,
  todayKey: string = getClinicTodayKey()
): ReportDateRange {
  switch (preset) {
    case 'daily':
      return { startDate: todayKey, endDate: todayKey };
    case 'weekly':
      return { startDate: addDaysToDateKey(todayKey, -6), endDate: todayKey };
    case 'monthly':
      return { startDate: `${todayKey.slice(0, 7)}-01`, endDate: todayKey };
    case 'yearly':
      return { startDate: `${todayKey.slice(0, 4)}-01-01`, endDate: todayKey };
  }
}

export function detectReportPreset(
  startDate: string,
  endDate: string,
  todayKey: string = getClinicTodayKey()
): ReportPreset {
  const presets: ReportDatePreset[] = ['daily', 'weekly', 'monthly', 'yearly'];
  for (const preset of presets) {
    const range = getPresetDateRange(preset, todayKey);
    if (range.startDate === startDate && range.endDate === endDate) return preset;
  }
  return 'custom';
}

export function normalizeReportDateRange(
  startDate: unknown,
  endDate: unknown,
  todayKey: string = getClinicTodayKey()
): ReportDateRange {
  const monthly = getPresetDateRange('monthly', todayKey);
  const start = typeof startDate === 'string' ? startDate.trim() : '';
  const end = typeof endDate === 'string' ? endDate.trim() : '';
  return {
    startDate: start || monthly.startDate,
    endDate: end || monthly.endDate,
  };
}

export function isValidSavedReportRange(startDate: unknown, endDate: unknown): boolean {
  return (
    isValidReportDateKey(startDate) &&
    isValidReportDateKey(endDate) &&
    startDate <= endDate
  );
}
