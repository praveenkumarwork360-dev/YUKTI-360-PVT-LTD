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
import type { EntityType } from '@/types/company';

export default function TradingAccountPage() {
  const { company, companyId, loading: companyLoading } = useCompany();
  const { fromDate, toDate, setFromDate, setToDate } = useReportDateRange(companyId);

  const { entries, loading } = useJournalEntries({
    companyId: companyId || '',
    fromDate,
    toDate,
    enabled: !!companyId,
  });

  const tradingAccount = useMemo(() => computeTradingAccount(entries), [entries]);

  if (companyLoading || !company) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;

  const leftColumns = [
    { header: 'Particulars', key: 'name' },
    { header: 'Amount (₹)', key: 'amount', align: 'right' as const },
  ];

  const rightColumns = [
    { header: 'Particulars', key: 'name' },
    { header: 'Amount (₹)', key: 'amount', align: 'right' as const },
  ];

  // Export columns (flat format for CSV/Excel/PDF)
  const exportColumns = [
    { header: 'Side', key: 'side' },
    { header: 'Particulars', key: 'name' },
    { header: 'Amount (₹)', key: 'amount', align: 'right' as const, isMono: true },
  ];

  const exportData = [
    ...tradingAccount.debitItems.map(i => ({ side: 'Dr', name: i.name, amount: i.amount })),
    ...tradingAccount.creditItems.map(i => ({ side: 'Cr', name: i.name, amount: i.amount })),
  ];

  const balancedTotal = Math.max(
    tradingAccount.debitItems.reduce((s, i) => s + i.amount, 0),
    tradingAccount.creditItems.reduce((s, i) => s + i.amount, 0)
  );

  return (
    <div>
      <div className="flex items-center justify-end gap-2 mb-4">
        <div className="hidden">
          <DateRangeFilter fromDate={fromDate} toDate={toDate} onDateChange={(f, t) => { setFromDate(f); setToDate(t); }} />
        </div>
        <ExportButtons title="Trading Account" companyName={company.name} entityType={entityLabel} dateRange={`${fromDate} to ${toDate}`} columns={exportColumns} data={exportData} />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>
      ) : (
        <TAccountFormat
          title="Trading Account"
          subtitle={`For the period ${fromDate} to ${toDate}`}
          companyName={company.name}
          leftLabel="Dr."
          rightLabel="Cr."
          hideSideLabels
          leftColumns={leftColumns}
          rightColumns={rightColumns}
          leftData={tradingAccount.debitItems}
          rightData={tradingAccount.creditItems}
          leftTotal={balancedTotal}
          rightTotal={balancedTotal}
        />
      )}
    </div>
  );
}
