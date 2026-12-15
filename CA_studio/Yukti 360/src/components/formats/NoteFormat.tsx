'use client';

import { formatIndianCurrency } from '@/lib/utils/currencyFormat';

interface NoteItem {
  label: string;
  currentYear: number;
  previousYear?: number;
  indent?: number;
  isBold?: boolean;
}

interface NoteFormatProps {
  noteNumber: string;
  title: string;
  items: NoteItem[];
  total: number;
  previousYearTotal?: number;
  showPreviousYear?: boolean;
}

export function NoteFormat({
  noteNumber,
  title,
  items,
  total,
  previousYearTotal,
  showPreviousYear = true,
}: NoteFormatProps) {
  return (
    <div className="bg-white border border-[var(--sand)] rounded-lg overflow-hidden mb-4">
      <div className="px-4 py-2 bg-[rgba(23,69,127,0.07)] border-b border-[var(--sand)]">
        <h4 className="text-sm font-semibold text-[var(--ink)]">
          Note {noteNumber}: {title}
        </h4>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[var(--sand)]">
            <th className="px-4 py-2 text-left font-medium text-[var(--ink-2)]">Particulars</th>
            <th className="px-4 py-2 text-right font-medium text-[var(--ink-2)] w-36">Current Year (₹)</th>
            {showPreviousYear && (
              <th className="px-4 py-2 text-right font-medium text-[var(--ink-2)] w-36">Previous Year (₹)</th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <tr key={i} className="border-b border-[var(--cream)]">
              <td
                className={`px-4 py-1.5 ${item.isBold ? 'font-semibold' : ''}`}
                style={{ paddingLeft: `${(item.indent || 0) * 16 + 16}px` }}
              >
                {item.label}
              </td>
              <td className="px-4 py-1.5 text-right font-mono">
                {formatIndianCurrency(item.currentYear)}
              </td>
              {showPreviousYear && (
                <td className="px-4 py-1.5 text-right font-mono">
                  {item.previousYear !== undefined ? formatIndianCurrency(item.previousYear) : ''}
                </td>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-[var(--cream-2)] border-t-2 border-[var(--sand)] font-bold">
            <td className="px-4 py-2">Total</td>
            <td className="px-4 py-2 text-right font-mono">{formatIndianCurrency(total)}</td>
            {showPreviousYear && (
              <td className="px-4 py-2 text-right font-mono">
                {previousYearTotal !== undefined ? formatIndianCurrency(previousYearTotal) : ''}
              </td>
            )}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
