/**
 * Parse AIS (Annual Information Statement) JSON downloaded from the IT portal
 * into structured data the rest of the app can consume.
 */

export interface AisTdsEntry {
  section: string;
  tan: string;
  deductorName: string;
  amountPaid: number;
  taxDeducted: number;
  taxDeposited: number;
}

export interface AisTcsEntry {
  section: string;
  tan: string;
  collectorName: string;
  amountReceived: number;
  taxCollected: number;
  taxDeposited: number;
}

export interface AisSftEntry {
  sftType: string;
  description: string;
  reportedBy: string;
  amount: number;
}

export interface AisOtherEntry {
  category: 'interest' | 'dividend' | 'saleOfSecurities' | 'foreignRemittance' | 'other';
  description: string;
  reportedBy: string;
  amount: number;
}

export interface AisTaxPayment {
  type: 'advance' | 'selfAssessment' | 'tds' | 'tcs';
  bsrCode?: string;
  challanDate?: string;
  amount: number;
}

export interface ParsedAis {
  pan: string;
  assessmentYear: string;
  tds: AisTdsEntry[];
  tcs: AisTcsEntry[];
  sft: AisSftEntry[];
  other: AisOtherEntry[];
  taxPayments: AisTaxPayment[];
  totalTdsDeducted: number;
  totalTcsCollected: number;
  totalSftAmount: number;
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

export function parseAisJson(raw: unknown): ParsedAis {
  const root = (raw && typeof raw === 'object' ? (raw as Record<string, unknown>).aisData ?? raw : {}) as Record<string, unknown>;

  const pan = str(root.panNumber || root.pan);
  const assessmentYear = str(root.assessmentYear || root.ay);

  const tds: AisTdsEntry[] = arr(root.tdsDetails || root.tds_details).map((d: any) => ({
    section: str(d.section),
    tan: str(d.tanOfDeductor || d.tan),
    deductorName: str(d.nameOfDeductor || d.deductor_name),
    amountPaid: num(d.amountPaid || d.amount_paid),
    taxDeducted: num(d.taxDeducted || d.tax_deducted),
    taxDeposited: num(d.taxDeposited || d.tax_deposited),
  }));

  const tcs: AisTcsEntry[] = arr(root.tcsDetails || root.tcs_details).map((d: any) => ({
    section: str(d.section),
    tan: str(d.tanOfCollector || d.tan),
    collectorName: str(d.nameOfCollector || d.collector_name),
    amountReceived: num(d.amountReceived || d.amount_received),
    taxCollected: num(d.taxCollected || d.tax_collected),
    taxDeposited: num(d.taxDeposited || d.tax_deposited),
  }));

  const sft: AisSftEntry[] = arr(root.sftInfo || root.sft_info).map((d: any) => ({
    sftType: str(d.sftType || d.sft_type),
    description: str(d.description),
    reportedBy: str(d.reportedBy || d.reported_by),
    amount: num(d.amount),
  }));

  const otherInfo = (root.otherInfo || root.other_info || {}) as Record<string, unknown>;
  const other: AisOtherEntry[] = [];
  const categoryMap: Record<string, AisOtherEntry['category']> = {
    interestIncome: 'interest', interest_income: 'interest',
    dividendIncome: 'dividend', dividend_income: 'dividend',
    saleOfSecurities: 'saleOfSecurities', sale_of_securities: 'saleOfSecurities',
    foreignRemittance: 'foreignRemittance', foreign_remittance: 'foreignRemittance',
  };
  for (const [key, cat] of Object.entries(categoryMap)) {
    for (const d of arr(otherInfo[key])) {
      const rec = d as Record<string, unknown>;
      other.push({
        category: cat,
        description: str(rec.description || key),
        reportedBy: str(rec.reportedBy || rec.reported_by),
        amount: num(rec.amount),
      });
    }
  }

  const taxPayments: AisTaxPayment[] = [];
  for (const d of arr(root.advanceTax || root.advance_tax)) {
    const rec = d as Record<string, unknown>;
    taxPayments.push({
      type: 'advance',
      bsrCode: str(rec.bsrCode || rec.bsr_code) || undefined,
      challanDate: str(rec.challanDate || rec.challan_date) || undefined,
      amount: num(rec.amount),
    });
  }
  for (const d of arr(root.selfAssessmentTax || root.self_assessment_tax)) {
    const rec = d as Record<string, unknown>;
    taxPayments.push({
      type: 'selfAssessment',
      bsrCode: str(rec.bsrCode || rec.bsr_code) || undefined,
      challanDate: str(rec.challanDate || rec.challan_date) || undefined,
      amount: num(rec.amount),
    });
  }

  return {
    pan,
    assessmentYear,
    tds,
    tcs,
    sft,
    other,
    taxPayments,
    totalTdsDeducted: tds.reduce((s, e) => s + e.taxDeducted, 0),
    totalTcsCollected: tcs.reduce((s, e) => s + e.taxCollected, 0),
    totalSftAmount: sft.reduce((s, e) => s + e.amount, 0),
  };
}
