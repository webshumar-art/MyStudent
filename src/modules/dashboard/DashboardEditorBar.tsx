import React from 'react';
import { Check, Columns, LayoutTemplate, Plus, RotateCcw, X } from 'lucide-react';
import {
  DASHBOARD_TEMPLATES,
  type DashboardTemplateId,
} from './widgetRegistry.ts';

interface DashboardEditorBarProps {
  templateId: DashboardTemplateId;
  columnsDesktop: 2 | 3 | 4;
  saving: boolean;
  onSelectTemplate: (templateId: DashboardTemplateId) => void;
  onChangeColumns: (cols: 2 | 3 | 4) => void;
  onOpenLibrary: () => void;
  onResetTemplate: () => void;
  onCancel: () => void;
  onSave: () => void;
}

export function DashboardEditorBar({
  templateId,
  columnsDesktop,
  saving,
  onSelectTemplate,
  onChangeColumns,
  onOpenLibrary,
  onResetTemplate,
  onCancel,
  onSave,
}: DashboardEditorBarProps) {
  return (
    <section
      aria-label="Editor de panel personalizable"
      className="ms-spotlight-glass rounded-[var(--ms-radius-card)] p-4 sm:p-5 space-y-3.5 border border-[rgba(var(--ms-accent-rgb),0.3)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="liquid-btn-primary w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0">
            <LayoutTemplate className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-[var(--ms-text)]">
              Personalizando Inicio
            </h2>
            <p className="text-xs text-[var(--ms-text-muted)]">
              Arrastra los bloques, ajusta el tamaño o cambia de plantilla.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenLibrary}
            className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[var(--ms-electric)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Añadir widget</span>
          </button>

          <button
            type="button"
            onClick={onResetTemplate}
            disabled={saving}
            className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.35)] disabled:opacity-50 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] disabled:opacity-50 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancelar</span>
          </button>

          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{saving ? 'Guardando...' : 'Guardar diseño'}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t ms-hairline">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ms-text-muted)] mr-1">
            Plantilla:
          </span>
          {DASHBOARD_TEMPLATES.map((tpl) => {
            const active = templateId === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onSelectTemplate(tpl.id)}
                title={tpl.description}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'liquid-btn-primary text-white'
                    : 'ms-surface-inset text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                }`}
              >
                {tpl.name}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Columns className="w-3.5 h-3.5 text-[var(--ms-text-muted)]" />
          <span className="text-xs text-[var(--ms-text-muted)]">Columnas:</span>
          {([2, 3, 4] as const).map((cols) => (
            <button
              key={cols}
              type="button"
              onClick={() => onChangeColumns(cols)}
              className={`rounded-lg px-2.5 py-1 text-xs font-mono font-semibold tabular-nums transition-colors ${
                columnsDesktop === cols
                  ? 'liquid-btn-primary text-white'
                  : 'ms-surface-inset text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
              }`}
            >
              {cols}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
