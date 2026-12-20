/**
 * Books → ITR field mapper.
 *
 * Reads trial balance, P&L, balance sheet, TDS register, depreciation,
 * and deductions to produce a partial S object for each ITR form.
 * The result is passed to writeState() via itrBridge to fill the form.
 */

import { listJournalEntries } from '@/lib/offlineDb';
import type { JournalEntry } from './computeEngine';
import { computeAllBalances, type AccountBalance } from './computeEngine';
import { computeTradingAccount } from './tradingAccountCompute';
import { computeProfitLoss } from './profitLossCompute';
import { computeBalanceSheet } from './balanceSheetCompute';
import { computeDepreciation, IT_ACT_WDV_RATES } from './depreciationCompute';
import { computeTDSRegister } from './tdsCompute';
import { computeTaxableIncome, type TaxAdjustment } from './taxableIncome';
import type { ItrKey } from '@/app/company/[id]/income-tax/lib/itrForms';

export interface ItrMapperInput {
  companyId: string;
  year: number;
  adjustments?: TaxAdjustment[];
  deductions80?: Array<{ section: string; amount: number }>;
}

function fy(year: number) {
  return { from: `${year}-04-01`, to: `${year + 1}-03-31` };
}

function loadEntries(companyId: string, year: number): JournalEntry[] {
  const { from, to } = fy(year);
  return listJournalEntries(companyId, { fromDate: from, toDate: to });
}

function sumByGroup(balances: AccountBalance[], groups: string[]): number {
  return balances
    .filter(b => groups.includes(b.account_group))
    .reduce((s, b) => s + b.balance, 0);
}

function salaryIncome(entries: JournalEntry[]): number {
  return entries.reduce((total, e) => {
    for (const l of e.lines) {
      if (l.account_group === 'Employee Benefits' || l.account_name.toLowerCase().includes('salary')) {
        total += l.credit || 0;
      }
    }
    return total;
  }, 0);
}

function housePropertyIncome(balances: AccountBalance[]): { gross: number; net: number } {
  const rental = balances
    .filter(b => b.account_name.toLowerCase().includes('rent') && b.nature === 'revenue')
    .reduce((s, b) => s + b.balance, 0);
  const municipal = balances
    .filter(b => b.account_name.toLowerCase().includes('municipal') || b.account_name.toLowerCase().includes('property tax'))
    .reduce((s, b) => s + b.balance, 0);
  const nav = rental - municipal;
  const standardDeduction = Math.round(nav * 0.3);
  return { gross: rental, net: nav - standardDeduction };
}

function interestIncome(balances: AccountBalance[]): { savings: number; deposit: number; other: number } {
  let savings = 0, deposit = 0, other = 0;
  for (const b of balances) {
    const n = b.account_name.toLowerCase();
    if (!n.includes('interest') || b.nature !== 'revenue') continue;
    if (n.includes('saving')) savings += b.balance;
    else if (n.includes('deposit') || n.includes('fd') || n.includes('rd')) deposit += b.balance;
    else other += b.balance;
  }
  return { savings, deposit, other };
}

function tdsSchedule(entries: JournalEntry[]): Array<{ tan: string; name: string; income: number; tds: number; section: string }> {
  const reg = computeTDSRegister(entries);
  const byTan = new Map<string, { name: string; income: number; tds: number; section: string }>();
  for (const r of reg) {
    const existing = byTan.get(r.pan) || { name: r.deducteeName, income: 0, tds: 0, section: r.section };
    existing.income += r.amount;
    existing.tds += r.tdsAmount;
    byTan.set(r.pan, existing);
  }
  return Array.from(byTan.entries()).map(([tan, v]) => ({ tan, ...v }));
}

function advanceTaxEntries(entries: JournalEntry[]): Array<{ date: string; amount: number }> {
  const rows: Array<{ date: string; amount: number }> = [];
  for (const e of entries) {
    for (const l of e.lines) {
      const n = l.account_name.toLowerCase();
      if ((n.includes('advance tax') || n.includes('self assessment tax')) && l.debit > 0) {
        rows.push({ date: e.entry_date, amount: l.debit });
      }
    }
  }
  return rows;
}

export function mapToItr1(input: ItrMapperInput): Record<string, unknown> {
  const entries = loadEntries(input.companyId, input.year);
  const balances = computeAllBalances(entries);
  const salary = salaryIncome(entries);
  const hp = housePropertyIncome(balances);
  const interest = interestIncome(balances);
  const tds = tdsSchedule(entries);
  const advTax = advanceTaxEntries(entries);

  return {
    sal: {
      gross: salary,
      std: Math.min(salary, 75000),
      net: Math.max(0, salary - Math.min(salary, 75000)),
    },
    hp: hp.gross > 0 ? {
      gross: hp.gross,
      net: hp.net,
    } : undefined,
    os: {
      savInt: interest.savings,
      depInt: interest.deposit,
      oth: interest.other,
      total: interest.savings + interest.deposit + interest.other,
    },
    ded: (input.deductions80 || []).reduce((o, d) => {
      o[d.section.replace(/\s/g, '')] = d.amount;
      return o;
    }, {} as Record<string, number>),
    tds1: tds.map(t => ({
      tan: t.tan, name: t.name, inc: t.income, tds: t.tds,
    })),
    advTax: advTax.map(a => ({ dt: a.date, amt: a.amount })),
  };
}

export function mapToItr3(input: ItrMapperInput): Record<string, unknown> {
  const entries = loadEntries(input.companyId, input.year);
  const balances = computeAllBalances(entries);
  const trading = computeTradingAccount(entries);
  const pl = computeProfitLoss(entries, trading.grossProfit);
  const bs = computeBalanceSheet(entries, pl.netProfit, 'traditional');
  const dep = computeDepreciation(entries, 'WDV', IT_ACT_WDV_RATES, { useItActRates: true });
  const taxable = computeTaxableIncome(input.companyId, input.year, input.adjustments);
  const tds = tdsSchedule(entries);
  const advTax = advanceTaxEntries(entries);
  const hp = housePropertyIncome(balances);
  const interest = interestIncome(balances);

  const totalDep = dep.reduce((s, r) => s + r.depreciationAmount, 0);

  return {
    bp: {
      netProfit: pl.netProfit,
      depreciation: totalDep,
      taxableIncome: taxable.taxableIncome,
    },
    hp: hp.gross > 0 ? { gross: hp.gross, net: hp.net } : undefined,
    os: {
      savInt: interest.savings,
      depInt: interest.deposit,
      oth: interest.other,
    },
    dep: dep.map(r => ({
      asset: r.assetName,
      opening: r.openingValue,
      additions: r.additions,
      rate: r.rate,
      amount: r.depreciationAmount,
      wdv: r.wdv,
    })),
    al: {
      assets: bs.assets.map(a => ({ name: a.name, amount: a.amount, group: a.group })),
      liabilities: bs.liabilities.map(l => ({ name: l.name, amount: l.amount, group: l.group })),
    },
    ded: (input.deductions80 || []).reduce((o, d) => {
      o[d.section.replace(/\s/g, '')] = d.amount;
      return o;
    }, {} as Record<string, number>),
    tds1: tds.filter(t => t.section === '192').map(t => ({
      tan: t.tan, name: t.name, inc: t.income, tds: t.tds,
    })),
    tds2: tds.filter(t => t.section !== '192').map(t => ({
      tan: t.tan, name: t.name, inc: t.income, tds: t.tds, sec: t.section,
    })),
    advTax: advTax.map(a => ({ dt: a.date, amt: a.amount })),
  };
}

export function mapToItr5(input: ItrMapperInput): Record<string, unknown> {
  const entries = loadEntries(input.companyId, input.year);
  const balances = computeAllBalances(entries);
  const trading = computeTradingAccount(entries);
  const pl = computeProfitLoss(entries, trading.grossProfit);
  const bs = computeBalanceSheet(entries, pl.netProfit, 'traditional');
  const dep = computeDepreciation(entries, 'WDV', IT_ACT_WDV_RATES, { useItActRates: true });
  const taxable = computeTaxableIncome(input.companyId, input.year, input.adjustments);
  const tds = tdsSchedule(entries);
  const advTax = advanceTaxEntries(entries);
  const totalDep = dep.reduce((s, r) => s + r.depreciationAmount, 0);

  return {
    bp: { netProfit: pl.netProfit, depreciation: totalDep, taxableIncome: taxable.taxableIncome },
    dep: dep.map(r => ({
      asset: r.assetName, opening: r.openingValue, additions: r.additions,
      rate: r.rate, amount: r.depreciationAmount, wdv: r.wdv,
    })),
    bs: {
      assets: bs.assets.map(a => ({ name: a.name, amount: a.amount, group: a.group })),
      liabilities: bs.liabilities.map(l => ({ name: l.name, amount: l.amount, group: l.group })),
    },
    tds2: tds.map(t => ({
      tan: t.tan, name: t.name, inc: t.income, tds: t.tds, sec: t.section,
    })),
    advTax: advTax.map(a => ({ dt: a.date, amt: a.amount })),
  };
}

export function mapToItr6(input: ItrMapperInput): Record<string, unknown> {
  const entries = loadEntries(input.companyId, input.year);
  const balances = computeAllBalances(entries);
  const trading = computeTradingAccount(entries);
  const pl = computeProfitLoss(entries, trading.grossProfit);
  const bs = computeBalanceSheet(entries, pl.netProfit, 'schedule_iii');
  const dep = computeDepreciation(entries, 'WDV', IT_ACT_WDV_RATES, { useItActRates: true });
  const taxable = computeTaxableIncome(input.companyId, input.year, input.adjustments);
  const tds = tdsSchedule(entries);
  const advTax = advanceTaxEntries(entries);
  const totalDep = dep.reduce((s, r) => s + r.depreciationAmount, 0);

  const revenue = sumByGroup(balances, ['Revenue from Operations']);
  const otherIncome = sumByGroup(balances, ['Other Income']);

  return {
    bp: {
      netProfit: pl.netProfit,
      depreciation: totalDep,
      taxableIncome: taxable.taxableIncome,
      revenue,
      otherIncome,
      totalRevenue: revenue + otherIncome,
    },
    dep: dep.map(r => ({
      asset: r.assetName, opening: r.openingValue, additions: r.additions,
      rate: r.rate, amount: r.depreciationAmount, wdv: r.wdv,
    })),
    bs: {
      assets: bs.assets.map(a => ({ name: a.name, amount: a.amount, group: a.group })),
      liabilities: bs.liabilities.map(l => ({ name: l.name, amount: l.amount, group: l.group })),
    },
    maa: {
      pbt: pl.netProfit + totalDep,
      bookDep: totalDep,
      taxDep: totalDep,
    },
    tds2: tds.map(t => ({
      tan: t.tan, name: t.name, inc: t.income, tds: t.tds, sec: t.section,
    })),
    advTax: advTax.map(a => ({ dt: a.date, amt: a.amount })),
  };
}

export function mapBooksToItr(form: ItrKey, input: ItrMapperInput): Record<string, unknown> | null {
  switch (form) {
    case 'itr1': return mapToItr1(input);
    case 'itr3': return mapToItr3(input);
    case 'itr5': return mapToItr5(input);
    case 'itr6': return mapToItr6(input);
    case 'itr2':
    case 'itr4':
    case 'itr7':
      return null;
    default: return null;
  }
}
