'use client';

import React from 'react';
import { formatCurrency } from '../../utils/currencyUtils';
import type { FeeSplitRow } from './FeeSplitSection';

interface CreditConfirmDetailProps {
  creditFeeSplits: FeeSplitRow[];
  creditAmount: string;
}

export default function CreditConfirmDetail({ creditFeeSplits, creditAmount }: CreditConfirmDetailProps) {
  if (creditFeeSplits.length === 0) return null;

  return (
    <div className="mt-3 space-y-2">
      <p className="text-sm font-medium text-slate-300">División de honorarios prevista:</p>
      <div className="space-y-1 text-sm">
        {creditFeeSplits.map((split, index) => (
          <div key={index} className="flex items-center justify-between text-slate-300">
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: split.specialist_amount_hnl > 0 ? '#f59e0b' : '#14b8a6' }} />
              <span>{split.doctor_name}</span>
            </span>
            <span className="font-medium text-amber-300">
              {formatCurrency(split.specialist_amount_hnl)} ({((split.specialist_amount_hnl / (parseFloat(creditAmount) || 1)) * 100).toFixed(1)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
