import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext.tsx';

export interface GlassPanelProps {
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}

export function GlassPanel({ children, className = '', elevated = false }: GlassPanelProps) {
  return (
    <div
      className={`${
        elevated ? 'ms-spotlight-glass' : 'ms-surface'
      } rounded-[var(--ms-radius-card)] ${className}`}
    >
      {children}
    </div>
  );
}

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  onClick?: () => void;
}

export function GlassCard({
  children,
  className = '',
  interactive = false,
  onClick,
}: GlassCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const { effectiveReduceMotion } = useTheme();
  const skipMotion = prefersReducedMotion || effectiveReduceMotion;

  if (onClick) {
    return (
      <motion.button
        type="button"
        onClick={onClick}
        whileHover={skipMotion ? undefined : { y: -2, scale: 1.004 }}
        whileTap={skipMotion ? undefined : { scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 360, damping: 26, mass: 0.85 }}
        className={`ms-surface rounded-[var(--ms-radius-card)] text-left ${className}`}
      >
        {children}
      </motion.button>
    );
  }

  return (
    <motion.div
      whileHover={interactive && !skipMotion ? { y: -2 } : undefined}
      transition={{ type: 'spring', stiffness: 340, damping: 26, mass: 0.85 }}
      className={`ms-surface rounded-[var(--ms-radius-card)] ${
        interactive ? 'liquid-card-interactive' : ''
      } ${className}`}
    >
      {children}
    </motion.div>
  );
}

export const LiquidCard = GlassCard;

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}

export function GlassButton({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  disabled,
  ...rest
}: GlassButtonProps) {
  const prefersReducedMotion = useReducedMotion();
  const { effectiveReduceMotion } = useTheme();
  const skipMotion = prefersReducedMotion || effectiveReduceMotion;

  const variantClass =
    variant === 'primary'
      ? 'liquid-btn-primary text-white font-semibold'
      : variant === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-500/40 font-semibold shadow-sm'
      : variant === 'secondary'
      ? 'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.40)] font-medium'
      : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] font-medium';

  const sizeClass =
    size === 'sm'
      ? 'rounded-[var(--ms-radius-control)] px-3 py-2 min-h-[38px] text-xs'
      : size === 'lg'
      ? 'rounded-[calc(var(--ms-radius-control)+4px)] px-5 py-3 min-h-[48px] text-sm'
      : 'rounded-[var(--ms-radius-control)] px-4 py-2.5 min-h-[44px] text-xs';

  return (
    <motion.button
      whileTap={disabled || skipMotion ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50 disabled:pointer-events-none ${sizeClass} ${variantClass} ${className}`}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </motion.button>
  );
}

export const LiquidButton = GlassButton;

export function GlassModal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const { effectiveReduceMotion } = useTheme();
  const skipMotion = prefersReducedMotion || effectiveReduceMotion;

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            initial={skipMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={skipMotion ? undefined : { opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm"
          />
          <motion.div
            initial={skipMotion ? false : { opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={skipMotion ? undefined : { opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`relative z-10 w-full ${maxWidthClass} ms-spotlight-glass rounded-[var(--ms-radius-card)] overflow-hidden flex flex-col max-h-[90vh]`}
          >
            <div className="px-6 py-4 border-b ms-hairline flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-[var(--ms-text)] truncate">
                  {title}
                </h2>
                {subtitle && (
                  <p className="text-xs text-[var(--ms-text-muted)] mt-0.5">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar"
                className="w-8 h-8 rounded-xl ms-surface-inset flex items-center justify-center text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">{children}</div>
            {footer && (
              <div className="px-6 py-4 border-t ms-hairline flex items-center justify-end gap-2 bg-[var(--ms-surface-inset)]">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function GlassSidebar({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <aside className={`glass-sidebar flex flex-col ${className}`}>
      {children}
    </aside>
  );
}

export function GlassNavigation({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={`glass-nav border-b ${className}`}>
      {children}
    </header>
  );
}

export function GlassDropdown({
  trigger,
  children,
  align = 'right',
  className = '',
}: {
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: 'left' | 'right';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <div onClick={() => setOpen((prev) => !prev)}>{trigger}</div>
      {open && (
        <div
          onClick={() => setOpen(false)}
          className={`absolute z-40 mt-2 min-w-[210px] ms-spotlight-glass rounded-2xl p-1.5 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function GlassWidget({
  title,
  subtitle,
  icon,
  action,
  children,
  className = '',
  editing = false,
  headerExtra,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  editing?: boolean;
  headerExtra?: React.ReactNode;
}) {
  return (
    <section
      className={`ms-surface rounded-[var(--ms-radius-card)] p-5 sm:p-6 flex flex-col h-full ${
        editing ? 'ring-2 ring-[rgba(var(--ms-accent-rgb),0.45)]' : ''
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-3 mb-4 pb-3 border-b ms-hairline">
        <div className="flex items-center gap-2.5 min-w-0">
          {icon && (
            <div className="w-8 h-8 rounded-[var(--ms-radius-control)] bg-[rgba(var(--ms-accent-rgb),0.10)] text-[var(--ms-electric)] flex items-center justify-center shrink-0">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="font-display text-sm font-bold text-[var(--ms-text)] truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-[var(--ms-text-muted)] truncate">{subtitle}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {headerExtra}
          {action}
        </div>
      </div>
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
    </section>
  );
}

export function GlassTooltip({
  label,
  children,
  className = '',
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`relative group inline-flex ${className}`}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-xl text-[11px] font-medium whitespace-nowrap ms-spotlight-glass text-[var(--ms-text)] z-50"
      >
        {label}
      </span>
    </div>
  );
}

export const GlassInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function GlassInput({ className = '', ...props }, ref) {
  return (
    <input
      ref={ref}
      className={`w-full rounded-[var(--ms-radius-control)] px-3.5 py-2.5 text-sm ms-surface-inset text-[var(--ms-text)] placeholder:text-[var(--ms-text-muted)]/65 focus:outline-none focus:ring-2 focus:ring-[rgba(var(--ms-accent-rgb),0.32)] ${className}`}
      {...props}
    />
  );
});
