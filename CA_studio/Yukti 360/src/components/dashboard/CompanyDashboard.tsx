import { useMemo, useState, useEffect, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  TrendingUp, TrendingDown, Wallet, ShoppingCart, Receipt,
  Users, PieChart as PieIcon, ArrowUpRight, BookOpen, Scale,
  FileText, Building2, ArrowRightLeft, IndianRupee, BarChart3,
} from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis, Legend,
} from 'recharts';
import { useCompany } from '@/hooks/useCompany';
import { useJournalEntries } from '@/hooks/useJournalEntries';
import { computeAllBalances } from '@/lib/accounting/computeEngine';
import { computeTradingAccount } from '@/lib/accounting/tradingAccountCompute';
import { computeProfitLoss } from '@/lib/accounting/profitLossCompute';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';
import { getCurrentFY } from '@/lib/utils/dateUtils';
import { ENTITY_TYPES, type EntityType } from '@/lib/constants/entityTypes';
import { HeaderDateControls } from '@/components/layout/Header';

const MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];

function fyMonthIndex(dateStr: string): number {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return -1;
  return ((d.getMonth() - 3) + 12) % 12;
}

function shortINR(num: number): string {
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} Cr`;
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(2)} L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(1)} K`;
  return `${sign}₹${abs.toFixed(0)}`;
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) + (((pb >> s) & 255) - ((pa >> s) & 255)) * t);
  return '#' + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0');
}

const QUICK_LINKS: { label: string; path: string; icon: typeof BookOpen; color: string }[] = [
  { label: 'Journal',       path: 'journal',        icon: BookOpen,       color: '#17457F' },
  { label: 'Ledger',        path: 'ledger',         icon: FileText,       color: '#0F3162' },
  { label: 'Trial Balance', path: 'trial-balance',  icon: Scale,          color: '#2F7D5A' },
  { label: 'Profit & Loss', path: 'profit-loss',    icon: TrendingUp,     color: '#3C5E86' },
  { label: 'Balance Sheet', path: 'balance-sheet',  icon: Building2,      color: '#2A6EA0' },
  { label: 'GST Returns',   path: 'gst',            icon: Receipt,        color: '#B23B33' },
  { label: 'Cash Book',     path: 'cash-book',      icon: Wallet,         color: '#5B8FBA' },
  { label: 'Tally Import',  path: 'tally',          icon: ArrowRightLeft, color: '#4C5A6A' },
];

function BarTip({ active, payload, label, suffix }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="dash-tip">
      <div className="dash-tip-label">{label}{suffix ? ` · ${suffix}` : ''}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="dash-tip-val" style={{ color: p.color }}>{formatIndianCurrency(p.value)}</div>
      ))}
    </div>
  );
}

function PieTip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  return (
    <div className="dash-tip">
      <div className="dash-tip-label">{p.payload.label}{p.payload.pct != null ? ` · ${p.payload.pct}%` : ''}</div>
      <div className="dash-tip-val">{formatIndianCurrency(p.value)}</div>
    </div>
  );
}

export function CompanyDashboard() {
  const { company, companyId, loading } = useCompany();
  const fy = getCurrentFY();

  const [range, setRange] = useState<{ from: string; to: string }>({ from: fy.start, to: fy.end });

  useEffect(() => {
    const onRange = (e: Event) => {
      const { from, to } = (e as CustomEvent).detail;
      setRange({ from, to });
    };
    window.addEventListener('yukti-range', onRange);
    return () => window.removeEventListener('yukti-range', onRange);
  }, []);

  const { entries, loading: entriesLoading } = useJournalEntries({
    companyId: companyId || '',
    fromDate: range.from,
    toDate: range.to,
    enabled: !!companyId,
  });

  const balances = useMemo(() => computeAllBalances(entries), [entries]);
  const trading = useMemo(() => computeTradingAccount(entries), [entries]);
  const pl = useMemo(() => computeProfitLoss(entries, trading.grossProfit), [entries, trading.grossProfit]);

  const cashBalance = useMemo(() => {
    const cashAndBank = balances.filter(b =>
      b.account_group === 'cash_and_bank' ||
      b.account_name.toLowerCase().includes('cash') ||
      b.account_name.toLowerCase().includes('bank')
    );
    return cashAndBank.reduce((sum, b) =>
      sum + (b.balance_type === 'Dr' ? b.balance : -b.balance), 0
    );
  }, [balances]);

  const series = useMemo(() => {
    const sales = Array(12).fill(0) as number[];
    const purch = Array(12).fill(0) as number[];
    let turnover = 0, expenses = 0;
    for (const e of entries) {
      const m = fyMonthIndex(e.entry_date);
      if (m < 0) continue;
      for (const line of e.lines) {
        const name = (line.account_name || '').toLowerCase();
        const grp = line.account_group || '';
        const debit = line.debit || 0, credit = line.credit || 0;
        if (line.nature === 'revenue' && (grp === 'Revenue from Operations' || /sale/.test(name) || /revenue from operations/.test(name))) {
          const v = credit - debit;
          turnover += v; sales[m] += v;
        }
        if (/purchase/.test(name) || grp === 'Cost of Materials Consumed' || grp === 'Purchases of Stock-in-Trade') {
          purch[m] += debit - credit;
        }
        if (line.nature === 'expense') expenses += debit - credit;
      }
    }
    return {
      turnover, expenses,
      combined: MONTHS.map((m, i) => ({
        m,
        sales: Math.max(0, Math.round(sales[i])),
        purchase: Math.max(0, Math.round(purch[i])),
      })),
      salesData: MONTHS.map((m, i) => ({ m, value: Math.max(0, Math.round(sales[i])) })),
    };
  }, [entries]);

  const debtors = useMemo(() =>
    balances.filter((b) => b.nature === 'asset' && (/debtor/.test(b.account_name.toLowerCase()) || /receivable/.test(b.account_name.toLowerCase())))
      .reduce((s, b) => s + b.balance, 0), [balances]);

  const creditors = useMemo(() =>
    balances.filter((b) => b.nature === 'liability' && (/creditor/.test(b.account_name.toLowerCase()) || /payable/.test(b.account_name.toLowerCase())))
      .reduce((s, b) => s + b.balance, 0), [balances]);

  const expenseBreakdown = useMemo(() => {
    const groups: Record<string, number> = {};
    for (const e of entries) {
      for (const line of e.lines) {
        if (line.nature === 'expense') {
          const grp = line.account_group || line.account_name || 'Other';
          groups[grp] = (groups[grp] || 0) + (line.debit || 0) - (line.credit || 0);
        }
      }
    }
    const sorted = Object.entries(groups)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]);
    const total = sorted.reduce((s, [, v]) => s + v, 0);
    const COLORS = ['#17457F', '#0F3162', '#5B8FBA', '#2F7D5A', '#3C5E86', '#B23B33', '#2A6EA0', '#B7CCE0'];
    return sorted.slice(0, 8).map(([label, value], i) => ({
      label: label.length > 24 ? label.slice(0, 22) + '...' : label,
      value: Math.round(value),
      pct: total ? Math.round((value / total) * 100) : 0,
      color: COLORS[i % COLORS.length],
    }));
  }, [entries]);

  const revenue = useMemo(() => {
    const total = series.salesData.reduce((s, d) => s + d.value, 0);
    const order = [...series.salesData].filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
    const rankOf = new Map(order.map((d, i) => [d.m, i]));
    const n = Math.max(1, order.length - 1);
    const slices = series.salesData
      .filter((d) => d.value > 0)
      .map((d) => ({
        label: d.m,
        value: d.value,
        pct: total ? Math.round((d.value / total) * 100) : 0,
        color: mix('#0F3162', '#BDD3E8', (rankOf.get(d.m) ?? 0) / n),
      }));
    return { total, slices };
  }, [series.salesData]);

  if (loading || !company || !companyId) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const entityMeta = ENTITY_TYPES[company.entity_type as EntityType];
  const isProfit = pl.netProfit >= 0;

  return (
    <>
      <style>{DASH_CSS}</style>
      <div className="dash-root">

        {/* ── Header bar (badges only — FY/Date controls portal into the top navbar) ── */}
        <div className="dash-header">
          <div className="dash-badges">
            <span className="dash-badge">{entityMeta?.label ?? company.entity_type}</span>
            {company.entity_details?.pan && <span className="dash-badge">PAN: {company.entity_details.pan}</span>}
            {company.gst_details?.gstin && <span className="dash-badge">GSTIN: {company.gst_details.gstin}</span>}
          </div>
          <HeaderDateControls />
        </div>

        {/* ── KPI strip ── */}
        <div className="dash-kpis">
          <KpiCard label="Turnover" value={series.turnover} icon={TrendingUp}
            accent="#17457F" gradient="linear-gradient(135deg, #17457F 0%, #2A6EA0 100%)"
            loading={entriesLoading} to={`/company/${companyId}/profit-loss`} />
          <KpiCard label="Expenses" value={series.expenses} icon={Wallet}
            accent="#3C5E86" gradient="linear-gradient(135deg, #2E4C6E 0%, #3C5E86 100%)"
            loading={entriesLoading} to={`/company/${companyId}/profit-loss`} />
          <KpiCard label={isProfit ? 'Net Profit' : 'Net Loss'} value={Math.abs(pl.netProfit)}
            icon={isProfit ? TrendingUp : TrendingDown}
            accent={isProfit ? '#2F7D5A' : '#B23B33'}
            gradient={isProfit ? 'linear-gradient(135deg, #2F7D5A 0%, #48A078 100%)' : 'linear-gradient(135deg, #B23B33 0%, #D45A52 100%)'}
            loading={entriesLoading} to={`/company/${companyId}/profit-loss`} />
          <KpiCard label="Cash & Bank" value={cashBalance} icon={IndianRupee}
            accent={cashBalance < 0 ? '#B23B33' : '#0F3162'}
            gradient={cashBalance < 0 ? 'linear-gradient(135deg, #B23B33 0%, #D45A52 100%)' : 'linear-gradient(135deg, #0F3162 0%, #17457F 100%)'}
            loading={entriesLoading} to={`/company/${companyId}/cash-book`} signed />
        </div>

        {/* ── Charts row ── */}
        <div className="dash-charts-row">
          {/* Sales vs Purchase trend */}
          <div className="dash-card dash-card-wide">
            <div className="dash-card-head">
              <BarChart3 className="h-4 w-4" style={{ color: '#17457F' }} />
              <span className="dash-card-title">Sales vs Purchase</span>
              <Link to={`/company/${companyId}/sales-register`} className="dash-card-link">View details <ArrowUpRight className="h-3 w-3" /></Link>
            </div>
            <div className="dash-card-body" style={{ height: 260 }}>
              {series.combined.some(d => d.sales > 0 || d.purchase > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={series.combined} margin={{ top: 10, right: 10, left: 0, bottom: 0 }} barCategoryGap="20%">
                    <CartesianGrid vertical={false} stroke="var(--cream)" />
                    <XAxis dataKey="m" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--ink-3)', fontWeight: 500 }} />
                    <YAxis hide />
                    <Tooltip cursor={{ fill: 'rgba(23,69,127,0.04)' }} content={<BarTip />} />
                    <Bar dataKey="sales" name="Sales" fill="#17457F" radius={[4, 4, 0, 0]} maxBarSize={22} />
                    <Bar dataKey="purchase" name="Purchase" fill="#3C5E86" radius={[4, 4, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="dash-empty">No sales or purchase recorded yet</div>
              )}
            </div>
            <div className="dash-chart-legend">
              <span><i style={{ background: '#17457F' }} /> Sales</span>
              <span><i style={{ background: '#3C5E86' }} /> Purchase</span>
            </div>
          </div>

          {/* Expense breakdown donut */}
          <div className="dash-card">
            <div className="dash-card-head">
              <PieIcon className="h-4 w-4" style={{ color: '#0F3162' }} />
              <span className="dash-card-title">Expense Breakdown</span>
            </div>
            <div className="dash-card-body" style={{ height: 260 }}>
              {expenseBreakdown.length > 0 ? (
                <div style={{ display: 'flex', alignItems: 'center', height: '100%', gap: 10 }}>
                  <div style={{ flex: '0 0 55%', height: '100%', position: 'relative' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={expenseBreakdown} dataKey="value" nameKey="label" cx="50%" cy="50%"
                          innerRadius="52%" outerRadius="85%" paddingAngle={2} stroke="#fff" strokeWidth={2}>
                          {expenseBreakdown.map((s) => <Cell key={s.label} fill={s.color} />)}
                        </Pie>
                        <Tooltip content={<PieTip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="dash-donut-center">
                      <span className="dash-donut-val">{shortINR(series.expenses)}</span>
                      <span className="dash-donut-lbl">Total</span>
                    </div>
                  </div>
                  <div className="dash-pie-legend">
                    {expenseBreakdown.slice(0, 6).map((s) => (
                      <div key={s.label} className="dash-pie-row">
                        <i style={{ background: s.color }} />
                        <span className="dash-pie-name">{s.label}</span>
                        <span className="dash-pie-pct">{s.pct}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="dash-empty">No expenses recorded yet</div>
              )}
            </div>
          </div>
        </div>

        {/* ── Receivables / Payables + Revenue trend ── */}
        <div className="dash-charts-row">
          {/* Debtors & Creditors */}
          <div className="dash-card">
            <div className="dash-card-head">
              <Users className="h-4 w-4" style={{ color: '#17457F' }} />
              <span className="dash-card-title">Receivables & Payables</span>
            </div>
            <div className="dash-card-body" style={{ padding: '20px 24px' }}>
              <div className="dash-recv-block">
                <div className="dash-recv-row">
                  <span className="dash-recv-label">Debtors (Receivable)</span>
                  <span className="dash-recv-val" style={{ color: '#E08030' }}>
                    {entriesLoading ? '—' : shortINR(debtors)}
                  </span>
                </div>
                <div className="dash-recv-bar">
                  <div style={{
                    width: `${debtors + creditors > 0 ? Math.max(4, Math.round((debtors / (debtors + creditors)) * 100)) : 50}%`,
                    background: '#E08030', height: '100%', borderRadius: 999,
                  }} />
                </div>
                <div className="dash-recv-row" style={{ marginTop: 20 }}>
                  <span className="dash-recv-label">Creditors (Payable)</span>
                  <span className="dash-recv-val" style={{ color: '#B0885E' }}>
                    {entriesLoading ? '—' : shortINR(creditors)}
                  </span>
                </div>
                <div className="dash-recv-bar">
                  <div style={{
                    width: `${debtors + creditors > 0 ? Math.max(4, Math.round((creditors / (debtors + creditors)) * 100)) : 50}%`,
                    background: '#B0885E', height: '100%', borderRadius: 999,
                  }} />
                </div>
                <div className="dash-recv-divider" />
                <div className="dash-recv-row">
                  <span className="dash-recv-label" style={{ fontWeight: 700 }}>Net Position</span>
                  <span className="dash-recv-val" style={{ fontWeight: 800, color: debtors >= creditors ? '#2F7D5A' : '#B23B33' }}>
                    {entriesLoading ? '—' : shortINR(debtors - creditors)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Revenue trend (area chart) */}
          <div className="dash-card dash-card-wide">
            <div className="dash-card-head">
              <TrendingUp className="h-4 w-4" style={{ color: '#2F7D5A' }} />
              <span className="dash-card-title">Revenue Trend</span>
              <Link to={`/company/${companyId}/sales-register`} className="dash-card-link">View details <ArrowUpRight className="h-3 w-3" /></Link>
            </div>
            <div className="dash-card-body" style={{ height: 220 }}>
              {series.salesData.some(d => d.value > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={series.salesData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2F7D5A" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#2F7D5A" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--cream)" />
                    <XAxis dataKey="m" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--ink-3)', fontWeight: 500 }} />
                    <YAxis hide />
                    <Tooltip cursor={{ stroke: '#2F7D5A', strokeDasharray: '3 3' }} content={<BarTip suffix="Revenue" />} />
                    <Area type="monotone" dataKey="value" stroke="#2F7D5A" strokeWidth={2.5} fill="url(#revGrad)" dot={{ r: 3, fill: '#2F7D5A', stroke: '#fff', strokeWidth: 2 }} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="dash-empty">No revenue recorded yet</div>
              )}
            </div>
          </div>
        </div>

        {/* ── Quick links — temporarily disabled ──
        <div className="dash-quick">
          <h2 className="dash-section-title">Quick Actions</h2>
          <div className="dash-quick-grid">
            {QUICK_LINKS.map((a) => (
              <Link key={a.path} to={`/company/${companyId}/${a.path}`} className="dash-quick-item">
                <span className="dash-quick-icon" style={{ '--qc': a.color } as CSSProperties}>
                  <a.icon className="h-4 w-4" />
                </span>
                <span className="dash-quick-label">{a.label}</span>
                <ArrowUpRight className="dash-quick-arrow" />
              </Link>
            ))}
          </div>
        </div>
        */}

      </div>
    </>
  );
}

function KpiCard({ label, value, icon: Icon, accent, gradient, loading, to, signed }:
  { label: string; value: number; icon: typeof TrendingUp; accent: string; gradient: string; loading: boolean; to: string; signed?: boolean }) {
  const display = signed ? shortINR(value) : shortINR(Math.abs(value));
  return (
    <Link to={to} className="dash-kpi" style={{ background: gradient }}>
      <div className="dash-kpi-top">
        <Icon className="h-5 w-5" strokeWidth={1.8} />
        <span className="dash-kpi-label">{label}</span>
      </div>
      <div className="dash-kpi-value">{loading ? '—' : display}</div>
      <ArrowUpRight className="dash-kpi-arrow" />
    </Link>
  );
}

export default CompanyDashboard;

const DASH_CSS = `
.dash-root{padding:0 20px 32px;width:100%}

/* ── header ── */
.dash-header{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:20px;overflow:visible;position:relative;z-index:40}
.dash-header-left{min-width:0}
.dash-company-name{font-size:22px;font-weight:700;color:var(--ink);line-height:1.25;margin:0}
.dash-badges{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.dash-badge{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:600;
  color:#fff;background:var(--navy);border:1px solid var(--navy)}
.dash-header-right{display:flex;align-items:center;gap:10px;flex-shrink:0}
.dash-period{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;color:var(--ink-2)}

/* ── kpi cards ── */
.dash-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:20px}
.dash-kpi{position:relative;display:flex;flex-direction:column;justify-content:space-between;padding:20px 22px 18px;
  border-radius:14px;color:#fff;text-decoration:none;overflow:hidden;min-height:110px;
  box-shadow:0 4px 16px -4px rgba(0,0,0,0.18);transition:transform 160ms ease,box-shadow 160ms ease}
.dash-kpi:hover{transform:translateY(-2px);box-shadow:0 8px 24px -6px rgba(0,0,0,0.25)}
.dash-kpi-top{display:flex;align-items:center;gap:8px}
.dash-kpi-label{font-size:12px;font-weight:500;opacity:0.9;letter-spacing:0.01em}
.dash-kpi-value{font-size:28px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums;letter-spacing:-0.01em;margin-top:12px}
.dash-kpi-arrow{position:absolute;top:16px;right:16px;width:16px;height:16px;opacity:0.4;transition:opacity 160ms ease}
.dash-kpi:hover .dash-kpi-arrow{opacity:0.8}

/* ── cards ── */
.dash-charts-row{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px}
.dash-card{background:#fff;border:1px solid var(--sand);border-radius:14px;overflow:hidden;
  box-shadow:0 1px 3px rgba(70,50,24,0.06)}
.dash-card-wide{grid-column:span 1}
.dash-card-head{display:flex;align-items:center;gap:8px;padding:14px 18px 12px;border-bottom:1px solid var(--cream)}
.dash-card-title{font-size:13px;font-weight:700;color:var(--ink)}
.dash-card-link{margin-left:auto;display:inline-flex;align-items:center;gap:3px;font-size:11px;font-weight:600;
  color:var(--ink-3);text-decoration:none;transition:color 160ms ease}
.dash-card-link:hover{color:var(--navy)}
.dash-card-body{padding:12px 14px}
.dash-empty{display:grid;place-items:center;height:100%;color:var(--ink-3);font-size:12px;font-weight:500}

/* chart legend */
.dash-chart-legend{display:flex;gap:16px;padding:8px 18px 12px;font-size:11px;font-weight:600;color:var(--ink-2)}
.dash-chart-legend span{display:inline-flex;align-items:center;gap:5px}
.dash-chart-legend i{width:10px;height:10px;border-radius:2px}

/* donut center */
.dash-donut-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none}
.dash-donut-val{font-size:16px;font-weight:800;color:var(--ink);font-variant-numeric:tabular-nums}
.dash-donut-lbl{font-size:10px;font-weight:600;color:var(--ink-3);margin-top:2px;text-transform:uppercase;letter-spacing:0.08em}

/* pie legend */
.dash-pie-legend{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:8px;padding:8px 0}
.dash-pie-row{display:flex;align-items:center;gap:8px;min-width:0}
.dash-pie-row i{width:8px;height:8px;border-radius:2px;flex-shrink:0}
.dash-pie-name{flex:1 1 auto;min-width:0;font-size:11px;color:var(--ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dash-pie-pct{flex-shrink:0;font-size:11px;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums}

/* receivables */
.dash-recv-block{display:flex;flex-direction:column;gap:6px}
.dash-recv-row{display:flex;align-items:center;justify-content:space-between;gap:12px}
.dash-recv-label{font-size:13px;font-weight:500;color:var(--ink-2)}
.dash-recv-val{font-size:18px;font-weight:700;font-variant-numeric:tabular-nums}
.dash-recv-bar{height:8px;border-radius:999px;background:var(--cream);overflow:hidden;margin-top:4px}
.dash-recv-divider{height:1px;background:var(--sand);margin:16px 0 12px}

/* tooltip */
.dash-tip{background:#fff;border:1px solid var(--sand);border-radius:10px;padding:8px 12px;
  box-shadow:0 10px 26px -14px rgba(70,50,24,0.5)}
.dash-tip-label{font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:var(--ink-3)}
.dash-tip-val{margin-top:3px;font-size:14px;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums}

/* quick actions */
.dash-quick{margin-top:6px}
.dash-section-title{font-size:14px;font-weight:700;color:var(--ink);margin:0 0 12px}
.dash-quick-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.dash-quick-item{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:12px;
  background:#fff;border:1px solid var(--sand);text-decoration:none;
  box-shadow:0 1px 2px rgba(70,50,24,0.04);transition:border-color 160ms ease,box-shadow 160ms ease,transform 160ms ease}
.dash-quick-item:hover{border-color:var(--sand-2);transform:translateY(-1px);box-shadow:0 4px 12px -4px rgba(70,50,24,0.12)}
.dash-quick-icon{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9px;
  background:color-mix(in srgb,var(--qc) 12%,#fff);color:var(--qc);flex-shrink:0}
.dash-quick-label{font-size:13px;font-weight:600;color:var(--ink)}
.dash-quick-arrow{width:14px;height:14px;margin-left:auto;color:var(--ink-3);opacity:0;transition:opacity 160ms ease}
.dash-quick-item:hover .dash-quick-arrow{opacity:1}

/* ── responsive ── */
@media (max-width:900px){
  .dash-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
  .dash-charts-row{grid-template-columns:1fr}
  .dash-quick-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:540px){
  .dash-kpis{grid-template-columns:1fr 1fr}
  .dash-kpi-value{font-size:22px}
  .dash-quick-grid{grid-template-columns:1fr 1fr}
}
`;
