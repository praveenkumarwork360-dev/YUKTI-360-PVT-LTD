import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { ChevronLeft, Menu, Calendar } from 'lucide-react';
import { useCompany } from '@/hooks/useCompany';
import { ENTITY_TYPES, type EntityType } from '@/lib/constants/entityTypes';
import { getCurrentFY } from '@/lib/utils/dateUtils';
import { runBackInterceptor } from '@/lib/appBack';
import { BrandLogo } from './BrandLogo';

interface HeaderProps {
  onMenuToggle?: () => void;
}

export function Header({ onMenuToggle }: HeaderProps) {
  const { company, loading } = useCompany();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  /* Back lives here rather than in a strip under the header, so no page pays
     vertical space for it. Hidden on the company root (/company/:id — two
     segments), which is where Back would have nowhere to go. */
  const segments = pathname.split('/').filter(Boolean);
  const canGoBack = segments.length > 2;
  const goBack = () => {
    if (runBackInterceptor()) return;
    const companyRoot = segments.slice(0, 2).join('/');
    navigate(`/${companyRoot}`);
  };

  if (loading) {
    return (
      <header className="frost-top h-14 flex items-center px-5 shrink-0 z-30">
        <div className="h-3 w-28 rounded-full bg-[var(--cream)] animate-pulse" />
      </header>
    );
  }

  if (!company) return null;

  const meta = ENTITY_TYPES[company.entity_type as EntityType];
  const isDashboard = segments.length <= 2;

  return (
    <header className="frost-top h-14 flex items-center px-5 gap-2.5 shrink-0 z-30 sticky top-0 select-none">
      {onMenuToggle && (
        <button
          onClick={onMenuToggle}
          className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--slate-blue)] hover:bg-[var(--navy-soft)] hover:text-[var(--navy)] transition-colors duration-[160ms] shrink-0"
          title="Toggle sidebar"
          aria-label="Open menu"
        >
          <Menu className="h-4 w-4" strokeWidth={1.7} />
        </button>
      )}

      {/* The logo carries the product name, so it is the title — never typed text.
          Like the company name, it leads back to the companies page. */}
      <Link
        to="/companies"
        title="Back to companies"
        aria-label="Yukti 360 — back to companies"
        className="shrink-0 mr-1 rounded-[8px] px-1 py-0.5 -mx-1 transition-opacity duration-[160ms] hover:opacity-80"
      >
        <BrandLogo height={24} />
      </Link>
      <span className="hidden sm:block h-5 w-px bg-[var(--sand)] shrink-0" aria-hidden="true" />

      {canGoBack && (
        <button
          onClick={goBack}
          className="inline-flex h-8 items-center gap-1 pl-2 pr-3 rounded-full font-display text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-2)] hover:bg-[var(--navy-soft)] hover:text-[var(--navy)] transition-colors duration-[160ms] shrink-0 cursor-pointer"
          title="Back"
          aria-label="Back"
        >
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.8} />
          <span className="hidden sm:inline">Back</span>
        </button>
      )}

      {/* The company name is the only way back to the companies page. */}
      <Link
        to="/companies"
        title="Back to companies"
        className="font-sans text-[16px] font-bold text-[var(--ink)] truncate max-w-[150px] sm:max-w-[320px] rounded-[8px] px-1.5 py-1 -mx-1.5 hover:text-[var(--navy)] hover:bg-[var(--navy-soft)] transition-colors duration-[160ms]"
      >
        {company.name}
      </Link>

      <span className="code-pill hidden sm:inline-flex shrink-0 !text-[10px] !tracking-[0.1em] uppercase">
        {meta?.shortLabel ?? company.entity_type}
      </span>

      <div className="flex-1" />
    </header>
  );
}

function buildFYOptions() {
  const now = new Date();
  const curYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return [0, -1, -2].map(offset => {
    const y = curYear + offset;
    return { label: `FY ${y}-${(y + 1).toString().slice(2)}`, start: `${y}-04-01`, end: `${y + 1}-03-31` };
  });
}

const FY_MONTHS = [
  { label: 'Apr', m: 3 }, { label: 'May', m: 4 }, { label: 'Jun', m: 5 },
  { label: 'Jul', m: 6 }, { label: 'Aug', m: 7 }, { label: 'Sep', m: 8 },
  { label: 'Oct', m: 9 }, { label: 'Nov', m: 10 }, { label: 'Dec', m: 11 },
  { label: 'Jan', m: 0 }, { label: 'Feb', m: 1 }, { label: 'Mar', m: 2 },
];

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function pad(n: number) { return String(n).padStart(2, '0'); }

export function HeaderDateControls() {
  const fy = getCurrentFY();
  const fyOptions = buildFYOptions();
  const [fyVal, setFyVal] = useState(`${fy.start}|${fy.end}`);
  const fyStart = fyVal.split('|')[0];
  const fyStartYear = parseInt(fyStart.split('-')[0], 10);

  const [fromMonth, setFromMonth] = useState(3);
  const [fromDay, setFromDay] = useState(1);
  const [toMonth, setToMonth] = useState(2);
  const [toDay, setToDay] = useState(31);
  const [calOpen, setCalOpen] = useState(false);
  const [fyOpen, setFyOpen] = useState(false);
  const calRef = useRef<HTMLDivElement>(null);
  const fyRef = useRef<HTMLDivElement>(null);

  const buildDate = (month: number, day: number) => {
    const year = month >= 3 ? fyStartYear : fyStartYear + 1;
    const maxDay = daysInMonth(year, month);
    const d = Math.min(day, maxDay);
    return `${year}-${pad(month + 1)}-${pad(d)}`;
  };

  const emitRange = (fm: number, fd: number, tm: number, td: number) => {
    const from = buildDate(fm, fd);
    const to = buildDate(tm, td);
    try { localStorage.setItem('yukti_fy_range', JSON.stringify({ from, to })); } catch {}
    window.dispatchEvent(new CustomEvent('yukti-range', { detail: { from, to } }));
  };

  const onFyChange = (val: string) => {
    setFyVal(val);
    const [s, e] = val.split('|');
    try { localStorage.setItem('yukti_fy_range', JSON.stringify({ from: s, to: e })); } catch {}
    window.dispatchEvent(new CustomEvent('yukti-range', { detail: { from: s, to: e } }));
    setFromMonth(3); setFromDay(1); setToMonth(2); setToDay(31);
  };

  const onFromMonth = (m: number) => { setFromMonth(m); emitRange(m, fromDay, toMonth, toDay); };
  const onFromDay = (d: number) => { setFromDay(d); emitRange(fromMonth, d, toMonth, toDay); };
  const onToMonth = (m: number) => { setToMonth(m); emitRange(fromMonth, fromDay, m, toDay); };
  const onToDay = (d: number) => { setToDay(d); emitRange(fromMonth, fromDay, toMonth, d); };

  const fromYear = fromMonth >= 3 ? fyStartYear : fyStartYear + 1;
  const toYear = toMonth >= 3 ? fyStartYear : fyStartYear + 1;
  const fromMaxDay = daysInMonth(fromYear, fromMonth);
  const toMaxDay = daysInMonth(toYear, toMonth);

  useEffect(() => {
    if (!fyOpen) return;
    const close = (e: MouseEvent) => { if (fyRef.current && !fyRef.current.contains(e.target as Node)) setFyOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFyOpen(false); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [fyOpen]);

  useEffect(() => {
    if (!calOpen) return;
    const close = (e: MouseEvent) => {
      if (calRef.current && !calRef.current.contains(e.target as Node)) setCalOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setCalOpen(false); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [calOpen]);

  const currentFyLabel = fyOptions.find(f => `${f.start}|${f.end}` === fyVal)?.label ?? fyOptions[0].label;

  return (
    <div className="flex items-center gap-2 shrink-0">
      <style>{HDC_CSS}</style>
      <div className="relative" ref={fyRef}>
        <button
          type="button"
          onClick={() => setFyOpen(v => !v)}
          className="hdc-fy-wrap"
        >
          <Calendar className="h-4 w-4" style={{ color: '#fff' }} />
          <span className="hdc-fy-label">{currentFyLabel}</span>
          <svg width="10" height="6" fill="none" style={{ marginLeft: 2 }}><path d="M1 1l4 4 4-4" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
        {fyOpen && (
          <div className="hdc-fy-dropdown">
            {fyOptions.map(f => {
              const val = `${f.start}|${f.end}`;
              return (
                <button
                  key={f.label}
                  type="button"
                  onClick={() => { onFyChange(val); setFyOpen(false); }}
                  className={`hdc-fy-item${val === fyVal ? ' hdc-fy-item--active' : ''}`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="relative" ref={calRef}>
        <button
          type="button"
          onClick={() => setCalOpen(v => !v)}
          className={`hdc-cal-btn ${calOpen ? 'hdc-cal-btn--active' : ''}`}
          title="Pick month & date"
        >
          <Calendar className="h-4 w-4" />
        </button>
        {calOpen && (
          <div className="hdc-cal-popup">
            <div className="hdc-cal-section">
              <span className="hdc-cal-heading">From</span>
              <div className="hdc-cal-row">
                <select className="hdc-cal-select" value={fromMonth} onChange={e => onFromMonth(Number(e.target.value))}>
                  {FY_MONTHS.map(m => <option key={m.label} value={m.m}>{m.label}</option>)}
                </select>
                <select className="hdc-cal-select hdc-cal-day" value={fromDay} onChange={e => onFromDay(Number(e.target.value))}>
                  {Array.from({ length: fromMaxDay }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                </select>
              </div>
            </div>
            <div className="hdc-cal-divider" />
            <div className="hdc-cal-section">
              <span className="hdc-cal-heading">To</span>
              <div className="hdc-cal-row">
                <select className="hdc-cal-select" value={toMonth} onChange={e => onToMonth(Number(e.target.value))}>
                  {FY_MONTHS.map(m => <option key={m.label} value={m.m}>{m.label}</option>)}
                </select>
                <select className="hdc-cal-select hdc-cal-day" value={toDay} onChange={e => onToDay(Number(e.target.value))}>
                  {Array.from({ length: toMaxDay }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const HDC_CSS = `
.hdc-fy-wrap{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border:1px solid var(--navy,#17457F);border-radius:10px;background:var(--navy,#17457F);cursor:pointer;transition:border-color 160ms,background 160ms}
.hdc-fy-wrap:hover{border-color:var(--navy-2,#0F3162);background:var(--navy-2,#0F3162)}
.hdc-fy-label{font-size:13px;font-weight:600;color:#fff;letter-spacing:0.01em}
.hdc-fy-dropdown{position:absolute;right:0;top:calc(100% + 6px);width:160px;background:#fff;border:1px solid var(--sand,#e5e1dc);border-radius:12px;box-shadow:0 8px 24px -6px rgba(10,31,62,0.18);z-index:50;padding:6px}
.hdc-fy-item{display:block;width:100%;height:34px;padding:0 10px;border:none;background:transparent;text-align:left;font-size:13px;font-weight:500;color:var(--ink,#182C46);border-radius:8px;cursor:pointer;transition:background 120ms}
.hdc-fy-item:hover{background:rgba(23,69,127,0.06)}
.hdc-fy-item--active{color:var(--navy,#17457F);font-weight:600}
.hdc-cal-btn{display:inline-flex;align-items:center;justify-content:center;height:34px;width:34px;border:1px solid var(--navy,#17457F);border-radius:10px;background:var(--navy,#17457F);color:#fff;cursor:pointer;transition:border-color 160ms,background 160ms}
.hdc-cal-btn:hover,.hdc-cal-btn--active{border-color:var(--navy-2,#0F3162);background:var(--navy-2,#0F3162)}
.hdc-cal-popup{position:absolute;right:0;top:calc(100% + 6px);width:260px;background:#fff;border:1px solid var(--sand,#e5e1dc);border-radius:12px;box-shadow:0 8px 24px -6px rgba(10,31,62,0.18);z-index:50;padding:14px;display:flex;flex-direction:column;gap:10px}
.hdc-cal-section{display:flex;flex-direction:column;gap:6px}
.hdc-cal-heading{font-size:11px;font-weight:700;color:var(--ink-2,#4C5A6A);text-transform:uppercase;letter-spacing:0.06em}
.hdc-cal-row{display:flex;gap:8px}
.hdc-cal-select{height:34px;padding:0 8px;font-size:13px;font-weight:500;border:1px solid var(--sand,#e5e1dc);border-radius:8px;background:#fff;outline:none;color:var(--ink,#182C46);cursor:pointer;flex:1}
.hdc-cal-select:focus{border-color:var(--navy,#17457F);box-shadow:0 0 0 2px rgba(23,69,127,0.12)}
.hdc-cal-day{flex:0 0 64px}
.hdc-cal-divider{height:1px;background:var(--sand,#e5e1dc)}
`;
