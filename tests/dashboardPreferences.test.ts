import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DASHBOARD_TEMPLATES,
  WIDGET_CATALOG,
  WIDGET_CATEGORY_LABELS,
  buildTemplateWidgets,
  getDefaultPreferences,
  sanitizeDashboardPreferences,
} from '../src/modules/dashboard/widgetRegistry.ts';

test('Dashboard templates cover all 6 presets and contain valid widgets', () => {
  assert.equal(DASHBOARD_TEMPLATES.length, 6);
  const ids = new Set(DASHBOARD_TEMPLATES.map((t) => t.id));
  for (const required of ['default', 'study', 'productivity', 'minimalist', 'social', 'custom'] as const) {
    assert.ok(ids.has(required), `Missing template ${required}`);
    const built = buildTemplateWidgets(required);
    assert.ok(built.length >= 4, `Template ${required} should have at least 4 widgets`);
  }
});

test('Widget catalog covers all 6 categories', () => {
  const categories = new Set(WIDGET_CATALOG.map((w) => w.category));
  for (const cat of Object.keys(WIDGET_CATEGORY_LABELS)) {
    assert.ok(categories.has(cat as never), `Missing category ${cat}`);
  }
});

test('sanitizeDashboardPreferences strips unknown widgets, invalid sizes, and invalid columns', () => {
  const clean = sanitizeDashboardPreferences({
    templateId: 'unknown_tpl',
    columnsDesktop: 99,
    widgets: [
      { instanceId: 'a', widgetId: 'not_a_real_widget', size: 'sm', visible: true },
      { instanceId: 'b', widgetId: 'pending_tasks', size: 'mega', visible: true },
      { instanceId: 'b', widgetId: 'pending_tasks', size: 'md', visible: true },
    ],
  });

  assert.equal(clean.templateId, 'custom');
  assert.equal(clean.columnsDesktop, 3);
  assert.equal(clean.widgets.length, 2);
  assert.equal(clean.widgets[0].widgetId, 'pending_tasks');
  assert.equal(clean.widgets[0].size, 'lg'); // default for pending_tasks when size invalid
  assert.notEqual(clean.widgets[0].instanceId, clean.widgets[1].instanceId);

  const def = getDefaultPreferences('minimalist');
  assert.equal(def.columnsDesktop, 2);
});
