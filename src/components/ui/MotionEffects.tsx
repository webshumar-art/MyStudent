import React, { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTheme } from '../../contexts/ThemeContext.tsx';

export function BlurFade({
  children,
  delay = 0,
  yOffset = 8,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  yOffset?: number;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const { effectiveReduceMotion } = useTheme();
  if (prefersReducedMotion || effectiveReduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset, filter: 'blur(5px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.32, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function SpotlightGlassCard({
  children,
  className = '',
  spotlightColor = 'rgba(var(--ms-accent-rgb), 0.14)',
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  spotlightColor?: string;
  onClick?: () => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const { effectiveReduceMotion, preferences } = useTheme();
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);

  const skipEffect = prefersReducedMotion || effectiveReduceMotion || !preferences.effectsEnabled;

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (skipEffect || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    setCoords({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setCoords(null)}
      onClick={onClick}
      className={`relative overflow-hidden ms-surface rounded-[var(--ms-radius-card)] ${
        onClick ? 'cursor-pointer liquid-card-interactive' : ''
      } ${className}`}
    >
      {coords && !skipEffect && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            background: `radial-gradient(280px circle at ${coords.x}px ${coords.y}px, ${spotlightColor}, transparent 70%)`,
          }}
        />
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function LiquidAuroraHeader({
  title,
  subtitle,
  badge,
  actions,
  className = '',
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`relative overflow-hidden rounded-[var(--ms-radius-card)] ms-surface p-6 sm:p-7 ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-20 h-64 w-64 rounded-full blur-3xl opacity-18"
        style={{ background: 'var(--ms-electric)' }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-12 h-56 w-56 rounded-full blur-3xl opacity-12"
        style={{ background: 'var(--ms-electric-soft)' }}
      />
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          {badge && <div className="mb-2 text-xs font-semibold text-[var(--ms-electric)]">{badge}</div>}
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ms-text)]">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1.5 text-sm text-[var(--ms-text-muted)] max-w-2xl">
              {subtitle}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
      </div>
    </section>
  );
}

export function AnimatedStatNumber({
  value,
  suffix = '',
  className = '',
}: {
  value: number | string;
  suffix?: string;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const { effectiveReduceMotion } = useTheme();
  const disableAnim = prefersReducedMotion || effectiveReduceMotion;

  return (
    <motion.span
      key={String(value)}
      initial={disableAnim ? false : { opacity: 0.5, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className={`tabular-nums ${className}`}
    >
      {value}
      {suffix}
    </motion.span>
  );
}
