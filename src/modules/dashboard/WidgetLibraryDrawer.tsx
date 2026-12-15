import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { GlassModal } from '../../components/ui/LiquidPrimitives.tsx';
import {
  WIDGET_CATALOG,
  WIDGET_CATEGORY_LABELS,
  type DashboardWidgetId,
  type WidgetCategory,
} from './widgetRegistry.ts';

interface WidgetLibraryDrawerProps {
  open: boolean;
  activeWidgetIds: Set<DashboardWidgetId>;
  onAddWidget: (widgetId: DashboardWidgetId) => void;
  onClose: () => void;
}

const CATEGORIES: Array<'all' | WidgetCategory> = [
  'all',
  'academic',
  'ai',
  'social',
  'gamification',
  'entertainment',
  'system',
];

export function WidgetLibraryDrawer({
  open,
  activeWidgetIds,
  onAddWidget,
  onClose,
}: WidgetLibraryDrawerProps) {
  const [category, setCategory] = useState<'all' | WidgetCategory>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WIDGET_CATALOG.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        WIDGET_CATEGORY_LABELS[item.category].toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      title="Biblioteca de widgets"
      subtitle="Añade bloques reales de estudio, IA, comunidad, gamificación o entretenimiento."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--ms-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar widget (exámenes, IA, música, clasificación...)"
            className="w-full rounded-2xl ms-surface-inset pl-10 pr-4 py-2.5 text-xs text-[var(--ms-text)] placeholder:text-[var(--ms-text-muted)] focus:outline-none focus:ring-2 focus:ring-[rgba(var(--ms-accent-rgb),0.35)]"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'liquid-btn-primary text-white'
                    : 'ms-surface-inset text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                }`}
              >
                {cat === 'all' ? 'Todos' : WIDGET_CATEGORY_LABELS[cat]}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[52vh] overflow-y-auto pr-1">
          {filtered.map((widget) => {
            const alreadyActive = activeWidgetIds.has(widget.id);
            return (
              <div
                key={widget.id}
                className="ms-surface-inset rounded-2xl p-3.5 flex flex-col justify-between gap-3"
              >
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ms-electric)]">
                    {WIDGET_CATEGORY_LABELS[widget.category]}
                  </p>
                  <h4 className="font-display text-sm font-bold text-[var(--ms-text)] mt-0.5">
                    {widget.title}
                  </h4>
                  <p className="text-xs text-[var(--ms-text-muted)] mt-1 leading-relaxed">
                    {widget.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onAddWidget(widget.id)}
                  className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-semibold transition-colors ${
                    alreadyActive
                      ? 'ms-surface text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)]'
                      : 'liquid-btn-primary text-white'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{alreadyActive ? 'Añadir otro' : 'Añadir al panel'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </GlassModal>
  );
}
