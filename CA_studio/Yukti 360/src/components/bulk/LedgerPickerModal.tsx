import React, { useState, useMemo } from 'react';
import { X, Search, Plus } from 'lucide-react';
import type { BulkLedgerAccount } from '@/lib/bulk/types';

interface Props {
  ledgers: BulkLedgerAccount[];
  selectedIds: string[];
  onConfirm: (ledgerAccountId: string) => void;
  onCreateNew: () => void;
  onClose: () => void;
  /** Number of rows being moved */
  rowCount: number;
}

export function LedgerPickerModal({
  ledgers,
  selectedIds: _selectedIds,
  onConfirm,
  onCreateNew,
  onClose,
  rowCount,
}: Props) {
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!search.trim()) return ledgers;
    const q = search.toLowerCase();
    return ledgers.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.group.toLowerCase().includes(q),
    );
  }, [ledgers, search]);

  // Group by accountType for display
  const grouped = useMemo(() => {
    const map: Record<string, BulkLedgerAccount[]> = {};
    for (const l of filtered) {
      const key = l.group;
      (map[key] ??= []).push(l);
    }
    return map;
  }, [filtered]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="ca-modal-panel bg-white rounded-xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--sand)]">
          <div>
            <h2 className="font-semibold text-[var(--ink)]">Move to Ledger</h2>
            <p className="text-xs text-[var(--ink-3)] mt-0.5">
              {rowCount} row{rowCount !== 1 ? 's' : ''} selected
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-[var(--ink-3)] hover:text-[var(--ink-2)] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search */}
        <div className="px-4 py-2 border-b border-[var(--cream)]">
          <div className="flex items-center gap-2 bg-[var(--cream-2)] rounded-md px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-[var(--ink-3)] shrink-0" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ledgers..."
              className="flex-1 text-sm bg-transparent outline-none text-[var(--ink-2)] placeholder-gray-400"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto px-2 py-2">
          {Object.keys(grouped).length === 0 ? (
            <div className="text-center text-sm text-[var(--ink-3)] py-8">
              No ledgers found
            </div>
          ) : (
            Object.entries(grouped).map(([group, items]) => (
              <div key={group} className="mb-2">
                <p className="text-[10px] font-bold uppercase text-[var(--ink-3)] tracking-widest px-2 py-1">
                  {group}
                </p>
                {items.map((l) => (
                  <button
                    key={l.id}
                    onClick={() => setPicked(l.id)}
                    className={`w-full text-left flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors ${
                      picked === l.id
                        ? 'bg-[var(--cream)] text-[var(--navy-2)] font-medium'
                        : 'text-[var(--ink-2)] hover:bg-[var(--cream-2)]'
                    }`}
                  >
                    <span className="truncate">{l.name}</span>
                  </button>
                ))}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--sand)] gap-2">
          <button
            onClick={onCreateNew}
            className="flex items-center gap-1.5 text-sm text-[var(--navy)] hover:text-[var(--navy-2)] font-medium"
          >
            <Plus className="h-3.5 w-3.5" />
            Create new ledger
          </button>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 text-sm text-[var(--ink-2)] hover:bg-[var(--cream)] rounded-md transition-colors"
            >
              Cancel
            </button>
            <button
              disabled={!picked}
              onClick={() => picked && onConfirm(picked)}
              className="px-4 py-1.5 text-sm bg-[var(--navy)] text-white rounded-md hover:bg-[var(--navy-2)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors font-medium"
            >
              Move
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
