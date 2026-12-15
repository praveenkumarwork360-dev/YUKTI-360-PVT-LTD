'use client';

import { useMemo } from 'react';
import { useCompany } from '@/hooks/useCompany';
import { useJournalEntries } from '@/hooks/useJournalEntries';
import { RegisterFormat } from '@/components/formats/RegisterFormat';
import { DateRangeFilter } from '@/components/export/DateRangeFilter';
import { ExportButtons } from '@/components/export/ExportButtons';
import { useReportDateRange } from '@/hooks/useReportDateRange';
import { ENTITY_TYPES } from '@/lib/constants/entityTypes';
import { computeTrialBalance } from '@/lib/accounting/trialBalanceCompute';
import type { EntityType } from '@/types/company';

export default function TrialBalancePage() {
  const { company, companyId, loading: companyLoading } = useCompany();
  const { fromDate, toDate, setFromDate, setToDate, allRange } = useReportDateRange(companyId, { cumulative: true });

  const { entries, loading } = useJournalEntries({
    companyId: companyId || '',
    fromDate,
    toDate,
    enabled: !!companyId,
  });

  const trialBalance = useMemo(() => computeTrialBalance(entries), [entries]);

  if (companyLoading || !company) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;

  // Trial balance format: Particulars, L.F., Dr. Amount, Cr. Amount
  const columns = [
    { header: 'Particulars', key: 'account_name', width: 'w-[55%]' },
    { header: 'L.F.', key: 'lf', width: 'w-16', align: 'center' as const },
    { header: 'Dr. Amount (₹)', key: 'debit_balance', width: 'w-[20%]', align: 'right' as const, isMono: true },
    { header: 'Cr. Amount (₹)', key: 'credit_balance', width: 'w-[20%]', align: 'right' as const, isMono: true },
  ];

  // Use serial number as a simple, stable Ledger Folio reference for now.
  // This makes the L.F. column meaningful and consistent across reports.
  const tableData = trialBalance.rows.map(r => ({
    account_name: r.account_name,
    lf: String(r.sno),
    debit_balance: r.debit_balance || '',
    credit_balance: r.credit_balance || '',
  }));

  const totals = {
    debit_balance: trialBalance.totalDebit,
    credit_balance: trialBalance.totalCredit,
  };

  return (
    <div>
      <div className="flex items-center justify-end gap-2 mb-4">
        <div className="hidden">
          <DateRangeFilter
            fromDate={fromDate}
            toDate={toDate}
            onDateChange={(f, t) => { setFromDate(f); setToDate(t); }}
            allRange={allRange}
          />
        </div>
        <ExportButtons title="Trial Balance" companyName={company.name} entityType={entityLabel} dateRange={`As at ${toDate}`} columns={columns} data={tableData} />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>
      ) : (
        <RegisterFormat
          title="Trial Balance"
          subtitle={`As at ${toDate}`}
          companyName={company.name}
          columns={columns}
          data={tableData}
          totals={totals}
          emptyMessage="No accounts to display. Create journal entries first."
          linkColumnKey="account_name"
          getRowHref={(row) =>
            `/company/${companyId}/ledger?account=${encodeURIComponent(row.account_name)}&view=tformat`
          }
        />
      )}
    </div>
  );
}
