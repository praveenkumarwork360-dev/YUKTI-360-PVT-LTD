import { useMemo, useState } from 'react';
import { useCompany } from '@/hooks/useCompany';
import { isValidHsnSac } from '@/lib/gst/hsnLookup';
import { listStockItems, deleteStockItem, type StockItem } from '@/lib/inventory/itemMaster';
import { StockItemModal } from './StockItemModal';

/* Items — the stock item master. Each item is created/altered through the
   "Stock Item Creation" form (Tally-aligned fields). Items persist in the
   offline DB and feed the item picker used elsewhere. */

export default function InventoryItemsPage() {
  const { company, companyId, loading } = useCompany();
  const [query, setQuery] = useState('');
  const [tick, setTick] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StockItem | null>(null);

  const allItems = useMemo(
    () => (companyId ? listStockItems(companyId) : []),
    [companyId, tick],
  );

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter((it) =>
      it.name.toLowerCase().includes(q) ||
      it.alias.toLowerCase().includes(q) ||
      (it.hsnCode || '').toLowerCase().includes(q));
  }, [allItems, query]);

  if (loading || !company || !companyId) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const openCreate = () => { setEditing(null); setModalOpen(true); };
  const openEdit = (it: StockItem) => { setEditing(it); setModalOpen(true); };
  const remove = (it: StockItem) => {
    if (!window.confirm(`Delete item "${it.name}"?`)) return;
    deleteStockItem(companyId, it.id);
    setTick((t) => t + 1);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2 mb-4">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search item or HSN…"
          aria-label="Search items"
          className="h-8 w-52 rounded-lg border border-[var(--sand-2)] px-3 text-xs focus:outline-none focus:border-[var(--navy)] focus:ring-1 focus:ring-[var(--navy)]"
        />
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold bg-[var(--navy)] text-white rounded-lg hover:bg-[var(--navy-2)] transition-colors"
        >
          + Create Item
        </button>
      </div>

      {/* ── Summary ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[var(--sand)] bg-white p-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Items</p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[var(--ink)]">{allItems.length}</p>
        </div>
      </div>

      {/* ── Item master table ── */}
      <div className="rounded-xl border border-[var(--sand)] bg-white">
        <div className="flex items-center justify-between border-b border-[var(--cream)] px-4 py-2.5">
          <h3 className="text-sm font-bold text-[var(--ink)]">Items</h3>
          <span className="text-[11px] text-[var(--ink-3)]">{items.length} shown</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-xs">
            <thead>
              <tr className="border-b border-[var(--cream)] bg-[var(--cream-2)]/80">
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Name</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Units</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">HSN / SAC</th>
                <th className="px-4 py-2.5 text-right text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">GST %</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">Supply</th>
                <th className="px-4 py-2.5 text-right text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]"></th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-xs text-[var(--ink-3)]">
                    {query ? 'No items match your search.' : 'No items yet. Click “Create Item” to add your first stock item.'}
                  </td>
                </tr>
              ) : (
                items.map((it) => (
                  <tr key={it.id} className="border-t border-[var(--cream-2)] hover:bg-[var(--cream-2)]/60">
                    <td className="px-4 py-2.5 text-[11px] font-medium text-[var(--ink)] cursor-pointer" onClick={() => openEdit(it)}>
                      {it.name}
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-[var(--ink-2)]">{it.units}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ink-3)]">
                      {it.hsnCode || '—'}
                      {it.hsnCode && !isValidHsnSac(it.hsnCode) && (
                        <span className="status-bad ml-1.5 !px-1.5 !text-[9px]" title="HSN / SAC must be 4, 6 or 8 digits">Invalid</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[11px] text-[var(--ink-2)]">{it.gstApplicability === 'Applicable' ? `${it.gstRate}%` : '—'}</td>
                    <td className="px-4 py-2.5 text-[11px] text-[var(--ink-2)]">{it.typeOfSupply}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button onClick={() => remove(it)} className="text-[11px] font-semibold text-red-500 hover:text-red-700" title="Delete item">Delete</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <StockItemModal
          companyId={companyId}
          item={editing}
          onClose={() => setModalOpen(false)}
          onSaved={() => { setModalOpen(false); setTick((t) => t + 1); }}
        />
      )}
    </div>
  );
}
