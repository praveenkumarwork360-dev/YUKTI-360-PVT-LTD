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
import { computeAllBalances } from '@/lib/accounting/computeEngine';
import type { EntityType } from '@/types/company';

export default function BRSPage() {
  const { company, companyId, loading: companyLoading } = useCompany();
  const fy = getCurrentFY();
  const [fromDate, setFromDate] = useState(fy.start);
  const [toDate, setToDate] = useState(fy.end);
  const [bankPassbookBalance, setBankPassbookBalance] = useState<string>('');
  const [showNewEntry, setShowNewEntry] = useState(false);

  const { entries, loading, createEntry } = useJournalEntries({
    companyId: companyId || '',
    fromDate,
    toDate,
    enabled: !!companyId,
  });

  const balances = useMemo(() => computeAllBalances(entries), [entries]);

  // Find bank accounts
  const bankAccounts = useMemo(() =>
    balances.filter(b =>
      (b.account_group === 'Bank Balances' || b.account_group === 'Cash & Bank' || b.account_group === 'Suspense & Clearing') &&
      (b.account_name.toLowerCase().includes('bank') ||
       b.account_name.toLowerCase().includes('cash at bank'))
    ), [balances]);

  if (companyLoading || !company) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;

  const cashBookBalance = bankAccounts.reduce((s, b) => s + b.balance, 0);
  const passbookBalance = parseFloat(bankPassbookBalance) || 0;
  const difference = cashBookBalance - passbookBalance;

  const columns = [
    { header: 'Particulars', key: 'label' },
    { header: 'Amount (₹)', key: 'amount', align: 'right' as const, isMono: true },
  ];

  const brsData = [
    { label: 'Balance as per Cash Book', amount: cashBookBalance },
    { label: 'Balance as per Bank Passbook / Statement', amount: passbookBalance },
    { label: 'Difference', amount: difference },
  ];

  return (
    <div>
      <div className="flex items-center justify-end gap-2 mb-4">
        <div className="hidden">
          <DateRangeFilter fromDate={fromDate} toDate={toDate} onDateChange={(f, t) => { setFromDate(f); setToDate(t); }} />
        </div>
        <button onClick={() => setShowNewEntry(true)} className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold bg-[var(--navy)] text-white rounded-lg hover:bg-[var(--navy-2)] transition-colors">
          <Plus className="h-3.5 w-3.5" /> New Entry
        </button>
        <ExportButtons title="BRS" companyName={company!.name} entityType={entityLabel} dateRange={`As at ${toDate}`} columns={columns} data={brsData} />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>
      ) : (
        <div className="space-y-6">
          {/* Bank Account Summary */}
          <div className="bg-white border border-[var(--sand)] rounded-xl overflow-hidden">
              <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
              <p className="text-[11px] text-white/60 uppercase tracking-wide">{company!.name}</p>
              <h3 className="text-base font-bold text-white mt-0.5">Bank Reconciliation Statement</h3>
              <p className="text-xs text-white/60 mt-0.5">As at {toDate}</p>
            </div>

            <div className="p-6 space-y-6">
              {/* Cash Book Balance (from system) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-[var(--cream)] border border-[var(--sand)] rounded-xl px-4 py-3">
                  <p className="text-[11px] text-[var(--ink-3)] font-semibold uppercase tracking-wider">Balance as per Cash Book</p>
                  <p className="text-xl font-bold font-mono text-[var(--navy-2)]">{formatIndianCurrency(cashBookBalance)}</p>
                  <p className="text-xs text-[var(--ink-3)] mt-1">(Auto-computed from journal entries)</p>
                </div>
                <div className="border border-[var(--sand)] rounded-xl px-4 py-3">
                  <label className="block text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider mb-1">Balance as per Bank Passbook</label>
                  <input
                    type="number"
                    value={bankPassbookBalance}
                    onChange={e => setBankPassbookBalance(e.target.value)}
                    placeholder="Enter bank passbook balance"
                    className="w-full px-3 py-2 border border-[var(--sand)] rounded-xl text-right font-mono text-lg focus:outline-none focus:ring-2 focus:ring-[var(--navy)] focus:border-transparent"
                  />
                </div>
              </div>

              {/* Difference */}
              {bankPassbookBalance && (
                <div className={`px-4 py-3 rounded-xl border ${
                  Math.abs(difference) < 0.01
                    ? 'bg-green-50 border-green-200'
                    : 'bg-yellow-50 border-yellow-200'
                }`}>
                  <p className="text-sm font-medium">
                    {Math.abs(difference) < 0.01
                      ? 'Balances match — No reconciliation items.'
                      : `Difference: ${formatIndianCurrency(Math.abs(difference))} ${difference > 0 ? '(Cash Book > Passbook)' : '(Passbook > Cash Book)'}`}
                  </p>
                </div>
              )}

              {/* Bank Accounts Table */}
              {bankAccounts.length > 0 && (
                <div>
                  <h4 className="text-sm font-medium text-[var(--ink-2)] mb-2">Bank Accounts in Cash Book</h4>
                  <table className="w-full text-sm border border-[var(--sand)] rounded-xl overflow-hidden">
                    <thead>
                      <tr className="bg-[rgba(23,69,127,0.07)] border-b border-[var(--sand)]">
                        <th className="px-3 py-2.5 text-left text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Account Name</th>
                        <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Debit (₹)</th>
                        <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Credit (₹)</th>
                        <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Balance (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bankAccounts.map(b => (
                        <tr key={b.account_name} className="border-b border-[var(--cream)]">
                          <td className="px-3 py-2 font-medium">{b.account_name}</td>
                          <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{b.total_debit > 0 ? formatIndianCurrency(b.total_debit) : ''}</td>
                          <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{b.total_credit > 0 ? formatIndianCurrency(b.total_credit) : ''}</td>
                          <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums font-semibold">{formatIndianCurrency(b.balance)} {b.balance_type}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[var(--cream-2)] border-t-2 border-[var(--sand-2)] font-bold">
                        <td className="px-3 py-2">Total</td>
                        <td className="px-3 py-2" colSpan={2} />
                        <td className="px-3 py-2 text-right font-mono">{formatIndianCurrency(cashBookBalance)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {bankAccounts.length === 0 && (
                <div className="text-center py-8">
                  <p className="text-[var(--ink-3)]">No bank accounts found in the Cash Book. Create journal entries with Bank accounts to reconcile.</p>
                </div>
              )}

              {/* BRS Note */}
              <div className="bg-[var(--cream)] border border-[var(--sand)] rounded-xl px-4 py-3 text-sm text-[var(--navy-2)]">
                <p className="font-medium">How to Reconcile:</p>
                <p className="mt-1">Common causes of difference: Cheques issued but not presented, cheques deposited but not credited, direct debits/credits by bank, bank charges, interest credited by bank.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      <ManualEntryDialog
        open={showNewEntry}
        onOpenChange={setShowNewEntry}
        companyId={companyId || ''}
        onSave={createEntry}
        defaultVoucherType="Contra"
      />
    </div>
  );
}
