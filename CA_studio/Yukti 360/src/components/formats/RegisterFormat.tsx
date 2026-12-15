'use client';

import { Link } from 'react-router-dom';
import { formatIndianCurrency } from '@/lib/utils/currencyFormat';

interface RegisterColumn {
  header: string;
  key: string;
  width?: string;
  align?: 'left' | 'right' | 'center';
  isMono?: boolean;
}

interface RegisterFormatProps {
  title: string;
  subtitle?: string;
  companyName: string;
  columns: RegisterColumn[];
  data: Record<string, any>[];
  totals?: Record<string, number>;
  emptyMessage?: string;
  linkColumnKey?: string;
  getRowHref?: (row: Record<string, any>) => string;
  linkColumns?: { key: string; getHref: (row: Record<string, any>) => string }[];
}

export function RegisterFormat({
  title, subtitle, companyName, columns, data,
  totals, emptyMessage = 'No data available.',
  linkColumnKey, getRowHref, linkColumns,
}: RegisterFormatProps) {

  const renderCell = (value: any, col: RegisterColumn, row: Record<string, any>) => {
    const formatted =
      typeof value === 'number'
        ? formatIndianCurrency(value)
        : (value ?? '');

    const isLinked =
      (linkColumns?.find(lc => lc.key === col.key)) ||
      (linkColumnKey && col.key === linkColumnKey && getRowHref);

    if (isLinked) {
      const href = linkColumns?.find(lc => lc.key === col.key)?.getHref(row)
        ?? (getRowHref ? getRowHref(row) : '#');
      return (
        <Link to={href} className="text-[var(--navy)] hover:underline font-medium">
          {formatted}
        </Link>
      );
    }
    return formatted;
  };

  return (
    <div className="bg-white border border-[var(--sand)] rounded-xl overflow-hidden">
      {/* Header */}
      <div className="text-center py-3.5 border-b border-[var(--navy-2)] bg-[var(--navy)]">
        <p className="text-[11px] text-white/60 uppercase tracking-wide">{companyName}</p>
        <h3 className="text-base font-bold text-white mt-0.5 uppercase tracking-wide">{title}</h3>
        {subtitle && <p className="text-xs text-white/60 mt-0.5">{subtitle}</p>}
      </div>

      {data.length === 0 ? (
        <div className="text-center py-14">
          <p className="text-sm text-[var(--ink-3)]">{emptyMessage}</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[rgba(23,69,127,0.07)] border-b border-[var(--sand)]">
                {columns.map(col => (
                  <th
                    key={col.key}
                    className={`px-3 py-2.5 text-[11px] font-bold text-[var(--navy)] uppercase tracking-wider whitespace-nowrap border-r border-[rgba(23,69,127,0.10)] last:border-r-0 ${
                      col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                    } ${col.width || ''}`}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((row, i) => (
                <tr key={i} className={`border-b border-[var(--cream)] hover:bg-[var(--cream)]/20 transition-colors ${i % 2 === 1 ? 'bg-[var(--cream-2)]/30' : ''}`}>
                  {columns.map(col => (
                    <td
                      key={col.key}
                      className={`px-3 py-2 text-[var(--ink-2)] border-r border-[var(--cream)] last:border-r-0 ${
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : ''
                      } ${col.isMono || typeof row[col.key] === 'number' ? 'font-mono text-[13px]' : ''}`}
                    >
                      {renderCell(row[col.key], col, row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {totals && (
              <tfoot>
                <tr className="bg-[var(--cream-2)] border-t-2 border-[var(--sand-2)]">
                  {columns.map((col, i) => (
                    <td
                      key={col.key}
                      className={`px-3 py-2.5 font-bold text-[var(--ink)] border-r border-[var(--cream)] last:border-r-0 ${
                        col.align === 'right' ? 'text-right' : ''
                      } ${totals[col.key] !== undefined ? 'font-mono' : ''}`}
                    >
                      {i === 0
                        ? 'Total'
                        : totals[col.key] !== undefined
                          ? formatIndianCurrency(totals[col.key])
                          : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}
