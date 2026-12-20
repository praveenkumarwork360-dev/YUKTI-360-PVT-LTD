/**
 * Reconcile AIS data with books (journal entries).
 * Flags mismatches for CA review.
 */

import type { JournalEntry } from './computeEngine';
import { computeTDSRegister, type TDSRegisterRow } from './tdsCompute';
import type { ParsedAis, AisTdsEntry, AisSftEntry } from './aisParser';

export type MatchStatus = 'matched' | 'mismatch' | 'ais_only' | 'books_only';

export interface TdsReconRow {
  status: MatchStatus;
  deductorName: string;
  tan: string;
  section: string;
  aisAmount: number;
  aisTds: number;
  booksAmount: number;
  booksTds: number;
  diff: number;
}

export interface SftFlag {
  sftType: string;
  description: string;
  reportedBy: string;
  amount: number;
  note: string;
}

export interface ReconResult {
  tds: TdsReconRow[];
  sftFlags: SftFlag[];
  taxPaymentTotal: number;
  summary: {
    matched: number;
    mismatch: number;
    aisOnly: number;
    booksOnly: number;
  };
}

function normalTan(t: string): string {
  return t.trim().toUpperCase();
}

export function reconcile(ais: ParsedAis, entries: JournalEntry[]): ReconResult {
  const tdsRegister = computeTDSRegister(entries);
  const rows: TdsReconRow[] = [];

  const booksByTan = new Map<string, TDSRegisterRow[]>();
  for (const r of tdsRegister) {
    const key = `${normalTan(r.pan || '')}_${r.section}`;
    const arr = booksByTan.get(key) || [];
    arr.push(r);
    booksByTan.set(key, arr);
  }

  const matchedBookKeys = new Set<string>();

  for (const a of ais.tds) {
    const key = `${normalTan(a.tan)}_${a.section}`;
    const bRows = booksByTan.get(key);
    if (bRows && bRows.length > 0) {
      const bAmt = bRows.reduce((s, r) => s + r.amount, 0);
      const bTds = bRows.reduce((s, r) => s + r.tdsAmount, 0);
      const diff = Math.abs(a.taxDeducted - bTds);
      rows.push({
        status: diff < 1 ? 'matched' : 'mismatch',
        deductorName: a.deductorName,
        tan: a.tan,
        section: a.section,
        aisAmount: a.amountPaid,
        aisTds: a.taxDeducted,
        booksAmount: bAmt,
        booksTds: bTds,
        diff,
      });
      matchedBookKeys.add(key);
    } else {
      rows.push({
        status: 'ais_only',
        deductorName: a.deductorName,
        tan: a.tan,
        section: a.section,
        aisAmount: a.amountPaid,
        aisTds: a.taxDeducted,
        booksAmount: 0,
        booksTds: 0,
        diff: a.taxDeducted,
      });
    }
  }

  for (const [key, bRows] of booksByTan) {
    if (matchedBookKeys.has(key)) continue;
    const bAmt = bRows.reduce((s, r) => s + r.amount, 0);
    const bTds = bRows.reduce((s, r) => s + r.tdsAmount, 0);
    rows.push({
      status: 'books_only',
      deductorName: bRows[0].deducteeName,
      tan: bRows[0].pan,
      section: bRows[0].section,
      aisAmount: 0,
      aisTds: 0,
      booksAmount: bAmt,
      booksTds: bTds,
      diff: bTds,
    });
  }

  const SFT_THRESHOLD: Record<string, number> = {
    'SFT-005': 1000000,  // cash deposits > 10L
    'SFT-004': 1000000,  // cash withdrawals > 10L
    'SFT-003': 3000000,  // credit card > 30L (some thresholds vary)
  };

  const sftFlags: SftFlag[] = ais.sft.map((s) => {
    const threshold = SFT_THRESHOLD[s.sftType];
    return {
      ...s,
      note: threshold && s.amount >= threshold
        ? `High-value transaction (≥ ₹${(threshold / 100000).toFixed(0)}L) — verify with client`
        : 'Review with client',
    };
  });

  const summary = {
    matched: rows.filter(r => r.status === 'matched').length,
    mismatch: rows.filter(r => r.status === 'mismatch').length,
    aisOnly: rows.filter(r => r.status === 'ais_only').length,
    booksOnly: rows.filter(r => r.status === 'books_only').length,
  };

  return {
    tds: rows,
    sftFlags,
    taxPaymentTotal: ais.taxPayments.reduce((s, p) => s + p.amount, 0),
    summary,
  };
}
