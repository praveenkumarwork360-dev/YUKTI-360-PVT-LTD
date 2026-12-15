'use client';

import { useMemo } from 'react';
import { useCompany } from '@/hooks/useCompany';
import { useJournalEntries } from '@/hooks/useJournalEntries';
import { TAccountFormat } from '@/components/formats/TAccountFormat';
import { DateRangeFilter } from '@/components/export/DateRangeFilter';
import { ExportButtons } from '@/components/export/ExportButtons';
import { useReportDateRange } from '@/hooks/useReportDateRange';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';
import { ENTITY_TYPES } from '@/lib/constants/entityTypes';
import { computeTradingAccount } from '@/lib/accounting/tradingAccountCompute';
import { computeProfitLoss } from '@/lib/accounting/profitLossCompute';
import { computeFundsFlow } from '@/lib/accounting/fundsFlowCompute';
import type { EntityType } from '@/types/company';

export default function FundsFlowPage() {
  const { company, companyId, loading: companyLoading } = useCompany();
  const { fromDate, toDate, setFromDate, setToDate } = useReportDateRange(companyId);

  const { entries, loading } = useJournalEntries({
    companyId: companyId || '',
    fromDate,
    toDate,
    enabled: !!companyId,
  });

  const tradingAccount = useMemo(() => computeTradingAccount(entries), [entries]);
  const profitLoss = useMemo(() => computeProfitLoss(entries, tradingAccount.grossProfit), [entries, tradingAccount.grossProfit]);
  // Note: Funds flow requires previous year entries for comparison — using empty array as fallback
  const fundsFlow = useMemo(() => computeFundsFlow(entries, [], profitLoss.netProfit), [entries, profitLoss.netProfit]);

  if (companyLoading || !company) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;

  const balancedTotal = Math.max(fundsFlow.totalSources, fundsFlow.totalApplications);

  const exportColumns = [
    { header: 'Side', key: 'side' },
    { header: 'Particulars', key: 'label' },
    { header: 'Amount (₹)', key: 'amount', align: 'right' as const, isMono: true },
  ];

  const exportData = [
    ...fundsFlow.sources.map(i => ({ side: 'Sources', label: i.label, amount: i.amount })),
    ...fundsFlow.applications.map(i => ({ side: 'Applications', label: i.label, amount: i.amount })),
  ];

  return (
    <div>
      <div className="flex items-center justify-end gap-2 mb-4">
        <div className="hidden">
          <DateRangeFilter fromDate={fromDate} toDate={toDate} onDateChange={(f, t) => { setFromDate(f); setToDate(t); }} />
        </div>
        <ExportButtons title="Funds Flow Statement" companyName={company.name} entityType={entityLabel} dateRange={`${fromDate} to ${toDate}`} columns={exportColumns} data={exportData} />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>
      ) : entries.length === 0 ? (
        <div className="bg-white border border-[var(--sand)] rounded-xl p-12 text-center">
          <p className="text-sm text-[var(--ink-3)]">No entries found. Create journal entries to generate a Funds Flow Statement.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Sources & Applications — T-format */}
          <TAccountFormat
            title="Statement of Sources & Applications of Funds"
            subtitle={`For the period ${fromDate} to ${toDate}`}
            companyName={company.name}
            leftLabel="Sources of Funds"
            rightLabel="Applications of Funds"
            leftColumns={[
              { header: 'Particulars', key: 'label' },
              { header: 'Amount (₹)', key: 'amount', align: 'right' },
            ]}
            rightColumns={[
              { header: 'Particulars', key: 'label' },
              { header: 'Amount (₹)', key: 'amount', align: 'right' },
            ]}
            leftData={fundsFlow.sources}
            rightData={fundsFlow.applications}
            leftTotal={balancedTotal}
            rightTotal={balancedTotal}
          />

          {/* Working Capital Changes */}
          {fundsFlow.workingCapitalChanges.length > 0 && (
            <div className="bg-white border border-[var(--sand)] rounded-xl overflow-hidden">
              <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
                <h3 className="text-sm font-bold text-white">Statement of Changes in Working Capital</h3>
                <p className="text-xs text-white/60 mt-0.5">{fromDate} to {toDate}</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[rgba(23,69,127,0.07)] border-b border-[var(--sand)]">
                      <th className="px-3 py-2.5 text-left text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Particulars</th>
                      <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Current Year (₹)</th>
                      <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Previous Year (₹)</th>
                      <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Increase (₹)</th>
                      <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider">Decrease (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fundsFlow.workingCapitalChanges.map((wc, i) => (
                      <tr key={i} className="border-b border-[var(--cream)]">
                        <td className="px-3 py-2">{wc.item}</td>
                        <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{formatIndianCurrency(wc.currentYear)}</td>
                        <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{formatIndianCurrency(wc.previousYear)}</td>
                        <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums text-green-700">{wc.increase > 0 ? formatIndianCurrency(wc.increase) : ''}</td>
                        <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums text-red-700">{wc.decrease > 0 ? formatIndianCurrency(wc.decrease) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[var(--cream-2)] border-t-2 border-[var(--sand-2)] font-bold">
                      <td className="px-3 py-2" colSpan={3}>Net Change in Working Capital</td>
                      <td className="px-3 py-2 text-right font-mono" colSpan={2}>
                        {formatIndianCurrency(Math.abs(fundsFlow.netWorkingCapitalChange))}
                        {fundsFlow.netWorkingCapitalChange >= 0 ? ' (Increase)' : ' (Decrease)'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
