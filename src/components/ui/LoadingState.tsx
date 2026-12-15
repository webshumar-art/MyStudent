import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  rows?: number;
  label?: string;
  variant?: 'list' | 'cards' | 'workspace';
}

export function LoadingState({
  rows = 4,
  label = 'Cargando...',
  variant = 'list',
}: LoadingStateProps) {
  if (variant === 'cards') {
    return (
      <div className="space-y-4" aria-busy="true" aria-label={label}>
        <div className="h-7 w-48 rounded-2xl liquid-shimmer" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="ms-surface h-36 rounded-[var(--ms-radius-card)] p-5 space-y-3">
              <div className="h-4 w-2/3 rounded-xl liquid-shimmer" />
              <div className="h-3 w-full rounded-xl liquid-shimmer" />
              <div className="h-3 w-4/5 rounded-xl liquid-shimmer" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'workspace') {
    return (
      <div className="space-y-5" aria-busy="true" aria-label={label}>
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-6 w-52 rounded-xl liquid-shimmer" />
            <div className="h-3.5 w-72 max-w-full rounded-xl liquid-shimmer" />
          </div>
          <div className="h-10 w-36 rounded-2xl liquid-shimmer" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 h-72 rounded-[var(--ms-radius-card)] ms-surface p-5 space-y-3">
            <div className="h-4 w-1/2 rounded-xl liquid-shimmer" />
            <div className="h-10 w-full rounded-2xl liquid-shimmer" />
            <div className="h-10 w-full rounded-2xl liquid-shimmer" />
            <div className="h-10 w-3/4 rounded-2xl liquid-shimmer" />
          </div>
          <div className="lg:col-span-8 h-72 rounded-[var(--ms-radius-card)] ms-surface p-5 space-y-3">
            <div className="h-5 w-1/3 rounded-xl liquid-shimmer" />
            <div className="h-24 w-full rounded-2xl liquid-shimmer" />
            <div className="h-24 w-full rounded-2xl liquid-shimmer" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" aria-busy="true" aria-label={label}>
      <div className="flex items-center gap-2 text-xs font-medium text-[var(--ms-electric)]">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        <span>{label}</span>
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="ms-surface h-14 w-full rounded-2xl p-3.5 flex items-center gap-3">
          <div className="h-4 w-1/3 rounded-lg liquid-shimmer" />
          <div className="h-3 w-1/2 rounded-lg liquid-shimmer ml-auto" />
        </div>
      ))}
    </div>
  );
}
