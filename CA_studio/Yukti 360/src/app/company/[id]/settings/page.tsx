'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useCompany } from '@/hooks/useCompany';
import { ENTITY_TYPES } from '@/lib/constants/entityTypes';
import { getEntityConfig } from '@/lib/entityConfig';
import { getEntityData, upsertEntityData, getCustomAccounts, deleteCustomAccount, renameCustomAccount, updateAccountGroupInAllEntries } from '@/lib/offlineDb';
import { mirrorUpsert } from '@/lib/sync/cloudSync';
import { LEDGER_GROUPS, getAllDefaultAccounts } from '@/lib/coa';
import type { PrimaryGroup } from '@/lib/coa';
import type { CustomAccount } from '@/lib/offlineDb';
import type { EntityType, EntityDetails } from '@/types/company';
import { toast } from 'sonner';
import { panProblem, panHolderLetter } from '@/lib/pan';
import { lookupPan } from '@/lib/company360';
import { 
  Settings, 
  Calendar, 
  Table, 
  Lock, 
  Printer, 
  Sparkles, 
  Check, 
  Plus, 
  Trash2, 
  Search, 
  Info, 
  AlertTriangle, 
  AlertCircle,
  FileText,
  FileCheck,
  BarChart3,
  BookOpen
} from 'lucide-react';
import { getIcon } from '@/lib/constants/entityIcons';
import { formsForEntity, ITR_META, type ItrKey } from '../income-tax/lib/itrForms';

type Tab = 'general' | 'gst-portal' | 'financial-year' | 'chart-of-accounts' | 'book-closing' | 'export' | 'ai-rules';

// ── COA Tab ──────────────────────────────────────────────────────────────────

const PG_ORDER: PrimaryGroup[] = ['Capital & Liabilities', 'Assets', 'Income', 'Expenses'];

function EditGroupDialog({ accountName, companyId, onClose }: { accountName: string; companyId: string; onClose: () => void }) {
  const [activePG, setActivePG] = useState<PrimaryGroup>('Assets');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const handleSave = () => {
    const g = LEDGER_GROUPS.find(x => x.id === selectedGroupId);
    if (!g) return;
    updateAccountGroupInAllEntries(companyId, accountName, g.scheduleIII, g.nature);
    onClose();
  };
  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[70] flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={onClose}>
      <div className="bg-white border border-slate-200 rounded-3xl shadow-xl w-full max-w-xl overflow-hidden animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Edit Account Group</p>
            <p className="text-base font-black text-slate-900 mt-0.5 truncate max-w-sm">{accountName}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
          </button>
        </div>

        {/* Body */}
        <div className="p-6">
          <div className="flex gap-2 flex-wrap mb-4 bg-slate-50 p-1.5 rounded-2xl border border-slate-100">
            {PG_ORDER.map(pg => (
              <button key={pg} type="button" onClick={() => { setActivePG(pg); setSelectedGroupId(''); }}
                className={`h-8 px-4 rounded-xl text-xs font-bold transition-all duration-200 ${activePG === pg ? 'bg-[var(--navy)] text-white shadow-md shadow-blue-500/10' : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'}`}>
                {pg}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
            {LEDGER_GROUPS.filter(g => g.primaryGroup === activePG).map(group => (
              <button key={group.id} type="button" onClick={() => setSelectedGroupId(group.id)}
                className={`text-left p-4 rounded-2xl border-2 transition-all duration-300 relative overflow-hidden group/item
                  ${selectedGroupId === group.id 
                    ? 'border-[var(--navy)] bg-[var(--cream)]/40 shadow-sm shadow-blue-500/10' 
                    : 'border-slate-100 bg-slate-50/30 hover:border-[var(--sand-2)] hover:bg-[var(--cream)]/10'}`}>
                {selectedGroupId === group.id && <div className="absolute top-0 right-0 w-8 h-8 bg-[var(--cream)]0/10 rounded-bl-full" />}
                <p className={`text-xs font-bold transition-colors ${selectedGroupId === group.id ? 'text-[var(--navy-2)]' : 'text-slate-700'}`}>{group.label}</p>
                <p className="text-[10.5px] text-slate-400 mt-1 leading-snug group-hover/item:text-slate-550">{group.description}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50/50">
          <button onClick={onClose} className="flex-1 h-11 text-sm font-bold text-slate-600 border border-slate-200 rounded-xl bg-white hover:bg-slate-50 transition-colors shadow-sm">Cancel</button>
          <button onClick={handleSave} disabled={!selectedGroupId} className="flex-1 h-11 text-sm font-bold bg-[var(--navy)] text-white rounded-xl hover:bg-[var(--navy-2)] disabled:opacity-40 transition-colors shadow-md shadow-blue-500/10">Save Group</button>
        </div>
      </div>
    </div>
  );
}

function COATab({ companyId }: { companyId: string }) {
  const [custom, setCustom] = useState<CustomAccount[]>([]);
  const [tick, setTick] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');
  const [editGroupFor, setEditGroupFor] = useState<string | null>(null); // account name
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; acc: CustomAccount } | null>(null);
  const [defSearch, setDefSearch] = useState('');
  const renameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCustom(getCustomAccounts(companyId));
  }, [companyId, tick]);

  useEffect(() => {
    if (renamingId && renameRef.current) renameRef.current.focus();
  }, [renamingId]);

  // close ctx menu on outside click
  useEffect(() => {
    if (!ctxMenu) return;
    const handler = () => setCtxMenu(null);
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [ctxMenu]);

  const toggleSelect = (id: string) => setSelectedIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const deleteSelected = () => {
    if (!window.confirm(`Delete ${selectedIds.size} account(s)? This only removes them from the registry — journal entries are unaffected.`)) return;
    selectedIds.forEach(id => deleteCustomAccount(companyId, id));
    setSelectedIds(new Set());
    setTick(t => t + 1);
  };

  const startRename = (acc: CustomAccount) => {
    setRenamingId(acc.id);
    setRenameVal(acc.name);
    setCtxMenu(null);
  };

  const commitRename = () => {
    if (!renamingId || !renameVal.trim()) { setRenamingId(null); return; }
    renameCustomAccount(companyId, renamingId, renameVal.trim());
    setRenamingId(null);
    setTick(t => t + 1);
  };

  const defaultAccounts = getAllDefaultAccounts();
  const filteredDefaults = defSearch
    ? defaultAccounts.filter(d => d.name.toLowerCase().includes(defSearch.toLowerCase()) || d.group.label.toLowerCase().includes(defSearch.toLowerCase()))
    : defaultAccounts;

  const allCustomSelected = custom.length > 0 && custom.every(a => selectedIds.has(a.id));

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-top-4 duration-500">
      
      {/* Custom Accounts Section */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm shadow-slate-200/50 relative overflow-hidden transition-all duration-300 hover:shadow-md hover:border-slate-300">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500 opacity-20" />
        
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">Custom Created Accounts</h3>
            <p className="text-xs text-slate-500 mt-0.5">Accounts created via dynamic journal entries or migration scripts.</p>
          </div>
          {selectedIds.size > 0 && (
            <button onClick={deleteSelected} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-650 border border-red-200 rounded-xl bg-red-50/50 hover:bg-red-50 hover:border-red-300 transition-colors shadow-sm">
              <Trash2 className="h-3.5 w-3.5" /> Delete {selectedIds.size} Selected
            </button>
          )}
        </div>

        {custom.length === 0 ? (
          <div className="border border-dashed border-slate-200/85 rounded-2xl px-5 py-10 text-center text-xs text-slate-400">
            <Table className="h-8 w-8 text-slate-350 mx-auto mb-2.5" />
            No custom accounts created yet. Custom accounts appear when you create new ledgers in journal entries.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50/80 border-b border-slate-200">
                <tr>
                  <th className="p-3 w-10 text-center">
                    <input type="checkbox" checked={allCustomSelected} onChange={() => {
                      if (allCustomSelected) setSelectedIds(new Set());
                      else setSelectedIds(new Set(custom.map(a => a.id)));
                    }} className="h-4 w-4 rounded text-[var(--navy)] border-slate-300 focus:ring-[var(--navy)]" />
                  </th>
                  <th className="p-3 font-bold text-slate-500 uppercase tracking-wider text-[10.5px]">Account Name</th>
                  <th className="p-3 font-bold text-slate-500 uppercase tracking-wider text-[10.5px]">Group</th>
                  <th className="p-3 font-bold text-slate-500 uppercase tracking-wider text-[10.5px]">Nature</th>
                  <th className="p-3 w-20"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700 bg-white">
                {custom.map(acc => (
                  <tr key={acc.id}
                    className={`hover:bg-[var(--cream)]/30 transition-colors ${selectedIds.has(acc.id) ? 'bg-[var(--cream)]/20' : ''}`}
                    onContextMenu={(e) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, acc }); }}
                  >
                    <td className="p-3 text-center">
                      <input type="checkbox" checked={selectedIds.has(acc.id)} onChange={() => toggleSelect(acc.id)} className="h-4 w-4 rounded text-[var(--navy)] border-slate-300 focus:ring-[var(--navy)]" />
                    </td>
                    <td className="p-3 font-bold text-slate-900">
                      {renamingId === acc.id ? (
                        <input
                          ref={renameRef}
                          value={renameVal}
                          onChange={e => setRenameVal(e.target.value)}
                          onBlur={commitRename}
                          onKeyDown={e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenamingId(null); }}
                          className="h-8 w-full rounded-lg border border-[var(--navy)] px-3 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--navy)]"
                        />
                      ) : (
                        <span className="cursor-pointer hover:text-[var(--navy)] hover:underline" onDoubleClick={() => startRename(acc)}>{acc.name}</span>
                      )}
                    </td>
                    <td className="p-3 text-slate-600 font-medium">{acc.account_group || '—'}</td>
                    <td className="p-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold capitalize shadow-sm border
                        ${acc.nature === 'asset' ? 'bg-emerald-50 border-emerald-100 text-emerald-700' :
                          acc.nature === 'liability' ? 'bg-[var(--cream)] border-[var(--sand)] text-[var(--navy-2)]' :
                          acc.nature === 'income' ? 'bg-indigo-50 border-indigo-100 text-indigo-700' :
                          'bg-amber-50 border-amber-100 text-amber-700'}`}>
                        {acc.nature || '—'}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <button onClick={() => startRename(acc)} className="text-[10.5px] font-bold text-[var(--navy)] hover:text-[var(--navy-2)] px-2 py-1 rounded-lg hover:bg-[var(--cream)]/50 transition-colors">Rename</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-start gap-1.5 mt-3 text-[10.5px] text-slate-400">
          <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-slate-400" />
          <span>Double-click any account name to rename inline. Right-click any row to open the context menu and edit the group mapping.</span>
        </div>
      </div>

      {/* Default Accounts Section */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm shadow-slate-200/50 relative overflow-hidden transition-all duration-300 hover:shadow-md hover:border-slate-300">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500 opacity-20" />
        
        <div className="flex items-center justify-between mb-5 gap-4 flex-wrap">
          <div>
            <h3 className="text-base font-bold text-slate-900">Default Registry Accounts</h3>
            <p className="text-xs text-slate-500 mt-0.5">Read-only standard ledger library mapping.</p>
          </div>
          <div className="relative w-full sm:w-60">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={defSearch}
              onChange={e => setDefSearch(e.target.value)}
              placeholder="Search registry..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50/50 border border-slate-200 rounded-xl focus:outline-none focus:ring-[3px] focus:ring-[var(--navy)]/15 focus:border-[var(--navy)]"
            />
          </div>
        </div>

        <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-sm max-h-80 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
              <tr>
                <th className="p-3 font-bold text-slate-500 uppercase tracking-wider text-[10.5px]">Account Name</th>
                <th className="p-3 font-bold text-slate-500 uppercase tracking-wider text-[10.5px]">Schedule III Group</th>
                <th className="p-3 font-bold text-slate-500 uppercase tracking-wider text-[10.5px]">Primary Category</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700 bg-white">
              {filteredDefaults.map((d, i) => (
                <tr key={i} className="hover:bg-slate-50/40 transition-colors">
                  <td className="p-3 font-bold text-slate-800">{d.name}</td>
                  <td className="p-3 text-slate-500 font-medium">{d.group.label}</td>
                  <td className="p-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold border shadow-sm
                      ${d.group.primaryGroup === 'Assets' ? 'bg-emerald-50 border-emerald-100 text-emerald-700' :
                        d.group.primaryGroup === 'Capital & Liabilities' ? 'bg-[var(--cream)] border-[var(--sand)] text-[var(--navy-2)]' :
                        d.group.primaryGroup === 'Income' ? 'bg-indigo-50 border-indigo-100 text-indigo-700' :
                        'bg-amber-50 border-amber-100 text-amber-700'}`}>
                      {d.group.primaryGroup}
                    </span>
                  </td>
                </tr>
              ))}
              {filteredDefaults.length === 0 && (
                <tr><td colSpan={3} className="p-5 text-center text-slate-400">No registry accounts match your search query.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Context menu for custom account */}
      {ctxMenu && (
        <div
          className="fixed z-[90] bg-white border border-slate-200 rounded-2xl shadow-xl py-1.5 min-w-[200px] animate-in fade-in zoom-in-95 duration-100"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onMouseDown={e => e.stopPropagation()}
        >
          <div className="px-4 py-2 border-b border-slate-100 mb-1.5">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest truncate max-w-[160px]">{ctxMenu.acc.name}</p>
          </div>
          <button className="w-full text-left px-4 py-2.5 text-xs text-slate-700 hover:bg-[var(--cream)]/50 hover:text-[var(--navy-2)] font-bold transition-colors flex items-center gap-2.5"
            onClick={() => { startRename(ctxMenu.acc); setCtxMenu(null); }}>
            <svg className="h-4 w-4 text-slate-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" /></svg>
            Rename Account
          </button>
          <button className="w-full text-left px-4 py-2.5 text-xs text-slate-700 hover:bg-[var(--cream)]/50 hover:text-[var(--navy-2)] font-bold transition-colors flex items-center gap-2.5"
            onClick={() => { setEditGroupFor(ctxMenu.acc.name); setCtxMenu(null); }}>
            <svg className="h-4 w-4 text-slate-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" /></svg>
            Edit Group Mapping
          </button>
          <div className="border-t border-slate-100 my-1"></div>
          <button className="w-full text-left px-4 py-2.5 text-xs text-red-650 hover:bg-red-50 hover:text-red-700 font-bold transition-colors flex items-center gap-2.5"
            onClick={() => {
              if (window.confirm(`Delete "${ctxMenu.acc.name}" from the registry? Journal entries are unaffected.`)) {
                deleteCustomAccount(companyId, ctxMenu.acc.id);
                setTick(t => t + 1);
              }
              setCtxMenu(null);
            }}>
            <Trash2 className="h-4 w-4" />
            Delete Account
          </button>
        </div>
      )}

      {editGroupFor && (
        <EditGroupDialog accountName={editGroupFor} companyId={companyId} onClose={() => { setEditGroupFor(null); setTick(t => t + 1); }} />
      )}
    </div>
  );
}

// ─── Shared field components ──────────────────────────────────────────────────
const Field = ({ label, error, children, span2 }: { label: string; error?: string; children: React.ReactNode; span2?: boolean }) => (
  <div className={span2 ? 'sm:col-span-2' : ''}>
    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">{label}</label>
    {children}
    {error && <p className="text-red-500 text-[10.5px] mt-1.5 font-medium flex items-center gap-1"><AlertCircle className="w-3 h-3" />{error}</p>}
  </div>
);

const inp = "w-full h-11 px-3.5 text-sm bg-slate-50/50 border border-slate-200 rounded-xl text-slate-900 transition-all duration-200 ease-in-out focus:outline-none focus:ring-[3px] focus:ring-[var(--navy)]/15 focus:border-[var(--navy)] focus:bg-white placeholder:text-slate-400 hover:border-slate-300 shadow-sm shadow-slate-100/50";

export default function SettingsPage() {
  const { company, companyId, loading: companyLoading, updateCompany } = useCompany();
  const [activeTab, setActiveTab] = useState<Tab>('general');

  // General settings state
  const [companyName, setCompanyName] = useState('');
  const [address, setAddress] = useState('');
  const [pan, setPan] = useState('');
  const [gstin, setGstin] = useState('');
  const [disclosureLevel, setDisclosureLevel] = useState<'I' | 'II' | 'III' | 'IV' | ''>('');
  // The income-tax return, for legal forms that may file more than one
  const [itrForm, setItrForm] = useState<ItrKey | ''>('');

  // GST & e-Way Bill portal credentials (captured once, used silently)
  const [portalUsername, setPortalUsername] = useState('');
  const [ewbUsername, setEwbUsername] = useState('');
  const [ewbPassword, setEwbPassword] = useState('');
  const [gstSaveStatus, setGstSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Financial Year
  const [fyStartMonth, setFyStartMonth] = useState('4'); // April

  // Book Closing
  const [closingDate, setClosingDate] = useState('');
  const [closingNarration, setClosingNarration] = useState('Being closing entries for the financial year');

  // Export preferences
  const [exportFormat, setExportFormat] = useState<'pdf' | 'excel' | 'csv'>('pdf');
  const [showJECodes, setShowJECodes] = useState(false);
  const [companyLogo, setCompanyLogo] = useState('');

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [exportSaveStatus, setExportSaveStatus] = useState<'idle' | 'saved'>('idle');

  // AI Rules
  const [aiRules, setAiRules] = useState('');
  const [aiRulesSaveStatus, setAiRulesSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Initialize form from company once when company loads
  useEffect(() => {
    if (!company) return;
    setCompanyName(company.name);
    setAddress(company.entity_details?.address || '');
    setPan(company.entity_details?.pan || '');
    setGstin(company.gst_details?.gstin || '');
    const level = (company.entity_details as { disclosureLevel?: 'I' | 'II' | 'III' | 'IV' } | undefined)?.disclosureLevel;
    setDisclosureLevel(level || '');
    setItrForm(company.entity_details?.itrForm || '');
    setPortalUsername(company.gst_details?.portalUsername || '');
    setEwbUsername(company.gst_details?.ewbUsername || '');
    setEwbPassword(company.gst_details?.ewbPassword || '');
    // Financial Year
    const fyWord = (company.financial_year_start || 'april').toLowerCase();
    const fyMap: Record<string, string> = { january: '1', april: '4', july: '7', october: '10' };
    setFyStartMonth(fyMap[fyWord] || '4');
    // Book Closing
    const ed = company.entity_details as { closingDate?: string; closingNarration?: string } | undefined;
    if (ed?.closingDate) setClosingDate(ed.closingDate);
    if (ed?.closingNarration) setClosingNarration(ed.closingNarration);
  }, [company?.id]);

  const handleSaveGeneral = useCallback(async () => {
    if (!companyId || !company) return;
    // The PAN must be real: structure first, then — where the deployment has
    // the registry keys — the Income-tax PAN registry.
    const panClean = pan.trim().toUpperCase();
    const fail = (message: string) => {
      toast.error(message);
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 3000);
    };
    if (panClean) {
      const personal = company.entity_type === 'individual' || company.entity_type === 'sole_proprietorship';
      const problem = panProblem(panClean, { holder: panHolderLetter(company.entity_type), entityName: personal ? undefined : companyName });
      if (problem) return fail(problem);
      if (panClean !== (company.entity_details?.pan || '').toUpperCase()) {
        const found = await lookupPan(panClean).catch(() => ({ kind: 'unknown' as const }));
        if (found.kind === 'invalid') return fail('Please enter a valid PAN number — it is not in the Income-tax PAN registry');
      }
    }
    setSaveStatus('saving');
    try {
      const monthToWord: Record<string, string> = { '1': 'january', '4': 'april', '7': 'july', '10': 'october' };
      const entityDetails: EntityDetails = {
        ...company.entity_details,
        address: address || undefined,
        pan: panClean || undefined,
        ...(disclosureLevel ? { disclosureLevel: disclosureLevel as 'I' | 'II' | 'III' | 'IV' } : {}),
        ...(itrForm ? { itrForm } : {}),
        ...(closingDate ? { closingDate } : {}),
        closingNarration,
      };
      const trimmedGstin = gstin.trim();
      // Adding a valid GSTIN to an unregistered company registers it, so the GST
      // Command Center opens (default scheme "regular"; switch to composition below).
      const promotedStatus = trimmedGstin.length === 15 && company.gst_status === 'unregistered'
        ? 'regular' as const : company.gst_status;
      await updateCompany({
        name: companyName.trim() || company.name,
        entity_details: entityDetails,
        financial_year_start: monthToWord[fyStartMonth] || 'april',
        gst_status: promotedStatus,
        gst_details: { ...company.gst_details, gstin: trimmedGstin || undefined },
      });
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2000);
    } catch {
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 3000);
    }
  }, [companyId, company, companyName, address, pan, gstin, disclosureLevel, itrForm, fyStartMonth, closingDate, closingNarration, updateCompany]);

  const handleSaveGst = useCallback(async () => {
    if (!companyId || !company) return;
    setGstSaveStatus('saving');
    try {
      const trimmedGstin = gstin.trim();
      // Saving a valid GSTIN on an unregistered company registers it so the GST
      // Command Center becomes available (default scheme "regular").
      const promotedStatus = trimmedGstin.length === 15 && company.gst_status === 'unregistered'
        ? 'regular' as const : company.gst_status;
      await updateCompany({
        gst_status: promotedStatus,
        gst_details: {
          ...company.gst_details,
          gstin: trimmedGstin || undefined,
          portalUsername: portalUsername.trim() || undefined,
          ewbUsername: ewbUsername.trim() || undefined,
          ewbPassword: ewbPassword.trim() || undefined,
        },
      });
      setGstSaveStatus('saved');
      setTimeout(() => setGstSaveStatus('idle'), 2000);
    } catch {
      setGstSaveStatus('error');
      setTimeout(() => setGstSaveStatus('idle'), 3000);
    }
  }, [companyId, company, gstin, portalUsername, ewbUsername, ewbPassword, updateCompany]);

  const EXPORT_PREFS_KEY = 'ca_export_prefs_';
  useEffect(() => {
    if (!companyId || typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(EXPORT_PREFS_KEY + companyId);
      if (raw) {
        const p = JSON.parse(raw) as { exportFormat?: string; showJECodes?: boolean; companyLogo?: string };
        if (p.exportFormat && ['pdf', 'excel', 'csv'].includes(p.exportFormat)) setExportFormat(p.exportFormat as 'pdf' | 'excel' | 'csv');
        if (typeof p.showJECodes === 'boolean') setShowJECodes(p.showJECodes);
        if (typeof p.companyLogo === 'string') setCompanyLogo(p.companyLogo);
      }
    } catch {
      // ignore
    }
  }, [companyId]);

  // Load AI Rules
  useEffect(() => {
    if (!companyId) return;
    try {
      const record = getEntityData(companyId, 'settings', 'ai_rules');
      if (record) {
        const data = record.data as { rules?: string };
        setAiRules(data?.rules || '');
      }
    } catch { /* ignore */ }
  }, [companyId]);

  const handleSaveAiRules = useCallback(() => {
    if (!companyId) return;
    setAiRulesSaveStatus('saving');
    try {
      upsertEntityData(companyId, 'settings', 'ai_rules', { rules: aiRules });
      setAiRulesSaveStatus('saved');
      setTimeout(() => setAiRulesSaveStatus('idle'), 2000);
    } catch {
      setAiRulesSaveStatus('error');
      setTimeout(() => setAiRulesSaveStatus('idle'), 3000);
    }
  }, [companyId, aiRules]);

  const handleSaveExportPrefs = useCallback(() => {
    if (!companyId || typeof window === 'undefined') return;
    try {
      localStorage.setItem(EXPORT_PREFS_KEY + companyId, JSON.stringify({ exportFormat, showJECodes, companyLogo }));
      setExportSaveStatus('saved');
      setTimeout(() => setExportSaveStatus('idle'), 2000);
    } catch {
      // ignore
    }
    // Fire-and-forget cloud mirror (one blob row per company; never throws, no-op offline/logged-out).
    try {
      mirrorUpsert('export_prefs', {
        id: companyId,
        company_id: companyId,
        export_format: exportFormat,
        show_je_codes: showJECodes,
        company_logo: companyLogo,
      });
    } catch { /* best-effort mirror */ }
  }, [companyId, exportFormat, showJECodes, companyLogo]);

  if (companyLoading || !company) {
    return <div className="flex items-center justify-center py-16"><div className="h-6 w-6 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const entityLabel = ENTITY_TYPES[company.entity_type as EntityType]?.label || company.entity_type;
  const entityConfig = getEntityConfig(company.entity_type);
  const showDisclosureLevel = entityConfig?.nav?.relatedPartyByLevel === true;
  const itrChoices = formsForEntity(company.entity_type as EntityType);

  // An individual keeps no books and files only an ITR, so GST, the chart of
  // accounts, book closing and the audit / statement-format tiles don't apply.
  // They are HIDDEN only — every stored value is left exactly as it is.
  const isIndividual = company.entity_type === 'individual';
  const HIDDEN_FOR_INDIVIDUAL = new Set<Tab>(['gst-portal', 'chart-of-accounts', 'book-closing']);

  const tabs: { key: Tab; label: string; icon: string; isLocked?: boolean }[] = ([
    { key: 'general', label: 'General', icon: 'Settings' },
    { key: 'gst-portal', label: 'GST & e-Way Bill', icon: 'Landmark' },
    { key: 'financial-year', label: 'Financial Year', icon: 'Calendar' },
    { key: 'chart-of-accounts', label: 'Chart of Accounts', icon: 'Table' },
    { key: 'book-closing', label: 'Book Closing', icon: 'FolderClosed' },
    { key: 'export', label: 'Export & Print', icon: 'Printer' },
    { key: 'ai-rules', label: 'AI Rules', icon: 'Sparkles' },
  ] as { key: Tab; label: string; icon: string; isLocked?: boolean }[])
    .filter((t) => !(isIndividual && HIDDEN_FOR_INDIVIDUAL.has(t.key)));

  return (
    <div className="space-y-6">

      <div className="flex flex-col md:flex-row gap-8 items-start mt-6">
        
        {/* Left Side: Navigation Links */}
        <nav className="w-full md:w-64 shrink-0 space-y-2.5 bg-white border border-slate-200/80 rounded-3xl p-5 shadow-sm shadow-slate-100/50">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1.5 mb-3">Settings Categories</p>
          {tabs.map(tab => {
            const Icon = getIcon(tab.icon);
            const active = activeTab === tab.key;
            return (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)} 
                className={`w-full flex items-center gap-3.5 px-3.5 py-3 rounded-2xl border transition-all duration-300 relative overflow-hidden group text-left
                  ${active 
                    ? 'border-[var(--navy)] bg-[var(--cream)]/40 text-[var(--navy-2)] font-bold shadow-sm ring-1 ring-[var(--sand)]/50' 
                    : 'border-transparent hover:border-slate-200 bg-white hover:bg-slate-50/50 text-slate-600 hover:text-slate-800'}`}>
                {active && <div className="absolute top-0 right-0 w-12 h-12 bg-[var(--cream)]0/10 rounded-bl-full -z-10" />}
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${active ? 'bg-[var(--navy)] text-white shadow-inner shadow-black/10' : 'bg-slate-100 text-slate-500 group-hover:bg-[var(--cream)] group-hover:text-[var(--navy)]'}`}>
                  <Icon className="h-4.5 w-4.5" strokeWidth={active ? 2 : 1.5} />
                </div>
                <span className="text-sm font-bold pr-6">{tab.label}</span>
                {tab.isLocked && (
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-350 group-hover:text-slate-400">
                    <Lock className="h-3.5 w-3.5" />
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Side: Active Settings Panel */}
        <div className="flex-1 w-full">
          
          {/* General Tab */}
          {activeTab === 'general' && (
            <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-sm shadow-slate-200/50 relative overflow-hidden animate-in fade-in slide-in-from-top-4 duration-500">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500 opacity-20" />
              
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 rounded-xl bg-[var(--cream)] text-[var(--navy)] flex items-center justify-center font-bold text-sm shadow-sm border border-[var(--sand)]">
                  <Settings className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">General Information</h2>
                  <p className="text-xs text-slate-500">Basic identification parameters and registry configurations.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <Field label="Company / Entity Name">
                  <input type="text" value={companyName} onChange={e => setCompanyName(e.target.value)} className={inp} />
                </Field>
                <Field label="Entity Type">
                  <input type="text" value={entityLabel} readOnly className="w-full h-11 px-3.5 text-sm border border-slate-200 rounded-xl bg-slate-50 text-slate-450 cursor-not-allowed" />
                </Field>
                <Field label="Address" span2>
                  <textarea value={address} onChange={e => setAddress(e.target.value)} rows={2} className="w-full py-3 px-3.5 text-sm bg-slate-50/50 border border-slate-200 rounded-xl text-slate-900 transition-all duration-200 focus:outline-none focus:ring-[3px] focus:ring-[var(--navy)]/15 focus:border-[var(--navy)] focus:bg-white placeholder:text-slate-400 hover:border-slate-300 shadow-sm shadow-slate-100/50 resize-y" />
                </Field>
                <Field label="PAN">
                  <input type="text" value={pan} onChange={e => setPan(e.target.value.toUpperCase())} placeholder="AAAAA0000A" maxLength={10} className={`${inp} font-mono uppercase`} />
                </Field>
                {!isIndividual && (
                  <Field label="GSTIN">
                    <input type="text" value={gstin} onChange={e => setGstin(e.target.value.toUpperCase())} placeholder="22AAAAA0000A1Z5" maxLength={15} className={`${inp} font-mono uppercase`} />
                  </Field>
                )}
              </div>

              <div className="mt-8 pt-6 border-t border-slate-150">
                <h4 className="text-sm font-bold text-slate-900 mb-4">Statutory & System Configuration</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { label: 'ITR Form', val: itrForm ? ITR_META[itrForm].label : entityConfig.itrForm, Icon: FileText },
                    { label: 'Audit Form', val: entityConfig.nav.auditForm, Icon: FileCheck },
                    { label: 'P&L Format', val: entityConfig.nav.profitLossFormat, Icon: BarChart3 },
                    { label: 'BS Format', val: entityConfig.nav.balanceSheetFormat, Icon: BookOpen }
                  ].filter(({ label }) => !isIndividual || label === 'ITR Form').map(({ label, val, Icon }) => {
                    return (
                      <div key={label} className="bg-slate-50/40 border border-slate-200/60 rounded-2xl p-4 flex flex-col items-start shadow-sm hover:border-[var(--sand)] hover:bg-[var(--cream)]/10 transition-colors">
                        <div className="w-8 h-8 rounded-lg bg-[var(--cream)] text-[var(--navy)] flex items-center justify-center mb-2.5">
                          <Icon className="h-4 w-4" />
                        </div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{label}</span>
                        <span className="text-sm font-black text-slate-800 mt-1">{val || '—'}</span>
                      </div>
                    );
                  })}
                </div>
                {itrChoices.length > 1 && (
                  <div className="mt-6 rounded-[14px] border border-[var(--sand)] bg-[var(--cream-2)]/50 p-5">
                    <label className="mb-1 block font-display text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-2)]">Income-tax return</label>
                    <p className="mb-3 text-[11.5px] text-[var(--ink-3)]">The Income Tax page opens straight on this form. Save changes to apply.</p>
                    <div role="radiogroup" aria-label="Income-tax return" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {itrChoices.map((k) => {
                        const on = itrForm === k;
                        return (
                          <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setItrForm(k)}
                            className={`flex items-start gap-3 rounded-[12px] border p-3.5 text-left transition-[background-color,border-color] duration-[160ms] ${
                              on ? 'border-[var(--navy)] bg-[var(--navy-soft)]/60' : 'border-[var(--sand)] bg-white hover:border-[var(--sand-2)]'
                            }`}>
                            <span className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${on ? 'bg-[var(--navy)] text-white' : 'border-[1.5px] border-[var(--sand-2)] bg-white'}`}>
                              {on && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                            </span>
                            <span className="min-w-0">
                              <span className="block font-display text-[13px] font-semibold uppercase tracking-[0.05em] text-[var(--ink)]">{ITR_META[k].label}</span>
                              <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--ink-2)]">{ITR_META[k].note}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {showDisclosureLevel && (
                  <div className="mt-6 bg-slate-50/30 border border-slate-200/60 rounded-2xl p-5">
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2">ICAI disclosure level (non-corporate)</label>
                    <select value={disclosureLevel} onChange={e => setDisclosureLevel(e.target.value as any)} className="w-full max-w-sm h-11 px-3.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-[3px] focus:ring-[var(--navy)]/15 focus:border-[var(--navy)] focus:bg-white shadow-sm shadow-slate-100/50">
                      <option value="">— Not set —</option>
                      <option value="I">Level I (Turnover &gt; ₹50cr / Borrowings &gt; ₹10cr)</option>
                      <option value="II">Level II</option>
                      <option value="III">Level III</option>
                      <option value="IV">Level IV</option>
                    </select>
                    <p className="text-[11px] text-slate-400 mt-2">Level I or II enables Related Party, Accounting Policies, and AS Checklist in navigation tabs.</p>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 pt-6 border-t border-slate-100 mt-6">
                <button
                  type="button"
                  onClick={handleSaveGeneral}
                  disabled={saveStatus === 'saving'}
                  className="inline-flex items-center gap-2 h-11 px-7 text-sm font-bold bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl shadow-[0_4px_14px_0_rgba(37,99,235,0.39)] hover:shadow-[0_6px_20px_rgba(37,99,235,0.23)] hover:scale-[1.01] transition-all disabled:opacity-60"
                >
                  {saveStatus === 'saving' ? (
                    <><div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving changes...</>
                  ) : (
                    <>Save Changes</>
                  )}
                </button>
                {saveStatus === 'saved' && <span className="text-sm font-semibold text-green-600 flex items-center gap-1.5 animate-in fade-in duration-300"><Check className="h-4 w-4" /> Changes saved successfully.</span>}
                {saveStatus === 'error' && <span className="text-sm font-semibold text-red-600 flex items-center gap-1.5 animate-in fade-in duration-300"><AlertCircle className="h-4 w-4" /> Failed to save general configurations.</span>}
              </div>
            </div>
          )}

          {/* GST & e-Way Bill Tab */}
          {activeTab === 'gst-portal' && (
            <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-sm shadow-slate-200/50 relative overflow-hidden animate-in fade-in slide-in-from-top-4 duration-500">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500 opacity-20" />

              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 rounded-xl bg-[var(--cream)] text-[var(--navy)] flex items-center justify-center font-bold text-sm shadow-sm border border-[var(--sand)]">
                  <FileCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">GST &amp; e-Way Bill Access</h2>
                  <p className="text-xs text-slate-500">Enter these once. The software uses them to connect to the GST and e-Way Bill portals automatically — no logging in each time.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <Field label="GSTIN">
                  <input type="text" value={gstin} onChange={e => setGstin(e.target.value.toUpperCase())} placeholder="22AAAAA0000A1Z5" maxLength={15} className={`${inp} font-mono uppercase`} />
                </Field>
                <Field label="GST Portal Username">
                  <input type="text" value={portalUsername} onChange={e => setPortalUsername(e.target.value)} placeholder="GST portal login username" className={inp} />
                </Field>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-150">
                <h4 className="text-sm font-bold text-slate-900 mb-1">e-Way Bill &amp; e-Invoice API Credentials</h4>
                <p className="text-xs text-slate-500 mb-4">One GSP registration powers both e-Way Bill and e-Invoicing. Create it on ewaybillgst.gov.in → Registration → <b>For GSP</b> → add <b>&quot;Quicko Infosoft Pvt. Ltd.&quot;</b> and set a username &amp; password.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <Field label="GSP API Username">
                    <input type="text" value={ewbUsername} onChange={e => setEwbUsername(e.target.value)} placeholder="API username" className={inp} />
                  </Field>
                  <Field label="GSP API Password">
                    <input type="password" value={ewbPassword} onChange={e => setEwbPassword(e.target.value)} placeholder="API password" className={inp} />
                  </Field>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-6 border-t border-slate-100 mt-6">
                <button type="button" onClick={handleSaveGst} disabled={gstSaveStatus === 'saving'}
                  className="inline-flex items-center gap-2 h-11 px-7 text-sm font-bold bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl shadow-[0_4px_14px_0_rgba(37,99,235,0.39)] hover:shadow-[0_6px_20px_rgba(37,99,235,0.23)] hover:scale-[1.01] transition-all disabled:opacity-60">
                  {gstSaveStatus === 'saving' ? (<><div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>) : (<>Save Credentials</>)}
                </button>
                {gstSaveStatus === 'saved' && <span className="text-sm font-semibold text-green-600 flex items-center gap-1.5 animate-in fade-in duration-300"><Check className="h-4 w-4" /> Saved.</span>}
                {gstSaveStatus === 'error' && <span className="text-sm font-semibold text-red-600 flex items-center gap-1.5 animate-in fade-in duration-300"><AlertCircle className="h-4 w-4" /> Could not save.</span>}
              </div>
            </div>
          )}

          {/* Financial Year Tab */}
          {activeTab === 'financial-year' && (
            <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-sm shadow-slate-200/50 relative overflow-hidden animate-in fade-in slide-in-from-top-4 duration-500">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500 opacity-20" />
              
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 rounded-xl bg-[var(--cream)] text-[var(--navy)] flex items-center justify-center font-bold text-sm shadow-sm border border-[var(--sand)]">
                  <Calendar className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Financial Year Settings</h2>
                  <p className="text-xs text-slate-500">Configure accounting dates, cycles, and standard year ranges.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <Field label="Financial Year Start Month">
                  <select value={fyStartMonth} onChange={e => setFyStartMonth(e.target.value)} className={inp}>
                    <option value="1">January</option>
                    <option value="4">April (Default India)</option>
                    <option value="7">July</option>
                    <option value="10">October</option>
                  </select>
                </Field>
                <Field label="Current FY Start">
                  <input type="text" value={company.financial_year_start || '—'} readOnly className="w-full h-11 px-3.5 text-sm font-mono border border-slate-200 rounded-xl bg-slate-50 text-slate-450 cursor-not-allowed" />
                </Field>
              </div>

              <div className="bg-[var(--cream)]/40 border border-[var(--sand)] rounded-2xl p-5 text-sm text-[var(--navy-2)] flex items-start gap-3 mt-6">
                <Info className="h-5 w-5 text-[var(--navy)] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">India Statutory Format Notice</p>
                  <p className="text-xs text-[var(--navy-2)]/95 mt-1 leading-relaxed">In India, the standard financial year runs from April 1 to March 31. Modifying the start month alters calendar calculations, ledger periods, and tax schedules across all worksheets.</p>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-6 border-t border-slate-100 mt-6">
                <button type="button" onClick={handleSaveGeneral} disabled={saveStatus === 'saving'}
                  className="inline-flex items-center gap-2 h-11 px-7 text-sm font-bold bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl shadow-[0_4px_14px_0_rgba(37,99,235,0.39)] hover:shadow-[0_6px_20px_rgba(37,99,235,0.23)] hover:scale-[1.01] transition-all disabled:opacity-60">
                  {saveStatus === 'saving' ? (<><div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>) : 'Save Changes'}
                </button>
                {saveStatus === 'saved' && <span className="text-sm font-semibold text-green-600 flex items-center gap-1.5 animate-in fade-in duration-300"><Check className="h-4 w-4" /> Changes saved.</span>}
                {saveStatus === 'error' && <span className="text-sm font-semibold text-red-600 flex items-center gap-1.5 animate-in fade-in duration-300"><AlertCircle className="h-4 w-4" /> Failed to save.</span>}
              </div>
            </div>
          )}

          {/* Chart of Accounts Tab */}
          {activeTab === 'chart-of-accounts' && companyId && (
            <COATab companyId={companyId} />
          )}

          {/* Book Closing Tab */}
          {activeTab === 'book-closing' && (
            <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-sm shadow-slate-200/50 relative overflow-hidden animate-in fade-in slide-in-from-top-4 duration-500">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500 opacity-20" />
              
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 rounded-xl bg-[var(--cream)] text-[var(--navy)] flex items-center justify-center font-bold text-sm shadow-sm border border-[var(--sand)]">
                  <Lock className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Book Closing & Year-End</h2>
                  <p className="text-xs text-slate-500">Close nominal ledger codes, compute net values, and post reserves.</p>
                </div>
              </div>

              {/* Automatic-closing explainer */}
              <div className="mb-6 bg-emerald-50/50 border border-emerald-200 rounded-2xl p-5 flex items-start gap-4 shadow-sm shadow-emerald-100/40">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-200/60">
                  <Check className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Year-end closing is automatic</h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Yukti 360 computes your financial statements live from journal entries. Revenue and expense
                    balances flow into the Trading / P&amp;L statement automatically, and the resulting net profit
                    is carried into Capital &amp; Reserves on the Balance Sheet — with no manual closing journal to
                    post. Just set the financial year boundary below and open a fresh year; opening balances carry
                    forward on their own.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mt-6">
                <Field label="Closing Date">
                  <input type="date" value={closingDate} onChange={e => setClosingDate(e.target.value)} className={inp} />
                </Field>
                <Field label="Narration Description">
                  <input type="text" value={closingNarration} onChange={e => setClosingNarration(e.target.value)} className={inp} />
                </Field>
              </div>

              <div className="mt-6 space-y-2 bg-slate-50/40 border border-slate-200/60 rounded-2xl p-5">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">What happens at year-end (automatically)</p>
                <ul className="text-xs text-slate-600 space-y-2.5 mt-2 list-none">
                  <li className="flex items-center gap-2 font-medium"><Check className="h-3.5 w-3.5 text-emerald-500" /> Revenue account balances flow into the Trading / P&amp;L statement</li>
                  <li className="flex items-center gap-2 font-medium"><Check className="h-3.5 w-3.5 text-emerald-500" /> Expense account balances flow into the Trading / P&amp;L statement</li>
                  <li className="flex items-center gap-2 font-medium"><Check className="h-3.5 w-3.5 text-emerald-500" /> Net profit/loss is carried into Capital / Reserves on the Balance Sheet</li>
                  <li className="flex items-center gap-2 font-medium"><Check className="h-3.5 w-3.5 text-emerald-500" /> Opening balances roll forward when you open the next financial year</li>
                </ul>
              </div>

              <div className="flex items-center gap-3 pt-6 border-t border-slate-100 mt-6">
                <button type="button" onClick={handleSaveGeneral} disabled={saveStatus === 'saving'}
                  className="inline-flex items-center gap-2 h-11 px-7 text-sm font-bold bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl shadow-[0_4px_14px_0_rgba(37,99,235,0.39)] hover:shadow-[0_6px_20px_rgba(37,99,235,0.23)] hover:scale-[1.01] transition-all disabled:opacity-60">
                  {saveStatus === 'saving' ? (<><div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>) : 'Save Changes'}
                </button>
                {saveStatus === 'saved' && <span className="text-sm font-semibold text-green-600 flex items-center gap-1.5 animate-in fade-in duration-300"><Check className="h-4 w-4" /> Changes saved.</span>}
                {saveStatus === 'error' && <span className="text-sm font-semibold text-red-600 flex items-center gap-1.5 animate-in fade-in duration-300"><AlertCircle className="h-4 w-4" /> Failed to save.</span>}
              </div>
            </div>
          )}

          {/* Export & Print Tab */}
          {activeTab === 'export' && (
            <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-sm shadow-slate-200/50 relative overflow-hidden animate-in fade-in slide-in-from-top-4 duration-500">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500 opacity-20" />
              
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 rounded-xl bg-[var(--cream)] text-[var(--navy)] flex items-center justify-center font-bold text-sm shadow-sm border border-[var(--sand)]">
                  <Printer className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Export & Print Preferences</h2>
                  <p className="text-xs text-slate-500">Set layout formats, page branding, and internal column visibility.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2">Default Export Format</label>
                  <div className="flex border border-slate-200 rounded-xl overflow-hidden w-fit shadow-sm bg-slate-50/50 p-1 gap-1">
                    {(['pdf', 'excel', 'csv'] as const).map(fmt => (
                      <button 
                        key={fmt} 
                        onClick={() => setExportFormat(fmt)} 
                        className={`px-5 py-2 text-xs font-bold rounded-lg uppercase transition-all duration-200
                          ${exportFormat === fmt ? 'bg-[var(--navy)] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'}`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2">Show JE Codes in Exports</label>
                  <div>
                    <button 
                      onClick={() => setShowJECodes(!showJECodes)} 
                      className={`inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold transition-all border duration-200
                        ${showJECodes 
                          ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100/50' 
                          : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100/50'}`}
                    >
                      {showJECodes ? 'Yes (Not Recommended)' : 'No (Recommended)'}
                    </button>
                    <p className="text-[10px] text-slate-400 mt-2 leading-snug">JE-XXXX IDs are system database keys and shouldn't appear in audits or standard print-outs.</p>
                  </div>
                </div>
              </div>

              <div className="mt-6">
                <Field label="Company Logo URL (for header documents)">
                  <input type="text" value={companyLogo} onChange={e => setCompanyLogo(e.target.value)} placeholder="https://domain.com/assets/logo.png" className={inp} />
                </Field>
              </div>

              <div className="flex items-center gap-3 pt-6 border-t border-slate-100 mt-6">
                <button type="button" onClick={handleSaveExportPrefs} className="inline-flex items-center gap-2 h-11 px-7 text-sm font-bold bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl shadow-[0_4px_14px_0_rgba(37,99,235,0.39)] hover:shadow-[0_6px_20px_rgba(37,99,235,0.23)] hover:scale-[1.01] transition-all">
                  Save Preferences
                </button>
                {exportSaveStatus === 'saved' && <span className="text-sm font-semibold text-green-600 flex items-center gap-1.5 animate-in fade-in duration-300"><Check className="h-4 w-4" /> Preferences saved.</span>}
              </div>
            </div>
          )}

          {/* AI Rules Tab */}
          {activeTab === 'ai-rules' && (
            <div className="bg-white border border-slate-200 rounded-3xl p-7 shadow-sm shadow-slate-200/50 relative overflow-hidden animate-in fade-in slide-in-from-top-4 duration-500">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500 opacity-20" />
              
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 rounded-xl bg-[var(--cream)] text-[var(--navy)] flex items-center justify-center font-bold text-sm shadow-sm border border-[var(--sand)]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">AI Rules for CARP Agent</h2>
                  <p className="text-xs text-slate-500">Inject custom operating directives that the CARP AI agent will respect when posting to this workspace.</p>
                </div>
              </div>

              <div className="bg-[var(--cream)]/40 border border-[var(--sand)] rounded-2xl p-5 text-sm text-[var(--navy-2)]">
                <p className="font-bold flex items-center gap-1.5 mb-2"><Sparkles className="h-4 w-4 text-[var(--navy)] animate-pulse" /> Custom Directive Examples</p>
                <ul className="text-xs text-[var(--navy-2)]/95 space-y-1 list-disc list-inside leading-relaxed">
                  <li>TDS on professional fees is Section 194J at 10%.</li>
                  <li>Use WDV depreciation method for all computer assets.</li>
                  <li>GST rate for IT service code 998311 is 18%.</li>
                  <li>Always use account "Reserves & Surplus" instead of "Retained Earnings".</li>
                  <li>Partner salary details: Partner A ₹20,000/mo, Partner B ₹15,000/mo.</li>
                </ul>
              </div>

              <div className="mt-6">
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Custom AI Directives</label>
                <textarea
                  value={aiRules}
                  onChange={e => setAiRules(e.target.value)}
                  rows={8}
                  placeholder="Enter custom directives here (one per line)..."
                  className="w-full px-4 py-3.5 text-sm border border-slate-200 rounded-2xl bg-white text-slate-700 font-mono resize-y shadow-inner leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--navy)]/40 focus:border-[var(--navy)]"
                />
                <p className="text-[10px] text-slate-400 mt-1.5 leading-snug">These directives are injected into the CARP AI's instructions for this workspace, so the assistant follows your firm's conventions when posting entries.</p>
              </div>

              <div className="flex items-center gap-3 pt-6 border-t border-slate-100 mt-6">
                <button
                  type="button"
                  onClick={handleSaveAiRules}
                  disabled={aiRulesSaveStatus === 'saving'}
                  className="inline-flex items-center gap-2 h-11 px-7 text-sm font-bold bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl shadow-[0_4px_14px_0_rgba(37,99,235,0.39)] hover:shadow-[0_6px_20px_rgba(37,99,235,0.23)] hover:scale-[1.01] transition-all disabled:opacity-60"
                >
                  {aiRulesSaveStatus === 'saving' ? 'Saving…' : 'Save Rules'}
                </button>
                {aiRules && (
                  <button
                    type="button"
                    onClick={() => setAiRules('')}
                    className="inline-flex items-center h-11 px-5 text-sm font-bold bg-white border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    Clear Rules
                  </button>
                )}
                {aiRulesSaveStatus === 'saved' && <span className="text-sm font-semibold text-green-600 flex items-center gap-1.5 animate-in fade-in duration-300"><Check className="h-4 w-4" /> Rules saved.</span>}
                {aiRulesSaveStatus === 'error' && <span className="text-sm font-semibold text-red-600">Could not save. Try again.</span>}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
