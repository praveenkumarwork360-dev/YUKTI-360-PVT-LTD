'use client';

import { useState, useRef, useEffect } from 'react';
import { getCurrentFY } from '@/lib/utils/dateUtils';
import { Calendar } from 'lucide-react';

interface DateRangeFilterProps {
  fromDate: string;
  toDate: string;
  onDateChange: (from: string, to: string) => void;
  allRange?: { from: string; to: string } | null;
}

export function DateRangeFilter({ fromDate, toDate, onDateChange, allRange }: DateRangeFilterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current) return;
      if (!menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onEscape);
    };
  }, [isOpen]);

  // Format from local date parts — toISOString() converts to UTC and shifts the
  // date one day earlier for timezones ahead of UTC (e.g. IST).
  const toLocalISO = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = toLocalISO(new Date());
  const fy = getCurrentFY();

  const presets = [
    {
      label: 'This Month',
      getRange: () => {
        const now = new Date();
        return {
          from: toLocalISO(new Date(now.getFullYear(), now.getMonth(), 1)),
          to: today,
        };
      },
    },
    {
      label: 'This Quarter',
      getRange: () => {
        const now = new Date();
        const qMonth = Math.floor(now.getMonth() / 3) * 3;
        return {
          from: toLocalISO(new Date(now.getFullYear(), qMonth, 1)),
          to: today,
        };
      },
    },
    {
      label: 'This FY',
      getRange: () => {
        return { from: fy.start, to: fy.end };
      },
    },
    {
      label: 'Last FY',
      getRange: () => {
        const now = new Date();
        const y = now.getMonth() < 3 ? now.getFullYear() - 2 : now.getFullYear() - 1;
        return { from: `${y}-04-01`, to: `${y + 1}-03-31` };
      },
    },
    ...(allRange ? [{ label: 'All', getRange: () => allRange }] : []),
  ];

  const hasActiveFilter = fromDate !== fy.start || toDate !== fy.end;

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen(v => !v)}
        className={`inline-flex items-center justify-center h-[34px] px-3 gap-1.5 border rounded-[10px] transition-colors text-[13px] font-semibold ${
          isOpen || hasActiveFilter
            ? 'border-[rgba(23,69,127,0.45)] bg-[rgba(23,69,127,0.10)] text-[var(--navy,#17457F)]'
            : 'border-[rgba(23,69,127,0.25)] text-[var(--navy,#17457F)] hover:border-[rgba(23,69,127,0.45)] hover:bg-[rgba(23,69,127,0.10)] bg-[rgba(23,69,127,0.06)]'
        }`}
        title="Date Filters"
      >
        <Calendar className="h-4 w-4" />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-1 w-80 bg-white border border-[var(--sand)] rounded-xl shadow-xl z-50 p-4 space-y-4">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-[var(--ink-2)]">Date Range</span>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  onDateChange(fy.start, fy.end);
                  setIsOpen(false);
                }}
                className="text-[11px] text-[var(--navy)] hover:underline"
              >
                Reset
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label>
              <span className="mb-1 block text-[11px] font-semibold text-[var(--ink-3)]">From</span>
              <input
                type="date"
                value={fromDate}
                onChange={e => onDateChange(e.target.value, toDate)}
                className="h-8 w-full px-2 text-xs border border-[var(--sand)] rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-[var(--navy)] focus:border-[var(--navy)]"
              />
            </label>
            <label>
              <span className="mb-1 block text-[11px] font-semibold text-[var(--ink-3)]">To</span>
              <input
                type="date"
                value={toDate}
                onChange={e => onDateChange(fromDate, e.target.value)}
                className="h-8 w-full px-2 text-xs border border-[var(--sand)] rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-[var(--navy)] focus:border-[var(--navy)]"
              />
            </label>
          </div>

        </div>
      )}
    </div>
  );
}
