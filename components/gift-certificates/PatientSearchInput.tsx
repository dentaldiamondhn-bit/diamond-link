'use client';

import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PatientSearchPick {
  paciente_id: string;
  nombre_completo: string;
  telefono?: string | null;
  codigopais?: string | null;
  numero_identidad?: string | null;
}

interface PatientSearchInputProps {
  id: string;
  label: string;
  value: string;
  onChange(value: string): void;
  onPick(patient: PatientSearchPick): void;
  error?: string;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
  maxLength?: number;
}

const FIELD_CLASS =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

/**
 * Name field with the calendario event-modal patient search pattern: a search
 * icon toggles a debounced lookup panel fed by /api/patients/search. Picking
 * a result fills the field and notifies the caller; free typing stays allowed.
 */
export function PatientSearchInput({
  id,
  label,
  value,
  onChange,
  onPick,
  error,
  invalid,
  describedBy,
  placeholder,
  maxLength,
}: PatientSearchInputProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PatientSearchPick[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open || query.trim() === '') {
      setResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      fetch(`/api/patients/search?q=${encodeURIComponent(query.trim())}`)
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error('search failed'))))
        .then((data: unknown) => {
          if (cancelled) return;
          setResults(Array.isArray(data) ? (data as PatientSearchPick[]) : []);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  const handlePick = (patient: PatientSearchPick) => {
    onChange(patient.nombre_completo);
    onPick(patient);
    setOpen(false);
    setQuery('');
    setResults([]);
  };

  return (
    <div>
      <div className="flex items-stretch gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
            {label}
          </label>
          <input
            id={id}
            className={cn(FIELD_CLASS, invalid && 'border-rose-400 dark:border-rose-600')}
            value={value}
            maxLength={maxLength}
            placeholder={placeholder}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={Boolean(invalid)}
            aria-describedby={invalid && error ? describedBy : undefined}
            autoComplete="off"
          />
        </div>
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-label={`Buscar paciente para ${label}`}
          aria-expanded={open}
          className={cn(
            'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500',
            open
              ? 'border-teal-500 bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300'
              : 'border-slate-300 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800',
          )}
        >
          <Search size={16} aria-hidden />
        </button>
      </div>

      {invalid && error && describedBy && (
        <p id={describedBy} className="mt-1 text-sm text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}

      {open && (
        <div className="mt-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por nombre o identidad…"
            aria-label="Buscar paciente"
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition-colors focus:border-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <div className="mt-2 max-h-48 overflow-y-auto" role="status" aria-live="polite">
            {searching ? (
              <p className="py-3 text-center text-sm text-slate-400">Buscando…</p>
            ) : results.length > 0 ? (
              <ul className="space-y-1">
                {results.map((patient) => (
                  <li key={patient.paciente_id}>
                    <button
                      type="button"
                      onClick={() => handlePick(patient)}
                      className="w-full rounded-lg p-2.5 text-left text-sm transition-colors hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:hover:bg-teal-900/30"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-100">{patient.nombre_completo}</span>
                      {patient.numero_identidad ? (
                        <span className="ml-2 text-xs text-slate-400">{patient.numero_identidad}</span>
                      ) : null}
                      {patient.telefono ? (
                        <span className="ml-2 text-xs text-slate-400">{patient.telefono}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : query.trim() !== '' ? (
              <p className="py-3 text-center text-sm text-slate-400">Sin resultados</p>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
