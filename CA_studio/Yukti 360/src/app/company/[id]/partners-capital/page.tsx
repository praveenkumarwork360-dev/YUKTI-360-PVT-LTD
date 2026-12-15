'use client';

import { useState, useMemo } from 'react';
import { useCompany } from '@/hooks/useCompany';
import { useJournalEntries } from '@/hooks/useJournalEntries';
import { DateRangeFilter } from '@/components/export/DateRangeFilter';
import { ExportButtons } from '@/components/export/ExportButtons';
import { getCurrentFY } from '@/lib/utils/dateUtils';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';
import { ENTITY_TYPES } from '@/lib/constants/entityTypes';
import { computeAllBalances } from '@/lib/accounting/computeEngine';
import { computeLedger } from '@/lib/accounting/ledgerCompute';
import { AlertBanner } from '@/components/layout/AlertBanner';
import { detectPartnerChanges } from '@/lib/utils/edgeCases';
import type { EntityType } from '@/types/company';

type CapitalMethod = 'fixed' | 'fluctuating';

export default function PartnersCapitalPage() {
  const { company, companyId, loading: companyLoading } = useCompany();
  const fy = getCurrentFY();
  const [fromDate, setFromDate] = useState(fy.start);
  const [toDate, setToDate] = useState(fy.end);
  const [method, setMethod] = useState<CapitalMethod>('fluctuating');

  const { entries, loading } = useJournalEntries({
    companyId: companyId || '',
    fromDate,
    toDate,
    enabled: !!companyId,
  });

  const balances = useMemo(() => computeAllBalances(entries), [entries]);

  // Find partner capital accounts
  const partnerCapitalAccounts = useMemo(() =>
    balances.filter(b =>
      b.account_group === 'Share Capital' ||
      b.account_group === 'Partners Capital' ||
      b.account_group === 'Capital Account' ||
      b.account_name.toLowerCase().includes('capital a/c') ||
      b.account_name.toLowerCase().includes("capital account")
    ), [balances]);

  // Find partner current accounts (for fixed method)
  const partnerCurrentAccounts = useMemo(() =>
    balances.filter(b =>
      b.account_name.toLowerCase().includes('current a/c') ||
      b.account_name.toLowerCase().includes('current account')
    ), [balances]);

  // Find partner drawings accounts
  const partnerDrawingsAccounts = useMemo(() =>
    balances.filter(b =>
      b.account_name.toLowerCase().includes('drawing')
    ), [balances]);

  // Kept above the loading return so the hook runs on every render (Rules of Hooks).
  // Detect partner admission/retirement
  const partnerChanges = useMemo(() => detectPartnerChanges(entries, fromDate, toDate), [entries, fromDate, toDate]);

  if (companyLoading || !company) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;


  // Build T-format data for each partner
  const allPartnerAccounts = method === 'fixed'
    ? [...partnerCapitalAccounts, ...partnerCurrentAccounts]
    : partnerCapitalAccounts;

  // Build summary table
  const summaryColumns = [
    { header: 'S.No', key: 'sno' },
    { header: 'Partner / Account', key: 'account_name' },
    { header: 'Account Group', key: 'account_group' },
    { header: 'Debit (₹)', key: 'total_debit', align: 'right' as const, isMono: true },
    { header: 'Credit (₹)', key: 'total_credit', align: 'right' as const, isMono: true },
    { header: 'Balance (₹)', key: 'balance_display', align: 'right' as const, isMono: true },
  ];

  const summaryData = allPartnerAccounts.map((b, i) => ({
    sno: i + 1,
    account_name: b.account_name,
    account_group: b.account_group,
    total_debit: b.total_debit,
    total_credit: b.total_credit,
    balance_display: `${formatIndianCurrency(b.balance)} ${b.balance_type}`,
  }));

  // Add drawings if any
  partnerDrawingsAccounts.forEach((d, i) => {
    summaryData.push({
      sno: allPartnerAccounts.length + i + 1,
      account_name: d.account_name,
      account_group: d.account_group,
      total_debit: d.total_debit,
      total_credit: d.total_credit,
      balance_display: `${formatIndianCurrency(d.balance)} ${d.balance_type}`,
    });
  });

  const exportColumns = summaryColumns;
  const exportData = summaryData;

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <div className="flex border border-[var(--sand)] rounded-xl overflow-hidden">
          {(['fluctuating', 'fixed'] as CapitalMethod[]).map(m => (
            <button
              key={m}
              onClick={() => setMethod(m)}
              className={`px-3 py-1.5 text-sm ${method === m ? 'bg-[var(--navy)] text-white' : 'bg-white text-[var(--ink-2)] hover:bg-[var(--cream-2)]'}`}
            >
              {m === 'fixed' ? 'Fixed Capital' : 'Fluctuating Capital'}
            </button>
          ))}
        </div>
        <div className="hidden">
          <DateRangeFilter fromDate={fromDate} toDate={toDate} onDateChange={(f, t) => { setFromDate(f); setToDate(t); }} />
        </div>
        <div className="ml-auto">
          <ExportButtons title="Partners Capital" companyName={company.name} entityType={entityLabel} dateRange={`${fromDate} to ${toDate}`} columns={exportColumns} data={exportData} />
        </div>
      </div>

      {partnerChanges.admissions.length > 0 && (
        <AlertBanner type="info" title="Partner Admission Detected" message={`New partner(s) admitted during this period: ${partnerChanges.admissions.join(', ')}. Ensure goodwill and revaluation entries are recorded.`} />
      )}
      {partnerChanges.retirements.length > 0 && (
        <AlertBanner type="warning" title="Partner Retirement Detected" message={`Partner(s) retired during this period: ${partnerChanges.retirements.join(', ')}. Ensure settlement, goodwill, and revaluation entries are recorded.`} />
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>
      ) : allPartnerAccounts.length === 0 ? (
        <div className="bg-white border border-[var(--sand)] rounded-xl p-12 text-center">
          <p className="text-sm text-[var(--ink-3)]">No partner capital accounts found. Create journal entries with partner capital accounts first.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Summary Table */}
          <div className="bg-white border border-[var(--sand)] rounded-xl overflow-hidden">
            <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
            <p className="text-[11px] text-white/60 uppercase tracking-wide">{company.name}</p>
            <h3 className="text-base font-bold text-white mt-0.5">Partners&apos; Capital Account — {method === 'fixed' ? 'Fixed Method' : 'Fluctuating Method'}</h3>
            <p className="text-xs text-white/60 mt-0.5">{fromDate} to {toDate}</p>
          </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0">
                  <tr className="bg-[rgba(23,69,127,0.07)] border-b border-[var(--sand)]">
                    <th className="px-3 py-2.5 text-left text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider w-16">S.No</th>
                    <th className="px-3 py-2.5 text-left text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Partner / Account</th>
                    <th className="px-3 py-2.5 text-left text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Account Group</th>
                    <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Debit (₹)</th>
                    <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Credit (₹)</th>
                    <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Balance (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {summaryData.map((row, i) => (
                    <tr key={i} className="border-b border-[var(--cream)] hover:bg-[var(--cream)]/30 transition-colors">
                      <td className="px-3 py-2 text-xs text-[var(--ink-3)]">{row.sno}</td>
                      <td className="px-3 py-2 font-medium text-[var(--ink)]">{row.account_name}</td>
                      <td className="px-3 py-2 text-[var(--ink-2)]">{row.account_group}</td>
                      <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{row.total_debit > 0 ? formatIndianCurrency(row.total_debit) : ''}</td>
                      <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{row.total_credit > 0 ? formatIndianCurrency(row.total_credit) : ''}</td>
                      <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums font-semibold">{row.balance_display}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Individual Partner Ledgers */}
          {allPartnerAccounts.map(account => {
            const ledgerRows = computeLedger(entries, account.account_name);
            return (
              <div key={account.account_name} className="bg-white border border-[var(--sand)] rounded-xl overflow-hidden">
                <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
                  <h4 className="text-sm font-bold text-white">{account.account_name}</h4>
                  <p className="text-xs text-white/60 mt-0.5">Balance: {formatIndianCurrency(account.balance)} {account.balance_type}</p>
                </div>
                {ledgerRows.length === 0 ? (
                  <div className="text-center py-8"><p className="text-[var(--ink-3)]">No transactions found.</p></div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-[rgba(23,69,127,0.07)] border-b border-[var(--sand)]">
                          <th className="px-3 py-2.5 text-left text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Date</th>
                          <th className="px-3 py-2.5 text-left text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Particulars</th>
                          <th className="px-3 py-2.5 text-left text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Voucher Type</th>
                          <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Debit (₹)</th>
                          <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Credit (₹)</th>
                          <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Balance (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledgerRows.map((r, i) => (
                          <tr key={i} className="border-b border-[var(--cream)]">
                            <td className="px-3 py-2 text-[var(--ink-2)]">{r.date}</td>
                            <td className="px-3 py-2">{r.particulars}</td>
                            <td className="px-3 py-2 text-xs text-[var(--ink-3)]">{r.voucher_type}</td>
                            <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{r.debit > 0 ? formatIndianCurrency(r.debit) : ''}</td>
                            <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{r.credit > 0 ? formatIndianCurrency(r.credit) : ''}</td>
                            <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums font-semibold">{formatIndianCurrency(r.running_balance)} {r.balance_type}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
