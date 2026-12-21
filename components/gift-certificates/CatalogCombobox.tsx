'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatGiftAmount } from '@/lib/giftCertificates/domain';

export type CatalogItemKind = 'tratamiento' | 'promocion' | 'paquete';

export interface CatalogItem {
  kind: CatalogItemKind;
  id: number;
  codigo: string;
  nombre: string;
  amountHnl: number;
}

export const CATALOG_KIND_LABELS: Record<CatalogItemKind, string> = {
  tratamiento: 'Tratamiento',
  promocion: 'Promoción',
  paquete: 'Paquete',
};

const KIND_BADGE_CLASSES: Record<CatalogItemKind, string> = {
  tratamiento: 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300',
  promocion: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  paquete: 'bg-slate-200 text-slate-700 dark:bg-slate-700/60 dark:text-slate-300',
};

export const catalogItemKey = (item: CatalogItem): string => `${item.kind}:${item.id}`;

const normalizeForSearch = (value: string): string =>
  value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

interface CatalogComboboxProps {
  id: string;
  items: CatalogItem[];
  loading?: boolean;
  error?: string | null;
  selectedKey: string | null;
  onSelect(item: CatalogItem): void;
  invalid?: boolean;
  describedBy?: string;
}

/**
 * Searchable, badge-grouped combobox over the clinic catalog (treatments,
 * promotions, packages) with accent-insensitive instant filtering, full
 * keyboard support, and HNL prices in one tabular column.
 */
export function CatalogCombobox({
  id,
  items,
  loading,
  error,
  selectedKey,
  onSelect,
  invalid,
  describedBy,
}: CatalogComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = useMemo(
    () => items.find((item) => catalogItemKey(item) === selectedKey) ?? null,
    [items, selectedKey],
  );

  const filtered = useMemo(() => {
    const normalizedQuery = normalizeForSearch(query.trim());
    if (!normalizedQuery) return items;
    return items.filter((item) =>
      normalizeForSearch(`${item.nombre} ${item.codigo}`).includes(normalizedQuery),
    );
  }, [items, query]);

  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const active = listRef.current?.querySelector(`[data-index="${activeIndex}"]`);
    active?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const commit = (item: CatalogItem) => {
    onSelect(item);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActiveIndex((index) => Math.min(index + 1, Math.max(filtered.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      if (open && filtered[activeIndex]) {
        event.preventDefault();
        commit(filtered[activeIndex]);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  const inputValue = open ? query : selected?.nombre ?? '';

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          aria-activedescendant={open && filtered[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
          aria-invalid={Boolean(invalid)}
          aria-describedby={invalid && describedBy ? describedBy : undefined}
          autoComplete="off"
          value={inputValue}
          placeholder="Buscar tratamiento, promoción o paquete…"
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          className={cn(
            'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 pr-9 text-sm text-slate-900 shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
            invalid && 'border-rose-400 dark:border-rose-600',
          )}
        />
        <ChevronDown
          size={16}
          aria-hidden
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
      </div>

      {invalid && describedBy && error && (
        <p id={describedBy} className="mt-1 text-sm text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}

      {open && (
        <ul
          ref={listRef}
          role="listbox"
          id={`${id}-listbox`}
          aria-label="Catálogo de tratamiento, promociones y paquetes"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          {loading ? (
            <li className="px-3 py-2 text-sm text-slate-400">Cargando catálogo…</li>
          ) : error ? (
            <li className="px-3 py-2 text-sm text-rose-600 dark:text-rose-400">{error}</li>
          ) : filtered.length === 0 ? (
            <li className="px-3 py-2 text-sm text-slate-400">Sin resultados</li>
          ) : (
            filtered.map((item, index) => {
              const key = catalogItemKey(item);
              const isSelected = key === selectedKey;
              return (
                <li
                  key={key}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  data-index={index}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => commit(item)}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 px-3 py-2 text-sm transition-colors',
                    index === activeIndex && 'bg-slate-50 dark:bg-slate-800/60',
                    isSelected && 'bg-teal-50 dark:bg-teal-900/20',
                  )}
                >
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
                      KIND_BADGE_CLASSES[item.kind],
                    )}
                  >
                    {CATALOG_KIND_LABELS[item.kind]}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-slate-800 dark:text-slate-200">{item.nombre}</span>
                  <span className="shrink-0 font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {formatGiftAmount(item.amountHnl)}
                  </span>
                  {isSelected ? (
                    <Check size={14} aria-hidden className="shrink-0 text-teal-600 dark:text-teal-400" />
                  ) : null}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
