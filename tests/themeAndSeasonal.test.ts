import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APPEARANCE_PREFERENCES,
  THEME_PRESETS,
  isValidHexColor,
  sanitizeAppearancePreferences,
} from '../src/types/appearance.ts';
import {
  SEASONAL_EXPERIENCES,
  detectMadridSeasonalId,
  getMadridDateParts,
  resolveActiveSeasonalExperience,
} from '../src/lib/seasonalEngine.ts';
import { normalizePrivacySettings } from '../src/services/privacy-legal.ts';

test('THEME_PRESETS exposes all 6 themes with valid dark/light modes and hex accents', () => {
  assert.equal(THEME_PRESETS.length, 6);
  const byId = new Map(THEME_PRESETS.map((t) => [t.id, t]));

  for (const id of [
    'soft-liquid',
    'midnight',
    'lavender',
    'neon-future',
    'warm-minimal',
    'nature',
  ] as const) {
    const preset = byId.get(id);
    assert.ok(preset, `Missing theme preset ${id}`);
    assert.ok(isValidHexColor(preset.defaultAccent), `Invalid accent for ${id}`);
  }

  assert.equal(byId.get('soft-liquid')?.isDark, false);
  assert.equal(byId.get('lavender')?.isDark, false);
  assert.equal(byId.get('warm-minimal')?.isDark, false);
  assert.equal(byId.get('nature')?.isDark, false);
  assert.equal(byId.get('midnight')?.isDark, true);
  assert.equal(byId.get('neon-future')?.isDark, true);
});

test('sanitizeAppearancePreferences clamps bounds, validates colors, and preserves base values', () => {
  const clamped = sanitizeAppearancePreferences({
    themeId: 'midnight',
    accentColor: '#3b82f6',
    glassIntensity: 3,
    shadowIntensity: 180,
    radiusScale: 'soft',
    density: 'compact',
    seasonalMode: 'manual',
    seasonalOverride: 'reyes',
    effectsEnabled: false,
    reduceMotion: true,
    seasonalComplementManualTheme: false,
  });

  assert.equal(clamped.themeId, 'midnight');
  assert.equal(clamped.accentColor, '#3B82F6');
  assert.equal(clamped.glassIntensity, 15);
  assert.equal(clamped.shadowIntensity, 100);
  assert.equal(clamped.radiusScale, 'soft');
  assert.equal(clamped.density, 'compact');
  assert.equal(clamped.seasonalMode, 'manual');
  assert.equal(clamped.seasonalOverride, 'reyes');
  assert.equal(clamped.effectsEnabled, false);
  assert.equal(clamped.reduceMotion, true);
  assert.equal(clamped.seasonalComplementManualTheme, false);

  const fallback = sanitizeAppearancePreferences(
    {
      themeId: 'invalid-theme' as never,
      accentColor: 'not-a-color',
      glassIntensity: 999,
      shadowIntensity: -12,
      radiusScale: 'round' as never,
      density: 'huge' as never,
      seasonalMode: 'always' as never,
      seasonalOverride: 'unknown-season' as never,
    },
    { ...DEFAULT_APPEARANCE_PREFERENCES, themeId: 'nature', accentColor: '#059669' }
  );

  assert.equal(fallback.themeId, 'nature');
  assert.equal(fallback.accentColor, '#059669');
  assert.equal(fallback.glassIntensity, 100);
  assert.equal(fallback.shadowIntensity, 0);
  assert.equal(fallback.radiusScale, DEFAULT_APPEARANCE_PREFERENCES.radiusScale);
  assert.equal(fallback.density, DEFAULT_APPEARANCE_PREFERENCES.density);
  assert.equal(fallback.seasonalMode, DEFAULT_APPEARANCE_PREFERENCES.seasonalMode);
  assert.equal(fallback.seasonalOverride, null);
});

test('normalizePrivacySettings preserves existing appearance when privacy fields update', () => {
  const savedAppearance = sanitizeAppearancePreferences({
    themeId: 'lavender',
    accentColor: '#7C3AED',
    glassIntensity: 84,
  });

  const updated = normalizePrivacySettings(
    { showBioPublicly: false, highPrivacyMode: true },
    'TEEN_14_17',
    savedAppearance
  );

  assert.deepEqual(updated.appearance, savedAppearance);
});

test('getMadridDateParts handles Europe/Madrid timezone rollover accurately', () => {
  // 2026-12-30 23:30 UTC is 2026-12-31 00:30 CET in Europe/Madrid
  const rollover = getMadridDateParts(new Date('2026-12-30T23:30:00Z'));
  assert.equal(rollover.isoDate, '2026-12-31');
  assert.equal(rollover.month, 12);
  assert.equal(rollover.day, 31);
});

test('detectMadridSeasonalId covers all 11 seasonal windows in Europe/Madrid', () => {
  assert.equal(Object.keys(SEASONAL_EXPERIENCES).length, 11);

  assert.equal(detectMadridSeasonalId(new Date('2026-12-14T12:00:00Z')), 'christmas');
  assert.equal(detectMadridSeasonalId(new Date('2026-12-31T12:00:00Z')), 'new-year');
  assert.equal(detectMadridSeasonalId(new Date('2027-01-01T12:00:00Z')), 'new-year');
  assert.equal(detectMadridSeasonalId(new Date('2026-01-05T12:00:00Z')), 'reyes');
  assert.equal(detectMadridSeasonalId(new Date('2026-02-14T12:00:00Z')), 'valentine');
  assert.equal(detectMadridSeasonalId(new Date('2026-10-31T12:00:00Z')), 'halloween');
  assert.equal(detectMadridSeasonalId(new Date('2026-09-05T12:00:00Z')), 'back-to-school');
  assert.equal(detectMadridSeasonalId(new Date('2026-06-15T12:00:00Z')), 'end-of-term');
  assert.equal(detectMadridSeasonalId(new Date('2026-11-28T12:00:00Z')), 'exam-week');
  assert.equal(detectMadridSeasonalId(new Date('2026-03-15T12:00:00Z')), 'exam-week');
  assert.equal(detectMadridSeasonalId(new Date('2026-05-25T12:00:00Z')), 'exam-week');
  assert.equal(detectMadridSeasonalId(new Date('2026-04-15T12:00:00Z')), 'spring');
  assert.equal(detectMadridSeasonalId(new Date('2026-07-15T12:00:00Z')), 'summer');
  assert.equal(detectMadridSeasonalId(new Date('2026-10-10T12:00:00Z')), 'autumn');
});

test('resolveActiveSeasonalExperience honors off, manual override, and complement-theme toggle', () => {
  const refDate = new Date('2026-12-14T12:00:00Z');

  const off = resolveActiveSeasonalExperience(
    {
      themeId: 'soft-liquid',
      seasonalMode: 'off',
      seasonalOverride: 'christmas',
      seasonalComplementManualTheme: true,
    },
    refDate
  );
  assert.equal(off.active, false);
  assert.equal(off.source, 'off');
  assert.equal(off.seasonId, null);

  const manual = resolveActiveSeasonalExperience(
    {
      themeId: 'midnight',
      seasonalMode: 'manual',
      seasonalOverride: 'halloween',
      seasonalComplementManualTheme: false,
    },
    refDate
  );
  assert.equal(manual.active, true);
  assert.equal(manual.source, 'manual');
  assert.equal(manual.seasonId, 'halloween');

  const suppressedOnCustomTheme = resolveActiveSeasonalExperience(
    {
      themeId: 'lavender',
      seasonalMode: 'auto',
      seasonalOverride: null,
      seasonalComplementManualTheme: false,
    },
    refDate
  );
  assert.equal(suppressedOnCustomTheme.active, false);
  assert.equal(suppressedOnCustomTheme.source, 'off');

  const complementedOnCustomTheme = resolveActiveSeasonalExperience(
    {
      themeId: 'lavender',
      seasonalMode: 'auto',
      seasonalOverride: null,
      seasonalComplementManualTheme: true,
    },
    refDate
  );
  assert.equal(complementedOnCustomTheme.active, true);
  assert.equal(complementedOnCustomTheme.source, 'auto');
  assert.equal(complementedOnCustomTheme.seasonId, 'christmas');
});
