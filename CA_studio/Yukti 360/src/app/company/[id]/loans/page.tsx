'use client';

import { useState, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { useCompany } from '@/hooks/useCompany';
import { useJournalEntries } from '@/hooks/useJournalEntries';
import { RegisterFormat } from '@/components/formats/RegisterFormat';
import { DateRangeFilter } from '@/components/export/DateRangeFilter';
import { ExportButtons } from '@/components/export/ExportButtons';
import { ManualEntryDialog } from '@/components/entries/ManualEntryDialog';
import { getCurrentFY } from '@/lib/utils/dateUtils';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';
import { ENTITY_TYPES } from '@/lib/constants/entityTypes';
import { computeAllBalances } from '@/lib/accounting/computeEngine';
import { computeLedger } from '@/lib/accounting/ledgerCompute';
import type { EntityType } from '@/types/company';

export default function LoansPage() {
  const { company, companyId, loading: companyLoading } = useCompany();
  const fy = getCurrentFY();
  const [fromDate, setFromDate] = useState(fy.start);
  const [toDate, setToDate] = useState(fy.end);
  const [selectedAccount, setSelectedAccount] = useState<string | null>(null);
  const [showNewEntry, setShowNewEntry] = useState(false);

  const { entries, loading, createEntry } = useJournalEntries({
    companyId: companyId || '',
    fromDate,
    toDate,
    enabled: !!companyId,
  });

  const balances = useMemo(() => computeAllBalances(entries), [entries]);
  const loanAccounts = useMemo(() =>
    balances.filter(b =>
      b.account_group === 'Long-term Borrowings' ||
      b.account_group === 'Short-term Borrowings' ||
      b.account_group === 'Loans (Liability)' ||
      b.account_group === 'Long-term Loans & Advances' ||
      b.account_group === 'Short-term Loans & Advances' ||
      b.account_name.toLowerCase().includes('loan') ||
      b.account_name.toLowerCase().includes('borrowing')
    ), [balances]);

  if (companyLoading || !company) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;

  if (selectedAccount) {
    const ledgerRows = computeLedger(entries, selectedAccount);
    const columns = [
      { header: 'Date', key: 'date' },
      { header: 'Particulars', key: 'particulars' },
      { header: 'Voucher Type', key: 'voucher_type' },
      { header: 'Debit (₹)', key: 'debit', align: 'right' as const, isMono: true },
      { header: 'Credit (₹)', key: 'credit', align: 'right' as const, isMono: true },
      { header: 'Balance (₹)', key: 'balance_display', align: 'right' as const, isMono: true },
    ];
    const data = ledgerRows.map(r => ({ ...r, balance_display: `${formatIndianCurrency(r.running_balance)} ${r.balance_type}` }));
    const totalDebit = ledgerRows.reduce((s, r) => s + r.debit, 0);
    const totalCredit = ledgerRows.reduce((s, r) => s + r.credit, 0);

    return (
      <div>
        <div className="flex items-center gap-2 mb-4">
          <button onClick={() => setSelectedAccount(null)} className="px-3 py-1.5 text-sm border border-[var(--sand)] rounded-xl hover:bg-[var(--cream)]/30 transition-colors">Back to Loans</button>
          <div className="hidden">
            <DateRangeFilter fromDate={fromDate} toDate={toDate} onDateChange={(f, t) => { setFromDate(f); setToDate(t); }} />
          </div>
          <div className="ml-auto">
            <ExportButtons title={selectedAccount} companyName={company.name} entityType={entityLabel} dateRange={`${fromDate} to ${toDate}`} columns={columns} data={data} />
          </div>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>
        ) : (
          <RegisterFormat title={`${selectedAccount} — Ledger`} subtitle={`${fromDate} to ${toDate}`} companyName={company.name} columns={columns} data={data} totals={{ debit: totalDebit, credit: totalCredit }} emptyMessage="No transactions found." />
        )}
      </div>
    );
  }

  const totalBorrowed = loanAccounts.filter(b => b.balance_type === 'Cr').reduce((s, b) => s + b.balance, 0);
  const totalLent = loanAccounts.filter(b => b.balance_type === 'Dr').reduce((s, b) => s + b.balance, 0);

  const columns = [
    { header: 'S.No', key: 'sno' },
    { header: 'Account Name', key: 'account_name' },
    { header: 'Account Group', key: 'account_group' },
    { header: 'Debit (₹)', key: 'total_debit', align: 'right' as const, isMono: true },
    { header: 'Credit (₹)', key: 'total_credit', align: 'right' as const, isMono: true },
    { header: 'Balance (₹)', key: 'balance_display', align: 'right' as const, isMono: true },
  ];

  const data = loanAccounts.map((b, i) => ({
    sno: i + 1,
    account_name: b.account_name,
    account_group: b.account_group,
    total_debit: b.total_debit,
    total_credit: b.total_credit,
    balance_display: `${formatIndianCurrency(b.balance)} ${b.balance_type}`,
  }));

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <div className="hidden">
          <DateRangeFilter fromDate={fromDate} toDate={toDate} onDateChange={(f, t) => { setFromDate(f); setToDate(t); }} />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => setShowNewEntry(true)} className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold bg-[var(--navy)] text-white rounded-lg hover:bg-[var(--navy-2)] transition-colors">
            <Plus className="h-3.5 w-3.5" /> New Entry
          </button>
          <ExportButtons title="Loans" companyName={company.name} entityType={entityLabel} dateRange={`${fromDate} to ${toDate}`} columns={columns} data={data} />
        </div>
      </div>

      {!loading && loanAccounts.length > 0 && (
        <div className="mb-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            <p className="text-[11px] text-[var(--ink-3)] font-semibold uppercase tracking-wider">Total Borrowed (Cr)</p>
            <p className="text-lg font-bold font-mono text-red-700">{formatIndianCurrency(totalBorrowed)}</p>
          </div>
          <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-3">
            <p className="text-[11px] text-[var(--ink-3)] font-semibold uppercase tracking-wider">Total Loans Given (Dr)</p>
            <p className="text-lg font-bold font-mono text-green-700">{formatIndianCurrency(totalLent)}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>
      ) : loanAccounts.length === 0 ? (
        <div className="bg-white border border-[var(--sand)] rounded-xl p-12 text-center">
          <p className="text-sm text-[var(--ink-3)]">No loan accounts found. Create journal entries with Loan/Borrowing accounts to see this register.</p>
        </div>
      ) : (
        <div className="bg-white border border-[var(--sand)] rounded-xl overflow-hidden">
          <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
            <p className="text-[11px] text-white/60 uppercase tracking-wide">{company.name}</p>
            <h3 className="text-base font-bold text-white mt-0.5">Loans & Borrowings Register</h3>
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
                {loanAccounts.map((b, i) => (
                  <tr key={b.account_name} className="border-b border-[var(--cream)] hover:bg-[var(--cream)] cursor-pointer" onClick={() => setSelectedAccount(b.account_name)}>
                    <td className="px-3 py-2 text-xs text-[var(--ink-3)]">{i + 1}</td>
                    <td className="px-3 py-2 font-medium text-[var(--navy)]">{b.account_name}</td>
                    <td className="px-3 py-2 text-[var(--ink-2)]">{b.account_group}</td>
                    <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{b.total_debit > 0 ? formatIndianCurrency(b.total_debit) : ''}</td>
                    <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{b.total_credit > 0 ? formatIndianCurrency(b.total_credit) : ''}</td>
                    <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums font-semibold">{formatIndianCurrency(b.balance)} {b.balance_type}</td>
                  </tr>
                ))}
              </tbody>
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
