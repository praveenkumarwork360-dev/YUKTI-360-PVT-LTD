'use client';

import { Link } from 'react-router-dom';
import { EntityBadge } from './EntityBadge';
import { ENTITY_TYPES } from '@/lib/constants/entityTypes';
import { BrandLogo } from '@/components/layout/BrandLogo';
import type { Company } from '@/types/company';

export function CompanyCard({ company }: { company: Company }) {
  const entityConfig = ENTITY_TYPES[company.entity_type as keyof typeof ENTITY_TYPES];

  return (
    <Link to={`/company/${company.id}`}
      className="block bg-white border border-[var(--sand)] rounded-xl p-4 hover:shadow-md hover:border-[var(--sand)] transition-all group">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-9 h-9 rounded-xl bg-[var(--cream)] flex items-center justify-center shrink-0 group-hover:bg-[var(--cream)] transition-colors">
          <BrandLogo variant="mark" height={22} />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-[var(--ink)] truncate text-sm group-hover:text-[var(--navy-2)] transition-colors">
            {company.name}
          </h3>
          <EntityBadge entityType={company.entity_type} />
        </div>
      </div>
      <div className="text-xs text-[var(--ink-3)] space-y-1">
        {company.entity_details?.pan && (
          <p><span className="text-[var(--ink-3)]">PAN</span> <span className="font-mono text-[var(--ink-2)]">{company.entity_details.pan}</span></p>
        )}
        {company.gst_status !== 'unregistered' && company.gst_details?.gstin && (
          <p><span className="text-[var(--ink-3)]">GSTIN</span> <span className="font-mono text-[var(--ink-2)]">{company.gst_details.gstin}</span></p>
        )}
        <p className="text-[var(--ink-3)]">{entityConfig?.itrForm} · {company.accounting_method === 'mercantile' ? 'Accrual' : 'Cash'}</p>
      </div>
    </Link>
  );
}
