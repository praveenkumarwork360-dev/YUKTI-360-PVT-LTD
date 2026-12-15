'use client';

import { useState, useMemo, useEffect } from 'react';
import { useCompany } from '@/hooks/useCompany';
import { ExportButtons } from '@/components/export/ExportButtons';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';
import { ENTITY_TYPES } from '@/lib/constants/entityTypes';
import { computeITCFromPurchases } from '@/lib/accounting/gstComputeFromInvoices';
import {
  listPurchaseInvoices,
  updatePurchaseInvoice,
  deletePurchaseInvoice,
} from '@/lib/accounting/gstInvoices';
import type { PurchaseInvoice } from '@/lib/accounting/gstInvoices';
import type { EntityType } from '@/types/company';

function getITCStatus(p: PurchaseInvoice): 'available' | 'blocked' | 'reversed' {
  if (!p.itc_eligible) return 'blocked';
  if (p.itc_status?.startsWith('BLOCKED_') || p.itc_status?.startsWith('INELIGIBLE_')) return 'blocked';
  if (p.itc_status?.startsWith('REVERSED_')) return 'reversed';
  return 'available';
}

type EditForm = {
  vendor_name: string;
  vendor_gstin: string;
  vendor_invoice_no: string;
  invoice_date: string;
  place_of_supply_state: string;
  supply_type: string;
  taxable_value: string;
  gst_rate: string;
  itc_eligible: boolean;
};

function toEditForm(p: PurchaseInvoice): EditForm {
  return {
    vendor_name: p.vendor_name || '',
    vendor_gstin: p.vendor_gstin || '',
    vendor_invoice_no: p.vendor_invoice_no || '',
    invoice_date: p.invoice_date || '',
    place_of_supply_state: p.place_of_supply_state || '',
    supply_type: p.supply_type || 'INTRA',
    taxable_value: String(p.taxable_value || ''),
    gst_rate: String(p.gst_rate || ''),
    itc_eligible: p.itc_eligible ?? true,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function monthRange(y: number, m0: number) {
  const mm = String(m0 + 1).padStart(2, '0');
  const last = new Date(y, m0 + 1, 0).getDate();
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, '0')}` };
}

export default function ITCRegisterPage() {
  const { company, companyId, loading: companyLoading } = useCompany();
  const now = new Date();
  const [selYear, setSelYear] = useState(now.getFullYear());
  const [selMonth, setSelMonth] = useState(now.getMonth()); // 0-11
  const { from: fromDate, to: toDate } = monthRange(selYear, selMonth);
  const [tick, setTick] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [ctx, setCtx] = useState<{ x: number; y: number; p: PurchaseInvoice } | null>(null);

  useEffect(() => {
    if (!ctx) return;
    const close = () => setCtx(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [ctx]);

  const purchases = useMemo(() => {
    if (!companyId) return [];
    return listPurchaseInvoices(companyId).filter(
      (p) => p.invoice_date >= fromDate && p.invoice_date <= toDate,
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, fromDate, toDate, tick]);

  const itcRows = useMemo(() => computeITCFromPurchases(purchases), [purchases]);

  if (companyLoading || !company) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;
  const totalCGST = itcRows.reduce((s, r) => s + r.cgst, 0);
  const totalSGST = itcRows.reduce((s, r) => s + r.sgst, 0);
  const totalIGST = itcRows.reduce((s, r) => s + r.igst, 0);
  const totalITC = totalCGST + totalSGST + totalIGST;

  const columns = [
    { header: 'S.No', key: 'sno' },
    { header: 'Date', key: 'date' },
    { header: 'Supplier', key: 'supplierName' },
    { header: 'GSTIN', key: 'gstin' },
    { header: 'Invoice No.', key: 'invoiceNumber' },
    { header: 'CGST (₹)', key: 'cgst', align: 'right' as const, isMono: true },
    { header: 'SGST (₹)', key: 'sgst', align: 'right' as const, isMono: true },
    { header: 'IGST (₹)', key: 'igst', align: 'right' as const, isMono: true },
    { header: 'Total ITC (₹)', key: 'total', align: 'right' as const, isMono: true },
    { header: 'Status', key: 'status' },
  ];
  const data = itcRows.map((r, i) => ({ sno: i + 1, ...r }));

  const handleEdit = (p: PurchaseInvoice) => {
    setEditingId(p.id);
    setEditForm(toEditForm(p));
  };

  const handleSaveEdit = () => {
    if (!editingId || !editForm) return;
    updatePurchaseInvoice(editingId, {
      vendor_name: editForm.vendor_name,
      vendor_gstin: editForm.vendor_gstin || undefined,
      vendor_invoice_no: editForm.vendor_invoice_no || undefined,
      invoice_date: editForm.invoice_date,
      place_of_supply_state: editForm.place_of_supply_state,
      supply_type: editForm.supply_type as PurchaseInvoice['supply_type'],
      taxable_value: parseFloat(editForm.taxable_value) || 0,
      gst_rate: parseFloat(editForm.gst_rate) || 0,
      itc_eligible: editForm.itc_eligible,
    });
    setEditingId(null);
    setEditForm(null);
    setTick((t) => t + 1);
  };

  const handleDelete = (p: PurchaseInvoice) => {
    if (!window.confirm(`Delete purchase invoice from ${p.vendor_name || 'Unknown'} (${p.invoice_no || p.vendor_invoice_no})? This will remove it from the ITC register. Journal entries are NOT affected.`)) return;
    deletePurchaseInvoice(p.id);
    setTick((t) => t + 1);
  };

  const inp = (val: string, onChange: (v: string) => void, placeholder?: string, type?: string) => (
    <input
      type={type || 'text'}
      value={val}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="h-7 w-full rounded border border-[var(--sand-2)] px-2 text-xs focus:border-[var(--navy)] focus:outline-none"
    />
  );

  return (
    <div>
      <div className="flex items-center justify-end gap-2 mb-4">
        <select value={selMonth} onChange={(e) => setSelMonth(Number(e.target.value))}
          className="rounded-lg border border-[var(--sand)] px-2.5 py-1.5 text-sm focus:border-[var(--navy)] focus:outline-none">
          {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
        <select value={selYear} onChange={(e) => setSelYear(Number(e.target.value))}
          className="rounded-lg border border-[var(--sand)] px-2.5 py-1.5 text-sm focus:border-[var(--navy)] focus:outline-none">
          {Array.from({ length: 6 }, (_, i) => now.getFullYear() - i).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <ExportButtons title="ITC Register" companyName={company.name} entityType={entityLabel} dateRange={`${MONTHS[selMonth]} ${selYear}`} columns={columns} data={data} />
      </div>

      {itcRows.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-1 rounded-lg border border-[var(--sand)] bg-white px-4 py-2">
          {[
            { l: 'CGST', v: totalCGST }, { l: 'SGST', v: totalSGST }, { l: 'IGST', v: totalIGST },
          ].map((c) => (
            <span key={c.l} className="inline-flex items-baseline gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">{c.l}</span>
              <span className="font-mono text-sm text-[var(--ink-2)]">{formatIndianCurrency(c.v)}</span>
            </span>
          ))}
          <span className="ml-auto inline-flex items-baseline gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">Total ITC</span>
            <span className="font-mono text-sm font-bold text-[var(--ink)]">{formatIndianCurrency(totalITC)}</span>
          </span>
        </div>
      )}

      {purchases.length === 0 ? (
        <div className="bg-white border border-[var(--sand)] rounded-xl p-12 text-center">
          <p className="text-sm text-[var(--ink-3)]">No ITC records found. Create purchase invoices in the GST Invoice Portal with ITC-eligible status.</p>
        </div>
      ) : (
        <div className="bg-white border border-[var(--sand)] rounded-xl overflow-hidden">
          <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
            <p className="text-[11px] text-white/60 font-semibold uppercase tracking-wider">{company.name} | GSTIN: {company.gst_details?.gstin || '—'}</p>
            <h3 className="text-sm font-bold text-white">Input Tax Credit (ITC) Register</h3>
            <p className="text-xs text-white/60 mt-0.5">{MONTHS[selMonth]} {selYear}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0">
                <tr className="bg-[rgba(23,69,127,0.07)] border-b border-[var(--sand)]">
                  {columns.map((col) => (
                    <th key={col.key} className={`px-3 py-2.5 text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'}`}>{col.header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {purchases.map((p, i) => {
                  const status = getITCStatus(p);
                  const cgst = p.cgst;
                  const sgst = p.sgst;
                  const igst = p.igst;
                  const total = cgst + sgst + igst;
                  const invoiceNo = p.invoice_no || p.vendor_invoice_no || '—';
                  const isEditing = editingId === p.id;
                  return (
                    <>
                      <tr key={p.id} onContextMenu={(e) => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY, p }); }} className={`cursor-context-menu border-b border-[var(--cream)] ${isEditing ? 'bg-green-50' : 'hover:bg-[var(--cream-2)]'}`}>
                        <td className="px-3 py-2 text-xs text-[var(--ink-3)]">{i + 1}</td>
                        <td className="px-3 py-1.5 whitespace-nowrap text-sm">{p.invoice_date}</td>
                        <td className="px-3 py-2 font-medium text-[var(--ink)] text-sm">{p.vendor_name || '—'}</td>
                        <td className="px-3 py-2 font-mono text-xs">{p.vendor_gstin || '—'}</td>
                        <td className="px-3 py-2 text-sm">{invoiceNo}</td>
                        <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{cgst > 0 ? formatIndianCurrency(cgst) : '—'}</td>
                        <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{sgst > 0 ? formatIndianCurrency(sgst) : '—'}</td>
                        <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums">{igst > 0 ? formatIndianCurrency(igst) : '—'}</td>
                        <td className="px-3 py-2 text-right font-mono text-[13px] tabular-nums font-semibold">{formatIndianCurrency(total)}</td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                            status === 'available' ? 'bg-green-100 text-green-700' :
                            status === 'blocked' ? 'bg-red-100 text-red-700' :
                            'bg-yellow-100 text-yellow-700'
                          }`}>
                            {status.charAt(0).toUpperCase() + status.slice(1)}
                          </span>
                        </td>
                      </tr>
                      {isEditing && editForm && (
                        <tr key={`${p.id}-edit`} className="bg-green-50 border-b border-green-200">
                          <td colSpan={10} className="px-4 py-4">
                            <div className="border border-dashed border-green-300 rounded-xl p-4">
                              <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-semibold text-green-700">Edit Purchase Invoice</span>
                                <span className="text-[10px] text-[var(--ink-3)]">Journal entries are not affected</span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                                <div>
                                  <label className="block text-[11px] text-[var(--ink-3)] mb-0.5">Supplier Name</label>
                                  {inp(editForm.vendor_name, (v) => setEditForm({ ...editForm, vendor_name: v }), 'ABC Pvt Ltd')}
                                </div>
                                <div>
                                  <label className="block text-[11px] text-[var(--ink-3)] mb-0.5">Supplier GSTIN</label>
                                  {inp(editForm.vendor_gstin, (v) => setEditForm({ ...editForm, vendor_gstin: v.toUpperCase() }), '29AAAAA0000A1Z5')}
                                </div>
                                <div>
                                  <label className="block text-[11px] text-[var(--ink-3)] mb-0.5">Invoice No. (Supplier's)</label>
                                  {inp(editForm.vendor_invoice_no, (v) => setEditForm({ ...editForm, vendor_invoice_no: v }), 'INV-001')}
                                </div>
                                <div>
                                  <label className="block text-[11px] text-[var(--ink-3)] mb-0.5">Invoice Date</label>
                                  {inp(editForm.invoice_date, (v) => setEditForm({ ...editForm, invoice_date: v }), 'YYYY-MM-DD', 'date')}
                                </div>
                                <div>
                                  <label className="block text-[11px] text-[var(--ink-3)] mb-0.5">Place of Supply</label>
                                  {inp(editForm.place_of_supply_state, (v) => setEditForm({ ...editForm, place_of_supply_state: v }), '29 – Karnataka')}
                                </div>
                                <div>
                                  <label className="block text-[11px] text-[var(--ink-3)] mb-0.5">Supply Type</label>
                                  <select
                                    value={editForm.supply_type}
                                    onChange={(e) => setEditForm({ ...editForm, supply_type: e.target.value })}
                                    className="h-7 w-full rounded border border-[var(--sand-2)] px-2 text-xs focus:border-[var(--navy)] focus:outline-none"
                                  >
                                    <option value="INTRA">INTRA (CGST + SGST)</option>
                                    <option value="INTER">INTER (IGST)</option>
                                    <option value="INTRA_UNION_TERRITORY">INTRA – Union Territory</option>
                                    <option value="ZERO_RATED">Zero Rated</option>
                                    <option value="EXEMPT">Exempt</option>
                                    <option value="RCM">Reverse Charge (RCM)</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] text-[var(--ink-3)] mb-0.5">Taxable Value (₹)</label>
                                  {inp(editForm.taxable_value, (v) => setEditForm({ ...editForm, taxable_value: v }), '0', 'number')}
                                </div>
                                <div>
                                  <label className="block text-[11px] text-[var(--ink-3)] mb-0.5">GST Rate (%)</label>
                                  {inp(editForm.gst_rate, (v) => setEditForm({ ...editForm, gst_rate: v }), '18', 'number')}
                                </div>
                              </div>
                              <div className="mt-3 flex items-center gap-3">
                                <label className="flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={editForm.itc_eligible}
                                    onChange={(e) => setEditForm({ ...editForm, itc_eligible: e.target.checked })}
                                    className="rounded"
                                  />
                                  <span className="text-xs font-medium text-[var(--ink-2)]">ITC Eligible</span>
                                </label>
                                <p className="text-[10px] text-[var(--ink-3)]">Uncheck to mark as blocked u/s 17(5)</p>
                              </div>
                              <div className="mt-3 flex gap-2">
                                <button
                                  type="button"
                                  onClick={handleSaveEdit}
                                  className="px-4 py-1.5 bg-green-600 text-white text-xs font-semibold rounded-lg hover:bg-green-700"
                                >
                                  Save Changes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setEditingId(null); setEditForm(null); }}
                                  className="px-4 py-1.5 bg-white text-[var(--ink-2)] text-xs font-medium rounded-lg border border-[var(--sand)] hover:bg-[var(--cream-2)]"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[var(--cream-2)] border-t-2 border-[var(--sand-2)] font-bold">
                  <td className="px-3 py-2" colSpan={5}>Total</td>
                  <td className="px-3 py-2 text-right font-mono">{formatIndianCurrency(totalCGST)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatIndianCurrency(totalSGST)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatIndianCurrency(totalIGST)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatIndianCurrency(totalITC)}</td>
                  <td className="px-3 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {ctx && (
        <div className="fixed z-50 min-w-[140px] rounded-lg border border-[var(--sand)] bg-white py-1 shadow-lg" style={{ left: ctx.x, top: ctx.y }} onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => { handleEdit(ctx.p); setCtx(null); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--cream-2)]">✎ Edit</button>
          <button type="button" onClick={() => { handleDelete(ctx.p); setCtx(null); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-medium text-red-600 hover:bg-red-50">× Delete</button>
        </div>
      )}
    </div>
  );
}
