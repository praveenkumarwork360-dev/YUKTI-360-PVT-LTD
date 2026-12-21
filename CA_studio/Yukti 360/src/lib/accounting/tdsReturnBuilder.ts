/**
 * TDS Return Builder — generates 24Q (salary) and 26Q (non-salary) return data
 * from the TDS register, grouped by quarter and challan.
 *
 * Output can be used for:
 * - RPU (Return Preparation Utility) compatible text format
 * - Direct upload to TRACES via the Agent
 * - Form 16/16A data population
 */

import { listJournalEntries } from '@/lib/offlineDb';
import type { JournalEntry } from './computeEngine';
import { computeTDSRegister, type TDSRegisterRow } from './tdsCompute';

export type Quarter = 'Q1' | 'Q2' | 'Q3' | 'Q4';
export type ReturnType = '24Q' | '26Q' | '27Q';

export interface ChallanDetail {
  bsrCode: string;
  challanDate: string;
  challanSerial: string;
  section: string;
  amount: number;
  tds: number;
  surcharge: number;
  educationCess: number;
  totalDeposit: number;
}

export interface DeducteeDetail {
  pan: string;
  name: string;
  section: string;
  dateOfPayment: string;
  amountPaid: number;
  tdsDeducted: number;
  tdsDeposited: number;
  dateOfDeduction: string;
  rateApplied: number;
}

export interface QuarterReturn {
  returnType: ReturnType;
  quarter: Quarter;
  fy: string;
  tan: string;
  panOfDeductor: string;
  deductorName: string;
  challans: ChallanDetail[];
  deductees: DeducteeDetail[];
  totalAmountPaid: number;
  totalTdsDeducted: number;
  totalTdsDeposited: number;
}

function dateToQuarter(dateStr: string): Quarter {
  const month = parseInt(dateStr.substring(5, 7), 10);
  if (month >= 4 && month <= 6) return 'Q1';
  if (month >= 7 && month <= 9) return 'Q2';
  if (month >= 10 && month <= 12) return 'Q3';
  return 'Q4'; // Jan-Mar
}

function isSalarySection(section: string): boolean {
  return section === '192';
}

export function buildTdsReturn(
  companyId: string,
  year: number,
  quarter: Quarter,
  deductorInfo: { tan: string; pan: string; name: string }
): { salary: QuarterReturn; nonSalary: QuarterReturn } {
  const from = `${year}-04-01`;
  const to = `${year + 1}-03-31`;
  const entries = listJournalEntries(companyId, { fromDate: from, toDate: to });
  const tdsRegister = computeTDSRegister(entries);

  const quarterRows = tdsRegister.filter(r => dateToQuarter(r.date) === quarter);
  const salaryRows = quarterRows.filter(r => isSalarySection(r.section));
  const nonSalaryRows = quarterRows.filter(r => !isSalarySection(r.section));

  const buildReturn = (rows: TDSRegisterRow[], type: ReturnType): QuarterReturn => {
    const deductees: DeducteeDetail[] = rows.map(r => ({
      pan: r.pan,
      name: r.deducteeName,
      section: r.section,
      dateOfPayment: r.date,
      amountPaid: r.amount,
      tdsDeducted: r.tdsAmount,
      tdsDeposited: r.status === 'deposited' ? r.tdsAmount : 0,
      dateOfDeduction: r.date,
      rateApplied: r.tdsRate,
    }));

    const totalAmt = rows.reduce((s, r) => s + r.amount, 0);
    const totalTds = rows.reduce((s, r) => s + r.tdsAmount, 0);

    return {
      returnType: type,
      quarter,
      fy: `${year}-${(year + 1).toString().slice(2)}`,
      tan: deductorInfo.tan,
      panOfDeductor: deductorInfo.pan,
      deductorName: deductorInfo.name,
      challans: [],
      deductees,
      totalAmountPaid: totalAmt,
      totalTdsDeducted: totalTds,
      totalTdsDeposited: rows.filter(r => r.status === 'deposited').reduce((s, r) => s + r.tdsAmount, 0),
    };
  };

  return {
    salary: buildReturn(salaryRows, '24Q'),
    nonSalary: buildReturn(nonSalaryRows, '26Q'),
  };
}

export function buildAllQuarters(
  companyId: string,
  year: number,
  deductorInfo: { tan: string; pan: string; name: string }
): Record<Quarter, { salary: QuarterReturn; nonSalary: QuarterReturn }> {
  const quarters: Quarter[] = ['Q1', 'Q2', 'Q3', 'Q4'];
  const result = {} as Record<Quarter, { salary: QuarterReturn; nonSalary: QuarterReturn }>;
  for (const q of quarters) {
    result[q] = buildTdsReturn(companyId, year, q, deductorInfo);
  }
  return result;
}

export function generateForm16Data(
  companyId: string,
  year: number,
  employeePan: string
): {
  employeeName: string;
  totalSalary: number;
  totalTds: number;
  quarters: Array<{ quarter: Quarter; salary: number; tds: number }>;
} | null {
  const from = `${year}-04-01`;
  const to = `${year + 1}-03-31`;
  const entries = listJournalEntries(companyId, { fromDate: from, toDate: to });
  const tdsRegister = computeTDSRegister(entries);

  const empRows = tdsRegister.filter(r => r.pan.toUpperCase() === employeePan.toUpperCase() && r.section === '192');
  if (empRows.length === 0) return null;

  const quarters: Array<{ quarter: Quarter; salary: number; tds: number }> = [];
  for (const q of ['Q1', 'Q2', 'Q3', 'Q4'] as Quarter[]) {
    const qRows = empRows.filter(r => dateToQuarter(r.date) === q);
    if (qRows.length > 0) {
      quarters.push({
        quarter: q,
        salary: qRows.reduce((s, r) => s + r.amount, 0),
        tds: qRows.reduce((s, r) => s + r.tdsAmount, 0),
      });
    }
  }

  return {
    employeeName: empRows[0].deducteeName,
    totalSalary: empRows.reduce((s, r) => s + r.amount, 0),
    totalTds: empRows.reduce((s, r) => s + r.tdsAmount, 0),
    quarters,
  };
}
