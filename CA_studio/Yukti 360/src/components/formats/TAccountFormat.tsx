'use client';

import { Link } from 'react-router-dom';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';

interface TAccountCol {
  header: string;
  key: string;
  align?: 'left' | 'right' | 'center';
  width?: string;
  /** Opt-in narrow reference column (e.g. L.F.): tight padding, centred, small
      subdued figures. Columns without it render exactly as before. */
  compact?: boolean;
  /** Opt-in: on rows carrying `_innerAmount`, this cell spans itself and the
      next column and shows that figure as a textbook inner column — subdued,
      right-aligned but stepped left of the main amounts. */
  inner?: boolean;
}

interface TAccountProps {
  title: string;
  subtitle?: string;
  leftLabel: string;
  rightLabel: string;
  leftColumns: TAccountCol[];
  rightColumns: TAccountCol[];
  leftData: Record<string, any>[];
  rightData: Record<string, any>[];
  leftTotal: number;
  rightTotal: number;
  companyName: string;
  showFooterTotals?: boolean;
  hideSideLabels?: boolean;
  linkColumnKey?: string;
  getRowHref?: (row: Record<string, any>) => string;
}

export function TAccountFormat({
  title, subtitle, leftLabel, rightLabel,
  leftColumns, rightColumns,
  leftData, rightData,
  leftTotal, rightTotal,
  companyName,
  showFooterTotals = true,
  hideSideLabels = false,
  linkColumnKey,
  getRowHref,
}: TAccountProps) {

  const maxRows = Math.max(leftData.length, rightData.length);

  const renderCell = (value: any, col: TAccountCol, row: Record<string, any>) => {
    if (col.compact) {
      return <span className="font-mono text-[12px] tabular-nums text-[var(--ink-3)]">{value ?? ''}</span>;
    }
    // Opt-in (ledger postings listed line by line): a row carrying `_title` or
    // `_detail` renders its particulars as a clipped single line with a
    // tooltip. `leading-5` holds the row at the same height as every other
    // row, keeping the Dr and Cr sides aligned. Rows without these fields
    // render exactly as before.
    if (col.key === 'particulars' && (row?._title != null || row?._detail)) {
      return (
        <span className={`block truncate leading-5 ${row._detail ? 'pl-4 text-[12.5px] text-[var(--ink-3)]' : ''}`} title={row._title}>
          {value ?? ''}
        </span>
      );
    }
    const isNum = typeof value === 'number';
    const content = isNum
      ? <span className="font-mono text-[13px] tabular-nums">{formatIndianCurrency(value)}</span>
      : <span className="truncate">{value ?? ''}</span>;

    if (linkColumnKey && col.key === linkColumnKey && getRowHref && value) {
      return <Link to={getRowHref(row)} className="text-[var(--navy)] hover:underline font-medium">{content}</Link>;
    }
    return content;
  };

  const SideTable = ({
    columns, data, total, label,
  }: { columns: TAccountCol[]; data: Record<string, any>[]; total: number; label: string }) => (
    <div className="flex flex-col">
      {/* Side label */}
      {!hideSideLabels && (
        <div className="bg-[var(--cream-2)] px-3 py-2 border-b border-[var(--sand)] text-center">
          <span className="text-xs font-bold text-[var(--ink-3)] uppercase tracking-wider">{label}</span>
        </div>
      )}
      {/* Column headers */}
      <div className="border-b border-[var(--sand)]">
        <table className="w-full table-fixed">
          <thead>
            <tr className="bg-[rgba(23,69,127,0.07)]">
              {columns.map(col => (
                <th
                  key={col.key}
                  className={`${col.compact ? 'px-1.5' : 'px-3'} py-2 text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider ${
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                  } ${col.width || ''}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
        </table>
      </div>
      {/* Rows */}
      <div className="flex-1">
        <table className="w-full table-fixed">
          <tbody>
            {data.map((row, i) => (
              <tr key={i} className={`border-b ${row?._joinNext ? 'border-transparent' : 'border-[var(--cream)]'} hover:bg-[var(--cream)]/20 transition-colors ${row?._rowClass || ''}`}>
                {columns.map((col, ci) => row?._innerAmount != null && ci > 0 && columns[ci - 1].inner ? null
                  : row?._innerAmount != null && col.inner ? (
                  <td key={col.key} colSpan={2} className="px-3 py-2 text-sm overflow-hidden">
                    <span className="block text-right font-mono text-[12px] leading-5 tabular-nums text-[var(--ink-3)] whitespace-nowrap" style={{ paddingRight: '40%' }}>
                      {row._innerAmount}
                    </span>
                  </td>
                ) : (
                  <td
                    key={col.key}
                    className={col.compact
                      ? `px-1.5 py-2 text-sm leading-5 text-center overflow-hidden ${col.width || ''}`
                      : `px-3 py-2 text-sm text-[var(--ink-2)] overflow-hidden ${
                      col.align === 'right' ? 'text-right' : ''
                    } ${col.width || ''}`}
                  >
                    {renderCell(row[col.key], col, row)}
                  </td>
                ))}
              </tr>
            ))}
            {/* Padding rows to equalise heights */}
            {Array.from({ length: maxRows - data.length }).map((_, i) => (
              <tr key={`pad-${i}`} className="border-b border-[var(--cream)]">
                {columns.map(col => (
                  <td key={col.key} className={`${col.compact ? 'px-1.5' : 'px-3'} py-2 ${col.width || ''}`}>&nbsp;</td>
                ))}
              </tr>
            ))}
          </tbody>
          {showFooterTotals && (
            <tfoot>
              <tr className="border-t-2 border-[var(--sand-2)] bg-[var(--cream-2)]">
                <td className="px-3 py-2.5 font-bold text-[var(--ink)] text-sm" colSpan={columns.length - 1}>
                  Total
                </td>
                <td className="px-3 py-2.5 text-right font-mono font-bold text-[var(--ink)] text-[13px]">
                  {formatIndianCurrency(total)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );

  return (
    <div className="bg-white border border-[var(--sand)] rounded-xl overflow-hidden">
      {/* Title */}
      <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
        <p className="text-[11px] text-white/60 uppercase tracking-wide">{companyName}</p>
        <h3 className="text-base font-bold text-white mt-0.5 uppercase tracking-wide">{title}</h3>
        {subtitle && <p className="text-xs text-white/60 mt-0.5">{subtitle}</p>}
      </div>

      {/* T-split */}
      <div className="grid grid-cols-2 divide-x divide-[var(--sand)]">
        <SideTable columns={leftColumns} data={leftData} total={leftTotal} label={leftLabel} />
        <SideTable columns={rightColumns} data={rightData} total={rightTotal} label={rightLabel} />
      </div>
    </div>
  );
}
