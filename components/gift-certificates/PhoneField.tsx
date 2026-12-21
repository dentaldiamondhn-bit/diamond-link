'use client';

import { cn } from '@/lib/utils';
import {
  countries,
  formatPhoneNumber,
  getPhonePlaceholder,
} from '@/lib/contacts/phoneUtils';

export interface PhoneFieldValue {
  country: string;
  national: string;
}

interface PhoneFieldProps {
  id: string;
  label: string;
  value: PhoneFieldValue;
  onChange(value: PhoneFieldValue): void;
  error?: string;
  describedBy?: string;
  className?: string;
}

const FIELD_CLASS =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

/**
 * Country-coded phone row following the Contacts editor pattern: a dial-code
 * select plus a masked national-number input. Callers store the E.164 form
 * built from { country, national } via buildE164.
 */
export function PhoneField({ id, label, value, onChange, error, describedBy, className }: PhoneFieldProps) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
        {label}
      </label>
      <div className="flex items-stretch gap-2">
        <select
          aria-label="Código de país"
          value={value.country}
          onChange={(event) => onChange({ ...value, country: event.target.value })}
          className={cn(
            'min-h-11 shrink-0 rounded-xl border border-slate-300 bg-white px-2 text-sm text-slate-900 shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
            error && 'border-rose-400 dark:border-rose-600',
          )}
        >
          {countries.map((country) => (
            <option key={country.code} value={country.code}>
              {country.flag} {country.name} (+{country.code})
            </option>
          ))}
        </select>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          value={value.national}
          placeholder={getPhonePlaceholder(value.country)}
          onChange={(event) => onChange({ ...value, national: formatPhoneNumber(event.target.value, value.country) })}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? describedBy : undefined}
          className={cn(FIELD_CLASS, error && 'border-rose-400 dark:border-rose-600')}
        />
      </div>
      {error && describedBy && (
        <p id={describedBy} className="mt-1 text-sm text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
