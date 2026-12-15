'use client';

import { useMemo, useState } from 'react';
import { useCompany } from '@/hooks/useCompany';
import { ReturnModal } from '@/components/invoices/ReturnModal';
import { DocumentWizard } from '@/components/invoices/document-wizard';
import { INDIAN_STATES_BY_NAME } from '@/lib/constants/indianStates';
import {
  listPurchaseInvoices,
  listInvoicesV2,
  deleteInvoiceV2,
  deletePurchaseInvoice,
  getStateCodeFromGSTIN,
  type CdnReason,
  type InvoiceV2,
  type PurchaseInvoice,
} from '@/lib/accounting/gstInvoices';

function inr(n: number): string {
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const CDN_REASON_LABELS: Record<CdnReason, string> = {
  SALES_RETURN: 'Purchase Return',
  PRICE_REDUCTION: 'Price Reduction',
  DEFICIENCY_SERVICE: 'Deficiency in Service',
  POST_SALE_DISCOUNT: 'Post-Sale Discount',
  CORRECTION: 'Correction/Defective',
  OTHER: 'Other',
};

const LEGACY_REASON_LABELS: Record<string, string> = {
  DEFECTIVE: 'Defective Goods',
  WRONG_ITEM: 'Wrong Item Received',
  EXCESS_QTY: 'Excess Quantity',
  QUALITY: 'Quality Issue',
  PRICE_DIFF: 'Price Difference',
  OTHER: 'Other',
};

function parseLegacyReason(purchaseSubType: string | undefined): string {
  if (!purchaseSubType) return '—';
  const code = purchaseSubType.replace(/^DN-/, '');
  return LEGACY_REASON_LABELS[code] || code || '—';
}

export default function PurchaseReturnsPage() {
  const { company, companyId, loading } = useCompany();
  const [isModalOpen, setIsModalOpen] = useState(false);
  // A debit note from the return form edits in that form; a legacy note was
  // entered in the purchase wizard, so it edits there.
  const [editingNote, setEditingNote] = useState<InvoiceV2 | null>(null);
  const [editingLegacy, setEditingLegacy] = useState<PurchaseInvoice | null>(null);
  const [tick, setTick] = useState(0);

  const companyGstin = company?.gst_details?.gstin || '';
  const companyStateName = company?.entity_details?.state || '';
  const sellerStateCode = companyGstin
    ? getStateCodeFromGSTIN(companyGstin)
    : (companyStateName ? INDIAN_STATES_BY_NAME[companyStateName.toLowerCase()]?.gstCode : null);

  // V2 debit notes (new system)
  const v2DebitNotes = useMemo(() => {
    if (!companyId) return [];
    return listInvoicesV2(companyId)
      .filter((inv) => inv.doc_type === 'DEBIT_NOTE')
      .sort((a, b) => b.invoice_date.localeCompare(a.invoice_date));
  }, [companyId, tick]);

  // V1 legacy debit notes
  const legacyDebitNotes = useMemo(() => {
    if (!companyId) return [];
    return listPurchaseInvoices(companyId)
      .filter((inv) => inv.bucket === 'CDNR')
      .sort((a, b) => b.invoice_date.localeCompare(a.invoice_date));
  }, [companyId, tick]);

  const v2Total = v2DebitNotes.reduce((s, r) => s + r.total_amount, 0);
  const legacyTotal = legacyDebitNotes.reduce((s, r) => s + r.total, 0);
  const totalAmount = v2Total + legacyTotal;
  const totalCount = v2DebitNotes.length + legacyDebitNotes.length;

  const deleteNote = (note: InvoiceV2) => {
    if (!window.confirm(`Delete debit note ${note.invoice_no}?`)) return;
    deleteInvoiceV2(note.id);
    setTick((x) => x + 1);
  };
  const deleteLegacy = (note: PurchaseInvoice) => {
    if (!window.confirm(`Delete debit note ${note.invoice_no}?`)) return;
    deletePurchaseInvoice(note.id);
    setTick((x) => x + 1);
  };

  if (loading || !company || !companyId) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const editChip = 'rounded border border-[var(--sand)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--navy)] hover:bg-[var(--navy-soft)]';
  const delChip = 'rounded border border-red-200 px-1.5 py-0.5 text-[10px] font-semibold text-red-600 hover:bg-red-50';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2 mb-4">
        <button
          onClick={() => setIsModalOpen(true)}
          className="h-9 rounded-lg bg-[var(--navy)] px-4 text-sm font-semibold text-white hover:bg-[var(--navy-2)]"
        >
          + New Purchase Return
        </button>
      </div>

      {(isModalOpen || editingNote) && (
        <ReturnModal
          key={editingNote?.id ?? 'new'}
          companyId={companyId}
          returnType="PURCHASE"
          initial={editingNote}
          onClose={() => { setIsModalOpen(false); setEditingNote(null); }}
          onSave={() => setTick((x) => x + 1)}
        />
      )}

      {editingLegacy && (
        <DocumentWizard
          key={editingLegacy.id}
          mode="purchase_return"
          companyId={companyId}
          sellerStateCode={sellerStateCode || undefined}
          initialPurchase={editingLegacy}
          onClose={() => setEditingLegacy(null)}
          onSave={() => setTick((x) => x + 1)}
        />
      )}

      {/* ── Summary Card ── */}
      <div className="rounded-xl border border-[var(--sand)] bg-white p-4">
        <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Total Debit Notes</p>
        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
          <span className="text-sm text-[var(--ink-3)]">&#8377;</span>{inr(totalAmount)}
        </p>
        <p className="mt-0.5 text-[11px] text-[var(--ink-3)]">{totalCount} note{totalCount !== 1 ? 's' : ''} issued</p>
      </div>

      {/* ── V2 Debit Notes Table ── */}
      {v2DebitNotes.length > 0 && (
        <div className="rounded-xl border border-[var(--sand)] bg-white">
          <div className="flex items-center justify-between border-b border-[var(--cream)] px-4 py-2.5">
            <h3 className="text-sm font-bold text-[var(--ink)]">Debit Notes</h3>
            <span className="text-[11px] text-[var(--ink-3)]">{v2DebitNotes.length} entries</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-xs">
              <thead>
                <tr className="border-b border-[var(--cream)] bg-[var(--cream-2)]/80">
                  <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Date</th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">DN No</th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Original Inv</th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Vendor</th>
                  <th className="px-4 py-2.5 text-right text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Amount</th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Reason</th>
                  <th className="w-24 px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody>
                {v2DebitNotes.map((r) => (
                  <tr key={r.id} className="border-t border-[var(--cream-2)] hover:bg-[var(--cream-2)]/60" onDoubleClick={() => setEditingNote(r)} title="Double-click to edit">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ink-2)]">{r.invoice_date}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-[var(--ink)]">{r.invoice_no}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ink-2)]">{r.original_invoice_no || '—'}</td>
                    <td className="max-w-[200px] truncate px-4 py-2.5 text-[11px] font-medium text-[var(--ink-2)]">{r.buyer_name}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[11px] font-bold text-[var(--ink)]">{inr(r.total_amount)}</td>
                    <td className="px-4 py-2.5 text-[11px] text-[var(--ink-3)]">
                      {CDN_REASON_LABELS[r.cdn_reason as CdnReason] || r.cdn_reason || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <span className="inline-flex items-center gap-1.5">
                        <button onClick={() => setEditingNote(r)} title="Edit" aria-label={`Edit ${r.invoice_no}`} className={editChip}>Edit</button>
                        <button onClick={() => deleteNote(r)} title="Delete" aria-label={`Delete ${r.invoice_no}`} className={delChip}>Del</button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Legacy Debit Notes Table ── */}
      {legacyDebitNotes.length > 0 && (
        <div className="rounded-xl border border-[var(--sand)] bg-white">
          <div className="flex items-center justify-between border-b border-[var(--cream)] px-4 py-2.5">
            <h3 className="text-sm font-bold text-[var(--ink)]">Legacy Debit Notes</h3>
            <span className="text-[11px] text-[var(--ink-3)]">{legacyDebitNotes.length} entries</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-xs">
              <thead>
                <tr className="border-b border-[var(--cream)] bg-[var(--cream-2)]/80">
                  <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Date</th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">DN No</th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Original Inv</th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Vendor</th>
                  <th className="px-4 py-2.5 text-right text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Amount</th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Reason</th>
                  <th className="w-24 px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody>
                {legacyDebitNotes.map((r) => (
                  <tr key={r.id} className="border-t border-[var(--cream-2)] hover:bg-[var(--cream-2)]/60" onDoubleClick={() => setEditingLegacy(r)} title="Double-click to edit">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ink-2)]">{r.invoice_date}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-[var(--ink)]">{r.invoice_no}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ink-2)]">{r.original_invoice_no || '—'}</td>
                    <td className="max-w-[200px] truncate px-4 py-2.5 text-[11px] font-medium text-[var(--ink-2)]">{r.vendor_name}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[11px] font-bold text-[var(--ink)]">{inr(r.total)}</td>
                    <td className="px-4 py-2.5 text-[11px] text-[var(--ink-3)]">{parseLegacyReason(r.purchase_sub_type)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <span className="inline-flex items-center gap-1.5">
                        <button onClick={() => setEditingLegacy(r)} title="Edit" aria-label={`Edit ${r.invoice_no}`} className={editChip}>Edit</button>
                        <button onClick={() => deleteLegacy(r)} title="Delete" aria-label={`Delete ${r.invoice_no}`} className={delChip}>Del</button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Empty state */}
      {v2DebitNotes.length === 0 && legacyDebitNotes.length === 0 && (
        <div className="rounded-xl border border-[var(--sand)] bg-white px-4 py-12 text-center text-xs text-[var(--ink-3)]">
          No debit notes issued yet.
        </div>
      )}
    </div>
  );
}
