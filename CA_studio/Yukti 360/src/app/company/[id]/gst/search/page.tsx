'use client';

import { useCompany } from '@/hooks/useCompany';
import { GstinSearchTool } from '@/components/gst/GstinSearchTool';

export default function GstSearchPage() {
  const { company, loading } = useCompany();
  const ownGstin = (company?.gst_details?.gstin || '').trim();

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--navy)] border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <GstinSearchTool defaultGstin={ownGstin} />
    </div>
  );
}
