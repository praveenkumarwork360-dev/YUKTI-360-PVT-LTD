'use client';

import React from 'react';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';

export type CashFlowAs3Row = {
  label: string;
  subAmount?: number | null;
  total?: number | null;
  isHeading?: boolean;
  isBold?: boolean;
};

interface CashFlowAs3FormatProps {
  companyName: string;
  period: string;
  methodLabel: 'Direct Method' | 'Indirect Method';
  rows: CashFlowAs3Row[];
  schedule?: {
    title: string;
    items: Array<{ label: string; currentYear: number; previousYear?: number | null }>;
  };
}

export function CashFlowAs3Format({
  companyName,
  period,
  methodLabel,
  rows,
  schedule,
}: CashFlowAs3FormatProps) {
  return (
    <div className="bg-white border border-[var(--sand)] rounded-lg overflow-hidden">
      <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
        <h2 className="text-base font-bold text-white uppercase tracking-wide">{companyName}</h2>
        <h3 className="text-sm font-semibold text-white/80 mt-1 uppercase tracking-wide">Cash Flow Statement</h3>
        <p className="text-xs text-white/60 mt-0.5">{period}</p>
        <p className="text-[11px] text-white/50 mt-0.5">Prepared under {methodLabel} (AS 3)</p>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="bg-[rgba(23,69,127,0.07)] border-b border-[var(--sand)]">
            <th className="px-4 py-2 text-left text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Particulars</th>
            <th className="px-4 py-2 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider w-48">Sub-Amount (₹)</th>
            <th className="px-4 py-2 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider w-48">Total (₹)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr
              key={i}
              className={`border-b border-[var(--cream)] ${
                r.isHeading ? 'bg-[var(--cream-2)]' : ''
              } ${r.isBold ? 'font-semibold' : ''}`}
            >
              <td className="px-4 py-1.5">{r.isHeading ? <span className="font-bold text-[var(--ink)]">{r.label}</span> : r.label}</td>
              <td className="px-4 py-1.5 text-right font-mono">
                {r.subAmount != null ? formatIndianCurrency(r.subAmount) : ''}
              </td>
              <td className="px-4 py-1.5 text-right font-mono">
                {r.total != null ? formatIndianCurrency(r.total) : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {schedule && (
        <div className="border-t border-[var(--sand)]">
          <div className="px-4 py-3 bg-[var(--cream-2)]">
            <p className="text-sm font-semibold text-[var(--ink)]">{schedule.title}</p>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--cream-2)] border-y border-[var(--sand)]">
                <th className="px-4 py-2 text-left font-medium text-[var(--ink-2)]">Particulars</th>
                <th className="px-4 py-2 text-right font-medium text-[var(--ink-2)] w-48">Current Year (₹)</th>
                <th className="px-4 py-2 text-right font-medium text-[var(--ink-2)] w-48">Previous Year (₹)</th>
              </tr>
            </thead>
            <tbody>
              {schedule.items.map((it, idx) => (
                <tr key={idx} className="border-b border-[var(--cream)]">
                  <td className="px-4 py-1.5">{it.label}</td>
                  <td className="px-4 py-1.5 text-right font-mono">{formatIndianCurrency(it.currentYear)}</td>
                  <td className="px-4 py-1.5 text-right font-mono">
                    {it.previousYear != null ? formatIndianCurrency(it.previousYear) : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

