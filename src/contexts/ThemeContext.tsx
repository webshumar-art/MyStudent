import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiFetch } from '../lib/api.ts';
import { resolveActiveSeasonalExperience, type ActiveSeasonalState } from '../lib/seasonalEngine.ts';
import {
  DEFAULT_APPEARANCE_PREFERENCES,
  getThemePreset,
  hexToRgbTuple,
  sanitizeAppearancePreferences,
  type AppearancePreferences,
  type ThemeId,
  type ThemePresetDefinition,
} from '../types/appearance.ts';
import { useAuth } from './AuthContext.tsx';

const STORAGE_KEY = 'mystudent_appearance_v1';
const LEGACY_THEME_KEY = 'mystudent_theme';

function loadInitialPreferences(): AppearancePreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return sanitizeAppearancePreferences(JSON.parse(raw));
    }
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === 'dark') {
      return {
        ...DEFAULT_APPEARANCE_PREFERENCES,
        themeId: 'midnight',
        accentColor: getThemePreset('midnight').defaultAccent,
      };
    }
  } catch {
    // ignore storage read issues
  }
  return DEFAULT_APPEARANCE_PREFERENCES;
}

function getSystemReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

interface ThemeContextValue {
  preferences: AppearancePreferences;
  activeTheme: ThemePresetDefinition;
  activeSeason: ActiveSeasonalState;
  isDark: boolean;
  effectiveReduceMotion: boolean;
  saving: boolean;
  lastSavedAt: number | null;
  setThemeId: (themeId: ThemeId) => void;
  updatePreferences: (patch: Partial<AppearancePreferences>) => void;
  resetPreferences: () => void;
  toggleLightDark: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preferences: DEFAULT_APPEARANCE_PREFERENCES,
  activeTheme: getThemePreset('soft-liquid'),
  activeSeason: resolveActiveSeasonalExperience(DEFAULT_APPEARANCE_PREFERENCES),
  isDark: false,
  effectiveReduceMotion: false,
  saving: false,
  lastSavedAt: null,
  setThemeId: () => {},
  updatePreferences: () => {},
  resetPreferences: () => {},
  toggleLightDark: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { profile, supabaseUser } = useAuth();
  const [preferences, setPreferences] = useState<AppearancePreferences>(() =>
    loadInitialPreferences()
  );
  const [systemReduceMotion, setSystemReduceMotion] = useState<boolean>(() =>
    getSystemReducedMotion()
  );
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState(() => new Date());

  const syncedProfileIdRef = useRef<string | null>(null);
  const lastLightThemeRef = useRef<ThemeId>('soft-liquid');
  const lastDarkThemeRef = useRef<ThemeId>('midnight');
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Track preferred light / dark theme for quick toggle button
  useEffect(() => {
    const preset = getThemePreset(preferences.themeId);
    if (preset.isDark) {
      lastDarkThemeRef.current = preset.id;
    } else {
      lastLightThemeRef.current = preset.id;
    }
  }, [preferences.themeId]);

  // Listen to OS prefers-reduced-motion changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setSystemReduceMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Periodically refresh seasonal check every 15 minutes (Europe/Madrid rollover)
  useEffect(() => {
    const id = setInterval(() => setNowTick(new Date()), 15 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  // Sync from authenticated backend profile when user logs in
  useEffect(() => {
    if (!profile?.id) {
      syncedProfileIdRef.current = null;
      return;
    }
    if (syncedProfileIdRef.current === profile.id) return;
    syncedProfileIdRef.current = profile.id;

    const remote = profile.privacySettings?.appearance;
    if (remote && typeof remote === 'object') {
      const normalized = sanitizeAppearancePreferences(remote);
      setPreferences(normalized);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch {
        // ignore
      }
    }
  }, [profile?.id, profile?.privacySettings?.appearance]);

  const activeTheme = useMemo(() => getThemePreset(preferences.themeId), [preferences.themeId]);
  const activeSeason = useMemo(
    () => resolveActiveSeasonalExperience(preferences, nowTick),
    [preferences, nowTick]
  );
  const isDark = activeTheme.isDark;
  const effectiveReduceMotion = preferences.reduceMotion || systemReduceMotion;

  // Apply theme, seasonal experience, and CSS custom properties to <html>
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.setAttribute('data-ms-theme', preferences.themeId);
    root.setAttribute('data-ms-density', preferences.density);
    root.setAttribute('data-ms-radius', preferences.radiusScale);
    root.setAttribute('data-ms-motion', effectiveReduceMotion ? 'reduced' : 'normal');
    root.setAttribute('data-ms-effects', preferences.effectsEnabled ? 'on' : 'off');

    if (activeSeason.active && activeSeason.seasonId) {
      root.setAttribute('data-ms-season', activeSeason.seasonId);
    } else {
      root.removeAttribute('data-ms-season');
    }

    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');

    const [r, g, b] = hexToRgbTuple(preferences.accentColor);
    const blurPx = preferences.effectsEnabled
      ? Math.round(6 + (preferences.glassIntensity / 100) * 18)
      : 0;
    const glassAlpha = preferences.effectsEnabled
      ? (0.94 - (preferences.glassIntensity / 100) * 0.24).toFixed(2)
      : '0.98';
    const shadowScale = preferences.effectsEnabled
      ? (preferences.shadowIntensity / 100).toFixed(2)
      : '0.25';

    const radiusCard =
      preferences.radiusScale === 'sharp'
        ? '14px'
        : preferences.radiusScale === 'soft'
        ? '28px'
        : '22px';
    const radiusControl =
      preferences.radiusScale === 'sharp'
        ? '8px'
        : preferences.radiusScale === 'soft'
        ? '16px'
        : '12px';
    const densityFactor =
      preferences.density === 'compact'
        ? '0.82'
        : preferences.density === 'spacious'
        ? '1.14'
        : '1';

    root.style.setProperty('--ms-electric', preferences.accentColor);
    root.style.setProperty('--ms-accent-rgb', `${r}, ${g}, ${b}`);
    root.style.setProperty('--ms-electric-soft', `rgba(${r}, ${g}, ${b}, 0.85)`);
    root.style.setProperty('--ms-glass-blur-px', `${blurPx}px`);
    root.style.setProperty('--ms-glass-alpha', glassAlpha);
    root.style.setProperty('--ms-shadow-scale', shadowScale);
    root.style.setProperty('--ms-radius-card', radiusCard);
    root.style.setProperty('--ms-radius-control', radiusControl);
    root.style.setProperty('--ms-density-factor', densityFactor);

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
      localStorage.setItem(LEGACY_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }

    window.dispatchEvent(
      new CustomEvent('mystudent:dark-state-changed', { detail: { isDark } })
    );
  }, [preferences, activeSeason, isDark, effectiveReduceMotion]);

  const persistRemote = useCallback(
    (next: AppearancePreferences) => {
      if (!supabaseUser || !profile?.id) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        setSaving(true);
        void apiFetch<{ appearance: AppearancePreferences }>('/api/auth/appearance', {
          method: 'PATCH',
          body: JSON.stringify(next),
        })
          .then(() => {
            setLastSavedAt(Date.now());
          })
          .catch(() => {
            // keep local preference smoothly even if offline
          })
          .finally(() => {
            setSaving(false);
          });
      }, 280);
    },
    [supabaseUser, profile?.id]
  );

  const updatePreferences = useCallback(
    (patch: Partial<AppearancePreferences>) => {
      setPreferences((prev) => {
        const next = sanitizeAppearancePreferences({ ...prev, ...patch }, prev);
        persistRemote(next);
        return next;
      });
    },
    [persistRemote]
  );

  const setThemeId = useCallback(
    (themeId: ThemeId) => {
      const preset = getThemePreset(themeId);
      setPreferences((prev) => {
        const next = sanitizeAppearancePreferences(
          {
            ...prev,
            themeId: preset.id,
            accentColor: preset.defaultAccent,
          },
          prev
        );
        persistRemote(next);
        return next;
      });
    },
    [persistRemote]
  );

  const resetPreferences = useCallback(() => {
    const next = { ...DEFAULT_APPEARANCE_PREFERENCES };
    setPreferences(next);
    persistRemote(next);
  }, [persistRemote]);

  const toggleLightDark = useCallback(() => {
    setPreferences((prev) => {
      const currentPreset = getThemePreset(prev.themeId);
      const nextThemeId = currentPreset.isDark
        ? lastLightThemeRef.current || 'soft-liquid'
        : lastDarkThemeRef.current || 'midnight';
      const nextPreset = getThemePreset(nextThemeId);
      const next = sanitizeAppearancePreferences(
        {
          ...prev,
          themeId: nextPreset.id,
          accentColor: nextPreset.defaultAccent,
        },
        prev
      );
      persistRemote(next);
      return next;
    });
  }, [persistRemote]);

  // Listen to legacy toggleDarkMode calls coming from AuthContext
  useEffect(() => {
    const handler = () => toggleLightDark();
    window.addEventListener('mystudent:toggle-dark-mode', handler);
    return () => window.removeEventListener('mystudent:toggle-dark-mode', handler);
  }, [toggleLightDark]);

  return (
    <ThemeContext.Provider
      value={{
        preferences,
        activeTheme,
        activeSeason,
        isDark,
        effectiveReduceMotion,
        saving,
        lastSavedAt,
        setThemeId,
        updatePreferences,
        resetPreferences,
        toggleLightDark,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
