'use client';

import { useMemo, useState } from 'react';
import { useCompany } from '@/hooks/useCompany';
import { ReturnModal } from '@/components/invoices/ReturnModal';
import {
  deleteInvoiceV2,
  listInvoicesV2,
  type CdnReason,
  type InvoiceV2,
} from '@/lib/accounting/gstInvoices';
import { getFiling } from '@/lib/gstr1/gstr1Db';

function inr(n: number): string {
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const REASON_LABELS: Record<CdnReason, string> = {
  SALES_RETURN: 'Sales Return',
  PRICE_REDUCTION: 'Price Reduction',
  DEFICIENCY_SERVICE: 'Deficiency in Service',
  POST_SALE_DISCOUNT: 'Post-Sale Discount',
  CORRECTION: 'Correction',
  OTHER: 'Other',
};

export default function SalesReturnsPage() {
  const { company, companyId, loading } = useCompany();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<InvoiceV2 | null>(null);
  const [tick, setTick] = useState(0);

  const creditNotes = useMemo(() => {
    if (!companyId) return [];
    return listInvoicesV2(companyId)
      .filter((inv) => inv.doc_type === 'CREDIT_NOTE')
      .sort((a, b) => b.invoice_date.localeCompare(a.invoice_date));
  }, [companyId, tick]);

  const totalAmount = creditNotes.reduce((s, r) => s + r.total_amount, 0);

  // A note already on the portal (IRN) or in a filed GSTR-1 can still be
  // corrected in the books, but the user is told the return will not change.
  const startEdit = (note: InvoiceV2) => {
    const notes: string[] = [];
    if (note.irn) notes.push('an IRN has been generated for it, so the e-invoice on the portal will not change');
    if (getFiling(companyId || '', note.period)?.filed) notes.push(`GSTR-1 for ${note.period} is marked filed, so the return will not change`);
    if (notes.length && !window.confirm(`Edit ${note.invoice_no}? Note: ${notes.join('; ')}. Only your books will be updated.`)) return;
    setEditing(note);
  };

  const handleDelete = (note: InvoiceV2) => {
    if (!window.confirm(`Delete credit note ${note.invoice_no}?`)) return;
    deleteInvoiceV2(note.id);
    setTick((x) => x + 1);
  };

  if (loading || !company || !companyId) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2 mb-4">
        <button
          onClick={() => setIsModalOpen(true)}
          className="h-9 rounded-lg bg-[var(--navy)] px-4 text-sm font-semibold text-white hover:bg-[var(--navy-2)]"
        >
          + New Sales Return
        </button>
      </div>

      {(isModalOpen || editing) && (
        <ReturnModal
          key={editing?.id ?? 'new'}
          companyId={companyId}
          returnType="SALES"
          initial={editing}
          onClose={() => { setIsModalOpen(false); setEditing(null); }}
          onSave={() => setTick((x) => x + 1)}
        />
      )}

      {/* ── Summary Card ── */}
      <div className="rounded-xl border border-[var(--sand)] bg-white p-4">
        <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Total Credit Notes</p>
        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
          <span className="text-sm text-[var(--ink-3)]">&#8377;</span>{inr(totalAmount)}
        </p>
        <p className="mt-0.5 text-[11px] text-[var(--ink-3)]">{creditNotes.length} note{creditNotes.length !== 1 ? 's' : ''} issued</p>
      </div>

      {/* ── Credit Notes Table ── */}
      <div className="rounded-xl border border-[var(--sand)] bg-white">
        <div className="flex items-center justify-between border-b border-[var(--cream)] px-4 py-2.5">
          <h3 className="text-sm font-bold text-[var(--ink)]">Credit Notes</h3>
          <span className="text-[11px] text-[var(--ink-3)]">{creditNotes.length} entries</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-xs">
            <thead>
              <tr className="border-b border-[var(--cream)] bg-[var(--cream-2)]/80">
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Date</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">CN No</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Original Inv</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Customer</th>
                <th className="px-4 py-2.5 text-right text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Amount</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Reason</th>
                <th className="w-24 px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {creditNotes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-xs text-[var(--ink-3)]">
                    No credit notes issued yet.
                  </td>
                </tr>
              ) : (
                creditNotes.map((r) => (
                  <tr key={r.id} className="border-t border-[var(--cream-2)] hover:bg-[var(--cream-2)]/60" onDoubleClick={() => startEdit(r)} title="Double-click to edit">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ink-2)]">{r.invoice_date}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-[var(--ink)]">{r.invoice_no}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ink-2)]">{r.original_invoice_no || '—'}</td>
                    <td className="max-w-[200px] truncate px-4 py-2.5 text-[11px] font-medium text-[var(--ink-2)]">{r.buyer_name}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[11px] font-bold text-[var(--ink)]">{inr(r.total_amount)}</td>
                    <td className="px-4 py-2.5 text-[11px] text-[var(--ink-3)]">{REASON_LABELS[r.cdn_reason as CdnReason] || r.cdn_reason || '—'}</td>
                    <td className="px-4 py-2.5 text-right">
                      <span className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => startEdit(r)}
                          title="Edit"
                          aria-label={`Edit ${r.invoice_no}`}
                          className="rounded border border-[var(--sand)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--navy)] hover:bg-[var(--navy-soft)]"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(r)}
                          title="Delete"
                          aria-label={`Delete ${r.invoice_no}`}
                          className="rounded border border-red-200 px-1.5 py-0.5 text-[10px] font-semibold text-red-600 hover:bg-red-50"
                        >
                          Del
                        </button>
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
