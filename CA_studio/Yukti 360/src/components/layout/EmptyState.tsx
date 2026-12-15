'use client';

import React from 'react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="bg-white border border-[var(--sand)] rounded-lg p-12 text-center">
      {icon && <div className="text-[var(--sand-2)] mb-4 flex justify-center">{icon}</div>}
      <h3 className="text-lg font-medium text-[var(--ink-2)] mb-2">{title}</h3>
      <p className="text-sm text-[var(--ink-3)] max-w-md mx-auto">{description}</p>
      {action && (
        <button onClick={action.onClick} className="mt-4 px-4 py-2 bg-[var(--navy)] text-white rounded-lg text-sm font-medium hover:bg-[var(--navy-2)] transition-colors">
          {action.label}
        </button>
      )}
    </div>
  );
}
