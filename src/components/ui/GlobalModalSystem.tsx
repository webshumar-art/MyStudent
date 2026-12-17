import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import { Button, Select, type SelectOption } from './FormControls.tsx';
import {
  ensurePortalRoot,
  PORTAL_BASE_ZINDEX,
  type PortalLayerType,
} from './PortalLayer.tsx';

export {
  ensurePortalRoot,
  FloatingPopoverPortal,
  useFloatingPopoverPosition,
  type PortalLayerType,
} from './PortalLayer.tsx';

// Module-level stack and ref-counted body scroll lock
const activeModalIds: string[] = [];
let scrollLockCount = 0;
let savedScrollY = 0;
let savedBodyStyles: {
  overflow: string;
  position: string;
  top: string;
  left: string;
  right: string;
  width: string;
  paddingRight: string;
} | null = null;

export function acquireBodyScrollLock() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  scrollLockCount += 1;
  if (scrollLockCount > 1) return;

  savedScrollY = window.scrollY || window.pageYOffset || 0;
  const docEl = document.documentElement;
  const scrollbarWidth = Math.max(0, window.innerWidth - docEl.clientWidth);
  const body = document.body;

  savedBodyStyles = {
    overflow: body.style.overflow,
    position: body.style.position,
    top: body.style.top,
    left: body.style.left,
    right: body.style.right,
    width: body.style.width,
    paddingRight: body.style.paddingRight,
  };

  body.style.overflow = 'hidden';
  body.style.position = 'fixed';
  body.style.top = `-${savedScrollY}px`;
  body.style.left = '0';
  body.style.right = '0';
  body.style.width = '100%';
  if (scrollbarWidth > 0) {
    body.style.paddingRight = `${scrollbarWidth}px`;
  }
  docEl.dataset.msModalOpen = 'true';
}

export function releaseBodyScrollLock() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount > 0 || !savedBodyStyles) return;

  const body = document.body;
  const docEl = document.documentElement;
  const prevBehavior = docEl.style.scrollBehavior;
  docEl.style.scrollBehavior = 'auto';

  body.style.overflow = savedBodyStyles.overflow;
  body.style.position = savedBodyStyles.position;
  body.style.top = savedBodyStyles.top;
  body.style.left = savedBodyStyles.left;
  body.style.right = savedBodyStyles.right;
  body.style.width = savedBodyStyles.width;
  body.style.paddingRight = savedBodyStyles.paddingRight;
  delete docEl.dataset.msModalOpen;
  savedBodyStyles = null;

  window.scrollTo(0, savedScrollY);
  docEl.style.scrollBehavior = prevBehavior;
}

export function registerModalInStack(id: string): number {
  if (!activeModalIds.includes(id)) {
    activeModalIds.push(id);
  }
  return activeModalIds.indexOf(id);
}

export function unregisterModalFromStack(id: string) {
  const idx = activeModalIds.indexOf(id);
  if (idx !== -1) {
    activeModalIds.splice(idx, 1);
  }
}

export function isTopMostModal(id: string): boolean {
  return activeModalIds.length > 0 && activeModalIds[activeModalIds.length - 1] === id;
}

export function getActiveModalStackDepth(): number {
  return activeModalIds.length;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selectors = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selectors)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
}

// ==================== GLOBAL MODAL PRIMITIVE ====================

export interface GlobalModalProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  eyebrow?: React.ReactNode;
  icon?: React.ReactNode;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClass?: string;
  variant?: 'dialog' | 'sheet' | 'drawer-right';
  layer?: PortalLayerType;
  role?: 'dialog' | 'alertdialog';
  ariaLabel?: string;
  isDirty?: boolean;
  dirtyTitle?: string;
  dirtyMessage?: string;
  preventBackdropClose?: boolean;
  hideHeader?: boolean;
  hideHeaderClose?: boolean;
  contentClassName?: string;
  panelClassName?: string;
  backdropClassName?: string;
  status?: 'idle' | 'loading' | 'success' | 'error';
  statusTitle?: string;
  statusMessage?: string;
  onRetry?: () => void;
}

export function GlobalModal({
  open,
  onClose,
  title,
  subtitle,
  eyebrow,
  icon,
  headerActions,
  footer,
  children,
  maxWidthClass = 'max-w-lg',
  variant = 'dialog',
  layer = 'modal',
  role = 'dialog',
  ariaLabel,
  isDirty = false,
  dirtyTitle = '¿Descartar cambios sin guardar?',
  dirtyMessage = 'Tienes cambios pendientes en este formulario. Si sales ahora, se perderán.',
  preventBackdropClose = false,
  hideHeader = false,
  hideHeaderClose = false,
  contentClassName = '',
  panelClassName = '',
  backdropClassName = '',
  status = 'idle',
  statusTitle,
  statusMessage,
  onRetry,
}: GlobalModalProps) {
  const modalId = useId();
  const titleId = useId();
  const prefersReducedMotion = useReducedMotion();
  const { effectiveReduceMotion } = useTheme();
  const skipMotion = prefersReducedMotion || effectiveReduceMotion;

  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [stackOffset, setStackOffset] = useState(0);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const attemptClose = useCallback(() => {
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }, [isDirty, onClose]);

  useEffect(() => {
    if (!open) {
      setConfirmDiscardOpen(false);
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const idx = registerModalInStack(modalId);
    setStackOffset(Math.max(0, idx));
    acquireBodyScrollLock();

    const rafId = window.requestAnimationFrame(() => {
      const container = panelRef.current;
      if (!container) return;
      const autoFocusEl = container.querySelector<HTMLElement>('[data-autofocus], [autofocus]');
      if (autoFocusEl) {
        autoFocusEl.focus({ preventScroll: true });
        return;
      }
      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        // Prefer first input/select/textarea if any, else first focusable element
        const firstField = focusables.find((el) =>
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
        );
        (firstField || focusables[0]).focus({ preventScroll: true });
      } else {
        container.focus({ preventScroll: true });
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isTopMostModal(modalId)) return;

      if (e.key === 'Escape') {
        const popoverRoot = ensurePortalRoot('popover');
        if (popoverRoot && popoverRoot.childElementCount > 0) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        attemptClose();
        return;
      }

      if (e.key === 'Tab' && panelRef.current) {
        const focusables = getFocusableElements(panelRef.current);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !panelRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!active || active === last || !panelRef.current.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown, true);
      unregisterModalFromStack(modalId);
      releaseBodyScrollLock();

      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        window.requestAnimationFrame(() => {
          prev.focus({ preventScroll: true });
        });
      }
    };
  }, [open, modalId, attemptClose]);

  if (!open) return null;

  const portalRoot = ensurePortalRoot(layer);
  if (!portalRoot) return null;

  const zIndex = PORTAL_BASE_ZINDEX[layer] + stackOffset * 10;
  const allowBackdropClick = !preventBackdropClose && !isDirty;

  const layoutContainerClass =
    variant === 'drawer-right'
      ? 'justify-end items-stretch p-0'
      : variant === 'sheet'
      ? 'items-end sm:items-center justify-center p-0 sm:p-4'
      : 'items-end sm:items-center justify-center p-2 sm:p-4';

  const panelGeometryClass =
    variant === 'drawer-right'
      ? 'w-full max-w-md h-[100dvh] rounded-none sm:rounded-l-[var(--ms-radius-card)] border-l'
      : variant === 'sheet'
      ? `w-full ${maxWidthClass} max-h-[92dvh] rounded-t-[26px] sm:rounded-[var(--ms-radius-card)]`
      : `w-full ${maxWidthClass} max-h-[92dvh] rounded-[22px] sm:rounded-[var(--ms-radius-card)]`;

  const motionInitial = skipMotion
    ? false
    : variant === 'drawer-right'
    ? { opacity: 0, x: 28 }
    : { opacity: 0, scale: 0.97, y: 12 };

  const motionAnimate =
    variant === 'drawer-right' ? { opacity: 1, x: 0 } : { opacity: 1, scale: 1, y: 0 };

  const modalNode = (
    <div
      style={{ zIndex }}
      className={`fixed inset-0 flex ${layoutContainerClass} ${
        backdropClassName || 'bg-slate-950/50 backdrop-blur-md'
      } transition-opacity`}
      role={role}
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      aria-label={!title ? ariaLabel || 'Diálogo' : undefined}
      data-mystudent-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          if (allowBackdropClick) {
            onClose();
          } else if (isDirty) {
            setConfirmDiscardOpen(true);
          }
        }
      }}
    >
      <motion.div
        ref={panelRef}
        tabIndex={-1}
        initial={motionInitial}
        animate={motionAnimate}
        transition={{ type: 'spring', stiffness: 360, damping: 29, mass: 0.85 }}
        onMouseDown={(e) => e.stopPropagation()}
        className={`relative flex flex-col ms-spotlight-glass shadow-2xl overflow-hidden outline-none ${panelGeometryClass} ${panelClassName}`}
      >
        {!hideHeader && (title || icon || headerActions || !hideHeaderClose) && (
          <ModalHeader
            titleId={titleId}
            title={title}
            subtitle={subtitle}
            eyebrow={eyebrow}
            icon={icon}
            actions={headerActions}
            onClose={hideHeaderClose ? undefined : attemptClose}
          />
        )}

        <ModalContent className={contentClassName}>
          {status === 'loading' ? (
            <ModalLoading title={statusTitle} message={statusMessage} />
          ) : status === 'success' ? (
            <ModalSuccess title={statusTitle || 'Operación completada'} message={statusMessage} />
          ) : status === 'error' ? (
            <ModalError
              title={statusTitle || 'Ha ocurrido un error'}
              message={statusMessage}
              onRetry={onRetry}
            />
          ) : (
            children
          )}
        </ModalContent>

        {footer && status === 'idle' && <ModalFooter>{footer}</ModalFooter>}
      </motion.div>

      <ModalConfirmation
        open={confirmDiscardOpen}
        onClose={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onClose();
        }}
        title={dirtyTitle}
        message={dirtyMessage}
        confirmLabel="Descartar cambios"
        cancelLabel="Seguir editando"
        tone="danger"
      />
    </div>
  );

  return createPortal(modalNode, portalRoot);
}

// ==================== COMPOSABLE MODAL SUBCOMPONENTS ====================

export function ModalHeader({
  titleId,
  title,
  subtitle,
  eyebrow,
  icon,
  actions,
  onClose,
  className = '',
}: {
  titleId?: string;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  eyebrow?: React.ReactNode;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  onClose?: () => void;
  className?: string;
}) {
  return (
    <div
      className={`flex items-start justify-between gap-3 border-b ms-hairline px-5 sm:px-6 py-4 bg-[var(--ms-surface)] shrink-0 ${className}`}
    >
      <div className="flex items-start gap-3 min-w-0">
        {icon && (
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[rgba(var(--ms-accent-rgb),0.12)] border border-[rgba(var(--ms-accent-rgb),0.22)] text-[var(--ms-electric)] flex items-center justify-center shrink-0 mt-0.5">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--ms-electric)] mb-0.5 truncate">
              {eyebrow}
            </p>
          )}
          {title && (
            <h2
              id={titleId}
              className="font-display text-base sm:text-lg font-bold text-[var(--ms-text)] leading-snug break-words"
            >
              {title}
            </h2>
          )}
          {subtitle && (
            <p className="mt-0.5 text-xs sm:text-sm text-[var(--ms-text-muted)] leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {actions}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar diálogo"
            className="ms-surface-inset liquid-elastic rounded-xl p-2 min-h-[38px] min-w-[38px] flex items-center justify-center text-[var(--ms-text-muted)] hover:text-[var(--ms-electric)]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export function ModalContent({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6 ${className}`}>
      {children}
    </div>
  );
}

export function ModalFooter({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`border-t ms-hairline px-5 sm:px-6 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] bg-[var(--ms-surface-inset)] flex flex-wrap items-center justify-between gap-2.5 shrink-0 ${className}`}
    >
      {children}
    </div>
  );
}

export interface ModalStepItem {
  id: string | number;
  title: string;
  subtitle?: string;
  optional?: boolean;
}

export function ModalStepIndicator({
  steps,
  currentStep,
  onSelectStep,
  maxReachableStep,
  className = '',
}: {
  steps: ModalStepItem[];
  currentStep: number; // 0-indexed
  onSelectStep?: (stepIndex: number) => void;
  maxReachableStep?: number;
  className?: string;
}) {
  const colsClass =
    steps.length === 2
      ? 'grid-cols-2'
      : steps.length === 3
      ? 'grid-cols-3'
      : steps.length === 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : 'grid-cols-2 sm:grid-cols-3';

  return (
    <div className={`grid ${colsClass} gap-2 ${className}`}>
      {steps.map((item, idx) => {
        const done = idx < currentStep;
        const current = idx === currentStep;
        const reachable =
          onSelectStep && (maxReachableStep !== undefined ? idx <= maxReachableStep : idx <= currentStep);

        return (
          <button
            key={item.id}
            type="button"
            disabled={!reachable}
            onClick={() => reachable && onSelectStep?.(idx)}
            className={`rounded-2xl px-3 py-2.5 text-left transition-all disabled:cursor-default ${
              current
                ? 'border border-[var(--ms-electric)] bg-[rgba(var(--ms-accent-rgb),0.12)]'
                : done
                ? 'ms-surface border-emerald-500/35 hover:border-emerald-500/55'
                : 'ms-surface-inset opacity-65'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
              <span
                className={
                  current ? 'text-[var(--ms-electric)] font-bold' : 'text-[var(--ms-text-muted)]'
                }
              >
                0{idx + 1}
              </span>
              {done && <Check className="w-3.5 h-3.5 text-emerald-500" />}
            </div>
            <p className="mt-0.5 text-xs font-semibold text-[var(--ms-text)] truncate">
              {item.title}
            </p>
            {item.subtitle && (
              <p className="text-[10px] text-[var(--ms-text-muted)] truncate">{item.subtitle}</p>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function ModalFormField({
  label,
  required = false,
  hint,
  error,
  children,
  rightMeta,
  className = '',
}: {
  label?: React.ReactNode;
  required?: boolean;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  children: React.ReactNode;
  rightMeta?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      {(label || rightMeta) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label className="block text-xs font-semibold text-[var(--ms-text)]">
              {label}
              {required && <span className="text-rose-500 ml-0.5">*</span>}
            </label>
          )}
          {rightMeta}
        </div>
      )}
      {children}
      {error ? (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : hint ? (
        <p className="text-xs text-[var(--ms-text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

export function ModalSelect({
  value,
  onChange,
  options,
  label,
  placeholder,
  hint,
  error,
  disabled,
  required,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  label?: string;
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}) {
  return (
    <Select
      value={value}
      onChange={onChange}
      options={options}
      label={label}
      placeholder={placeholder}
      hint={hint}
      error={error}
      disabled={disabled}
      required={required}
      className={className}
    />
  );
}

export function ModalOptionCard({
  selected,
  onClick,
  icon,
  title,
  description,
  badge,
  disabled = false,
  className = '',
}: {
  selected: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded-2xl p-3.5 text-left transition-all flex items-start gap-3 disabled:opacity-50 disabled:cursor-not-allowed ${
        selected
          ? 'border border-[var(--ms-electric)] bg-[rgba(var(--ms-accent-rgb),0.11)] text-[var(--ms-text)] shadow-xs'
          : 'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.40)]'
      } ${className}`}
    >
      {icon && (
        <div
          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
            selected
              ? 'bg-[var(--ms-electric)] text-white'
              : 'bg-[rgba(var(--ms-accent-rgb),0.10)] text-[var(--ms-electric)]'
          }`}
        >
          {icon}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-xs sm:text-sm font-semibold truncate ${
              selected ? 'text-[var(--ms-electric)]' : 'text-[var(--ms-text)]'
            }`}
          >
            {title}
          </span>
          {badge}
        </div>
        {description && (
          <p className="mt-0.5 text-[11px] sm:text-xs text-[var(--ms-text-muted)] leading-snug">
            {description}
          </p>
        )}
      </div>
      <div
        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-1 ${
          selected
            ? 'border-[var(--ms-electric)] bg-[var(--ms-electric)] text-white'
            : 'border-[var(--ms-border)]'
        }`}
      >
        {selected && <Check className="w-2.5 h-2.5" />}
      </div>
    </button>
  );
}

// ==================== STATES: CONFIRMATION / SUCCESS / LOADING / ERROR ====================

export function ModalConfirmation({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'primary',
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: React.ReactNode;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger' | 'warning';
  loading?: boolean;
}) {
  const icon =
    tone === 'danger' ? (
      <AlertTriangle className="w-5 h-5 text-rose-500" />
    ) : tone === 'warning' ? (
      <AlertCircle className="w-5 h-5 text-amber-500" />
    ) : (
      <CheckCircle2 className="w-5 h-5 text-[var(--ms-electric)]" />
    );

  return (
    <GlobalModal
      open={open}
      onClose={onClose}
      layer="confirm"
      role="alertdialog"
      maxWidthClass="max-w-md"
      title={title}
      icon={icon}
      preventBackdropClose={loading}
      footer={
        <div className="w-full flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'destructive' : 'primary'}
            size="sm"
            loading={loading}
            onClick={() => void onConfirm()}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <p className="text-sm text-[var(--ms-text-muted)] leading-relaxed">{message}</p>
    </GlobalModal>
  );
}

export function ModalLoading({
  title = 'Procesando...',
  message = 'Guardando los cambios de forma segura.',
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="py-10 flex flex-col items-center justify-center text-center space-y-3">
      <div className="w-12 h-12 rounded-2xl bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-electric)] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
      <div className="space-y-1">
        <p className="font-display text-sm font-bold text-[var(--ms-text)]">{title}</p>
        <p className="text-xs text-[var(--ms-text-muted)] max-w-xs">{message}</p>
      </div>
    </div>
  );
}

export function ModalSuccess({
  title = '¡Listo!',
  message,
  actionLabel,
  onAction,
}: {
  title?: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="py-8 flex flex-col items-center justify-center text-center space-y-4">
      <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center">
        <CheckCircle2 className="w-7 h-7" />
      </div>
      <div className="space-y-1">
        <h3 className="font-display text-base font-bold text-[var(--ms-text)]">{title}</h3>
        {message && (
          <p className="text-xs sm:text-sm text-[var(--ms-text-muted)] max-w-sm">{message}</p>
        )}
      </div>
      {actionLabel && onAction && (
        <Button variant="primary" size="sm" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export function ModalError({
  title = 'No se pudo completar la acción',
  message = 'Comprueba los datos e inténtalo de nuevo.',
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="py-8 flex flex-col items-center justify-center text-center space-y-4">
      <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-500 flex items-center justify-center">
        <AlertCircle className="w-7 h-7" />
      </div>
      <div className="space-y-1">
        <h3 className="font-display text-base font-bold text-[var(--ms-text)]">{title}</h3>
        <p className="text-xs sm:text-sm text-[var(--ms-text-muted)] max-w-sm">{message}</p>
      </div>
      {onRetry && (
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
          onClick={onRetry}
        >
          Reintentar
        </Button>
      )}
    </div>
  );
}

// Re-export convenient hook for step tracking with dirty state
export function useModalWizardState(totalSteps: number, initialStep = 0) {
  const [step, setStep] = useState(initialStep);
  const [furthestStep, setFurthestStep] = useState(initialStep);

  const goTo = useCallback(
    (target: number) => {
      const clamped = Math.max(0, Math.min(totalSteps - 1, target));
      setStep(clamped);
      setFurthestStep((prev) => Math.max(prev, clamped));
    },
    [totalSteps]
  );

  const next = useCallback(() => goTo(step + 1), [goTo, step]);
  const prev = useCallback(() => goTo(step - 1), [goTo, step]);
  const reset = useCallback(() => {
    setStep(initialStep);
    setFurthestStep(initialStep);
  }, [initialStep]);

  return useMemo(
    () => ({
      step,
      furthestStep,
      isFirst: step === 0,
      isLast: step === totalSteps - 1,
      goTo,
      next,
      prev,
      reset,
    }),
    [step, furthestStep, totalSteps, goTo, next, prev, reset]
  );
}
