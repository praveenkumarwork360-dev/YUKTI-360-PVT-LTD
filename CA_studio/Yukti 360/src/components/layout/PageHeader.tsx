'use client';

import React from 'react';

interface PageHeaderProps {
  title: string;
  description?: string;
  children?: React.ReactNode;
}

/* Page title: 27px Playfair Display in mixed case — the premium serif "look"
   from the reference crop, and the widest type on the screen. The sentence
   under it is capped at ~72 characters so it never runs the width of a wide
   table. */
export function PageHeader({ title, description, children }: PageHeaderProps) {
  return (
    <div className="flex items-center justify-between mb-5 gap-5 bg-[var(--navy)] rounded-xl px-6 py-3.5">
      <div className="min-w-0">
        <h1 className="font-sans text-[20px] font-bold tracking-wide text-white uppercase leading-[1.3]">
          {title}
        </h1>
        {description && (
          <p className="mt-0.5 max-w-[72ch] text-[11px] leading-relaxed text-white/60">
            {description}
          </p>
        )}
      </div>
      {children && (
        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
          {children}
        </div>
      )}
    </div>
  );
}
