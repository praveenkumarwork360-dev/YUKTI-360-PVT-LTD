'use client';

import { useState, useMemo, useEffect, Fragment } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Download, Loader2, KeyRound, Settings, RefreshCw, ChevronRight, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { useCompany } from '@/hooks/useCompany';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';
import { sandboxClient } from '@/lib/gst/sandbox/client';
import { getSessionToken, setSessionToken, clearSessionToken } from '@/lib/gst/sandbox/store';
import { recentFinancialYears } from '@/lib/gst/sandbox/period';
import { importGstr1FY, getFyImport, saveFyImport, type FyImport } from '@/lib/gst/sandbox/gstr1Portal';
import { Gstr1MonthPreview } from '@/components/gst/Gstr1MonthPreview';

export function Gstr1PortalImport() {
  const { company, companyId } = useCompany();
  const gstin = (company?.gst_details?.gstin || '').trim();
  const username = (company?.gst_details?.portalUsername || '').trim();
  const settingsPath = companyId ? `/company/${companyId}/settings` : '#';

  const fys = recentFinancialYears(6);
  const [fyStartYear, setFyStartYear] = useState(fys[1]?.startYear ?? fys[0]?.startYear);
  const fyLabel = `${fyStartYear}-${String((fyStartYear + 1) % 100).padStart(2, '0')}`;

  const [hasSession, setHasSession] = useState<boolean>(() => !!(gstin && getSessionToken(gstin)));
  const [phase, setPhase] = useState<'idle' | 'otp' | 'importing'>('idle');
  const [otp, setOtp] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 12, label: '' });
  const [imp, setImp] = useState<FyImport | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  /** Export the whole imported year to Excel: a month-wise summary sheet plus one
   *  sheet per month listing every section that reported data. Works offline —
   *  it reads only the stored snapshot. */
  const exportYearToExcel = async () => {
    if (!imp) { toast.error('Import the year first.'); return; }
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();

    const summary = imp.periods.map((p) => ({
      Month: p.label,
      Period: p.period,
      Status: p.error ? 'Error' : p.hasData ? 'Filed — data' : 'Nil / no data',
      Records: p.totals.rec,
      'Invoice Value': p.totals.val,
      IGST: p.totals.igst,
      CGST: p.totals.cgst,
      SGST: p.totals.sgst,
      Cess: p.totals.cess,
      'Total Tax': p.totals.tax,
      Note: p.error ?? '',
    }));
    const t = imp.periods.reduce(
      (a, p) => ({
        rec: a.rec + p.totals.rec, val: a.val + p.totals.val, igst: a.igst + p.totals.igst,
        cgst: a.cgst + p.totals.cgst, sgst: a.sgst + p.totals.sgst, cess: a.cess + p.totals.cess,
        tax: a.tax + p.totals.tax,
      }),
      { rec: 0, val: 0, igst: 0, cgst: 0, sgst: 0, cess: 0, tax: 0 },
    );
    summary.push({
      Month: 'TOTAL', Period: '', Status: '', Records: t.rec, 'Invoice Value': t.val,
      IGST: t.igst, CGST: t.cgst, SGST: t.sgst, Cess: t.cess, 'Total Tax': t.tax, Note: '',
    });

    const head = [
      [company?.name ?? ''],
      [`GSTIN: ${imp.gstin}`],
      [`GSTR-1 — Annual (FY ${imp.fyLabel})`],
      [`Imported: ${new Date(imp.importedAt).toLocaleString('en-IN')}`],
      [],
    ];
    const ws = XLSX.utils.aoa_to_sheet(head);
    XLSX.utils.sheet_add_json(ws, summary, { origin: -1 });
    XLSX.utils.book_append_sheet(wb, ws, 'Annual Summary');

    for (const p of imp.periods) {
      if (!p.secSum?.length) continue;
      const rows = p.secSum.map((s: any) => ({
        Section: s.sec_nm,
        Records: s.ttl_rec ?? 0,
        Value: s.ttl_val ?? 0,
        IGST: s.ttl_igst ?? 0,
        CGST: s.ttl_cgst ?? 0,
        SGST: s.ttl_sgst ?? 0,
        Cess: s.ttl_cess ?? 0,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), p.label.slice(0, 31));
    }

    XLSX.writeFile(wb, `GSTR1_Annual_${imp.gstin}_FY${imp.fyLabel}.xlsx`);
    toast.success(`GSTR-1 annual data for FY ${imp.fyLabel} exported to Excel`);
  };

  // Load any previously-imported snapshot for the selected FY.
  useEffect(() => {
    setImp(companyId ? getFyImport(companyId, fyLabel) : null);
    setExpanded(null);
  }, [companyId, fyLabel]);

  const sendOtp = async () => {
    if (!gstin || !username) { toast.error('Set GSTIN and GST portal username in Settings'); return; }
    setPhase('idle');
    const r = await sandboxClient.otpGenerate(gstin, username);
    if (!r.ok) { toast.error(r.error || 'Could not send OTP'); return; }
    toast.success("OTP sent to the taxpayer's registered mobile/email");
    setPhase('otp');
  };

  const verifyOtp = async () => {
    if (!otp.trim()) { toast.error('Enter the OTP'); return; }
    const r = await sandboxClient.otpVerify(gstin, username, otp.trim());
    const token = r.data?.sessionToken;
    if (!r.ok || !token) { toast.error(r.error || 'OTP verification failed'); return; }
    setSessionToken(gstin, token);
    setHasSession(true);
    setOtp('');
    setPhase('idle');
    toast.success('GST portal connected');
    runImport(token);
  };

  const runImport = async (tokenArg?: string) => {
    const token = tokenArg || getSessionToken(gstin);
    if (!token) { setHasSession(false); toast.error('Session expired — reconnect'); return; }
    setPhase('importing');
    setProgress({ done: 0, total: 12, label: '' });
    try {
      const result = await importGstr1FY(gstin, fyStartYear, token, (done, total, label) => setProgress({ done, total, label }));
      const anyAuthErr = result.periods.some((p) => /401|AUTH|session|expired/i.test(p.error || ''));
      if (anyAuthErr && result.periods.every((p) => !p.hasData)) {
        clearSessionToken(gstin); setHasSession(false); setPhase('idle');
        toast.error('Session expired — please reconnect'); return;
      }
      if (companyId) saveFyImport(companyId, result);
      setImp(result);
      const filed = result.periods.filter((p) => p.hasData).length;
      toast.success(`Imported FY ${fyLabel} — ${filed} period(s) with data`);
    } catch (e: any) {
      toast.error(e?.message || 'Import failed');
    } finally {
      setPhase('idle');
    }
  };

  const fyTotals = useMemo(() => {
    if (!imp) return null;
    return imp.periods.reduce((a, p) => ({
      rec: a.rec + p.totals.rec, val: a.val + p.totals.val, tax: a.tax + p.totals.tax,
    }), { rec: 0, val: 0, tax: 0 });
  }, [imp]);

  // ── Gates ──
  if (!gstin || !username) {
    return (
      <div className="rounded-xl border border-[var(--sand)] bg-white p-8 text-center">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--cream)] text-[var(--navy)]"><Settings className="h-5 w-5" /></div>
        <h3 className="text-sm font-bold text-[var(--ink)]">Set up GST portal access</h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-[var(--ink-3)]">Add your <b>GSTIN</b> and <b>GST portal username</b> in Settings. Importing filed GSTR-1 sends an OTP to the taxpayer's registered mobile/email.</p>
        <Link to={settingsPath} className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--navy)] px-5 py-2 text-sm font-semibold text-white hover:bg-[var(--navy-2)]"><Settings className="h-4 w-4" /> Open Settings</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Control bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--sand)] bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">Financial year</span>
          <select value={fyStartYear} onChange={(e) => setFyStartYear(Number(e.target.value))} disabled={phase === 'importing'}
            className="rounded-lg border border-[var(--sand)] px-3 py-1.5 text-sm focus:border-[var(--navy)] focus:outline-none">
            {fys.map((f) => <option key={f.label} value={f.startYear}>FY {f.label}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-2">
          {imp && <span className="text-[11px] text-[var(--ink-3)]">Last imported {new Date(imp.importedAt).toLocaleString()}</span>}
          {imp && (
            <button
              type="button"
              onClick={exportYearToExcel}
              title={`Export the whole of FY ${fyLabel} to Excel`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--sand)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-2)] hover:bg-[var(--cream-2)]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              Annual data → Excel
            </button>
          )}
          {hasSession ? (
            <button type="button" onClick={() => runImport()} disabled={phase === 'importing'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--navy)] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[var(--navy-2)] disabled:opacity-50">
              {phase === 'importing' ? <Loader2 className="h-4 w-4 animate-spin" /> : (imp ? <RefreshCw className="h-4 w-4" /> : <Download className="h-4 w-4" />)}
              {imp ? 'Re-download FY' : 'Import filed GSTR-1 (FY)'}
            </button>
          ) : (
            <button type="button" onClick={sendOtp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--navy)] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[var(--navy-2)]">
              <KeyRound className="h-4 w-4" /> Connect &amp; import
            </button>
          )}
        </div>
      </div>

      {/* OTP step */}
      {phase === 'otp' && (
        <div className="mx-auto max-w-sm rounded-xl border border-[var(--sand)] bg-white p-5 text-center">
          <p className="text-sm font-semibold text-[var(--ink)]">Enter the OTP</p>
          <p className="mt-1 text-xs text-[var(--ink-3)]">Sent to the taxpayer's registered mobile/email.</p>
          <div className="mt-3 flex gap-2">
            <input value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="6-digit OTP" maxLength={8} inputMode="numeric"
              className="flex-1 rounded-lg border border-[var(--sand)] px-3 py-2 text-center font-mono text-lg tracking-widest focus:border-[var(--navy)] focus:outline-none" />
            <button type="button" onClick={verifyOtp} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">Verify</button>
          </div>
        </div>
      )}

      {/* Import progress */}
      {phase === 'importing' && (
        <div className="rounded-xl border border-[var(--sand)] bg-white p-4">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--ink-3)]">
            <span className="flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--navy)]" /> Importing {progress.label || '…'}</span>
            <span>{progress.done}/{progress.total}</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--cream)]">
            <div className="h-full rounded-full bg-[var(--navy)] transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
        </div>
      )}

      {/* Results */}
      {imp && (
        <div className="overflow-hidden rounded-xl border border-[var(--sand)] bg-white">
          <div className="flex items-center justify-between border-b border-[var(--cream)] bg-[var(--cream-2)]/60 px-4 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">Filed GSTR-1 · FY {imp.fyLabel} · <span className="font-mono">{imp.gstin}</span></p>
            {fyTotals && <p className="text-[11px] text-[var(--ink-3)]">Year: <b>{fyTotals.rec}</b> records · {formatIndianCurrency(fyTotals.val)} value · {formatIndianCurrency(fyTotals.tax)} tax</p>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--sand)] bg-[var(--cream-2)] text-[10px] uppercase tracking-wider text-[var(--ink-3)]">
                  <th className="px-3 py-2 text-left font-semibold">Period</th>
                  <th className="px-3 py-2 text-center font-semibold">Status</th>
                  <th className="px-3 py-2 text-right font-semibold">Records</th>
                  <th className="px-3 py-2 text-right font-semibold">Taxable Value</th>
                  <th className="px-3 py-2 text-right font-semibold">Total Tax</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {imp.periods.map((p) => (
                  <Fragment key={p.period}>
                    <tr className={`border-b border-[var(--cream)] ${p.hasData ? 'hover:bg-[var(--cream)]/30 cursor-pointer' : ''}`} onClick={() => p.hasData && setExpanded(expanded === p.period ? null : p.period)}>
                      <td className="px-3 py-2 font-medium text-[var(--ink)]">{p.label}</td>
                      <td className="px-3 py-2 text-center">
                        {p.error ? <span className="text-[11px] text-amber-600">error</span>
                          : p.hasData ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700"><CheckCircle2 className="h-3 w-3" /> Filed</span>
                            : <span className="rounded-full bg-[var(--cream)] px-2 py-0.5 text-[11px] text-[var(--ink-3)]">No data</span>}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{p.totals.rec || '—'}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{p.totals.val ? formatIndianCurrency(p.totals.val) : '—'}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{p.totals.tax ? formatIndianCurrency(p.totals.tax) : '—'}</td>
                      <td className="px-3 py-2 text-right">{p.hasData && <ChevronRight className={`h-4 w-4 text-[var(--sand-2)] transition-transform ${expanded === p.period ? 'rotate-90' : ''}`} />}</td>
                    </tr>
                    {expanded === p.period && (
                      <tr className="bg-[var(--cream-2)]/40">
                        <td colSpan={6} className="px-3 py-3">
                          <Gstr1MonthPreview
                            gstin={imp.gstin}
                            year={p.year}
                            month={p.month}
                            secNames={p.secSum.filter((s) => (s.ttl_rec || 0) > 0 || (s.ttl_val || 0) > 0).map((s) => s.sec_nm)}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
