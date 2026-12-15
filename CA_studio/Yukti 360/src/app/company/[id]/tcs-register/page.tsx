'use client';

import { useState, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { useCompany } from '@/hooks/useCompany';
import { useJournalEntries } from '@/hooks/useJournalEntries';
import { DateRangeFilter } from '@/components/export/DateRangeFilter';
import { ExportButtons } from '@/components/export/ExportButtons';
import { ManualEntryDialog } from '@/components/entries/ManualEntryDialog';
import { getCurrentFY } from '@/lib/utils/dateUtils';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';
import { ENTITY_TYPES } from '@/lib/constants/entityTypes';
import { computeTCSRegister } from '@/lib/accounting/tcsCompute';
import type { EntityType } from '@/types/company';

export default function TCSRegisterPage() {
  const { company, companyId, loading: companyLoading } = useCompany();
  const fy = getCurrentFY();
  const [fromDate, setFromDate] = useState(fy.start);
  const [toDate, setToDate] = useState(fy.end);
  const [showNewEntry, setShowNewEntry] = useState(false);

  const { entries, loading, createEntry } = useJournalEntries({
    companyId: companyId || '',
    fromDate,
    toDate,
    enabled: !!companyId,
  });

  const tcsRows = useMemo(() => computeTCSRegister(entries), [entries]);

  if (companyLoading || !company) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;

  const totalTCS = tcsRows.reduce((s, r) => s + r.tcsAmount, 0);
  const totalSales = tcsRows.reduce((s, r) => s + r.saleAmount, 0);
  const deposited = tcsRows.filter(r => r.status === 'deposited');
  const pending = tcsRows.filter(r => r.status !== 'deposited');
  const totalDeposited = deposited.reduce((s, r) => s + r.tcsAmount, 0);
  const totalPending = pending.reduce((s, r) => s + r.tcsAmount, 0);

  const columns = [
    { header: 'S.No', key: 'sno' },
    { header: 'Date', key: 'date' },
    { header: 'Buyer Name', key: 'buyerName' },
    { header: 'PAN', key: 'pan' },
    { header: 'Section', key: 'section' },
    { header: 'Sale Amount (₹)', key: 'saleAmount', align: 'right' as const, isMono: true },
    { header: 'TCS Rate (%)', key: 'tcsRate', align: 'right' as const },
    { header: 'TCS Amount (₹)', key: 'tcsAmount', align: 'right' as const, isMono: true },
    { header: 'Status', key: 'status' },
  ];

  const data = tcsRows.map((r, i) => ({ sno: i + 1, ...r }));

  return (
    <div>
      <div className="flex items-center justify-end gap-2 mb-4">
        <div className="hidden">
          <DateRangeFilter fromDate={fromDate} toDate={toDate} onDateChange={(f, t) => { setFromDate(f); setToDate(t); }} />
        </div>
        <button onClick={() => setShowNewEntry(true)} className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold bg-[var(--navy)] text-white rounded-lg hover:bg-[var(--navy-2)] transition-colors">
          <Plus className="h-3.5 w-3.5" /> New Entry
        </button>
        <ExportButtons title="TCS Register" companyName={company!.name} entityType={entityLabel} dateRange={`${fromDate} to ${toDate}`} columns={columns} data={data} />
      </div>

      {!loading && tcsRows.length > 0 && (
        <div className="mb-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[var(--cream)] border border-[var(--sand)] rounded-xl px-4 py-3">
            <p className="text-[11px] text-[var(--ink-3)] font-semibold uppercase tracking-wider">Total TCS Collected</p>
            <p className="text-lg font-bold font-mono text-[var(--navy-2)]">{formatIndianCurrency(totalTCS)}</p>
            <p className="text-xs text-[var(--ink-3)] mt-1">on {formatIndianCurrency(totalSales)} sales</p>
          </div>
          <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-3">
            <p className="text-[11px] text-[var(--ink-3)] font-semibold uppercase tracking-wider">TCS Deposited</p>
            <p className="text-lg font-bold font-mono text-green-700">{formatIndianCurrency(totalDeposited)}</p>
            <p className="text-xs text-[var(--ink-3)] mt-1">{deposited.length} transaction{deposited.length !== 1 ? 's' : ''}</p>
          </div>
          <div className="bg-yellow-50 border border-yellow-200 rounded-xl px-4 py-3">
            <p className="text-[11px] text-[var(--ink-3)] font-semibold uppercase tracking-wider">TCS Pending Deposit</p>
            <p className="text-lg font-bold font-mono text-yellow-700">{formatIndianCurrency(totalPending)}</p>
            <p className="text-xs text-[var(--ink-3)] mt-1">{pending.length} transaction{pending.length !== 1 ? 's' : ''}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>
      ) : tcsRows.length === 0 ? (
        <div className="bg-white border border-[var(--sand)] rounded-xl p-12 text-center">
          <p className="text-sm text-[var(--ink-3)]">No TCS collections found. Create journal entries with TCS payable accounts (under Duties & Taxes) to populate this register.</p>
        </div>
      ) : (
        <div className="bg-white border border-[var(--sand)] rounded-xl overflow-hidden">
          <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
            <p className="text-[11px] text-white/60 uppercase tracking-wide">{company!.name}</p>
            <h3 className="text-base font-bold text-white mt-0.5">TCS Register</h3>
            <p className="text-xs text-white/60 mt-0.5">{fromDate} to {toDate}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0">
                <tr className="bg-[rgba(23,69,127,0.07)] border-b border-[var(--sand)]">
                  {columns.map(col => (
                    <th key={col.key} className={`px-3 py-2.5 text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'}`}>{col.header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tcsRows.map((r, i) => (
                  <tr key={`${r.date}-${r.buyerName}-${i}`} className="border-b border-[var(--cream)]">
                    <td className="px-3 py-2 text-xs text-[var(--ink-3)]">{i + 1}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">{r.date}</td>
                    <td className="px-3 py-2 font-medium text-[var(--ink)]">{r.buyerName || '—'}</td>
                    <td className="px-3 py-2 font-mono text-xs">{r.pan || '—'}</td>
                    <td className="px-3 py-2">{r.section || '—'}</td>
                    <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{formatIndianCurrency(r.saleAmount)}</td>
                    <td className="px-3 py-2 text-right">{r.tcsRate}%</td>
                    <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{formatIndianCurrency(r.tcsAmount)}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                        r.status === 'deposited' ? 'bg-green-100 text-green-700' :
                        r.status === 'collected' ? 'bg-[var(--cream)] text-[var(--navy-2)]' :
                        'bg-yellow-100 text-yellow-700'
                      }`}>
                        {r.status.charAt(0).toUpperCase() + r.status.slice(1)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[var(--cream-2)] border-t-2 border-[var(--sand-2)] font-bold">
                  <td className="px-3 py-2" colSpan={5}>Total</td>
                  <td className="px-3 py-2 text-right font-mono">{formatIndianCurrency(totalSales)}</td>
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2 text-right font-mono">{formatIndianCurrency(totalTCS)}</td>
                  <td className="px-3 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      <ManualEntryDialog
        open={showNewEntry}
        onOpenChange={setShowNewEntry}
        companyId={companyId || ''}
        onSave={createEntry}
      />
    </div>
  );
}
