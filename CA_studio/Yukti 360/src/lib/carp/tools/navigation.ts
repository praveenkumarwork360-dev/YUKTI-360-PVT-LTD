/**
 * CARP Tools — Navigation (1 tool)
 */

import type { ToolDeclaration, ToolResult, ToolExecutor } from './types';
import { PROJECTABLE_REPORTS } from './projector';

/* ── Declarations ── */

export const navigationDeclarations: ToolDeclaration[] = [
  {
    name: 'navigate_to_page',
    description: 'Navigate the user to a specific page in the software. Use the route name, e.g. "journal", "cash-book", "ledger", "trial-balance", "profit-loss", "balance-sheet", "brs" (bank reconciliation statement), "bank-accounts", "gst", "gst/gstr1", "gst/gstr3b", "income-tax", "tds-register", "fixed-assets", "depreciation", "audit", "settings".',
    parameters: {
      type: 'object',
      properties: {
        page: { type: 'string', description: 'Route name of the page, e.g. "journal", "brs" (bank reconciliation), "trial-balance", "gst", "income-tax", "settings"' },
      },
      required: ['page'],
    },
  },
];

/* ── Page names a model may use instead of the route ── */

const PAGE_ALIASES: Record<string, string> = {
  'bank-reconciliation': 'brs',
  'bank-reconciliation-statement': 'brs',
  'bank-recon': 'brs',
  'profit-and-loss': 'profit-loss',
  'p-l': 'profit-loss',
  'pnl': 'profit-loss',
  'gstr-1': 'gst/gstr1',
  'gstr-3b': 'gst/gstr3b',
  'gstr-2a': 'gst/gstr2a',
  'gstr-2b': 'gst/gstr2b',
  'tds': 'tds-register',
  'tcs': 'tcs-register',
};

/** "bank_reconciliation", "Bank Reconciliation", "/company/x/brs" → "brs". */
export function resolvePagePath(raw: unknown): string {
  let page = String(raw ?? '').trim().toLowerCase()
    .replace(/^https?:\/\/[^/]+/, '')
    .replace(/^\/?company\/[^/]+\/?/, '')
    .replace(/^\/+|\/+$/g, '');
  const report = (PROJECTABLE_REPORTS as Record<string, { path: string }>)[page.replace(/[\s-]+/g, '_')];
  if (report) return report.path;
  page = page.replace(/[\s_]+/g, '-');
  return PAGE_ALIASES[page] ?? page;
}

/* ── Executors ── */

export const navigationExecutors: Record<string, ToolExecutor> = {
  navigate_to_page(args, companyId, onNavigate): ToolResult {
    const page = resolvePagePath(args.page);
    if (onNavigate) {
      onNavigate(`/company/${companyId}/${page}`);
    }
    return { success: true, data: { navigated_to: page }, displayType: 'navigation' };
  },
};
