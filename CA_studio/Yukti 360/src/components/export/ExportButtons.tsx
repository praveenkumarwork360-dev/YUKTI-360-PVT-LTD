'use client';

import { useState, useRef, useEffect } from 'react';
import { FileSpreadsheet, FileText, Loader2, MoreVertical } from 'lucide-react';
import { toast } from 'sonner';
import { exportToPDF, exportToExcel, type ExportColumn } from './exportUtils';

export interface ExportMenuItem {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

interface ExportButtonsProps {
  title: string;
  companyName: string;
  entityType: string;
  dateRange: string;
  columns: ExportColumn[];
  data: Record<string, any>[];
  pdfOrientation?: 'portrait' | 'landscape';
  includeSignatureBlock?: boolean;
  locked?: boolean;
  onPdf?: () => Promise<void> | void;
  extraItems?: ExportMenuItem[];
}

type Kind = 'excel' | 'pdf';

export function ExportButtons({
  title, companyName, entityType, dateRange,
  columns, data, pdfOrientation, includeSignatureBlock, onPdf, extraItems, locked,
}: ExportButtonsProps) {
  const [busy, setBusy] = useState<Kind | null>(null);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const empty = data.length === 0 || !!locked;
  const file = title.replace(/\s+/g, '_');

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open]);

  const run = async (kind: Kind, job: () => Promise<void> | void) => {
    setOpen(false);
    setBusy(kind);
    try {
      await job();
      toast.success(`Downloaded ${file}.${kind === 'excel' ? 'xlsx' : 'pdf'}`);
    } catch (err) {
      console.error('[export]', err);
      toast.error(`Could not create the ${kind === 'excel' ? 'Excel file' : 'PDF'}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={`inline-flex items-center justify-center h-8 w-8 rounded-lg transition-colors ${
          open
            ? 'bg-[rgba(23,69,127,0.10)] text-[var(--navy,#17457F)]'
            : 'text-[var(--ink-2,#4C5A6A)] hover:bg-[rgba(23,69,127,0.06)] hover:text-[var(--navy,#17457F)]'
        }`}
        title="Download options"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreVertical className="h-4 w-4" />}
      </button>
      {open && (
        <div className="absolute right-0 mt-1 w-44 bg-white border border-[var(--sand,#e5e1dc)] rounded-xl shadow-xl z-30 p-1.5">
          {extraItems && extraItems.length > 0 && (<>
            {extraItems.map((item, i) => (
              <button key={i} type="button" disabled={item.disabled} onClick={() => { if (!item.disabled) { setOpen(false); item.onClick(); } }}
                className="w-full h-8 px-2.5 text-left text-xs font-medium text-[var(--ink,#182C46)] hover:bg-[rgba(23,69,127,0.06)] rounded-lg flex items-center gap-2.5 disabled:opacity-40 transition-colors">
                {item.icon} {item.label}
              </button>
            ))}
            {!locked && <div className="my-1.5 h-px bg-[var(--sand,#e5e1dc)]" />}
          </>)}
          {!locked && (<>
          <div className="px-2 pt-1 pb-1.5">
            <span className="text-[10px] font-bold text-[var(--ink-3,#8896A6)] uppercase tracking-wide">Download</span>
          </div>
          <button
            type="button"
            disabled={busy !== null || empty}
            onClick={() => run('excel', () => exportToExcel(title, columns, data, undefined, { companyName, title, dateRange, entityType }))}
            className="w-full h-8 px-2.5 text-left text-xs font-medium text-[var(--ink,#182C46)] hover:bg-[rgba(23,69,127,0.06)] rounded-lg flex items-center gap-2.5 disabled:opacity-40 transition-colors"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--ink-2)]" /> Excel
          </button>
          <button
            type="button"
            disabled={busy !== null || (empty && !onPdf)}
            onClick={() => run('pdf', () => onPdf ? onPdf() : exportToPDF(title, companyName, entityType, dateRange, columns, data, { orientation: pdfOrientation, includeSignatureBlock }))}
            className="w-full h-8 px-2.5 text-left text-xs font-medium text-[var(--ink,#182C46)] hover:bg-[rgba(23,69,127,0.06)] rounded-lg flex items-center gap-2.5 disabled:opacity-40 transition-colors"
          >
            <FileText className="h-3.5 w-3.5 text-[var(--ink-2)]" /> PDF
          </button>
          </>)}
        </div>
      )}
    </div>
  );
}
