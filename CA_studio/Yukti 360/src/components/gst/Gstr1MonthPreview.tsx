'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';
import { getSessionToken } from '@/lib/gst/sandbox/store';
import { fetchGstr1MonthDetail, type FiledSection } from '@/lib/gst/sandbox/gstr1FiledDetail';
import { useCompany } from '@/hooks/useCompany';
import { buildPartyNameIndex, resolvePartyName } from '@/lib/gst/partyNames';

const money = (n?: number) => (n && n !== 0 ? formatIndianCurrency(n) : '—');

export function Gstr1MonthPreview({ gstin, year, month, secNames }: { gstin: string; year: string; month: string; secNames: string[] }) {
  // GSTR-1 returns only the counterparty GSTIN — names come from the registry.
  const { companyId } = useCompany();
  const partyNames = useMemo(() => (companyId ? buildPartyNameIndex(companyId) : new Map<string, string>()), [companyId]);
  const [loading, setLoading] = useState(true);
  const [sections, setSections] = useState<FiledSection[]>([]);
  const [active, setActive] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true); setError('');
      const token = getSessionToken(gstin);
      if (!token) { setError('Session expired — reconnect and re-import.'); setLoading(false); return; }
      try {
        const res = await fetchGstr1MonthDetail(year, month, token, secNames);
        if (!alive) return;
        setSections(res);
        setActive(res[0]?.key ?? '');
      } catch (e: any) {
        if (alive) setError(e?.message || 'Could not load section detail');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [gstin, year, month, secNames.join(',')]);

  const current = useMemo(() => sections.find((s) => s.key === active), [sections, active]);

  if (loading) {
    return <div className="flex items-center justify-center gap-2 py-8 text-xs text-[var(--ink-3)]"><Loader2 className="h-4 w-4 animate-spin text-[var(--navy)]" /> Loading invoices…</div>;
  }
  if (error) return <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">{error}</div>;
  if (!sections.length) return <div className="px-3 py-4 text-center text-xs text-[var(--ink-3)]">No invoice-level detail available for this period.</div>;

  return (
    <div className="rounded-lg border border-[var(--sand)] bg-white">
      {/* Section tabs */}
      <div className="flex flex-wrap gap-1 border-b border-[var(--cream)] p-2">
        {sections.map((s) => (
          <button key={s.key} type="button" onClick={() => setActive(s.key)}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${s.key === active ? 'bg-[var(--navy)] text-white' : 'text-[var(--ink-3)] hover:bg-[var(--cream)]'}`}>
            {s.label} <span className={s.key === active ? 'text-[var(--cream)]' : 'text-[var(--ink-3)]'}>· {s.rows.length}</span>
          </button>
        ))}
      </div>

      <div className="max-h-[440px] overflow-auto">
        {current?.kind === 'hsn' ? (
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-[var(--cream-2)]">
              <tr className="border-b border-[var(--sand)] text-[10px] uppercase tracking-wide text-[var(--ink-3)]">
                <th className="px-2 py-1.5 text-left font-semibold">HSN/SAC</th>
                <th className="px-2 py-1.5 text-left font-semibold">Description</th>
                <th className="px-2 py-1.5 text-left font-semibold">UQC</th>
                <th className="px-2 py-1.5 text-right font-semibold">Qty</th>
                <th className="px-2 py-1.5 text-right font-semibold">Rate</th>
                <th className="px-2 py-1.5 text-right font-semibold">Taxable</th>
                <th className="px-2 py-1.5 text-right font-semibold">IGST</th>
                <th className="px-2 py-1.5 text-right font-semibold">CGST</th>
                <th className="px-2 py-1.5 text-right font-semibold">SGST</th>
                <th className="px-2 py-1.5 text-right font-semibold">Cess</th>
              </tr>
            </thead>
            <tbody>
              {current.rows.map((r, i) => (
                <tr key={i} className="border-b border-[var(--cream-2)] hover:bg-[var(--cream)]/30">
                  <td className="px-2 py-1 font-mono text-[12px]">{r.hsn}</td>
                  <td className="px-2 py-1 max-w-[240px] truncate text-[var(--ink-2)]" title={r.desc}>{r.desc}</td>
                  <td className="px-2 py-1 text-[var(--ink-3)]">{r.uqc}</td>
                  <td className="px-2 py-1 text-right font-mono">{r.qty ?? '—'}</td>
                  <td className="px-2 py-1 text-right">{r.rate != null ? `${r.rate}%` : '—'}</td>
                  <td className="px-2 py-1 text-right font-mono">{money(r.taxable)}</td>
                  <td className="px-2 py-1 text-right font-mono">{money(r.igst)}</td>
                  <td className="px-2 py-1 text-right font-mono">{money(r.cgst)}</td>
                  <td className="px-2 py-1 text-right font-mono">{money(r.sgst)}</td>
                  <td className="px-2 py-1 text-right font-mono">{money(r.cess)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-[var(--cream-2)]">
              <tr className="border-b border-[var(--sand)] text-[10px] uppercase tracking-wide text-[var(--ink-3)]">
                <th className="px-2 py-1.5 text-left font-semibold">GSTIN / Party</th>
                <th className="px-2 py-1.5 text-left font-semibold">Doc No.</th>
                <th className="px-2 py-1.5 text-left font-semibold">Date</th>
                <th className="px-2 py-1.5 text-left font-semibold">Type</th>
                <th className="px-2 py-1.5 text-left font-semibold">POS</th>
                <th className="px-2 py-1.5 text-right font-semibold">Rate</th>
                <th className="px-2 py-1.5 text-right font-semibold">Taxable</th>
                <th className="px-2 py-1.5 text-right font-semibold">IGST</th>
                <th className="px-2 py-1.5 text-right font-semibold">CGST</th>
                <th className="px-2 py-1.5 text-right font-semibold">SGST</th>
                <th className="px-2 py-1.5 text-right font-semibold">Cess</th>
                <th className="px-2 py-1.5 text-right font-semibold">Value</th>
              </tr>
            </thead>
            <tbody>
              {current?.rows.map((r, i) => (
                <tr key={i} className="border-b border-[var(--cream-2)] hover:bg-[var(--cream)]/30">
                  <td className="px-2 py-1 max-w-[220px]">
                    {r.party ? (
                      <>
                        <div className="font-mono text-[11px] text-[var(--ink-3)]">{r.party}</div>
                        {resolvePartyName(partyNames, r.party) && (
                          <div className="truncate font-medium text-[var(--ink)]" title={resolvePartyName(partyNames, r.party)}>
                            {resolvePartyName(partyNames, r.party)}
                          </div>
                        )}
                      </>
                    ) : '—'}
                  </td>
                  <td className="px-2 py-1 font-medium">{r.doc || '—'}</td>
                  <td className="px-2 py-1 whitespace-nowrap text-[var(--ink-3)]">{r.date || '—'}</td>
                  <td className="px-2 py-1 text-[var(--ink-3)]">{r.type || '—'}</td>
                  <td className="px-2 py-1 text-[var(--ink-3)]">{r.pos || '—'}</td>
                  <td className="px-2 py-1 text-right">{r.rate != null ? `${r.rate}%` : '—'}</td>
                  <td className="px-2 py-1 text-right font-mono">{money(r.taxable)}</td>
                  <td className="px-2 py-1 text-right font-mono">{money(r.igst)}</td>
                  <td className="px-2 py-1 text-right font-mono">{money(r.cgst)}</td>
                  <td className="px-2 py-1 text-right font-mono">{money(r.sgst)}</td>
                  <td className="px-2 py-1 text-right font-mono">{money(r.cess)}</td>
                  <td className="px-2 py-1 text-right font-mono font-semibold">{money(r.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
