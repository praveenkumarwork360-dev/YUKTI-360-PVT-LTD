'use client';

import { useEffect, useMemo, useState } from 'react';
import { useCompany } from '@/hooks/useCompany';
import { useJournalEntries } from '@/hooks/useJournalEntries';
import { ScheduleIIIAgeingCard } from '@/components/formats/ScheduleIIIAgeingCard';
import { useAgeingBasis, useInvoiceDueDates } from '@/components/bills/ageingBasis';
import { daysBetween, localISODate } from '@/components/bills/shared/format';
import { computeDebtorAgeing } from '@/lib/accounting/ageingCompute';
import {
  listInvoicesV2,
  listSalesInvoices,
  type InvoiceV2,
  type SalesInvoice,
} from '@/lib/accounting/gstInvoices';
import { INVOICE_DATA_CHANGED_EVENT } from '@/lib/journalSync';

function inr(n: number): string {
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/* ── Unified receivable row ── */
interface ReceivableRow {
  id: string;
  date: string;
  invoiceNo: string;
  party: string;
  partyGstin: string;
  totalAmount: number;
  amountReceived: number;
  pending: number;
  dueDate: string;
  paymentMode: string;
  items: string;
  isOverdue: boolean;
  overdueDays: number;
  source: 'v2' | 'legacy';
}

/** Whole days past `dueDate` as at `today` (0 when not yet due or no due date). */
function daysOverdue(dueDate: string, today: string): number {
  return dueDate ? Math.max(0, daysBetween(dueDate, today)) : 0;
}

export default function BillsReceivablePage() {
  const { company, companyId, loading } = useCompany();
  const { entries } = useJournalEntries({ companyId: companyId || '', enabled: !!companyId });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [basis, setBasis] = useAgeingBasis();
  const dueDates = useInvoiceDueDates(companyId, 'receivable');

  const today = localISODate();
  const debtorAgeing = useMemo(
    () => (entries.length ? computeDebtorAgeing(entries, today, 'schedule_iii', { basis, dueDates }).sort((a, b) => b.ageing.total - a.ageing.total) : []),
    [entries, today, basis, dueDates],
  );

  /** Days O/s on the chosen basis: since the bill date, or past the due date
      (the bill date when there's none) — negative while not yet due. */
  const daysOutstanding = (r: ReceivableRow) => daysBetween(basis === 'due' && r.dueDate ? r.dueDate : r.date, today);

  useEffect(() => {
    const handler = () => setTick((x) => x + 1);
    window.addEventListener(INVOICE_DATA_CHANGED_EVENT, handler);
    return () => window.removeEventListener(INVOICE_DATA_CHANGED_EVENT, handler);
  }, []);

  const rows = useMemo<ReceivableRow[]>(() => {
    if (!companyId) return [];

    const v2Rows: ReceivableRow[] = listInvoicesV2(companyId)
      .filter((inv) => inv.doc_type !== 'CREDIT_NOTE' && (inv.amount_pending ?? 0) > 0)
      .map((inv: InvoiceV2) => {
        const due = inv.due_date || '';
        const od = daysOverdue(due, today);
        return {
          id: inv.id,
          date: inv.invoice_date,
          invoiceNo: inv.invoice_no,
          party: inv.buyer_name,
          partyGstin: inv.buyer_gstin || '',
          totalAmount: inv.total_amount,
          amountReceived: inv.amount_received ?? 0,
          pending: inv.amount_pending ?? inv.total_amount,
          dueDate: due,
          paymentMode: inv.payment_mode || 'CREDIT',
          items: inv.items?.map((i) => i.description).filter(Boolean).join(', ') || '-',
          isOverdue: od > 0,
          overdueDays: od,
          source: 'v2',
        };
      });

    const legacyRows: ReceivableRow[] = listSalesInvoices(companyId)
      .filter((inv) => (inv.amount_pending ?? 0) > 0)
      .map((inv: SalesInvoice) => {
        const due = inv.due_date || '';
        const od = daysOverdue(due, today);
        return {
          id: inv.id,
          date: inv.invoice_date,
          invoiceNo: inv.invoice_no,
          party: inv.customer_name,
          partyGstin: inv.customer_gstin || '',
          totalAmount: inv.total,
          amountReceived: inv.amount_received ?? 0,
          pending: inv.amount_pending ?? inv.total,
          dueDate: due,
          paymentMode: inv.payment_mode || 'CREDIT',
          items: inv.narration || inv.hsn_code || '-',
          isOverdue: od > 0,
          overdueDays: od,
          source: 'legacy',
        };
      });

    return [...v2Rows, ...legacyRows].sort((a, b) => b.date.localeCompare(a.date));
  }, [companyId, tick, today]);

  const selected = rows.find((r) => r.id === selectedId) || null;

  // Credit notes (returns) against the selected invoice
  const creditNotes = useMemo(() => {
    if (!companyId || !selected || selected.source !== 'v2') return [];
    return listInvoicesV2(companyId).filter(
      (x) => x.doc_type === 'CREDIT_NOTE' && x.original_invoice_no === selected.invoiceNo
    );
  }, [companyId, selected, tick]);
  const totalReturns = creditNotes.reduce((s, cn) => s + cn.total_amount, 0);

  const totalPending = rows.reduce((s, r) => s + r.pending, 0);
  const overdue30 = rows.filter((r) => r.overdueDays > 30).reduce((s, r) => s + r.pending, 0);
  const overdueCount = rows.filter((r) => r.isOverdue).length;

  if (loading || !company || !companyId) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">

      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--sand)] bg-white p-4">
          <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Total Pending</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
            <span className="text-sm text-[var(--ink-3)]">&#8377;</span>{inr(totalPending)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--ink-3)]">{rows.length} invoice{rows.length !== 1 ? 's' : ''} outstanding</p>
        </div>
        <div className="rounded-xl border border-[var(--sand)] bg-white p-4">
          <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Overdue &gt; 30 Days</p>
          <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${overdue30 > 0 ? 'text-red-600' : 'text-[var(--ink)]'}`}>
            <span className="text-sm text-[var(--ink-3)]">&#8377;</span>{inr(overdue30)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--ink-3)]">Requires follow-up</p>
        </div>
        <div className="rounded-xl border border-[var(--sand)] bg-white p-4">
          <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Overdue Invoices</p>
          <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${overdueCount > 0 ? 'text-amber-600' : 'text-[var(--ink)]'}`}>
            {overdueCount}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--ink-3)]">Past due date</p>
        </div>
      </div>

      {/* ── Main Table ── */}
      <div className="rounded-xl border border-[var(--sand)] bg-white">
        <div className="flex items-center justify-between border-b border-[var(--cream)] px-4 py-2.5">
          <h3 className="text-sm font-bold text-[var(--ink)]">Outstanding Receivables</h3>
          <span className="text-[11px] text-[var(--ink-3)]">{rows.length} entries</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-xs">
            <thead>
              <tr className="border-b border-[var(--cream)] bg-[var(--cream-2)]/80">
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Date</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Invoice No</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Party</th>
                <th className="px-4 py-2.5 text-right text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Pending</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Due Date</th>
                <th
                  className="px-4 py-2.5 text-right text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]"
                  title={basis === 'due' ? 'Days past the due date (the bill date when there is none)' : 'Days since the bill date'}
                >
                  {basis === 'due' ? 'Days Past Due' : 'Days O/s'}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-xs text-[var(--ink-3)]">
                    No outstanding receivables. All invoices are fully paid.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const days = daysOutstanding(r);
                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedId(r.id)}
                      className={`cursor-pointer border-t border-[var(--cream-2)] transition-colors ${selectedId === r.id ? 'bg-[var(--cream)]/60' : 'hover:bg-[var(--cream-2)]/60'}`}
                    >
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ink-2)]">{r.date}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-[var(--ink)]">{r.invoiceNo}</td>
                      <td className="max-w-[200px] truncate px-4 py-2.5 text-[11px] font-medium text-[var(--ink-2)]">{r.party}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-[11px] font-bold text-[var(--ink)]">{inr(r.pending)}</td>
                      <td className="px-4 py-2.5 text-[11px]">
                        {r.dueDate ? (
                          <span className={`inline-flex items-center gap-1 font-mono ${r.isOverdue ? 'font-semibold text-red-600' : 'text-[var(--ink-3)]'}`}>
                            {r.dueDate}
                            {r.isOverdue && (
                              <span className="rounded bg-red-50 px-1 py-px text-[9px] font-bold text-red-500">{r.overdueDays}d</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-[var(--sand-2)]">-</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[11px]">
                        {basis === 'due' && days < 0 ? (
                          <span className="font-sans text-[var(--ink-3)]">Not due</span>
                        ) : days > 0 ? (
                          <span className={r.isOverdue ? 'font-semibold text-red-600' : 'text-[var(--ink-2)]'}>{days}</span>
                        ) : (
                          <span className="text-[var(--sand-2)]">0</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Debtors Ageing (Schedule III) ── */}
      <ScheduleIIIAgeingCard
        title="Debtors Ageing (Schedule III)"
        rows={debtorAgeing}
        asAt={today}
        nameHeader="Party Name"
        emptyText="No outstanding debtors. All receivables are settled."
        basis={basis}
        onBasisChange={setBasis}
      />

      {/* ── Slide-Out Drawer ── */}
      {selected && (
        <>
          <div className="fixed inset-0 z-40 bg-black/20" onClick={() => setSelectedId(null)} />
          <div className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-[var(--sand)] bg-white shadow-2xl">
            {/* Drawer header */}
            <div className="flex items-center justify-between border-b border-[var(--cream)] px-5 py-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Invoice Details</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-[var(--ink)]">{selected.invoiceNo}</p>
              </div>
              <button
                onClick={() => setSelectedId(null)}
                className="rounded-lg p-1.5 text-[var(--ink-3)] transition-colors hover:bg-[var(--cream)] hover:text-[var(--ink-2)]"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Drawer body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Party info */}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Customer</p>
                <p className="mt-1 text-sm font-semibold text-[var(--ink)]">{selected.party}</p>
                {selected.partyGstin && (
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-3)]">{selected.partyGstin}</p>
                )}
              </div>

              {/* Financial breakdown */}
              <div className="rounded-lg border border-[var(--cream)] bg-[var(--cream-2)] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--ink-3)]">Original Invoice Total</span>
                  <span className="font-mono text-[11px] font-semibold text-[var(--ink)]">{inr(selected.totalAmount)}</span>
                </div>
                {creditNotes.length > 0 && (
                  <>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-red-400 pt-1">Returns (Credit Notes)</div>
                    {creditNotes.map((cn) => (
                      <div key={cn.id} className="flex items-center justify-between pl-3">
                        <span className="text-[11px] text-[var(--ink-3)]">{cn.invoice_no}{cn.invoice_date ? ` · ${cn.invoice_date}` : ''}</span>
                        <span className="font-mono text-[11px] text-red-600">−{inr(cn.total_amount)}</span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between border-t border-dashed border-[var(--sand)] pt-2">
                      <span className="text-[11px] text-[var(--ink-3)]">Net After Returns</span>
                      <span className="font-mono text-[11px] font-semibold text-[var(--ink-2)]">{inr(selected.totalAmount - totalReturns)}</span>
                    </div>
                  </>
                )}
                {selected.amountReceived > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[var(--ink-3)]">Payments Received</span>
                    <span className="font-mono text-[11px] font-semibold text-emerald-600">−{inr(selected.amountReceived)}</span>
                  </div>
                )}
                <div className="border-t border-[var(--sand)] pt-2.5 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[var(--ink-2)]">Net Outstanding</span>
                  <span className="font-mono text-sm font-bold text-[var(--ink)]">{inr(selected.pending)}</span>
                </div>
              </div>

              {/* Meta */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Invoice Date</p>
                  <p className="mt-0.5 font-mono text-[11px] font-semibold text-[var(--ink-2)]">{selected.date}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Due Date</p>
                  <p className={`mt-0.5 font-mono text-[11px] font-semibold ${selected.isOverdue ? 'text-red-600' : 'text-[var(--ink-2)]'}`}>
                    {selected.dueDate || '-'}
                    {selected.isOverdue && <span className="ml-1 text-[9px] text-red-500">({selected.overdueDays}d overdue)</span>}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Payment Mode</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-[var(--ink-2)]">{selected.paymentMode}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Status</p>
                  <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${selected.isOverdue ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'}`}>
                    {selected.isOverdue ? 'Overdue' : 'Pending'}
                  </span>
                </div>
              </div>

              {/* Items */}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Items / Description</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-2)]">{selected.items}</p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
