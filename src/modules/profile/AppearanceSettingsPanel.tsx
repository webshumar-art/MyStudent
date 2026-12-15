import {
  CalendarHeart,
  Check,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import {
  ACCENT_SWATCHES,
  THEME_PRESETS,
  type DensityScale,
  type RadiusScale,
  type SeasonalMode,
} from '../../types/appearance.ts';
import { SEASONAL_EXPERIENCES } from '../../lib/seasonalEngine.ts';
import { Button, SegmentedControl, Switch } from '../../components/ui/FormControls.tsx';

const SEASON_LIST = Object.values(SEASONAL_EXPERIENCES);

export function AppearanceSettingsPanel() {
  const {
    preferences,
    activeTheme,
    activeSeason,
    saving,
    lastSavedAt,
    setThemeId,
    updatePreferences,
    resetPreferences,
  } = useTheme();

  return (
    <div className="space-y-6">
      {/* Header & Live Preview Stage */}
      <section className="ms-surface rounded-[var(--ms-radius-card)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ms-electric)]">
              <Palette className="w-4 h-4" />
              <span>MyStudent Themes · Personalización</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--ms-text)]">
              Apariencia y experiencias visuales
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ms-text-muted)]">
              Cambia de atmósfera al instante con contraste calibrado y sincronización automática en tu cuenta.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-[11px] font-medium text-[var(--ms-text-muted)] tabular-nums">
              {saving
                ? 'Guardando preferencias...'
                : lastSavedAt
                ? 'Sincronizado en tu cuenta'
                : `Tema activo: ${activeTheme.name}`}
            </span>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
              onClick={resetPreferences}
            >
              Restablecer
            </Button>
          </div>
        </div>

        {/* Live Theme & Season Preview Stage */}
        <div className="ms-surface-inset rounded-2xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-5 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ms-electric)]">
              Vista previa en tiempo real
            </p>
            <p className="font-display text-base font-bold text-[var(--ms-text)]">
              {activeTheme.name}
              {activeSeason.active && activeSeason.definition
                ? ` · ${activeSeason.definition.name}`
                : ''}
            </p>
            <p className="text-xs text-[var(--ms-text-muted)]">
              Cristal {preferences.glassIntensity}% · Sombras {preferences.shadowIntensity}% · Densidad{' '}
              {preferences.density === 'compact'
                ? 'compacta'
                : preferences.density === 'spacious'
                ? 'amplia'
                : 'cómoda'}
            </p>
          </div>
          <div className="lg:col-span-7 ms-surface rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-9 h-9 rounded-[var(--ms-radius-control)] flex items-center justify-center text-white shrink-0"
                style={{ backgroundColor: preferences.accentColor }}
              >
                <Sparkles className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--ms-text)] truncate">
                  Sesión de estudio · Hoy
                </p>
                <p className="text-[11px] text-[var(--ms-text-muted)] truncate">
                  Superficies Liquid Glass y contraste adaptativo activos
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="ms-surface-inset px-2.5 py-1.5 rounded-[var(--ms-radius-control)] text-[11px] font-medium text-[var(--ms-text)]">
                Horario
              </span>
              <span className="liquid-btn-primary px-3 py-1.5 rounded-[var(--ms-radius-control)] text-[11px] font-semibold text-white">
                Continuar
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 1. Theme Presets Grid */}
      <section className="ms-surface rounded-[var(--ms-radius-card)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-[var(--ms-text)]">
              Temas de interfaz (6 estilos oficiales)
            </h3>
            <p className="text-xs text-[var(--ms-text-muted)]">
              Cada tema redefine fondos, tarjetas, botones, bordes, controles y contraste.
            </p>
          </div>
          <span className="text-xs font-semibold text-[var(--ms-electric)]">
            {activeTheme.isDark ? 'Modo oscuro calibrado' : 'Modo claro luminoso'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {THEME_PRESETS.map((preset) => {
            const selected = preferences.themeId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setThemeId(preset.id)}
                className={`group rounded-2xl p-3.5 text-left transition-all border ${
                  selected
                    ? 'border-[var(--ms-electric)] ring-2 ring-[rgba(var(--ms-accent-rgb),0.22)] ms-spotlight-glass'
                    : 'border-[var(--ms-border-subtle)] ms-surface-inset hover:border-[rgba(var(--ms-accent-rgb),0.45)]'
                }`}
              >
                {/* Miniature visual theme preview */}
                <div
                  className="h-24 w-full rounded-xl p-2.5 mb-3 flex flex-col justify-between border overflow-hidden relative"
                  style={{
                    backgroundColor: preset.preview.bg,
                    borderColor: preset.preview.accentSoft,
                    color: preset.preview.text,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-4 h-4 rounded-md inline-block"
                        style={{ backgroundColor: preset.preview.accent }}
                      />
                      <span
                        className="h-2 w-14 rounded-full opacity-75"
                        style={{ backgroundColor: preset.preview.text }}
                      />
                    </div>
                    {selected && (
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center text-white"
                        style={{ backgroundColor: preset.preview.accent }}
                      >
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div
                      className="col-span-2 h-9 rounded-lg p-1.5 flex flex-col justify-between border"
                      style={{
                        backgroundColor: preset.preview.surface,
                        borderColor: preset.preview.accentSoft,
                      }}
                    >
                      <span
                        className="h-1.5 w-10 rounded-full opacity-60"
                        style={{ backgroundColor: preset.preview.text }}
                      />
                      <span
                        className="h-2 w-12 rounded-md"
                        style={{ backgroundColor: preset.preview.accent }}
                      />
                    </div>
                    <div
                      className="h-9 rounded-lg border"
                      style={{
                        backgroundColor: preset.preview.accentSoft,
                        borderColor: preset.preview.accentSoft,
                      }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <p className="font-display text-sm font-bold text-[var(--ms-text)]">
                    {preset.name}
                  </p>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ms-text-muted)]">
                    {preset.isDark ? 'Oscuro' : 'Claro'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--ms-text-muted)] line-clamp-2">
                  {preset.subtitle}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Advanced Customization */}
      <section className="ms-surface rounded-[var(--ms-radius-card)] p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[var(--ms-electric)]" />
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-[var(--ms-text)]">
              Personalización avanzada
            </h3>
            <p className="text-xs text-[var(--ms-text-muted)]">
              Ajustes con límites seguros para preservar legibilidad y contraste AA en todo momento.
            </p>
          </div>
        </div>

        {/* Accent color swatches */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[var(--ms-text)]">
              Color de acento principal
            </label>
            <span className="text-xs font-mono tabular-nums text-[var(--ms-text-muted)]">
              {preferences.accentColor}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {ACCENT_SWATCHES.map((swatch) => {
              const active = preferences.accentColor.toUpperCase() === swatch.hex.toUpperCase();
              return (
                <button
                  key={swatch.id}
                  type="button"
                  title={swatch.label}
                  onClick={() => updatePreferences({ accentColor: swatch.hex })}
                  className={`inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-medium ms-surface-inset transition-all ${
                    active ? 'ring-2 ring-[var(--ms-electric)] font-semibold' : ''
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-white/50 shadow-xs shrink-0"
                    style={{ backgroundColor: swatch.hex }}
                  />
                  <span className="text-[var(--ms-text)]">{swatch.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sliders: Glass & Shadow */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-[var(--ms-border-subtle)]">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--ms-text)]">
                Transparencia y desenfoque Liquid Glass
              </span>
              <span className="font-mono tabular-nums text-[var(--ms-electric)]">
                {preferences.glassIntensity}%
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              value={preferences.glassIntensity}
              onChange={(e) => updatePreferences({ glassIntensity: Number(e.target.value) })}
              className="w-full accent-[var(--ms-electric)] cursor-pointer"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--ms-text)]">Profundidad de sombras</span>
              <span className="font-mono tabular-nums text-[var(--ms-electric)]">
                {preferences.shadowIntensity}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={preferences.shadowIntensity}
              onChange={(e) => updatePreferences({ shadowIntensity: Number(e.target.value) })}
              className="w-full accent-[var(--ms-electric)] cursor-pointer"
            />
          </div>
        </div>

        {/* Radius & Density Segmented Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-[var(--ms-border-subtle)]">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--ms-text)]">Redondeado de interfaz</p>
            <SegmentedControl<RadiusScale>
              value={preferences.radiusScale}
              onChange={(radiusScale) => updatePreferences({ radiusScale })}
              options={[
                { value: 'sharp', label: 'Definido' },
                { value: 'balanced', label: 'Equilibrado' },
                { value: 'soft', label: 'Suave' },
              ]}
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--ms-text)]">Densidad visual</p>
            <SegmentedControl<DensityScale>
              value={preferences.density}
              onChange={(density) => updatePreferences({ density })}
              options={[
                { value: 'compact', label: 'Compacto' },
                { value: 'comfortable', label: 'Cómodo' },
                { value: 'spacious', label: 'Amplio' },
              ]}
            />
          </div>
        </div>

        {/* Effects & Motion toggles */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[var(--ms-border-subtle)]">
          <div className="ms-surface-inset rounded-2xl p-3.5">
            <Switch
              checked={preferences.effectsEnabled}
              onChange={(effectsEnabled) => updatePreferences({ effectsEnabled })}
              label="Efectos visuales y desenfoque"
              description="Activa brillo cristalino, desenfoque de fondo y capas ambientales."
            />
          </div>
          <div className="ms-surface-inset rounded-2xl p-3.5">
            <Switch
              checked={preferences.reduceMotion}
              onChange={(reduceMotion) => updatePreferences({ reduceMotion })}
              label="Reducir animaciones"
              description="Minimiza transiciones y desactiva partículas decorativas."
            />
          </div>
        </div>
      </section>

      {/* 3. MyStudent Seasonal Experiences */}
      <section className="ms-surface rounded-[var(--ms-radius-card)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CalendarHeart className="w-5 h-5 text-[var(--ms-electric)] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-[var(--ms-text)]">
                MyStudent Seasonal Experiences
              </h3>
              <p className="text-xs text-[var(--ms-text-muted)]">
                Ambientación estacional automática según fecha en horario de Madrid (
                <span className="font-mono tabular-nums">{activeSeason.madridIsoDate}</span>).
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ms-electric)]">
              <Sparkles className="w-3.5 h-3.5" />
              {activeSeason.active && activeSeason.definition
                ? `${activeSeason.definition.name} (${
                    activeSeason.source === 'manual' ? 'Manual' : 'Automático'
                  })`
                : 'Desactivado'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <SegmentedControl<SeasonalMode>
            value={preferences.seasonalMode}
            onChange={(seasonalMode) =>
              updatePreferences({
                seasonalMode,
                seasonalOverride:
                  seasonalMode === 'manual'
                    ? preferences.seasonalOverride || activeSeason.seasonId || 'christmas'
                    : preferences.seasonalOverride,
              })
            }
            options={[
              { value: 'auto', label: 'Automático (Madrid)' },
              { value: 'manual', label: 'Elegir evento' },
              { value: 'off', label: 'Desactivado' },
            ]}
          />

          <div className="min-w-[240px]">
            <Switch
              checked={preferences.seasonalComplementManualTheme}
              onChange={(seasonalComplementManualTheme) =>
                updatePreferences({ seasonalComplementManualTheme })
              }
              label="Combinar con temas personalizados"
              description="Mantiene matices estacionales aunque elijas otro tema."
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {SEASON_LIST.map((season) => {
            const isSelected =
              preferences.seasonalMode === 'manual'
                ? preferences.seasonalOverride === season.id
                : activeSeason.seasonId === season.id && activeSeason.active;

            return (
              <button
                key={season.id}
                type="button"
                onClick={() =>
                  updatePreferences({
                    seasonalMode: 'manual',
                    seasonalOverride: season.id,
                  })
                }
                className={`rounded-2xl p-3 text-left transition-all border ${
                  isSelected
                    ? 'border-[var(--ms-electric)] bg-[rgba(var(--ms-accent-rgb),0.09)]'
                    : 'border-[var(--ms-border-subtle)] ms-surface-inset hover:border-[rgba(var(--ms-accent-rgb),0.4)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${season.accentTint}, ${season.secondaryTint})`,
                      }}
                    />
                    <span className="text-xs font-bold text-[var(--ms-text)] truncate">
                      {season.name}
                    </span>
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-[var(--ms-electric)] shrink-0" />}
                </div>
                <p className="mt-1 text-[11px] text-[var(--ms-text-muted)] line-clamp-2">
                  {season.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
