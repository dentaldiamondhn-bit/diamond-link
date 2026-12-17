'use client';

import React, { useEffect, useRef, useState } from 'react';
import { formatNumber, parseAmountInput } from '../../utils/currencyUtils';

export interface CurrencyAmountInputProps {
  id?: string;
  value: number | null;
  onValueChange: (value: number | null) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  showZeroWhenEmpty?: boolean;
}

/**
 * Text input for amount fields. Shows the raw numeric value while focused and
 * a comma-grouped `x,xxx.xx` value when blurred.
 */
export default function CurrencyAmountInput({
  id,
  value,
  onValueChange,
  min,
  max,
  disabled,
  required,
  placeholder,
  className,
  ariaLabel,
  showZeroWhenEmpty = false,
}: CurrencyAmountInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isFocused) {
      inputRef.current?.select();
    }
  }, [isFocused]);

  const clampValue = (num: number | null): number | null => {
    if (num === null) return null;
    let next = num;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    return Math.round(next * 100) / 100;
  };

  const displayValue = isFocused
    ? draft
    : value === null
      ? (showZeroWhenEmpty ? formatNumber(0) : '')
      : formatNumber(value);

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      required={required}
      disabled={disabled}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={displayValue}
      className={className}
      onFocus={() => {
        if (disabled) return;
        setDraft(value === null ? '' : String(value));
        setIsFocused(true);
      }}
      onChange={(event) => {
        const sanitized = event.target.value
          .replace(/,/g, '')
          .replace(/[^\d.]/g, '')
          .replace(/(\..*)\./g, '$1');
        setDraft(sanitized);
        onValueChange(parseAmountInput(sanitized));
      }}
      onBlur={() => {
        const next = clampValue(parseAmountInput(draft));
        setIsFocused(false);
        setDraft('');
        onValueChange(next);
      }}
    />
  );
}
