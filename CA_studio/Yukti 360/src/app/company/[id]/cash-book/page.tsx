'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { Plus, Columns3, ChevronDown } from 'lucide-react';
import { useCompany } from '@/hooks/useCompany';
import { useJournalEntries } from '@/hooks/useJournalEntries';
import { computeCashBook, type CashBookRow } from '@/lib/accounting/cashBookCompute';
import { CashBookFormat } from '@/components/formats/CashBookFormat';
import { DateRangeFilter } from '@/components/export/DateRangeFilter';
import { ExportButtons } from '@/components/export/ExportButtons';
import { exportElementAsImagePDF } from '@/components/export/exportUtils';
import { ManualEntryDialog } from '@/components/entries/ManualEntryDialog';
import { getCurrentFY } from '@/lib/utils/dateUtils';
import { ENTITY_TYPES } from '@/lib/constants/entityTypes';
import type { EntityType } from '@/types/company';
import { listJournalEntries } from '@/lib/offlineDb';

export default function CashBookPage() {
  const { company, companyId, loading: companyLoading } = useCompany();
  const fy = getCurrentFY();
  const [fromDate, setFromDate] = useState(fy.start);
  const [toDate, setToDate] = useState(fy.end);
  const [cbType, setCbType] = useState<'single' | 'double' | 'triple'>('double');
  const [showNewEntry, setShowNewEntry] = useState(false);
  const [showColMenu, setShowColMenu] = useState(false);
  const colMenuRef = useRef<HTMLDivElement | null>(null);
  const printRef = useRef<HTMLDivElement | null>(null);

  const { entries, loading, createEntry } = useJournalEntries({
    companyId: companyId || '',
    fromDate,
    toDate,
    enabled: !!companyId,
  });

  // Computed here rather than via useComputedData so multi-account rows carry
  // per-account detail (one line per account). Same function, same entries,
  // same type — every balance and total is identical.
  const cashBook = useMemo(
    () => computeCashBook(entries, cbType, { withDetails: true }),
    [entries, cbType],
  );

  const allRange = useMemo(() => {
    if (!companyId) return null;
    const all = listJournalEntries(companyId);
    if (!all.length) return null;
    return { from: all[0].entry_date, to: all[all.length - 1].entry_date };
  }, [companyId, entries]);

  // Auto-expand date range so entries outside default FY are visible
  const rangeExpanded = useRef(false);
  useEffect(() => {
    if (!allRange || rangeExpanded.current) return;
    let changed = false;
    if (allRange.from < fromDate) { setFromDate(allRange.from); changed = true; }
    if (allRange.to > toDate) { setToDate(allRange.to); changed = true; }
    if (changed) rangeExpanded.current = true;
  }, [allRange, fromDate, toDate]);

  useEffect(() => {
    if (!showColMenu) return;
    const close = (e: MouseEvent) => { if (colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) setShowColMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowColMenu(false); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [showColMenu]);

  if (companyLoading || !company) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;

  // Downloads keep the one-line particulars/L.F. strings; the per-account detail
  // is screen-only, so it is stripped here to keep export rows exactly as before.
  const exportRow = ({ details: _details, detailsReconcile: _reconcile, ...row }: CashBookRow, side: string) => ({
    ...row,
    side,
    // Include JE code inside the Date column for downloads.
    date: `${String(row.date ?? '')} (${String(row.entry_code ?? '')})`,
  });
  const exportData = [
    ...cashBook.receipts.map((r) => exportRow(r, 'Receipt')),
    ...cashBook.payments.map((p) => exportRow(p, 'Payment')),
  ];

  const exportColumns = [
    { header: 'Side', key: 'side' },
    { header: 'Date', key: 'date' },
    { header: 'Particulars', key: 'particulars' },
    { header: 'Cash (₹)', key: 'cashAmount', align: 'right' as const },
    { header: 'Bank (₹)', key: 'bankAmount', align: 'right' as const },
  ];

  const handleSave = async (entry: Parameters<typeof createEntry>[0]) => {
    const created = await createEntry(entry);
    // Expand the viewed period so the new entry is visible
    if (entry.entry_date < fromDate) setFromDate(entry.entry_date);
    if (entry.entry_date > toDate) setToDate(entry.entry_date);
    return created;
  };

  return (
    <div>
      {/* toolbar */}
      <div className="flex items-center gap-2 mb-4">
        <div className="hidden">
          <DateRangeFilter
            fromDate={fromDate}
            toDate={toDate}
            onDateChange={(from, to) => { setFromDate(from); setToDate(to); }}
            allRange={allRange}
          />
        </div>
        <div className="relative" ref={colMenuRef}>
          <button
            type="button"
            onClick={() => setShowColMenu(v => !v)}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold bg-[var(--navy)] text-white rounded-lg hover:bg-[var(--navy-2)] transition-colors"
          >
            <Columns3 className="h-3.5 w-3.5" /> Column
            <ChevronDown className="h-3 w-3 ml-0.5" />
          </button>
          {showColMenu && (
            <div className="absolute left-0 mt-1 w-40 bg-white border border-[var(--sand)] rounded-xl shadow-xl z-30 p-1.5">
              {(['single', 'double', 'triple'] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => { setCbType(t); setShowColMenu(false); }}
                  className={`w-full h-8 px-2.5 text-left text-xs font-medium rounded-lg flex items-center gap-2.5 transition-colors hover:bg-[rgba(23,69,127,0.06)] ${
                    cbType === t
                      ? 'text-[var(--ink)] font-semibold'
                      : 'text-[var(--ink)]'
                  }`}
                >
                  {t === 'single' ? 'Single Column' : t === 'double' ? 'Double Column' : 'Triple Column'}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => setShowNewEntry(true)} className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold bg-[var(--navy)] text-white rounded-lg hover:bg-[var(--navy-2)] transition-colors">
            <Plus className="h-3.5 w-3.5" /> New Entry
          </button>
          <ExportButtons
            title="Cash Book"
            companyName={company.name}
            entityType={entityLabel}
            dateRange={`${fromDate} to ${toDate}`}
            columns={exportColumns}
            data={exportData}
            pdfOrientation="landscape"
            onPdf={() =>
              exportElementAsImagePDF({
                element: printRef.current,
                title: 'Cash Book',
                orientation: 'landscape',
              })
            }
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" />
        </div>
      ) : cashBook.receipts.length === 0 && cashBook.payments.length === 0 ? (
        <div className="bg-white border border-[var(--sand)] rounded-xl p-12 text-center">
          <p className="text-sm text-[var(--ink-3)]">No cash/bank transactions found for this period.</p>
        </div>
      ) : (
        <div ref={printRef}>
          <CashBookFormat
            type={cbType}
            companyName={company.name}
            period={`${fromDate} to ${toDate}`}
            fromDate={fromDate}
            toDate={toDate}
            receipts={cashBook.receipts}
            payments={cashBook.payments}
            openingCash={cashBook.openingCash}
            openingBank={cashBook.openingBank}
            closingCash={cashBook.closingCash}
            closingBank={cashBook.closingBank}
            totalDiscountAllowed={cashBook.totalDiscountAllowed}
            totalDiscountReceived={cashBook.totalDiscountReceived}
          />
        </div>
      )}

      <ManualEntryDialog
        open={showNewEntry}
        onOpenChange={setShowNewEntry}
        companyId={companyId || ''}
        onSave={handleSave}
        defaultVoucherType="Receipt"
      />
    </div>
  );
}
