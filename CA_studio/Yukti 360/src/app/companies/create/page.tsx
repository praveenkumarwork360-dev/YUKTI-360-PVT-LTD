/* ─────────────────────────────────────────────────────────────────────────────
   Create company — an ordered, entity-aware flow.

   Every legal form walks its own short path, and a question only appears when
   it applies: an Individual is asked what an ITR needs (never CIN, TAN, GST or
   inventory); GST details open only after "GST applicable? → Yes"; entering a
   TAN is what switches TDS on. The data saved is the same Company shape as
   before — createCompany → createInitialBookPeriod → initEntityData — so every
   module downstream reads it unchanged. Presentational pieces live in ./ui.
   ──────────────────────────────────────────────────────────────────────────── */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { toast } from 'sonner';
import { createCompany as createCompanyLocal, createInitialBookPeriod } from '@/lib/offlineDb';
import { isGstin } from '@/lib/schemas/india';
import { panProblem } from '@/lib/pan';
import { isSandboxTestGstin, SANDBOX_TEST_GSTIN } from '@/lib/gst/sandbox/testGstins';
import { initEntityData } from '@/entities/initEntity';
import { ENTITY_TYPES, type EntityType } from '@/lib/constants/entityTypes';
import { INDIAN_STATES } from '@/lib/constants/indianStates';
import { lookupCompanyByCIN } from '@/lib/mca';
import { lookupPan, fetchGstinsByPan, pickBestGstin, gstStateCodeFromName } from '@/lib/company360';
import { sandboxClient } from '@/lib/gst/sandbox/client';
import { checkMcaQuota, recordMcaFetch, type QuotaCheck } from '@/lib/mcaQuota';
import { BrandLogo } from '@/components/layout/BrandLogo';
import { formsForEntity, ITR_META, type ItrKey } from '@/app/company/[id]/income-tax/lib/itrForms';
import {
  ArrowLeft, ArrowRight, Check, Plus, Trash2, Building2, Search, Loader2, Clock, Sparkles,
  CheckCircle2, UserRound, CalendarDays, Fingerprint, Phone, Mail, MapPin, Landmark, Percent,
  Receipt, Store, Users, ClipboardCheck, Wallet, TrendingUp, BookOpen, HeartHandshake,
  ShoppingBag, Factory, Wrench, Briefcase, Shapes, Layers, KeyRound, Hash, ScrollText,
  Pencil, Unlock, Scale, CreditCard, X, type LucideIcon,
} from 'lucide-react';
import {
  Field, TextInput, inp, inpErr, mono, toUpper, digitsOnly, QuestionRow, YesNo, Segmented,
  SwitchRow, ChoiceCard, Chip, Group,
} from './ui';

// Entity types temporarily DEACTIVATED in the picker. They are NOT deleted — their
// definitions & configs stay in the backend (ENTITY_TYPES / entityConfig), so they can
// be re-activated at any time by simply removing the key from this set.
const HIDDEN_ENTITY_TYPES = new Set<string>();
// Every entity type still shown in the picker is selectable (nothing is locked).
const LOCKED_ENTITY_TYPES = new Set<string>();

/* ── Entity kinds: which path through the questions a legal form takes ── */
type Kind = 'individual' | 'proprietor' | 'firm' | 'company' | 'huf' | 'trust' | 'other';
const COMPANY_TYPES = ['opc', 'pvt_ltd', 'public_ltd', 'section8'];
function kindOf(t: string): Kind {
  if (t === 'individual') return 'individual';
  if (t === 'sole_proprietorship') return 'proprietor';
  if (t === 'partnership' || t === 'llp') return 'firm';
  if (COMPANY_TYPES.includes(t)) return 'company';
  if (t === 'huf') return 'huf';
  if (t === 'trust' || t === 'society') return 'trust';
  return 'other';
}

const ENTITY_GROUPS: { title: string; keys: string[] }[] = [
  { title: 'People', keys: ['individual', 'sole_proprietorship', 'huf'] },
  { title: 'Firms', keys: ['partnership', 'llp', 'aop_boi'] },
  { title: 'Companies', keys: ['pvt_ltd', 'opc', 'public_ltd', 'section8'] },
  { title: 'Trusts & societies', keys: ['trust', 'society', 'cooperative'] },
];

/* The 4th letter of a PAN by legal form — shown beside each option, as the
   portal's own entity picker does. */
const PAN_LETTER: Record<EntityType, string> = {
  individual: 'P', sole_proprietorship: 'P', huf: 'H',
  partnership: 'F', llp: 'F', aop_boi: 'A',
  pvt_ltd: 'C', opc: 'C', public_ltd: 'C', section8: 'C',
  trust: 'T', society: 'A', cooperative: 'A',
};

type StepKey = 'entity' | 'identity' | 'business' | 'partners' | 'contact' | 'tax' | 'review';
function stepsFor(_kind: Kind | null): StepKey[] {
  return ['entity', 'identity', 'review'];
}
const STEP_LABEL: Record<StepKey, string> = {
  entity: 'Type', identity: 'Identity', business: 'Business', partners: 'Partners',
  contact: 'Contact', tax: 'Tax', review: 'Review',
};

/* PAN 4th letter by holder status. */
const PAN_4TH: Partial<Record<Kind, [string, string]>> = {
  individual: ['P', 'A personal'], proprietor: ['P', "The proprietor's"], company: ['C', 'A company'],
  firm: ['F', 'A firm / LLP'], trust: ['T', 'A trust'], huf: ['H', 'An HUF'],
};

/* ITR choice cards — one short line each, tuned to who is choosing. */
const ITR_ICON: Record<ItrKey, LucideIcon> = {
  itr1: Wallet, itr2: TrendingUp, itr3: BookOpen, itr4: Percent, itr5: Users, itr6: Building2, itr7: HeartHandshake,
};
function itrCaption(key: ItrKey, kind: Kind): string {
  if (kind === 'company') return key === 'itr7' ? 'Registered u/s 12A / 12AB' : 'Not registered u/s 12A / 12AB';
  if (kind === 'huf') return ({ itr2: 'No business or profession income', itr3: 'Business with regular books', itr4: 'Presumptive — 44AD / 44ADA' } as Record<string, string>)[key] ?? ITR_META[key].note;
  if (kind === 'proprietor') return key === 'itr3' ? 'Regular books — profit from the P&L' : 'Presumptive income — 44AD / 44ADA / 44AE';
  if (key === 'itr1') return 'Salary, one house, other sources · income up to ₹50 lakh';
  if (key === 'itr2') return 'Capital gains, more than one house or foreign assets · no business';
  return ITR_META[key].note;
}
const ITR_TAG: Partial<Record<ItrKey, string>> = { itr1: 'Sahaj', itr4: 'Sugam' };

const BUSINESS_NATURE: { value: string; icon: LucideIcon }[] = [
  { value: 'Trading', icon: ShoppingBag },
  { value: 'Manufacturing', icon: Factory },
  { value: 'Services', icon: Wrench },
  { value: 'Professional', icon: Briefcase },
  { value: 'Other', icon: Shapes },
];

type WizardData = {
  entity_type: string;
  name: string; pan: string;
  address: string; address2: string; city: string; state: string; pincode: string;
  phone: string; email: string;
  partners: { name: string; capitalAmount: number; profitSharingRatio: number; salary: number }[];
  capitalMethod: 'fixed' | 'fluctuating';
  cin: string; authorizedCapital: number; paidUpCapital: number; faceValuePerShare: number;
  kartaName: string; registrationNumber: string;
  tan: string; aadhaar: string; dob: string; tradeName: string; llpin: string; dateOfIncorporation: string;
  businessNature: string[];
  itrForm: ItrKey | '';
  /** "Is GST applicable?" — null until answered. */
  gstChoice: boolean | null;
  gstScheme: 'regular' | 'composition';
  gstin: string; portalUsername: string;
  /** "Do you deduct TDS?" — a TAN means yes. null until answered. */
  hasTan: boolean | null;
  tds_applicable: boolean; tcs_applicable: boolean;
  uin: string;
  gstPassword: string;
  eInvoice: boolean;
  eWaybill: boolean;
  gstIssueDate: string;
  district: string;
};

const defaultData: WizardData = {
  entity_type: '', name: '', pan: '',
  address: '', address2: '', city: '', state: '', pincode: '', phone: '', email: '',
  partners: [{ name: '', capitalAmount: 0, profitSharingRatio: 50, salary: 0 }, { name: '', capitalAmount: 0, profitSharingRatio: 50, salary: 0 }],
  capitalMethod: 'fluctuating', cin: '', authorizedCapital: 0, paidUpCapital: 0, faceValuePerShare: 10,
  kartaName: '', registrationNumber: '',
  tan: '', aadhaar: '', dob: '', tradeName: '', llpin: '', dateOfIncorporation: '',
  businessNature: [], itrForm: '',
  gstChoice: null, gstScheme: 'regular', gstin: '', portalUsername: '',
  hasTan: null, tds_applicable: false, tcs_applicable: false,
  uin: '', gstPassword: '', eInvoice: false, eWaybill: false, gstIssueDate: '', district: '',
};

const pad2 = (n: number) => String(n).padStart(2, '0');
const toDateStr = (dt: Date) => `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
const fmtDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('-') : iso || '—');
const inr = (n: number) => '₹' + n.toLocaleString('en-IN');

export default function CreateCompanyPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<WizardData>(defaultData);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [lockedClicked, setLockedClicked] = useState<string | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [mcaFetching, setMcaFetching] = useState(false);
  const [mcaFilled, setMcaFilled] = useState(false);
  const [panFetching, setPanFetching] = useState(false);
  const lastCin = useRef('');
  const lastPan = useRef('');

  // ─── MCA data-import: CIN / name search mode + usage guard ──────────────────
  const [mcaMode, setMcaMode] = useState<'cin' | 'name'>('cin');
  const [nameQuery, setNameQuery] = useState('');
  const [nameSearching, setNameSearching] = useState(false);
  const [nameResults, setNameResults] = useState<{ cin: string; company_name: string }[] | null>(null);
  const [quotaBlock, setQuotaBlock] = useState<Exclude<QuotaCheck, { ok: true }> | null>(null);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [showGstModal, setShowGstModal] = useState(false);
  const [showEinvoiceModal, setShowEinvoiceModal] = useState(false);

  // Tick the cooldown countdown; clear the block when it reaches zero.
  useEffect(() => {
    if (!quotaBlock || quotaBlock.reason !== 'cooldown') return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((quotaBlock.retryAt - Date.now()) / 1000));
      setCooldownLeft(left);
      if (left <= 0) setQuotaBlock(null);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [quotaBlock]);

  /** Gate + meter one MCA fetch (CIN and name searches share the same allowance). */
  const tryConsumeQuota = (): boolean => {
    const q = checkMcaQuota();
    if (!q.ok) { setQuotaBlock(q); return false; }
    recordMcaFetch();
    setQuotaBlock(null);
    return true;
  };

  const upd = (f: Partial<WizardData>) => {
    setData((p) => ({ ...p, ...f }));
    const keys = Object.keys(f);
    if (keys.length > 0) {
      setErrors((p) => {
        const copy = { ...p };
        keys.forEach((k) => delete copy[k]);
        return copy;
      });
    }
  };

  const kind: Kind | null = data.entity_type ? kindOf(data.entity_type) : null;
  const steps = useMemo(() => stepsFor(kind), [kind]);
  const currentKey = steps[stepIdx] ?? 'entity';
  const itrForms = useMemo(() => formsForEntity(data.entity_type as EntityType), [data.entity_type]);
  const personal = kind === 'individual' || kind === 'proprietor';

  // Dates must be strictly in the PAST (never today, never future). `maxPastDate`
  // (= yesterday) is the date input's max so today/future can't be picked.
  const todayStr = toDateStr(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const maxPastDate = toDateStr(yesterday);

  const formedLabel =
    data.entity_type === 'partnership' ? 'Deed date'
    : kind === 'proprietor' ? 'Business started on'
    : kind === 'company' || data.entity_type === 'llp' ? 'Incorporated on'
    : kind === 'trust' ? 'Registered on'
    : 'Formed on';

  const focusFirstError = (errs: Record<string, string>) => {
    setTimeout(() => {
      const firstErrorKey = Object.keys(errs)[0];
      const element = document.getElementsByName(firstErrorKey)[0] || document.getElementById(firstErrorKey);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        (element as HTMLElement).focus();
      }
    }, 100);
  };

  // ─── Per-step validation (TESTING: disabled — accepts any input) ─────────
  const collectErrors = (key: StepKey, d: WizardData): Record<string, string> => {
    const e: Record<string, string> = {};
    if (key !== 'entity') return e; // TESTING: skip validation on all steps except entity picker
    const k = d.entity_type ? kindOf(d.entity_type) : null;
    const isPersonal = k === 'individual' || k === 'proprietor';

    if (key === 'entity' && !d.entity_type) e.entity_type = 'Pick one to continue';

    if (key === 'identity') {
      if (!d.name.trim()) e.name = 'Required';
      if (!d.pan) e.pan = 'PAN is required';
      else {
        // Format, the holder-type letter, and for an entity the name-initial rule.
        const problem = panProblem(d.pan, { holder: k ? PAN_4TH[k]?.[0] : undefined, entityName: isPersonal ? undefined : d.name });
        if (problem) e.pan = problem;
      }
      if (isPersonal) {
        if (!d.dob) e.dob = 'Required';
        else if (d.dob >= todayStr) e.dob = 'Must be in the past';
        if (d.aadhaar && !/^\d{12}$/.test(d.aadhaar)) e.aadhaar = '12 digits';
      } else if (!d.dateOfIncorporation) e.dateOfIncorporation = 'Required';
      else if (d.dateOfIncorporation >= todayStr) e.dateOfIncorporation = 'Must be in the past';
      if (k === 'company' && d.cin && d.cin.length !== 21) e.cin = 'A CIN is 21 characters';
    }

    if (key === 'business') {
      if (!d.tradeName.trim()) e.tradeName = 'Required';
      if (!d.dateOfIncorporation) e.dateOfIncorporation = 'Required';
      else if (d.dateOfIncorporation >= todayStr) e.dateOfIncorporation = 'Must be in the past';
    }

    if (key === 'contact') {
      if (isPersonal && !d.phone) e.phone = 'Required for the return';
      else if (d.phone && !/^[6-9]\d{9}$/.test(d.phone)) e.phone = '10-digit mobile number';
      if (isPersonal && !d.email) e.email = 'Required for the return';
      else if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) e.email = 'Check the email address';
      if (isPersonal) {
        if (!d.address.trim()) e.address = 'Required';
        if (!d.city.trim()) e.city = 'Required';
        if (!d.state) e.state = 'Required';
        if (!d.pincode) e.pincode = 'Required';
      }
      if (d.pincode && !/^[1-9]\d{5}$/.test(d.pincode)) e.pincode = '6-digit PIN';
    }

    if (key === 'tax') {
      const forms = formsForEntity(d.entity_type as EntityType);
      if (forms.length > 1 && !d.itrForm) e.itrForm = 'Choose the return';
      if (k !== 'individual') {
        if (d.gstChoice === null) e.gstChoice = 'Answer Yes or No';
        else if (d.gstChoice) {
          // Known Sandbox mock GSTINs (test-first setup) skip real format/checksum +
          // PAN-match; every real GSTIN still gets the full validation.
          const isTest = isSandboxTestGstin(d.gstin);
          if (!d.gstin) e.gstin = 'GSTIN required';
          else if (!isTest && !isGstin(d.gstin)) e.gstin = 'Invalid GSTIN (format or checksum)';
          else if (!isTest && d.pan && d.gstin.substring(2, 12) !== d.pan) e.gstin = 'GSTIN does not match the PAN';
        }
        if (d.hasTan === null) e.hasTan = 'Answer Yes or No';
        else if (d.hasTan) {
          if (!d.tan) e.tan = 'TAN required';
          else if (!/^[A-Z]{4}[0-9]{5}[A-Z]$/.test(d.tan)) e.tan = 'Format is ABCD12345E';
        }
      }
    }
    return e;
  };

  const validateStep = (key: StepKey, d: WizardData = data): boolean => {
    const errs = collectErrors(key, d);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      focusFirstError(errs);
      return false;
    }
    return true;
  };

  const scrollTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const goNext = () => {
    if (!validateStep(currentKey)) return;
    setStepIdx((s) => Math.min(s + 1, steps.length - 1));
    scrollTop();
  };
  const goBack = () => { setErrors({}); setStepIdx((s) => Math.max(s - 1, 0)); scrollTop(); };
  const goToStep = (i: number) => { if (i < stepIdx) { setErrors({}); setStepIdx(i); scrollTop(); } };

  // Picking the entity marks the choice and auto-advances to identity.
  const pickEntity = (key: string) => {
    if (LOCKED_ENTITY_TYPES.has(key)) { setLockedClicked(lockedClicked === key ? null : key); return; }
    setLockedClicked(null);
    const forms = formsForEntity(key as EntityType);
    upd({
      entity_type: key,
      itrForm: forms.length > 1 && data.entity_type === key ? data.itrForm : '',
    });
    setErrors({});
    setTimeout(() => { setStepIdx((s) => Math.min(s + 1, steps.length - 1)); scrollTop(); }, 300);
  };

  // ─── Silent MCA auto-fill from CIN (no button / no result card) ─────────────
  const autoFillFromCIN = async (cinRaw: string) => {
    const cin = cinRaw.trim().toUpperCase();
    if (cin.length !== 21 || cin === lastCin.current) return;
    // Metered import — if blocked, leave lastCin empty so the same CIN can retry later.
    if (!tryConsumeQuota()) return;
    lastCin.current = cin;
    setMcaFetching(true);
    try {
      const info = await lookupCompanyByCIN(cin);
      if (!info) return;
      const patch: Partial<WizardData> = {};
      if (info.name) patch.name = info.name;
      if (info.email) patch.email = info.email;
      if (info.dateOfIncorporation) patch.dateOfIncorporation = info.dateOfIncorporation;
      if (info.address) { patch.address = info.address; patch.address2 = ''; }
      if (info.city) patch.city = info.city;
      if (info.pincode) patch.pincode = info.pincode;
      if (info.state) {
        const matched = INDIAN_STATES.find((s) => s.name.toLowerCase() === info.state!.toLowerCase());
        if (matched) patch.state = matched.name;
      }
      // Live MCA master data also issues the share-capital figures — take them.
      if (typeof info.authorizedCapital === 'number' && info.authorizedCapital > 0) patch.authorizedCapital = info.authorizedCapital;
      if (typeof info.paidUpCapital === 'number' && info.paidUpCapital > 0) patch.paidUpCapital = info.paidUpCapital;
      if (Object.keys(patch).length) { upd(patch); setMcaFilled(true); }
    } catch {
      /* silent — the user can still type details manually */
    } finally {
      setMcaFetching(false);
    }
  };

  // ─── MCA search by company name → pick a result → same CIN auto-fill ────────
  const searchMcaByName = async () => {
    const q = nameQuery.trim();
    if (q.length < 3) { toast.error('Type at least 3 characters of the company name.'); return; }
    if (!tryConsumeQuota()) return;
    setNameSearching(true);
    setNameResults(null);
    try {
      const r = await sandboxClient.mcaSearch({ companyName: q, env: 'live' });
      const d: any = r.data;
      const recs = d?.data?.records ?? (Array.isArray(d?.data) ? d.data : null);
      if (r.ok && Array.isArray(recs)) {
        // Companies only (21-char CINs) — LLPIN results don't fit this wizard step.
        setNameResults(recs.filter((x: any) => typeof x?.cin === 'string' && x.cin.length === 21));
      } else {
        toast.error(d?.message || d?.error || r.error || 'Search failed — try again.');
      }
    } catch {
      toast.error('Search failed — try again.');
    } finally {
      setNameSearching(false);
    }
  };

  const pickNameResult = (rec: { cin: string; company_name: string }) => {
    setNameResults(null);
    setMcaMode('cin');
    upd({ cin: rec.cin, name: rec.company_name });
    autoFillFromCIN(rec.cin);
  };

  // ─── Silent PAN cascade: ITD registry (email/phone/address) + GST by PAN ────
  const autoFillFromPAN = async (panRaw: string) => {
    const p = panRaw.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(p) || p === lastPan.current) return;
    lastPan.current = p;
    setPanFetching(true);
    try {
      const stateCode = gstStateCodeFromName(data.state);
      const [found, gstins] = await Promise.all([
        lookupPan(p).catch(() => ({ kind: 'unknown' as const })),
        stateCode && kind !== 'individual' ? fetchGstinsByPan(p, stateCode).catch(() => []) : Promise.resolve([]),
      ]);
      if (found.kind === 'invalid') {
        // The Income-tax registry does not know this PAN: say so and stop here.
        setErrors((prev) => ({ ...prev, pan: 'Please enter a valid PAN number — it is not in the Income-tax PAN registry' }));
        toast.error('Please enter a valid PAN number');
        return;
      }
      const reg = found.kind === 'found' ? found.info : null;
      const patch: Partial<WizardData> = {};
      if (reg?.email) patch.email = reg.email;
      if (reg?.mobile && /\d{6,}/.test(reg.mobile)) patch.phone = reg.mobile;
      if (reg?.address && !data.address) patch.address = reg.address;
      if (reg?.city && !data.city) patch.city = reg.city;
      if (reg?.pincode && !data.pincode) patch.pincode = reg.pincode;
      const best = pickBestGstin(gstins);
      if (kind !== 'individual' && best?.status === 'Active' && !data.gstin) {
        patch.gstin = best.gstin;
        patch.gstChoice = true;
        patch.gstScheme = /composition/i.test(best.type || '') ? 'composition' : 'regular';
      }
      if (Object.keys(patch).length) {
        upd(patch);
        toast.success('Filled from the PAN registry & GST records.');
      }
    } catch {
      /* silent — manual entry still works */
    } finally {
      setPanFetching(false);
    }
  };

  const handleSave = async () => {
    // Validate every step before creating; land on the first that needs attention.
    for (let i = 0; i < steps.length; i++) {
      if (!validateStep(steps[i])) { setStepIdx(i); return; }
    }
    setSaving(true);
    try {
      const k = kindOf(data.entity_type);
      const isFirm = k === 'firm';
      const fullAddress = [data.address.trim(), data.address2.trim()].filter(Boolean).join(', ');
      const gstOn = data.gstChoice === true;
      const tanOn = !personal && data.hasTan === true;

      const entityDetails: Record<string, unknown> = {
        pan: data.pan, address: fullAddress, city: data.city,
        state: data.state, pincode: data.pincode, phone: data.phone, email: data.email,
        tan: tanOn ? data.tan : undefined,
        tradeName: k === 'proprietor' ? data.tradeName || undefined : undefined,
        dateOfIncorporation: k === 'individual' ? undefined : data.dateOfIncorporation || undefined,
      };
      if (k === 'individual' || k === 'proprietor') {
        entityDetails.aadhaar = data.aadhaar;
        entityDetails.dob = data.dob;
      }
      // The chosen return — only when there was a real choice (single-form entities stay unset).
      if (itrForms.length > 1 && data.itrForm) entityDetails.itrForm = data.itrForm;
      if (isFirm) { entityDetails.partners = data.partners.filter((p) => p.name); entityDetails.capitalMethod = data.capitalMethod; entityDetails.llpin = data.llpin; }
      if (data.uin) entityDetails.uin = data.uin;
      if (data.district) entityDetails.district = data.district;
      if (data.gstChoice) {
        entityDetails.eInvoice = data.eInvoice;
        entityDetails.eWaybill = data.eWaybill;
        if (data.gstIssueDate) entityDetails.gstIssueDate = data.gstIssueDate;
      }
      if (k === 'company') {
        entityDetails.cin = data.cin;
        entityDetails.shareCapital = { authorizedCapital: data.authorizedCapital, paidUpCapital: data.paidUpCapital, faceValuePerShare: data.faceValuePerShare, totalShares: data.paidUpCapital / (data.faceValuePerShare || 10), issuedCapital: data.paidUpCapital, subscribedCapital: data.paidUpCapital };
      }
      if (k === 'huf') entityDetails.kartaName = data.kartaName;
      if (k === 'trust') entityDetails.registrationNumber = data.registrationNumber;

      const gstDetails: Record<string, unknown> = {};
      if (gstOn) {
        gstDetails.gstin = data.gstin;
        gstDetails.gstScheme = data.gstScheme;
        // The GST module reads the portal login from here (Settings → GST & e-Way Bill).
        if (data.portalUsername.trim()) gstDetails.portalUsername = data.portalUsername.trim();
      }

      const company = createCompanyLocal({
        name: data.name.trim(), entity_type: data.entity_type as EntityType,
        entity_details: entityDetails as any,
        business_nature: k === 'proprietor' ? data.businessNature : [],
        // Inventory is no longer asked at creation — it can be switched on later.
        inventory_enabled: false,
        inventory_config: { valuationMethod: 'weighted_average', pettyCashThreshold: 5000 },
        gst_status: gstOn ? data.gstScheme : 'unregistered', gst_details: gstDetails as any,
        // A TAN means the entity deducts TDS; individuals answer directly.
        tds_applicable: k === 'individual' ? data.tds_applicable : tanOn,
        tcs_applicable: data.tcs_applicable,
        accounting_method: k === 'individual' ? 'cash' : 'mercantile',
        financial_year_start: 'april',
      });
      createInitialBookPeriod(company.id);
      initEntityData(company);
      toast.success(`${company.name} is ready.`);
      navigate(`/company/${company.id}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to create company');
      setSaving(false);
    }
  };

  /* ─────────────────────────────── render ─────────────────────────────── */
  const err = (k: string) => (errors[k] ? inpErr : '');
  const nameLabel =
    kind === 'individual' ? 'Full name (as on PAN)'
    : kind === 'proprietor' ? "Proprietor's full name"
    : kind === 'firm' ? (data.entity_type === 'llp' ? 'LLP name' : 'Firm name')
    : kind === 'company' ? 'Company name'
    : kind === 'huf' ? 'HUF name'
    : 'Name';

  const head: Record<StepKey, { icon: LucideIcon; title: string; sub: string }> = {
    entity: { icon: Layers, title: 'Select entity type', sub: 'Choose the legal structure of the business. It sets the return you file and the registers you get.' },
    identity: kind === 'company'
      ? { icon: Building2, title: 'The company', sub: 'Enter the CIN and the rest fills in from MCA.' }
      : kind === 'proprietor'
        ? { icon: UserRound, title: 'The proprietor', sub: "The return is filed in the owner's name." }
        : kind === 'individual'
          ? { icon: UserRound, title: '', sub: '' }
          : { icon: ScrollText, title: 'Registration', sub: '' },
    business: { icon: Store, title: 'The business', sub: 'What it does and when it started.' },
    partners: { icon: Users, title: 'Partners', sub: 'Capital and profit share of each partner.' },
    contact: { icon: MapPin, title: personal ? 'Contact & address' : kind === 'company' ? 'Registered office' : 'Contact & address', sub: personal ? 'Where the department reaches you — used on the return.' : 'Office address and a point of contact.' },
    tax: { icon: Landmark, title: 'Tax', sub: kind === 'individual' ? 'Your return, and whether TDS or TCS applies.' : 'Income tax, GST and withholding — only what applies.' },
    review: { icon: ClipboardCheck, title: 'Review', sub: "One look before it's created." },
  };
  const H = head[currentKey];

  /* A word from Aleza on each step, in her own voice. */
  const NOTE: Record<StepKey, string> = {
    entity: 'New company, there. Start with the legal structure — it decides your ITR form and which registers I open.',
    identity: personal
      ? 'Now, who files this return? The name exactly as on the PAN card — I check the PAN against it.'
      : 'Identity and registration next. What is the name going on the letterhead? Add the CIN and I will read the state, the year and the class straight off it.',
    business: 'What does the business do, and since when? The trade name is what goes on the invoices.',
    partners: 'Each partner, with capital and profit share — I keep the capital accounts from here on.',
    contact: 'Where do letters and notices go? The address prints on every report and challan.',
    tax: 'Only what applies: the return you file, GST if registered, TDS or TCS if you withhold.',
    review: 'One look over everything — then I open the books.',
  };

  const partnerPsr = data.partners.reduce((s, p) => s + (Number(p.profitSharingRatio) || 0), 0);

  return (
    <div className="min-h-screen app-surface">
      <main className="mx-auto w-full max-w-[780px] px-5 pb-20 pt-6 sm:pt-8">

        {/* ── The step ── */}
        <form
          key={currentKey}
          noValidate
          onSubmit={(e) => { e.preventDefault(); if (currentKey === 'review') handleSave(); else goNext(); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && currentKey !== 'review' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); goNext(); } }}
          className="panel screen-enter"
        >
          {/* Header band: the brand mark, the portal eyebrow and the step's title;
              the step counter and a close back to Companies on the right. */}
          <div className="flex items-start justify-between gap-4 border-b border-[var(--sand)] bg-[linear-gradient(180deg,#F7FBFE_0%,#E9F1F9_100%)] px-5 pb-4 pt-5 sm:px-6">
            <div className="flex min-w-0 items-center gap-3.5">
              <BrandLogo variant="wordmark" height={36} className="shrink-0" />
              <div className="min-w-0">
                <p className="eyebrow">Company creation portal</p>
                <h1 className="mt-1 !text-[22px] !tracking-[0.04em]">{H.title}</h1>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden" aria-live="polite">
                Step {String(stepIdx + 1).padStart(2, '0')} of {String(steps.length).padStart(2, '0')}
              </span>
              <Link to="/companies" aria-label="Close" title="Back to Companies" className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-[var(--ink-3)] transition-colors duration-[160ms] hover:bg-white hover:text-[var(--ink)]">
                <X className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="space-y-5 px-5 pb-6 pt-5 sm:px-6">
            {/* The step in one line, then a word from Aleza */}
            <p className="text-[13px] text-[var(--ink-2)]">{H.sub}</p>

            {/* ═════════ ENTITY ═════════ */}
            {currentKey === 'entity' && (
              <>
                {/* One row per legal form, as a radio list — pick one, then Proceed. */}
                <div role="radiogroup" aria-label="Legal form" className="max-h-[48vh] space-y-2.5 overflow-y-auto pr-1">
                  {ENTITY_GROUPS.flatMap((g) => g.keys).filter((k) => k in ENTITY_TYPES && !HIDDEN_ENTITY_TYPES.has(k)).map((key) => {
                    const config = ENTITY_TYPES[key as EntityType];
                    const active = data.entity_type === key;
                    return (
                      <button key={key} type="button" role="radio" aria-checked={active} onClick={() => pickEntity(key)}
                        className={`flex w-full items-center gap-3.5 rounded-[10px] border px-4 py-3 text-left transition-[background-color,border-color,box-shadow] duration-[160ms] ${
                          active
                            ? 'border-[var(--navy)] bg-[var(--navy-soft)]/70 shadow-[0_0_0_3px_rgba(23,69,127,0.12)]'
                            : 'border-[var(--sand)] bg-[var(--cream-2)]/60 hover:border-[var(--navy)] hover:bg-[var(--navy-soft)]/40'
                        }`}>
                        <span aria-hidden className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] bg-white ${active ? 'border-[var(--navy)]' : 'border-[var(--sand-2)]'}`}>
                          {active && <span className="h-2.5 w-2.5 rounded-full bg-[var(--navy)]" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-bold leading-tight text-[var(--ink)]">{config.label}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {errors.entity_type && <p className="text-[12px] font-semibold text-[var(--bad)]">{errors.entity_type}</p>}
                {lockedClicked && (
                  <div className="status-warn !normal-case !tracking-normal !text-[12px] !font-sans !py-2 !px-4">
                    <Unlock className="h-3.5 w-3.5" />
                    <strong>{ENTITY_TYPES[lockedClicked as EntityType]?.label}</strong> — will unlock with the trial version.
                  </div>
                )}
              </>
            )}

            {/* ═════════ IDENTITY (all types - single page) ═════════ */}
            {currentKey === 'identity' && (
              <>
                <Group title={kind === 'company' ? 'Company details' : kind === 'firm' ? 'Firm details' : kind === 'proprietor' ? 'Proprietor details' : kind === 'huf' ? 'HUF details' : kind === 'trust' ? 'Trust details' : 'Details'}>
                  <div className="rounded-xl border border-[var(--sand)] overflow-hidden bg-white">
                    <Field label={nameLabel} error={errors.name} span2 icon={kind === 'company' || kind === 'firm' ? Building2 : UserRound}>
                      <input name="name" autoFocus className={`${inp} ${err('name')}`} value={data.name}
                        onChange={(e) => upd({ name: e.target.value })}
                        placeholder={kind === 'company' ? 'e.g. Sharma Industries Pvt Ltd' : kind === 'firm' ? 'e.g. Sharma & Associates' : personal ? 'e.g. Priya Sharma' : 'Name'} />
                    </Field>
                    <Field label="PAN" error={errors.pan} icon={CreditCard}>
                      <div className="relative">
                        <TextInput name="pan" className={`${inp} ${mono} pr-10 ${err('pan')}`} value={data.pan}
                          onValueChange={(v) => { upd({ pan: v }); if (v.length === 10) autoFillFromPAN(v); else lastPan.current = ''; }}
                          transform={toUpper} placeholder="ABCDE1234F" maxLength={10} />
                        {panFetching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[var(--navy)]" />}
                      </div>
                    </Field>
                    <Field label="TAN" error={errors.tan} icon={Hash}>
                      <TextInput name="tan" className={`${inp} ${mono} ${err('tan')}`} value={data.tan}
                        onValueChange={(v) => upd({ tan: v, hasTan: v.length > 0 ? true : null })} transform={toUpper} placeholder="ABCD12345E" maxLength={10} />
                    </Field>
                    <Field label="Date of incorporation" error={errors.dateOfIncorporation} icon={CalendarDays}>
                      <input name="dateOfIncorporation" type="date" max={maxPastDate} className={`${inp} ${err('dateOfIncorporation')}`}
                        value={data.dateOfIncorporation} onChange={(e) => upd({ dateOfIncorporation: e.target.value })} />
                    </Field>
                    <Field label="UIN number" icon={Hash}>
                      <TextInput name="uin" className={`${inp} ${mono}`} value={data.uin}
                        onValueChange={(v) => upd({ uin: v })} transform={toUpper} placeholder="UIN" maxLength={21} />
                    </Field>
                  </div>
                </Group>

                <Group title="GSTIN">
                  <div className="flex items-center justify-between rounded-xl border border-[var(--sand)] bg-white px-4 py-3">
                    <span className="text-[13px] font-semibold text-[var(--ink)]">Is GST applicable?</span>
                    <button type="button" role="switch" aria-checked={data.gstChoice === true}
                      onClick={() => {
                        const next = data.gstChoice === true ? false : true;
                        upd({ gstChoice: next });
                        if (next) setShowGstModal(true);
                      }}
                      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-[160ms] ${data.gstChoice ? 'bg-[var(--navy)]' : 'bg-[var(--sand-2)]'}`}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-[0_1px_2px_rgba(24,44,70,0.25)] transition-transform duration-[160ms] ${data.gstChoice ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
                    </button>
                  </div>
                  {data.gstChoice && data.gstin && (
                    <div className="flex items-center gap-2 text-[12px] text-[var(--ok)]">
                      <CheckCircle2 className="h-3 w-3" /> GSTIN: <span className="font-mono">{data.gstin}</span>
                      <button type="button" onClick={() => setShowGstModal(true)} className="ml-auto text-[11px] font-semibold text-[var(--navy)] hover:underline">Edit</button>
                    </div>
                  )}
                </Group>

                <Group title="Address">
                  <div className="rounded-xl border border-[var(--sand)] overflow-hidden bg-white">
                    <Field label="House / building no." icon={MapPin}>
                      <input name="address" className={inp} value={data.address}
                        onChange={(e) => upd({ address: e.target.value })} placeholder="e.g. 12, Lotus Apartments" />
                    </Field>
                    <Field label="Mobile" icon={Phone}>
                      <TextInput name="phone" inputMode="numeric" className={`${inp} font-mono`} value={data.phone}
                        onValueChange={(v) => upd({ phone: v })} transform={digitsOnly} placeholder="98765 43210" maxLength={10} />
                    </Field>
                    <Field label="State" icon={MapPin}>
                      <select name="state" className={inp} value={data.state} onChange={(e) => upd({ state: e.target.value, district: '' })}>
                        <option value="">Select state</option>
                        {INDIAN_STATES.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
                      </select>
                    </Field>
                    <Field label="District" icon={MapPin}>
                      <input name="district" className={inp} value={data.district}
                        onChange={(e) => upd({ district: e.target.value })} placeholder="District" />
                    </Field>
                    <Field label="City" icon={MapPin}>
                      <input name="city" className={inp} value={data.city} onChange={(e) => upd({ city: e.target.value })} placeholder="City" />
                    </Field>
                    <Field label="Pincode" icon={MapPin}>
                      <TextInput name="pincode" inputMode="numeric" className={`${inp} font-mono`} value={data.pincode}
                        onValueChange={(v) => upd({ pincode: v })} transform={digitsOnly} placeholder="560001" maxLength={6} />
                    </Field>
                  </div>
                </Group>

                {/* GST details popup */}
                {showGstModal && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowGstModal(false)}>
                    <div className="w-full max-w-md rounded-2xl border border-[var(--sand)] bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="font-display text-[15px] font-bold text-[var(--ink)]">GST Details</h3>
                        <button type="button" onClick={() => setShowGstModal(false)} className="rounded-full p-1 text-[var(--ink-3)] hover:bg-[var(--cream)]"><X className="h-4 w-4" /></button>
                      </div>
                      <div className="rounded-xl border border-[var(--sand)] overflow-hidden bg-white">
                        <Field label="GSTIN number" icon={Hash}>
                          <TextInput name="gstin" autoFocus className={`${inp} ${mono}`} value={data.gstin}
                            onValueChange={(v) => upd({ gstin: v })} transform={toUpper} placeholder="29ABCDE1234F1Z5" maxLength={15} />
                        </Field>
                        <Field label="GSTIN username" icon={KeyRound}>
                          <input name="portalUsername" className={inp} value={data.portalUsername}
                            onChange={(e) => upd({ portalUsername: e.target.value })} placeholder="Portal login" autoComplete="off" />
                        </Field>
                        <Field label="Password" optional icon={KeyRound}>
                          <input name="gstPassword" type="password" className={inp} value={data.gstPassword}
                            onChange={(e) => upd({ gstPassword: e.target.value })} placeholder="Portal password" autoComplete="off" />
                        </Field>
                      </div>
                      <button type="button"
                        onClick={() => { setShowGstModal(false); setShowEinvoiceModal(true); }}
                        className="btn-pill-primary mt-4 w-full">
                        Continue <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* E-invoice & E-waybill popup */}
                {showEinvoiceModal && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowEinvoiceModal(false)}>
                    <div className="w-full max-w-md rounded-2xl border border-[var(--sand)] bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="font-display text-[15px] font-bold text-[var(--ink)]">E-Invoice & E-Waybill</h3>
                        <button type="button" onClick={() => setShowEinvoiceModal(false)} className="rounded-full p-1 text-[var(--ink-3)] hover:bg-[var(--cream)]"><X className="h-4 w-4" /></button>
                      </div>
                      <div className="space-y-3">
                        <div className="flex items-center justify-between rounded-xl border border-[var(--sand)] bg-white px-4 py-3">
                          <span className="text-[13px] font-semibold text-[var(--ink)]">E-Invoice</span>
                          <button type="button" role="switch" aria-checked={data.eInvoice}
                            onClick={() => upd({ eInvoice: !data.eInvoice })}
                            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-[160ms] ${data.eInvoice ? 'bg-[var(--navy)]' : 'bg-[var(--sand-2)]'}`}>
                            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-[0_1px_2px_rgba(24,44,70,0.25)] transition-transform duration-[160ms] ${data.eInvoice ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
                          </button>
                        </div>
                        <div className="flex items-center justify-between rounded-xl border border-[var(--sand)] bg-white px-4 py-3">
                          <span className="text-[13px] font-semibold text-[var(--ink)]">GST E-Waybill</span>
                          <button type="button" role="switch" aria-checked={data.eWaybill}
                            onClick={() => upd({ eWaybill: !data.eWaybill })}
                            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-[160ms] ${data.eWaybill ? 'bg-[var(--navy)]' : 'bg-[var(--sand-2)]'}`}>
                            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-[0_1px_2px_rgba(24,44,70,0.25)] transition-transform duration-[160ms] ${data.eWaybill ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
                          </button>
                        </div>
                        <div className="rounded-xl border border-[var(--sand)] overflow-hidden bg-white">
                          <Field label="GST issue date" icon={CalendarDays}>
                            <input name="gstIssueDate" type="date" className={inp}
                              value={data.gstIssueDate} onChange={(e) => upd({ gstIssueDate: e.target.value })} />
                          </Field>
                        </div>
                      </div>
                      <button type="button"
                        onClick={() => setShowEinvoiceModal(false)}
                        className="btn-pill-primary mt-4 w-full">
                        Done <Check className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* ═════════ REVIEW ═════════ */}
            {currentKey === 'review' && (() => {
              const k = kind ?? 'individual';
              const cfg = ENTITY_TYPES[data.entity_type as EntityType];
              const addr = [data.address, data.district, data.city, data.state && `${data.state} ${data.pincode}`.trim()].filter(Boolean).join(', ');
              const sections: { step: StepKey; title: string; rows: [string, string, boolean?][] }[] = k === 'company' ? [
                {
                  step: 'identity', title: 'Company', rows: [
                    ['Type', cfg?.label ?? '—'],
                    ['Company name', data.name || '—'],
                    ['PAN', data.pan || '—', true],
                    ['TAN', data.tan || '—', true],
                    ['Incorporation', fmtDate(data.dateOfIncorporation), true],
                    ...(data.uin ? [['UIN', data.uin, true] as [string, string, boolean]] : []),
                    ['GST', data.gstChoice ? `${data.gstin}` : 'Not applicable', !!data.gstChoice],
                    ...(data.gstChoice && data.eInvoice ? [['E-Invoice', 'Yes'] as [string, string]] : []),
                    ...(data.gstChoice && data.eWaybill ? [['E-Waybill', 'Yes'] as [string, string]] : []),
                    ...(data.gstChoice && data.gstIssueDate ? [['GST issue date', fmtDate(data.gstIssueDate)] as [string, string]] : []),
                    ['Mobile', data.phone || '—', true],
                    ['Address', addr || '—'],
                  ],
                },
              ] : [
                {
                  step: 'identity', title: 'Details', rows: [
                    ['Type', cfg?.label ?? '—'],
                    [nameLabel.replace(/ \(as on PAN\)$/, ''), data.name || '—'],
                    ['PAN', data.pan || '—', true],
                    ...(data.tan ? [['TAN', data.tan, true] as [string, string, boolean]] : []),
                    ['Incorporation', fmtDate(data.dateOfIncorporation), true],
                    ...(data.uin ? [['UIN', data.uin, true] as [string, string, boolean]] : []),
                    ['GST', data.gstChoice ? `${data.gstin}` : 'Not applicable', !!data.gstChoice],
                    ...(data.gstChoice && data.eInvoice ? [['E-Invoice', 'Yes'] as [string, string]] : []),
                    ...(data.gstChoice && data.eWaybill ? [['E-Waybill', 'Yes'] as [string, string]] : []),
                    ...(data.gstChoice && data.gstIssueDate ? [['GST issue date', fmtDate(data.gstIssueDate)] as [string, string]] : []),
                    ['Mobile', data.phone || '—', true],
                    ['Address', addr || '—'],
                  ],
                },
              ];
              return (
                <div className="space-y-3">
                  {sections.map((sec) => (
                    <div key={sec.title} className="overflow-hidden rounded-[12px] border border-[var(--sand)]">
                      <div className="flex items-center justify-between bg-[var(--cream-2)] px-3.5 py-2">
                        <span className="eyebrow">{sec.title}</span>
                        <button type="button" onClick={() => goToStep(steps.indexOf(sec.step))}
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold text-[var(--navy)] transition-colors duration-[160ms] hover:bg-[var(--navy-soft)]">
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                      </div>
                      <dl className="divide-y divide-[var(--cream)]">
                        {sec.rows.map(([label, value, isMono]) => (
                          <div key={label} className="flex items-baseline justify-between gap-4 px-3.5 py-2">
                            <dt className="shrink-0 text-[12.5px] text-[var(--ink-3)]">{label}</dt>
                            <dd className={`min-w-0 text-right text-[13px] font-semibold text-[var(--ink)] ${isMono ? 'font-mono' : ''}`}>{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                  <p className="text-[11.5px] text-[var(--ink-3)]">
                    Books run April–March on {k === 'individual' ? 'the cash basis' : 'the accrual (mercantile) basis'}. Inventory can be switched on later if needed.
                  </p>
                </div>
              );
            })()}
          </div>

          {/* ── Progress: numbered dots on one line at the foot of the card. A
              completed step is a filled navy dot, the current one a navy ring,
              and the line fills navy from the first dot up to the current one. ── */}
          <ol className="relative mx-5 mb-4 mt-2 flex items-center justify-between sm:mx-6" aria-label="Progress">
            <li aria-hidden className="absolute left-3 right-3 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-[var(--sand)]" />
            <li
              aria-hidden
              className="absolute left-3 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-[var(--navy)] transition-[width] duration-[270ms]"
              style={{ width: `calc((100% - 1.5rem) * ${stepIdx / Math.max(1, steps.length - 1)})` }}
            />
            {steps.map((s, i) => {
              const done = i < stepIdx;
              const active = i === stepIdx;
              return (
                <li key={s} className="relative">
                  <button
                    type="button"
                    onClick={() => goToStep(i)}
                    disabled={!done}
                    title={STEP_LABEL[s]}
                    aria-label={`Step ${i + 1}: ${STEP_LABEL[s]}`}
                    aria-current={active ? 'step' : undefined}
                    className={`flex h-6 w-6 items-center justify-center rounded-full font-mono text-[10.5px] font-semibold transition-[background-color,border-color,color,box-shadow] duration-[200ms] ${
                      done ? 'cursor-pointer bg-[var(--navy)] text-white hover:bg-[var(--navy-2)]'
                      : active ? 'border-2 border-[var(--navy)] bg-white text-[var(--navy)] shadow-[0_0_0_4px_rgba(23,69,127,0.14)]'
                      : 'cursor-default border-[1.5px] border-[var(--sand-2)] bg-white text-[var(--ink-3)]'
                    }`}
                  >
                    {i + 1}
                  </button>
                </li>
              );
            })}
          </ol>

          {/* ── Footer: Back on the left (from step 2), Proceed / Create on the right ── */}
          <div className="flex items-center justify-between gap-3 border-t border-[var(--cream)] bg-[var(--cream-2)]/70 px-5 py-3.5 sm:px-6 sticky bottom-0 z-10 rounded-b-[inherit]">
            {stepIdx > 0 ? (
              <button type="button" onClick={goBack} className="inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-[var(--sand)] bg-white/80 pl-3 pr-4 font-display text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-2)] transition-colors duration-[160ms] hover:border-[var(--sand-2)] hover:text-[var(--navy)]">
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
            ) : (
              <span />
            )}
            {currentKey === 'review' ? (
              <button type="submit" disabled={saving}
                className="btn-pill-primary ml-auto disabled:cursor-wait disabled:!bg-[var(--sand)] disabled:!text-[var(--ink-3)] disabled:[filter:none]">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {saving ? 'Creating…' : 'Create'}
              </button>
            ) : (
              <button type="submit"
                className="btn-pill-primary ml-auto">
                <ArrowRight className="h-4 w-4" /> Proceed
              </button>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}
