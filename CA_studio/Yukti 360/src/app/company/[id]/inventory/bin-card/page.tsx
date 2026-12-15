'use client';

import { useState, useMemo } from 'react';
import { useCompany } from '@/hooks/useCompany';
import { useJournalEntries } from '@/hooks/useJournalEntries';
import { DateRangeFilter } from '@/components/export/DateRangeFilter';
import { ExportButtons } from '@/components/export/ExportButtons';
import { getCurrentFY } from '@/lib/utils/dateUtils';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';
import { ENTITY_TYPES } from '@/lib/constants/entityTypes';
import type { JournalEntry } from '@/lib/accounting/computeEngine';
import type { EntityType } from '@/types/company';

interface BinCardRow {
  date: string;
  particulars: string;
  received: number;
  issued: number;
  balance: number;
}

function computeBinCard(entries: JournalEntry[], itemName: string): BinCardRow[] {
  const rows: BinCardRow[] = [];
  let balance = 0;

  for (const entry of entries) {
    for (const line of entry.lines) {
      if (line.account_name !== itemName) continue;
      const received = line.debit || 0;
      const issued = line.credit || 0;
      if (received > 0 || issued > 0) {
        balance += received - issued;
        rows.push({
          date: entry.entry_date,
          particulars: entry.narration || entry.voucher_type,
          received,
          issued,
          balance: Math.max(0, balance),
        });
      }
    }
  }

  return rows;
}

function getStockItems(entries: JournalEntry[]): string[] {
  const items = new Set<string>();
  for (const entry of entries) {
    for (const line of entry.lines) {
      if (line.account_group === 'Inventories' || line.account_group === 'Stock-in-Trade') items.add(line.account_name);
    }
  }
  return Array.from(items).sort();
}

export default function BinCardPage() {
  const { company, companyId, loading: companyLoading } = useCompany();
  const fy = getCurrentFY();
  const [fromDate, setFromDate] = useState(fy.start);
  const [toDate, setToDate] = useState(fy.end);
  const [selectedItem, setSelectedItem] = useState('');

  const { entries, loading } = useJournalEntries({
    companyId: companyId || '',
    fromDate,
    toDate,
    enabled: !!companyId,
  });

  const stockItems = useMemo(() => getStockItems(entries), [entries]);
  const binCard = useMemo(() => selectedItem ? computeBinCard(entries, selectedItem) : [], [entries, selectedItem]);

  if (companyLoading || !company) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;

  const columns = [
    { header: 'Date', key: 'date' },
    { header: 'Particulars', key: 'particulars' },
    { header: 'Received (₹)', key: 'received', align: 'right' as const, isMono: true },
    { header: 'Issued (₹)', key: 'issued', align: 'right' as const, isMono: true },
    { header: 'Balance (₹)', key: 'balance', align: 'right' as const, isMono: true },
  ];

  return (
    <div>
      <div className="flex items-center justify-end gap-2 mb-4">
        <div className="hidden">
          <DateRangeFilter fromDate={fromDate} toDate={toDate} onDateChange={(f, t) => { setFromDate(f); setToDate(t); }} />
        </div>
        {binCard.length > 0 && (
          <ExportButtons title={`Bin Card - ${selectedItem}`} companyName={company.name} entityType={entityLabel} dateRange={`${fromDate} to ${toDate}`} columns={columns} data={binCard} />
        )}
      </div>

      {/* Item selector */}
      <div className="mb-4 bg-white border border-[var(--sand)] rounded-xl px-4 py-3">
        <label className="text-sm font-medium text-[var(--ink-2)] block mb-1">Select Item:</label>
        {loading ? (
          <p className="text-sm text-[var(--ink-3)]">Loading items...</p>
        ) : stockItems.length === 0 ? (
          <p className="text-sm text-[var(--ink-3)]">No stock items found. Create journal entries with Stock-in-Trade accounts.</p>
        ) : (
          <select
            value={selectedItem}
            onChange={e => setSelectedItem(e.target.value)}
            className="w-full max-w-md px-3 py-2 border border-[var(--sand)] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--navy)]"
          >
            <option value="">— Select an item —</option>
            {stockItems.map(item => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        )}
      </div>

      {selectedItem && binCard.length === 0 && !loading && (
        <div className="bg-white border border-[var(--sand)] rounded-xl p-12 text-center">
          <p className="text-sm text-[var(--ink-3)]">No movements found for {selectedItem}.</p>
        </div>
      )}

      {selectedItem && binCard.length > 0 && (
        <div className="bg-white border border-[var(--sand)] rounded-xl overflow-hidden">
          <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
            <p className="text-[11px] text-white/60 uppercase tracking-wide">{company.name}</p>
            <h3 className="text-base font-bold text-white mt-0.5">Bin Card — {selectedItem}</h3>
            <p className="text-xs text-white/60 mt-0.5">{fromDate} to {toDate}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0">
                <tr className="bg-[rgba(23,69,127,0.07)] border-b border-[var(--sand)]">
                  {columns.map(col => (
                    <th key={col.key} className={`px-3 py-2.5 text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider ${col.align === 'right' ? 'text-right' : 'text-left'}`}>{col.header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {binCard.map((r, i) => (
                  <tr key={`${r.date}-${i}`} className="border-b border-[var(--cream)]">
                    <td className="px-3 py-1.5 whitespace-nowrap">{r.date}</td>
                    <td className="px-3 py-2 text-[var(--ink-2)]">{r.particulars}</td>
                    <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{r.received > 0 ? formatIndianCurrency(r.received) : ''}</td>
                    <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{r.issued > 0 ? formatIndianCurrency(r.issued) : ''}</td>
                    <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums font-semibold">{formatIndianCurrency(r.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
