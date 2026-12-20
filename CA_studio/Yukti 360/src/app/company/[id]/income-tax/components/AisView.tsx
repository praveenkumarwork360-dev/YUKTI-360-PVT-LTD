import { useState } from 'react';
import type { ParsedAis } from '@/lib/accounting/aisParser';
import type { ReconResult } from '@/lib/accounting/aisReconciler';

interface AisViewProps {
  ais: ParsedAis | null;
  recon: ReconResult | null;
}

const STATUS_COLORS: Record<string, string> = {
  matched: 'bg-green-100 text-green-800',
  mismatch: 'bg-red-100 text-red-800',
  ais_only: 'bg-yellow-100 text-yellow-800',
  books_only: 'bg-blue-100 text-blue-800',
};

export function AisView({ ais, recon }: AisViewProps) {
  const [tab, setTab] = useState<'tds' | 'sft' | 'other'>('tds');

  if (!ais) {
    return (
      <div className="text-sm text-muted-foreground p-4 text-center">
        No AIS data loaded. Use the Agent to download AIS from the IT portal.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">AIS — {ais.assessmentYear}</h3>
        <span className="text-xs text-muted-foreground">PAN: {ais.pan}</span>
      </div>

      {recon && (
        <div className="grid grid-cols-4 gap-2 text-xs">
          <div className="rounded bg-green-50 p-2 text-center">
            <div className="font-semibold text-green-700">{recon.summary.matched}</div>
            <div className="text-green-600">Matched</div>
          </div>
          <div className="rounded bg-red-50 p-2 text-center">
            <div className="font-semibold text-red-700">{recon.summary.mismatch}</div>
            <div className="text-red-600">Mismatch</div>
          </div>
          <div className="rounded bg-yellow-50 p-2 text-center">
            <div className="font-semibold text-yellow-700">{recon.summary.aisOnly}</div>
            <div className="text-yellow-600">AIS only</div>
          </div>
          <div className="rounded bg-blue-50 p-2 text-center">
            <div className="font-semibold text-blue-700">{recon.summary.booksOnly}</div>
            <div className="text-blue-600">Books only</div>
          </div>
        </div>
      )}

      <div className="flex gap-1 border-b">
        {(['tds', 'sft', 'other'] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors ${
              tab === t ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.toUpperCase()} ({t === 'tds' ? ais.tds.length : t === 'sft' ? ais.sft.length : ais.other.length})
          </button>
        ))}
      </div>

      {tab === 'tds' && recon && (
        <div className="overflow-auto max-h-72">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="p-1">Status</th>
                <th className="p-1">Deductor</th>
                <th className="p-1">Section</th>
                <th className="p-1 text-right">AIS TDS</th>
                <th className="p-1 text-right">Books TDS</th>
                <th className="p-1 text-right">Diff</th>
              </tr>
            </thead>
            <tbody>
              {recon.tds.map((r, i) => (
                <tr key={i} className="border-b">
                  <td className="p-1">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${STATUS_COLORS[r.status]}`}>
                      {r.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="p-1 truncate max-w-[140px]">{r.deductorName}</td>
                  <td className="p-1">{r.section}</td>
                  <td className="p-1 text-right tabular-nums">₹{r.aisTds.toLocaleString('en-IN')}</td>
                  <td className="p-1 text-right tabular-nums">₹{r.booksTds.toLocaleString('en-IN')}</td>
                  <td className={`p-1 text-right tabular-nums ${r.diff > 0 ? 'text-red-600 font-medium' : ''}`}>
                    {r.diff > 0 ? `₹${r.diff.toLocaleString('en-IN')}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'sft' && (
        <div className="space-y-2">
          {ais.sft.length === 0 && <p className="text-xs text-muted-foreground">No SFT entries.</p>}
          {recon?.sftFlags.map((s, i) => (
            <div key={i} className="rounded border p-2 text-xs">
              <div className="flex justify-between">
                <span className="font-medium">{s.sftType} — {s.description}</span>
                <span className="tabular-nums font-semibold">₹{s.amount.toLocaleString('en-IN')}</span>
              </div>
              <div className="text-muted-foreground">Reported by: {s.reportedBy}</div>
              <div className="text-yellow-700 mt-1">{s.note}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'other' && (
        <div className="space-y-1">
          {ais.other.length === 0 && <p className="text-xs text-muted-foreground">No other entries.</p>}
          {ais.other.map((o, i) => (
            <div key={i} className="flex justify-between text-xs border-b py-1">
              <span>{o.category} — {o.description}</span>
              <span className="tabular-nums">₹{o.amount.toLocaleString('en-IN')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
