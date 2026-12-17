import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, X } from 'lucide-react';
import {
  FloatingPopoverPortal,
  PORTAL_BASE_ZINDEX,
  useFloatingPopoverPosition,
} from './PortalLayer.tsx';

const QUICK_HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
const QUICK_MINUTES = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];

export function TimePicker({
  value,
  onChange,
  label,
  placeholder = 'Seleccionar hora...',
  required = false,
  disabled = false,
  allowClear = false,
}: {
  value: string;
  onChange: (hhmm: string) => void;
  label?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  allowClear?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const coords = useFloatingPopoverPosition(open, triggerRef, {
    matchAnchorWidth: false,
    minWidth: 256,
    preferredHeight: 280,
  });

  const [selectedHour, selectedMinute] = useMemo(() => {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((value || '').trim());
    return match ? [match[1], match[2]] : ['09', '00'];
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const setHour = (hh: string) => onChange(`${hh}:${selectedMinute}`);
  const setMinute = (mm: string) => onChange(`${selectedHour}:${mm}`);

  return (
    <div ref={rootRef} className="relative">
      {label && (
        <label className="block text-xs font-semibold text-[var(--ms-text)] mb-1.5">
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </label>
      )}

      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 ms-surface-inset rounded-[var(--ms-radius-control)] px-3.5 py-2.5 text-sm text-left disabled:opacity-55"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Clock className="w-4 h-4 text-[var(--ms-electric)] shrink-0" />
          <span
            className={`font-mono tabular-nums ${
              value ? 'text-[var(--ms-text)] font-semibold' : 'text-[var(--ms-text-muted)]'
            }`}
          >
            {value || placeholder}
          </span>
        </span>
        {allowClear && value && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Limpiar hora"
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

      <FloatingPopoverPortal open={open && Boolean(coords)}>
        {coords && (
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              zIndex: PORTAL_BASE_ZINDEX.popover,
              left: `${coords.left}px`,
              top: coords.placement === 'bottom' ? `${coords.top}px` : undefined,
              bottom:
                coords.placement === 'top' ? `${window.innerHeight - coords.top}px` : undefined,
            }}
            className="w-64 ms-spotlight-glass rounded-2xl p-3 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--ms-text-muted)]">
              <span>Hora</span>
              <span className="font-mono tabular-nums text-[var(--ms-electric)]">
                {selectedHour}:{selectedMinute}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="max-h-44 overflow-y-auto overscroll-contain space-y-1 pr-1">
                {QUICK_HOURS.map((hh) => (
                  <button
                    key={hh}
                    type="button"
                    onClick={() => setHour(hh)}
                    className={`w-full rounded-lg py-1 text-xs font-mono tabular-nums transition-colors ${
                      hh === selectedHour
                        ? 'liquid-btn-primary text-white font-bold'
                        : 'text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)]'
                    }`}
                  >
                    {hh}h
                  </button>
                ))}
              </div>
              <div className="max-h-44 overflow-y-auto overscroll-contain space-y-1 pr-1">
                {QUICK_MINUTES.map((mm) => (
                  <button
                    key={mm}
                    type="button"
                    onClick={() => {
                      setMinute(mm);
                      setOpen(false);
                    }}
                    className={`w-full rounded-lg py-1 text-xs font-mono tabular-nums transition-colors ${
                      mm === selectedMinute
                        ? 'liquid-btn-primary text-white font-bold'
                        : 'text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)]'
                    }`}
                  >
                    :{mm}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1 pt-2 border-t border-[var(--ms-border-subtle)]">
              {['08:00', '09:00', '11:30', '16:00', '18:30'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    onChange(preset);
                    setOpen(false);
                  }}
                  className="px-2 py-1 rounded-lg text-[11px] font-mono tabular-nums ms-surface-inset text-[var(--ms-text-muted)] hover:text-[var(--ms-electric)]"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        )}
      </FloatingPopoverPortal>
    </div>
  );
}
