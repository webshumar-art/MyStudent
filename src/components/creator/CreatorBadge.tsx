import React, { useState } from 'react';
import { Award, Crown, Sparkles } from 'lucide-react';
import {
  getCreatorRankDefinition,
  isValidCreatorRank,
  type CreatorRankKey,
} from '../../services/creator/ranks.ts';

interface CreatorBadgeProps {
  rank?: CreatorRankKey | string | null;
  size?: 'xs' | 'sm' | 'md';
  showLabel?: boolean;
  interactive?: boolean;
}

export function CreatorBadge({
  rank,
  size = 'sm',
  showLabel = true,
  interactive = true,
}: CreatorBadgeProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);

  if (!isValidCreatorRank(rank)) return null;
  const def = getCreatorRankDefinition(rank);

  const iconSize = size === 'xs' ? 'w-3 h-3' : size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const paddingClass =
    size === 'xs'
      ? 'px-1.5 py-0.5 text-[10px]'
      : size === 'md'
      ? 'px-2.5 py-1 text-xs'
      : 'px-2 py-0.5 text-[11px]';

  const Icon =
    rank === 'CREATOR_PARTNER' ? Crown : rank === 'CREATOR_PLUS' ? Sparkles : Award;

  const badgeVisual = (
    <span
      className={`inline-flex items-center gap-1 rounded-lg border font-semibold whitespace-nowrap select-none transition-all ${paddingClass} ${def.visualTheme.pillBg} ${def.visualTheme.pillBorder} ${def.visualTheme.pillText} ${def.visualTheme.glowClass}`}
    >
      <Icon className={`${iconSize} ${def.visualTheme.iconTone} shrink-0`} />
      {showLabel && <span>{size === 'xs' ? def.shortLabel : def.name}</span>}
    </span>
  );

  if (!interactive) {
    return <span title={def.badgeSummary}>{badgeVisual}</span>;
  }

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setPopoverOpen((prev) => !prev);
        }}
        onBlur={() => setTimeout(() => setPopoverOpen(false), 180)}
        title={def.badgeSummary}
        aria-label={`Insignia ${def.name}`}
        className="inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
      >
        {badgeVisual}
      </button>

      {popoverOpen && (
        <div
          role="dialog"
          onClick={(e) => e.stopPropagation()}
          className="absolute left-0 top-full mt-1.5 z-40 w-64 rounded-2xl ms-spotlight-glass p-3 text-left shadow-xl border border-blue-200/80 dark:border-blue-800/60 space-y-1.5"
        >
          <div className="flex items-center gap-1.5">
            <Icon className={`w-4 h-4 ${def.visualTheme.iconTone}`} />
            <p className="font-display text-xs font-bold text-slate-900 dark:text-white">
              MyStudent {def.name}
            </p>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
            {def.badgeSummary}
          </p>
        </div>
      )}
    </span>
  );
}
