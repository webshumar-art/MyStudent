import React, { useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext.tsx';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-lg',
}: ModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const { effectiveReduceMotion } = useTheme();
  const skipMotion = prefersReducedMotion || effectiveReduceMotion;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/48 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={skipMotion ? false : { opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28, mass: 0.85 }}
        className={`w-full ${maxWidthClass} max-h-[92dvh] flex flex-col rounded-[var(--ms-radius-card)] ms-spotlight-glass overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 border-b ms-hairline px-6 py-4 bg-[var(--ms-surface)] shrink-0">
          <div className="min-w-0">
            <h2 id="modal-title" className="font-display text-base font-bold text-[var(--ms-text)] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-sm text-[var(--ms-text-muted)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar diálogo"
            className="ms-surface-inset liquid-elastic rounded-xl p-2 min-h-[38px] min-w-[38px] flex items-center justify-center text-[var(--ms-text-muted)] hover:text-[var(--ms-electric)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0 p-5 sm:p-6 overflow-y-auto overscroll-contain">{children}</div>
      </motion.div>
    </div>
  );
}
