import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[var(--ms-radius-card)] border border-dashed border-[var(--ms-border)] bg-[var(--ms-surface-inset)] px-6 py-10 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl ms-surface text-[var(--ms-electric)]">
        {icon}
      </div>
      <h3 className="font-display text-sm font-semibold text-[var(--ms-text)]">{title}</h3>
      <p className="mt-1 max-w-sm text-xs sm:text-sm text-[var(--ms-text-muted)]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center gap-2 rounded-[var(--ms-radius-control)] liquid-btn-primary px-4 py-2.5 min-h-[40px] text-xs font-semibold whitespace-nowrap shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
