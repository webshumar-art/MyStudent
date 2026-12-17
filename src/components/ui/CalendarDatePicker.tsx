import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext.tsx';
import {
  FloatingPopoverPortal,
  PORTAL_BASE_ZINDEX,
  useFloatingPopoverPosition,
} from './PortalLayer.tsx';

export interface CalendarDateIndicator {
  exam?: boolean;
  task?: boolean;
  event?: boolean;
}

function toYyyyMmDd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseYyyyMmDd(val: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((val || '').trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d;
}

const WEEKDAYS_BY_LOCALE: Record<string, string[]> = {
  es: ['L', 'M', 'X', 'J', 'V', 'S', 'D'],
  ca: ['Dl', 'Dm', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg'],
  en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
};

export function CalendarDatePicker({
  value,
  onChange,
  label,
  placeholder = 'Seleccionar fecha...',
  indicators,
  required = false,
  disabled = false,
  allowClear = false,
}: {
  value: string;
  onChange: (dateStr: string) => void;
  label?: string;
  placeholder?: string;
  indicators?: Record<string, CalendarDateIndicator>;
  required?: boolean;
  disabled?: boolean;
  allowClear?: boolean;
}) {
  const { locale, dateLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const [yearOpen, setYearOpen] = useState(false);
  const [cursor, setCursor] = useState<Date>(() => parseYyyyMmDd(value) || new Date());
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const coords = useFloatingPopoverPosition(open, triggerRef, {
    matchAnchorWidth: false,
    minWidth: 296,
    preferredHeight: 340,
  });

  useEffect(() => {
    const parsed = parseYyyyMmDd(value);
    if (parsed) setCursor(parsed);
  }, [value]);

  useEffect(() => {
    if (!open) {
      setYearOpen(false);
      return;
    }
    const onPointerDown = (evt: MouseEvent) => {
      const target = evt.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        evt.stopPropagation();
        setOpen(false);
      } else if (evt.key === 'ArrowLeft') {
        setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 1, 12));
      } else if (evt.key === 'ArrowRight') {
        setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 1, 12));
      } else if (evt.key === 'ArrowUp') {
        evt.preventDefault();
        setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 7, 12));
      } else if (evt.key === 'ArrowDown') {
        evt.preventDefault();
        setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 7, 12));
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const monthGrid = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1, 12, 0, 0, 0);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(year, month, 1 - offset, 12, 0, 0, 0);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursor]);

  const weekdays = WEEKDAYS_BY_LOCALE[locale] || WEEKDAYS_BY_LOCALE.es;
  const todayKey = toYyyyMmDd(new Date());
  const selectedParsed = parseYyyyMmDd(value);
  const formattedLabel = selectedParsed
    ? selectedParsed.toLocaleDateString(dateLocale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';

  const shiftMonth = (delta: number) => {
    setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1, 12, 0, 0, 0));
  };

  const yearChoices = useMemo(() => {
    const base = new Date().getFullYear();
    return Array.from({ length: 9 }, (_, i) => base - 3 + i);
  }, []);

  return (
    <div ref={rootRef} className="relative">
      {label && (
        <label className="block text-xs font-semibold text-[var(--ms-text)] mb-1.5">
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </label>
      )}

      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => undefined}
          className="sr-only"
        />
      )}

      <div className="flex items-center gap-1.5">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          className={`w-full flex items-center justify-between gap-2 ms-surface-inset rounded-[var(--ms-radius-control)] px-3.5 py-2.5 text-sm text-left transition-all disabled:opacity-50 ${
            open ? 'border-[var(--ms-electric)] ring-2 ring-[rgba(var(--ms-accent-rgb),0.18)]' : ''
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <CalendarIcon className="w-4 h-4 text-[var(--ms-electric)] shrink-0" />
            <span
              className={`truncate capitalize tabular-nums ${
                formattedLabel ? 'text-[var(--ms-text)] font-medium' : 'text-[var(--ms-text-muted)]'
              }`}
            >
              {formattedLabel || placeholder}
            </span>
          </span>
          {allowClear && value && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Limpiar fecha"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="rounded-md p-0.5 text-[var(--ms-text-muted)] hover:text-rose-600"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
        </button>
      </div>

      <FloatingPopoverPortal open={open && Boolean(coords)}>
        {coords && (
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Selector visual de fecha"
            style={{
              position: 'fixed',
              zIndex: PORTAL_BASE_ZINDEX.popover,
              left: `${coords.left}px`,
              top: coords.placement === 'bottom' ? `${coords.top}px` : undefined,
              bottom:
                coords.placement === 'top' ? `${window.innerHeight - coords.top}px` : undefined,
            }}
            className="w-72 sm:w-80 ms-spotlight-glass rounded-2xl p-3.5 space-y-3 shadow-2xl"
          >
          {/* Month / Year header */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Mes anterior"
              className="rounded-xl ms-surface-inset p-1.5 text-[var(--ms-text)] hover:text-[var(--ms-electric)]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="relative flex items-center gap-1.5">
              <span className="text-xs font-bold text-[var(--ms-text)] capitalize">
                {cursor.toLocaleDateString(dateLocale, { month: 'long' })}
              </span>
              <button
                type="button"
                onClick={() => setYearOpen((y) => !y)}
                className="rounded-lg ms-surface-inset px-2 py-0.5 text-xs font-mono font-semibold text-[var(--ms-electric)]"
              >
                {cursor.getFullYear()}
              </button>
              {yearOpen && (
                <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 w-24 ms-spotlight-glass rounded-xl p-1 z-20 grid grid-cols-1 gap-0.5">
                  {yearChoices.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => {
                        setCursor(new Date(yr, cursor.getMonth(), 1, 12, 0, 0, 0));
                        setYearOpen(false);
                      }}
                      className={`rounded-lg py-1 text-xs font-mono tabular-nums ${
                        yr === cursor.getFullYear()
                          ? 'liquid-btn-primary text-white font-bold'
                          : 'text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.1)]'
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Mes siguiente"
              className="rounded-xl ms-surface-inset p-1.5 text-[var(--ms-text)] hover:text-[var(--ms-electric)]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday headers */}
          <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-[var(--ms-text-muted)]">
            {weekdays.map((d, idx) => (
              <div key={d} className={`py-1 ${idx >= 5 ? 'text-[var(--ms-electric)]/75' : ''}`}>
                {d}
              </div>
            ))}
          </div>

          {/* Days grid */}
          <div className="grid grid-cols-7 gap-1">
            {monthGrid.map((d) => {
              const key = toYyyyMmDd(d);
              const inMonth = d.getMonth() === cursor.getMonth();
              const isSelected = value === key;
              const isToday = key === todayKey;
              const isWeekend = d.getDay() === 0 || d.getDay() === 6;
              const ind = indicators?.[key];

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    onChange(key);
                    setOpen(false);
                  }}
                  className={`relative h-9 rounded-xl flex flex-col items-center justify-center text-xs font-mono tabular-nums transition-all ${
                    isSelected
                      ? 'liquid-btn-primary text-white font-bold shadow-sm'
                      : isToday
                      ? 'bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-electric)] font-bold ring-1 ring-[rgba(var(--ms-accent-rgb),0.4)]'
                      : inMonth
                      ? `${
                          isWeekend
                            ? 'text-[var(--ms-text-muted)] bg-[rgba(var(--ms-accent-rgb),0.03)]'
                            : 'text-[var(--ms-text)]'
                        } hover:bg-[rgba(var(--ms-accent-rgb),0.09)]`
                      : 'text-[var(--ms-text-muted)]/35 hover:bg-[rgba(var(--ms-accent-rgb),0.04)]'
                  }`}
                >
                  <span>{d.getDate()}</span>
                  {ind && (ind.exam || ind.task || ind.event) && (
                    <span className="flex items-center gap-0.5 mt-0.5">
                      {ind.exam && (
                        <span
                          className={`h-1 w-1 rounded-full ${
                            isSelected ? 'bg-white' : 'bg-rose-500'
                          }`}
                        />
                      )}
                      {ind.task && (
                        <span
                          className={`h-1 w-1 rounded-full ${
                            isSelected ? 'bg-white/90' : 'bg-[var(--ms-electric)]'
                          }`}
                        />
                      )}
                      {ind.event && (
                        <span
                          className={`h-1 w-1 rounded-full ${
                            isSelected ? 'bg-emerald-200' : 'bg-emerald-500'
                          }`}
                        />
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Footer quick actions */}
          <div className="flex items-center justify-between pt-2 border-t border-[var(--ms-border-subtle)] text-[11px]">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCursor(now);
                onChange(toYyyyMmDd(now));
                setOpen(false);
              }}
              className="font-semibold text-[var(--ms-electric)] hover:underline"
            >
              {locale === 'en' ? 'Go to today' : locale === 'ca' ? 'Ves a avui' : 'Ir a hoy'}
            </button>
            {indicators && (
              <span className="text-[10px] text-[var(--ms-text-muted)]">
                {locale === 'en' ? 'Exams / Tasks / Events' : 'Exámenes · Tareas · Eventos'}
              </span>
            )}
          </div>
          </div>
        )}
      </FloatingPopoverPortal>
    </div>
  );
}
