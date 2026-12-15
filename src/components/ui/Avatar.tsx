import { useState } from 'react';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  frameSlug?: string | null;
}

const sizeMap = {
  sm: 'h-7 w-7 text-xs',
  md: 'h-9 w-9 text-xs',
  lg: 'h-12 w-12 text-sm',
  xl: 'h-16 w-16 text-lg',
};

const FRAME_RINGS: Record<string, string> = {
  'frame-cobalt': 'ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-900',
  'frame-emerald': 'ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900',
  'frame-gold': 'ring-2 ring-amber-400 ring-offset-2 dark:ring-offset-slate-900',
  'frame-aurora': 'ring-2 ring-violet-500 ring-offset-2 dark:ring-offset-slate-900',
};

export function Avatar({ name, src, size = 'md', frameSlug }: AvatarProps) {
  const [imgError, setImgError] = useState(false);

  const initials =
    (name || 'MS')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'MS';

  const frameClass = frameSlug ? FRAME_RINGS[frameSlug] || '' : '';

  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeMap[size]} ${frameClass} rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${sizeMap[size]} ${frameClass} rounded-full flex items-center justify-center font-semibold bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shrink-0 select-none`}
    >
      {initials}
    </div>
  );
}
