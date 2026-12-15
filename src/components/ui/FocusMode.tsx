import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext.tsx';

export interface FocusModeRenderControls {
  isFocused: boolean;
  openFocus: () => void;
  closeFocus: () => void;
  toggleFocus: () => void;
}

interface FocusExpandableProps {
  title: string;
  subtitle?: string;
  mode?: 'overlay' | 'workspace';
  layout?: 'scroll' | 'canvas';
  maxWidthClass?: string;
  className?: string;
  headerActions?: React.ReactNode;
  onFocusChange?: (focused: boolean) => void;
  children: React.ReactNode | ((controls: FocusModeRenderControls) => React.ReactNode);
}

let activeFocusCount = 0;

/**
 * Focus Mode wrapper that renders inline normally and portals onto document.body
 * when focused so backdrop-filter / overflow-hidden ancestors (like the AI chat
 * panel or modals) never trap `position: fixed` inside a smaller container.
 */
export function FocusExpandable({
  title,
  subtitle,
  mode = 'overlay',
  layout = 'scroll',
  maxWidthClass = 'max-w-6xl',
  className = '',
  headerActions,
  onFocusChange,
  children,
}: FocusExpandableProps) {
  const { t } = useI18n();
  const [isFocused, setIsFocused] = useState(false);
  const [focusDepth, setFocusDepth] = useState(0);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const openFocus = useCallback(() => {
    previousFocusRef.current =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    activeFocusCount += 1;
    setFocusDepth(activeFocusCount);
    setIsFocused(true);
    onFocusChange?.(true);
  }, [onFocusChange]);

  const closeFocus = useCallback(() => {
    setIsFocused((was) => {
      if (was) {
        activeFocusCount = Math.max(0, activeFocusCount - 1);
      }
      return false;
    });
    onFocusChange?.(false);
    const prev = previousFocusRef.current;
    if (prev && typeof prev.focus === 'function') {
      window.requestAnimationFrame(() => {
        try {
          prev.focus();
        } catch {
          // ignore if trigger unmounted
        }
      });
    }
  }, [onFocusChange]);

  const toggleFocus = useCallback(() => {
    if (isFocused) closeFocus();
    else openFocus();
  }, [isFocused, closeFocus, openFocus]);

  useEffect(() => {
    if (!isFocused) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focusDepth === activeFocusCount) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeFocus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      if (activeFocusCount <= 0) {
        document.body.style.overflow = prevOverflow;
      }
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isFocused, focusDepth, closeFocus]);

  const controls: FocusModeRenderControls = {
    isFocused,
    openFocus,
    closeFocus,
    toggleFocus,
  };

  const renderedChildren =
    typeof children === 'function' ? children(controls) : children;

  if (isFocused && typeof document !== 'undefined') {
    const fullscreenOverlay = (
      <div
        className="fixed inset-0 w-screen h-[100dvh] flex flex-col bg-[#f6f9ff] dark:bg-[#070c17] text-slate-900 dark:text-slate-100 overflow-hidden"
        style={{ zIndex: 100 + focusDepth * 5 }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-8 py-3.5 border-b border-blue-100/80 dark:border-white/10 glass-nav shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              {mode === 'workspace' ? t.common.fullscreenView : t.common.fullscreenFocus}
            </p>
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={closeFocus}
              aria-label={t.common.exitFullscreen}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 min-h-[44px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>{t.common.exitFullscreen}</span>
            </button>
          </div>
        </div>

        <div
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${
            layout === 'canvas' ? 'px-3 py-3 sm:px-6 sm:py-4' : 'px-4 py-5 sm:px-8 sm:py-8'
          }`}
        >
          <div
            className={
              layout === 'canvas'
                ? `w-full ${maxWidthClass} mx-auto min-h-full xl:h-full flex flex-col pb-4 xl:pb-0`
                : `w-full ${maxWidthClass} mx-auto pb-12`
            }
          >
            {renderedChildren}
          </div>
        </div>
      </div>
    );

    return createPortal(fullscreenOverlay, document.body);
  }

  return <div className={className}>{renderedChildren}</div>;
}

export function FocusTriggerButton({
  isFocused,
  onClick,
  label = 'Modo Focus',
  exitLabel = 'Reducir',
  compact = false,
}: {
  isFocused: boolean;
  onClick: () => void;
  label?: string;
  exitLabel?: string;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={isFocused ? exitLabel : label}
      title={isFocused ? `${exitLabel} (Esc)` : label}
      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 min-h-[40px] text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
        isFocused
          ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-200'
          : 'border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-800'
      }`}
    >
      {isFocused ? (
        <Minimize2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
      ) : (
        <Maximize2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
      )}
      {!compact && <span>{isFocused ? exitLabel : label}</span>}
    </button>
  );
}
