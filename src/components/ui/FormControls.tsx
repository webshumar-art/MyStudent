import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import {
  FloatingPopoverPortal,
  PORTAL_BASE_ZINDEX,
  useFloatingPopoverPosition,
} from './PortalLayer.tsx';

// ==================== BUTTON ====================
export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'ghost'
  | 'icon'
  | 'destructive'
  | 'floating';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    leftIcon,
    rightIcon,
    disabled,
    className = '',
    children,
    type = 'button',
    ...rest
  },
  ref
) {
  const isDisabled = Boolean(disabled || loading);

  const variantClasses: Record<ButtonVariant, string> = {
    primary: 'liquid-btn-primary text-white font-semibold',
    secondary:
      'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.40)] font-semibold',
    tertiary:
      'bg-[rgba(var(--ms-accent-rgb),0.10)] text-[var(--ms-electric)] border border-[rgba(var(--ms-accent-rgb),0.20)] hover:bg-[rgba(var(--ms-accent-rgb),0.16)] font-semibold',
    ghost:
      'bg-transparent text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] font-medium',
    icon:
      'ms-surface-inset text-[var(--ms-text-muted)] hover:text-[var(--ms-electric)] hover:border-[rgba(var(--ms-accent-rgb),0.38)] font-medium',
    destructive:
      'bg-rose-600 hover:bg-rose-700 text-white border border-rose-500/40 font-semibold shadow-sm',
    floating:
      'ms-spotlight-glass text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.40)] font-semibold shadow-lg',
  };

  const sizeClasses =
    variant === 'icon'
      ? size === 'sm'
        ? 'w-8 h-8 rounded-[var(--ms-radius-control)]'
        : size === 'lg'
        ? 'w-11 h-11 rounded-[var(--ms-radius-control)]'
        : 'w-9 h-9 rounded-[var(--ms-radius-control)]'
      : size === 'sm'
      ? 'px-3 py-2 min-h-[36px] text-xs rounded-[var(--ms-radius-control)]'
      : size === 'lg'
      ? 'px-5 py-3 min-h-[46px] text-sm rounded-[calc(var(--ms-radius-control)+2px)]'
      : 'px-4 py-2.5 min-h-[42px] text-xs rounded-[var(--ms-radius-control)]';

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] ${sizeClasses} ${variantClasses[variant]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </button>
  );
});

// ==================== INPUT / PASSWORD / SEARCH / TEXTAREA ====================
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  success?: string;
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  showCounter?: boolean;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    label,
    hint,
    error,
    success,
    leftIcon,
    rightSlot,
    showCounter = false,
    maxLength,
    value,
    required,
    disabled,
    readOnly,
    containerClassName = '',
    className = '',
    id,
    ...rest
  },
  ref
) {
  const autoId = useId();
  const inputId = id || autoId;
  const charCount = typeof value === 'string' ? value.length : 0;

  return (
    <div className={`space-y-1.5 ${containerClassName}`}>
      {label && (
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-[var(--ms-text)]"
          >
            {label}
            {required && <span className="text-rose-500 ml-0.5">*</span>}
          </label>
          {showCounter && maxLength && (
            <span className="text-[11px] font-mono tabular-nums text-[var(--ms-text-muted)]">
              {charCount}/{maxLength}
            </span>
          )}
        </div>
      )}

      <div
        className={`relative flex items-center ms-surface-inset rounded-[var(--ms-radius-control)] transition-all ${
          error
            ? 'border-rose-500/70 ring-2 ring-rose-500/15'
            : success
            ? 'border-emerald-500/70 ring-2 ring-emerald-500/15'
            : 'ms-accent-ring'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : ''} ${
          readOnly ? 'bg-[var(--ms-pearl)]' : ''
        }`}
      >
        {leftIcon && (
          <span className="pl-3.5 text-[var(--ms-text-muted)] shrink-0 flex items-center">
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          value={value}
          maxLength={maxLength}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={Boolean(error)}
          className={`w-full bg-transparent px-3.5 py-2.5 text-sm text-[var(--ms-text)] placeholder:text-[var(--ms-text-muted)]/60 focus:outline-none disabled:cursor-not-allowed ${
            leftIcon ? 'pl-2.5' : ''
          } ${rightSlot ? 'pr-2.5' : ''} ${className}`}
          {...rest}
        />
        {rightSlot && <span className="pr-2.5 shrink-0 flex items-center">{rightSlot}</span>}
      </div>

      {error ? (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : success ? (
        <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{success}</p>
      ) : hint ? (
        <p className="text-xs text-[var(--ms-text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
});

export const PasswordInput = React.forwardRef<HTMLInputElement, Omit<InputProps, 'type' | 'rightSlot'>>(
  function PasswordInput(props, ref) {
    const [visible, setVisible] = useState(false);
    return (
      <Input
        ref={ref}
        type={visible ? 'text' : 'password'}
        rightSlot={
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            className="p-1.5 rounded-lg text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)]"
          >
            {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        }
        {...props}
      />
    );
  }
);

export interface SearchInputProps extends Omit<InputProps, 'type' | 'leftIcon'> {
  onClear?: () => void;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { value, onClear, onChange, rightSlot, ...rest },
  ref
) {
  const hasValue = typeof value === 'string' && value.length > 0;
  return (
    <Input
      ref={ref}
      type="search"
      value={value}
      onChange={onChange}
      leftIcon={<Search className="w-4 h-4" />}
      rightSlot={
        rightSlot ||
        (hasValue && onClear ? (
          <button
            type="button"
            onClick={onClear}
            aria-label="Limpiar búsqueda"
            className="p-1 rounded-lg text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : undefined)
      }
      {...rest}
    />
  );
});

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  showCounter?: boolean;
  containerClassName?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  {
    label,
    hint,
    error,
    showCounter = false,
    maxLength,
    value,
    required,
    disabled,
    containerClassName = '',
    className = '',
    id,
    rows = 3,
    ...rest
  },
  ref
) {
  const autoId = useId();
  const textareaId = id || autoId;
  const charCount = typeof value === 'string' ? value.length : 0;

  return (
    <div className={`space-y-1.5 ${containerClassName}`}>
      {label && (
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={textareaId}
            className="block text-xs font-semibold text-[var(--ms-text)]"
          >
            {label}
            {required && <span className="text-rose-500 ml-0.5">*</span>}
          </label>
          {showCounter && maxLength && (
            <span className="text-[11px] font-mono tabular-nums text-[var(--ms-text-muted)]">
              {charCount}/{maxLength}
            </span>
          )}
        </div>
      )}
      <textarea
        ref={ref}
        id={textareaId}
        rows={rows}
        value={value}
        maxLength={maxLength}
        required={required}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className={`w-full ms-surface-inset rounded-[var(--ms-radius-control)] px-3.5 py-2.5 text-sm text-[var(--ms-text)] placeholder:text-[var(--ms-text-muted)]/60 focus:outline-none ms-accent-ring disabled:opacity-60 ${
          error ? 'border-rose-500/70 ring-2 ring-rose-500/15' : ''
        } ${className}`}
        {...rest}
      />
      {error ? (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : hint ? (
        <p className="text-xs text-[var(--ms-text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
});

// ==================== CUSTOM SELECT & COMBOBOX & MULTISELECT ====================
export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  group?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export function Select({
  value,
  onChange,
  options,
  label,
  placeholder = 'Seleccionar...',
  hint,
  error,
  disabled = false,
  required = false,
  className = '',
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
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);
  const coords = useFloatingPopoverPosition(open, triggerRef, { matchAnchorWidth: true, minWidth: 180 });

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

  const groups = useMemo(() => {
    const map = new Map<string, SelectOption[]>();
    for (const opt of options) {
      const key = opt.group || '';
      const arr = map.get(key) || [];
      arr.push(opt);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [options]);

  return (
    <div ref={rootRef} className={`relative space-y-1.5 ${className}`}>
      {label && (
        <label className="block text-xs font-semibold text-[var(--ms-text)]">
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </label>
      )}

      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`w-full flex items-center justify-between gap-2 ms-surface-inset rounded-[var(--ms-radius-control)] px-3.5 py-2.5 text-sm text-left transition-all disabled:opacity-55 disabled:cursor-not-allowed ${
          open
            ? 'border-[var(--ms-electric)] ring-2 ring-[rgba(var(--ms-accent-rgb),0.18)]'
            : error
            ? 'border-rose-500/70'
            : ''
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {selected?.icon && <span className="shrink-0">{selected.icon}</span>}
          <span
            className={`truncate ${
              selected ? 'text-[var(--ms-text)] font-medium' : 'text-[var(--ms-text-muted)]'
            }`}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[var(--ms-text-muted)] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <FloatingPopoverPortal open={open && Boolean(coords)}>
        {coords && (
          <div
            ref={popoverRef}
            role="listbox"
            style={{
              position: 'fixed',
              zIndex: PORTAL_BASE_ZINDEX.popover,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              top: coords.placement === 'bottom' ? `${coords.top}px` : undefined,
              bottom:
                coords.placement === 'top' ? `${window.innerHeight - coords.top}px` : undefined,
            }}
            className="max-h-64 overflow-y-auto overscroll-contain ms-spotlight-glass rounded-2xl p-1.5 space-y-1 shadow-2xl"
          >
            {groups.map(([groupName, items]) => (
              <div key={groupName || '_default'}>
                {groupName && (
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--ms-text-muted)]">
                    {groupName}
                  </div>
                )}
                {items.map((opt) => {
                  const isSelected = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={opt.disabled}
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs transition-colors disabled:opacity-45 ${
                        isSelected
                          ? 'bg-[rgba(var(--ms-accent-rgb),0.14)] text-[var(--ms-electric)] font-semibold'
                          : 'text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.07)]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                        <span className="min-w-0">
                          <span className="block truncate">{opt.label}</span>
                          {opt.description && (
                            <span className="block text-[11px] text-[var(--ms-text-muted)] truncate">
                              {opt.description}
                            </span>
                          )}
                        </span>
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-[var(--ms-electric)]" />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </FloatingPopoverPortal>

      {error ? (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : hint ? (
        <p className="text-xs text-[var(--ms-text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

export function Combobox({
  value,
  onChange,
  options,
  label,
  placeholder = 'Buscar o seleccionar...',
  searchPlaceholder = 'Filtrar opciones...',
  emptyText = 'Sin coincidencias',
  disabled = false,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  label?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);
  const coords = useFloatingPopoverPosition(open, triggerRef, { matchAnchorWidth: true, minWidth: 220 });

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.description && o.description.toLowerCase().includes(q))
    );
  }, [options, query]);

  return (
    <div ref={rootRef} className={`relative space-y-1.5 ${className}`}>
      {label && <label className="block text-xs font-semibold text-[var(--ms-text)]">{label}</label>}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 ms-surface-inset rounded-[var(--ms-radius-control)] px-3.5 py-2.5 text-sm text-left"
      >
        <span className={`truncate ${selected ? 'text-[var(--ms-text)] font-medium' : 'text-[var(--ms-text-muted)]'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 text-[var(--ms-text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <FloatingPopoverPortal open={open && Boolean(coords)}>
        {coords && (
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              zIndex: PORTAL_BASE_ZINDEX.popover,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              top: coords.placement === 'bottom' ? `${coords.top}px` : undefined,
              bottom:
                coords.placement === 'top' ? `${window.innerHeight - coords.top}px` : undefined,
            }}
            className="ms-spotlight-glass rounded-2xl p-2 space-y-2 shadow-2xl"
          >
            <SearchInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onClear={() => setQuery('')}
              placeholder={searchPlaceholder}
              autoFocus
            />
            <div className="max-h-52 overflow-y-auto overscroll-contain space-y-0.5">
              {filtered.length === 0 ? (
                <p className="px-3 py-3 text-xs text-center text-[var(--ms-text-muted)]">{emptyText}</p>
              ) : (
                filtered.map((opt) => {
                  const active = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                        setQuery('');
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs ${
                        active
                          ? 'bg-[rgba(var(--ms-accent-rgb),0.14)] text-[var(--ms-electric)] font-semibold'
                          : 'text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.07)]'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </FloatingPopoverPortal>
    </div>
  );
}

export function MultiSelect({
  values,
  onChange,
  options,
  label,
  placeholder = 'Seleccionar opciones...',
  className = '',
}: {
  values: string[];
  onChange: (next: string[]) => void;
  options: SelectOption[];
  label?: string;
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const coords = useFloatingPopoverPosition(open, triggerRef, { matchAnchorWidth: true, minWidth: 200 });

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

  const toggle = (val: string) => {
    if (values.includes(val)) onChange(values.filter((v) => v !== val));
    else onChange([...values, val]);
  };

  const selectedLabels = options.filter((o) => values.includes(o.value));

  return (
    <div ref={rootRef} className={`relative space-y-1.5 ${className}`}>
      {label && <label className="block text-xs font-semibold text-[var(--ms-text)]">{label}</label>}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 ms-surface-inset rounded-[var(--ms-radius-control)] px-3.5 py-2.5 text-sm text-left"
      >
        <span className="truncate text-[var(--ms-text)]">
          {selectedLabels.length === 0 ? (
            <span className="text-[var(--ms-text-muted)]">{placeholder}</span>
          ) : selectedLabels.length <= 2 ? (
            selectedLabels.map((s) => s.label).join(', ')
          ) : (
            `${selectedLabels.length} seleccionados`
          )}
        </span>
        <ChevronDown className={`w-4 h-4 text-[var(--ms-text-muted)] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <FloatingPopoverPortal open={open && Boolean(coords)}>
        {coords && (
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              zIndex: PORTAL_BASE_ZINDEX.popover,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              top: coords.placement === 'bottom' ? `${coords.top}px` : undefined,
              bottom:
                coords.placement === 'top' ? `${window.innerHeight - coords.top}px` : undefined,
            }}
            className="max-h-60 overflow-y-auto overscroll-contain ms-spotlight-glass rounded-2xl p-1.5 space-y-0.5 shadow-2xl"
          >
            {options.map((opt) => {
              const checked = values.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggle(opt.value)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs ${
                    checked
                      ? 'bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-electric)] font-semibold'
                      : 'text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.06)]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                      checked
                        ? 'bg-[var(--ms-electric)] border-[var(--ms-electric)] text-white'
                        : 'border-[var(--ms-border)]'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </FloatingPopoverPortal>
    </div>
  );
}

// ==================== CHECKBOX / SWITCH / RADIO / SEGMENTED ====================
export function Checkbox({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex items-start gap-2.5 text-left disabled:opacity-50 group"
    >
      <span
        className={`mt-0.5 w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
          checked
            ? 'bg-[var(--ms-electric)] border-[var(--ms-electric)] text-white'
            : 'border-[var(--ms-border)] bg-[var(--ms-surface-solid)] group-hover:border-[var(--ms-electric)]'
        }`}
      >
        {checked && <Check className="w-3 h-3" />}
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-[var(--ms-text)]">{label}</span>
        {description && (
          <span className="block text-[11px] text-[var(--ms-text-muted)] mt-0.5">
            {description}
          </span>
        )}
      </span>
    </button>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      {(label || description) && (
        <div className="min-w-0">
          {label && <p className="text-xs font-semibold text-[var(--ms-text)]">{label}</p>}
          {description && <p className="text-[11px] text-[var(--ms-text-muted)]">{description}</p>}
        </div>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${
          checked
            ? 'bg-[var(--ms-electric)] border-[var(--ms-electric)]'
            : 'bg-slate-200 dark:bg-slate-700 border-[var(--ms-border-subtle)]'
        }`}
      >
        <span
          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  className = '',
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: React.ReactNode; icon?: React.ReactNode }>;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={`inline-flex flex-wrap items-center gap-1 p-1 ms-surface-inset rounded-[calc(var(--ms-radius-control)+4px)] ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-[var(--ms-radius-control)] font-semibold transition-all ${
              size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
            } ${
              active
                ? 'liquid-btn-primary text-white shadow-xs'
                : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
