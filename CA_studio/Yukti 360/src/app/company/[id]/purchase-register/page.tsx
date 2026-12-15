'use client';

import { useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { DocumentWizard } from '@/components/invoices/document-wizard';
import { useCompany } from '@/hooks/useCompany';
import { INDIAN_STATES_BY_NAME } from '@/lib/constants/indianStates';
import {
  deletePurchaseInvoice,
  getStateCodeFromGSTIN,
  listPurchaseInvoices,
  type PurchaseInvoice,
} from '@/lib/accounting/gstInvoices';

function inr(n: number): string {
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function compactInvoiceNo(no: string): string {
  if (no.startsWith('PUR-')) return `↓ ${no.slice(4)}`;
  if (no.startsWith('SLS-')) return `↑ ${no.slice(4)}`;
  return no;
}

type CtxMenu = { x: number; y: number; row: PurchaseInvoice };

export default function PurchaseRegisterPage() {
  const { company, companyId, loading } = useCompany();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editing, setEditing] = useState<PurchaseInvoice | null>(null);
  const [tick, setTick] = useState(0);
  const [ctxMenu, setCtxMenu] = useState<CtxMenu | null>(null);

  const companyGstin = company?.gst_details?.gstin || '';
  const companyStateName = company?.entity_details?.state || '';
  const sellerStateCode = companyGstin
    ? getStateCodeFromGSTIN(companyGstin)
    : (companyStateName ? INDIAN_STATES_BY_NAME[companyStateName.toLowerCase()]?.gstCode : null);

  const rows = useMemo(() => (companyId ? listPurchaseInvoices(companyId) : []), [companyId, tick]);
  const totals = useMemo(
    () =>
      rows.reduce(
        (a, r) => ({
          taxable: a.taxable + r.taxable_value,
          cgst: a.cgst + r.cgst,
          sgst: a.sgst + r.sgst,
          igst: a.igst + r.igst,
          total: a.total + r.total,
        }),
        { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 },
      ),
    [rows],
  );

  const handleDelete = (row: PurchaseInvoice) => {
    if (!window.confirm(`Delete purchase ${row.invoice_no}?`)) return;
    deletePurchaseInvoice(row.id);
    setTick((x) => x + 1);
  };

  if (loading || !company || !companyId) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2 mb-4">
        <button
          onClick={() => setIsCreateOpen(true)}
          className="h-9 rounded-lg bg-[var(--navy)] px-4 text-sm font-semibold text-white hover:bg-[var(--navy-2)]"
        >
          + New Purchase
        </button>
      </div>

      {(isCreateOpen || editing) && (
        <DocumentWizard
          key={editing?.id ?? 'new'}
          mode={editing?.bucket === 'CDNR' ? 'purchase_return' : 'purchase_invoice'}
          companyId={companyId}
          sellerStateCode={sellerStateCode || undefined}
          initialPurchase={editing}
          onClose={() => { setIsCreateOpen(false); setEditing(null); }}
          onSave={() => setTick((x) => x + 1)}
        />
      )}

      {/* ── Summary cards ── */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="rounded-lg border border-[var(--sand)] bg-white p-3">
          <p className="text-xs text-[var(--ink-3)]">Taxable Value</p>
          <p className="text-sm font-semibold">{inr(totals.taxable)}</p>
        </div>
        <div className="rounded-lg border border-[var(--sand)] bg-white p-3">
          <p className="text-xs text-[var(--ink-3)]">CGST</p>
          <p className="text-sm font-semibold">{inr(totals.cgst)}</p>
        </div>
        <div className="rounded-lg border border-[var(--sand)] bg-white p-3">
          <p className="text-xs text-[var(--ink-3)]">SGST</p>
          <p className="text-sm font-semibold">{inr(totals.sgst)}</p>
        </div>
        <div className="rounded-lg border border-[var(--sand)] bg-white p-3">
          <p className="text-xs text-[var(--ink-3)]">IGST</p>
          <p className="text-sm font-semibold">{inr(totals.igst)}</p>
        </div>
        <div className="rounded-lg border border-[var(--sand)] bg-[var(--cream)] p-3">
          <p className="text-xs text-[var(--navy-2)]">Total Value</p>
          <p className="text-sm font-semibold text-[var(--navy-2)]">{inr(totals.total)}</p>
        </div>
      </div>

      {/* ── Table ── */}
      <div className="rounded-xl border border-[var(--sand)] bg-white">
        <div className="flex items-center justify-between border-b border-[var(--cream)] px-3 py-2">
          <h3 className="text-sm font-semibold text-[var(--ink)]">Purchase Transactions</h3>
          <p className="text-xs text-[var(--ink-3)]">Showing {rows.length} entries</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-xs">
            <thead className="bg-[var(--cream-2)]">
              <tr>
                <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase text-[var(--ink-3)]">No</th>
                <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase text-[var(--ink-3)]">Date</th>
                <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase text-[var(--ink-3)]">Bucket</th>
                <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase text-[var(--ink-3)]">Vendor</th>
                <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase text-[var(--ink-3)]">GSTIN</th>
                <th className="px-3 py-2 text-center text-[11px] font-semibold uppercase text-[var(--ink-3)]">ITC</th>
                <th className="px-3 py-2 text-right text-[11px] font-semibold uppercase text-[var(--ink-3)]">Taxable</th>
                <th className="px-3 py-2 text-right text-[11px] font-semibold uppercase text-[var(--ink-3)]">GST</th>
                <th className="px-3 py-2 text-right text-[11px] font-semibold uppercase text-[var(--ink-3)]">Total</th>
                <th className="px-3 py-2 text-right text-[11px] font-semibold uppercase text-[var(--ink-3)]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={10} className="px-3 py-10 text-center text-xs text-[var(--ink-3)]">No purchase invoices yet. Click "+ New Purchase" to create one.</td></tr>
              ) : rows.map((r) => {
                const gstTotal = r.cgst + r.sgst + r.igst;
                return (
                  <tr
                    key={r.id}
                    className="cursor-default select-none border-t border-[var(--cream)] hover:bg-[var(--cream-2)]"
                    onContextMenu={(e) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, row: r }); }}
                    onDoubleClick={() => setEditing(r)}
                    title="Double-click to edit"
                  >
                    <td className="px-3 py-2 font-mono text-[11px]">{compactInvoiceNo(r.invoice_no)}</td>
                    <td className="px-3 py-2 text-[11px]">{r.invoice_date}</td>
                    <td className="px-3 py-2">
                      <span className="rounded bg-[var(--cream)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--navy-2)]">{r.bucket}</span>
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2 text-[11px] font-medium text-[var(--ink)]">{r.vendor_name}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-[var(--ink-3)]">{r.vendor_gstin || '—'}</td>
                    <td className="px-3 py-2 text-center">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${r.itc_eligible ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                        {r.itc_eligible ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[11px]">{inr(r.taxable_value)}</td>
                    <td className="px-3 py-2 text-right font-mono text-[11px] text-[var(--ink-3)]">{inr(gstTotal)}</td>
                    <td className="px-3 py-2 text-right font-mono text-[11px] font-semibold">{inr(r.total)}</td>
                    <td className="px-3 py-2 text-right">
                      <span className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => setEditing(r)} className="rounded-md p-1 text-[var(--navy)] hover:bg-[var(--navy-soft)]" aria-label={`Edit ${r.invoice_no}`} title="Edit">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => handleDelete(r)} className="rounded-md p-1 text-[var(--bad)] hover:bg-[var(--bad-soft)]" aria-label={`Delete ${r.invoice_no}`} title="Delete">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right-click context menu */}
      {ctxMenu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setCtxMenu(null)} />
          <div
            className="fixed z-50 min-w-[160px] rounded-lg border border-[var(--sand)] bg-white py-1 shadow-xl"
            style={{ top: ctxMenu.y, left: ctxMenu.x }}
          >
            <button
              onClick={() => { setEditing(ctxMenu.row); setCtxMenu(null); }}
              className="flex w-full items-center gap-2 px-4 py-2 text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--cream-2)]"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              onClick={() => { handleDelete(ctxMenu.row); setCtxMenu(null); }}
              className="flex w-full items-center gap-2 px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
              Delete Transaction
            </button>
          </div>
        </>
      )}
    </div>
  );
}
