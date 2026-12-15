export default function CompanyPageLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Page header skeleton */}
      <div className="flex items-center justify-between">
        <div>
          <div className="h-7 w-48 bg-[var(--sand)] rounded" />
          <div className="h-4 w-72 bg-[var(--cream)] rounded mt-2" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-24 bg-[var(--sand)] rounded" />
          <div className="h-9 w-24 bg-[var(--sand)] rounded" />
        </div>
      </div>

      {/* Date filter skeleton */}
      <div className="flex gap-3">
        <div className="h-10 w-40 bg-[var(--cream)] rounded" />
        <div className="h-10 w-40 bg-[var(--cream)] rounded" />
        <div className="h-10 w-20 bg-[var(--sand)] rounded" />
      </div>

      {/* Table skeleton */}
      <div className="border border-[var(--sand)] rounded-xl overflow-hidden">
        <div className="h-10 bg-[var(--cream)]" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex border-t border-[var(--cream)]">
            <div className="h-12 flex-1 bg-white px-4 py-3">
              <div className="h-4 w-3/4 bg-[var(--cream)] rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
