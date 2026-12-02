import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface LiquidCardProps {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  onClick?: () => void;
}

export function LiquidCard({
  children,
  className = '',
  interactive = false,
  onClick,
}: LiquidCardProps) {
  const prefersReducedMotion = useReducedMotion();

  if (onClick) {
    return (
      <motion.button
        type="button"
        onClick={onClick}
        whileHover={prefersReducedMotion ? undefined : { y: -2, scale: 1.006 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 360, damping: 24, mass: 0.85 }}
        className={`liquid-card rounded-3xl text-left ${className}`}
      >
        {children}
      </motion.button>
    );
  }

  return (
    <motion.div
      whileHover={interactive && !prefersReducedMotion ? { y: -2 } : undefined}
      transition={{ type: 'spring', stiffness: 340, damping: 26, mass: 0.85 }}
      className={`liquid-card rounded-3xl ${className}`}
    >
      {children}
    </motion.div>
  );
}

interface LiquidButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md';
  children: React.ReactNode;
}

export function LiquidButton({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  disabled,
  ...rest
}: LiquidButtonProps) {
  const prefersReducedMotion = useReducedMotion();

  const variantClass =
    variant === 'primary'
      ? 'liquid-btn-primary text-white font-semibold'
      : variant === 'secondary'
      ? 'glass-control text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800/90 font-medium'
      : 'text-slate-600 dark:text-slate-300 hover:bg-blue-50/80 dark:hover:bg-blue-950/40 font-medium';

  const sizeClass =
    size === 'sm' ? 'rounded-xl px-3 py-2 min-h-[40px] text-xs' : 'rounded-2xl px-4 py-2.5 min-h-[44px] text-xs';

  return (
    <motion.button
      whileTap={disabled || prefersReducedMotion ? undefined : { scale: 0.965 }}
      transition={{ type: 'spring', stiffness: 420, damping: 26 }}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50 ${sizeClass} ${variantClass} ${className}`}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </motion.button>
  );
}
