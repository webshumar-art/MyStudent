import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from './AuthContext.tsx';
import {
  LOCALE_META,
  normalizeLocale,
  translations,
  type Locale,
} from '../i18n/translations.ts';
import { applyDomTranslations, startDomTranslationObserver } from '../i18n/autoTranslate.ts';

const LOCALE_STORAGE_KEY = 'mystudent_locale';

interface I18nContextValue {
  locale: Locale;
  dateLocale: string;
  setLocale: (next: Locale) => void;
  t: (typeof translations)[Locale];
}

const I18nContext = createContext<I18nContextValue | null>(null);

function detectInitialLocale(): Locale {
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored) return normalizeLocale(stored);
  } catch {
    // ignore storage errors
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    return normalizeLocale(navigator.language);
  }
  return 'es';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const { profile, refreshProfile } = useAuth();
  const [locale, setLocaleState] = useState<Locale>(() => detectInitialLocale());
  const userChoseExplicitlyRef = useRef(false);

  // Sync from authenticated profile when signed in (unless user just manually toggled)
  useEffect(() => {
    if (!profile?.preferredLocale) return;
    if (userChoseExplicitlyRef.current) return;
    const profLoc = normalizeLocale(profile.preferredLocale);
    setLocaleState((prev) => (prev === profLoc ? prev : profLoc));
  }, [profile?.preferredLocale]);

  // Apply <html lang>, localStorage, and live DOM phrase translations whenever locale changes
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // ignore
    }
    startDomTranslationObserver(locale);
    applyDomTranslations(locale);
  }, [locale]);

  const setLocale = useCallback(
    (next: Locale) => {
      const normalized = normalizeLocale(next);
      userChoseExplicitlyRef.current = true;
      setLocaleState(normalized);
      try {
        localStorage.setItem(LOCALE_STORAGE_KEY, normalized);
      } catch {
        // ignore
      }
      if (profile?.id && normalizeLocale(profile.preferredLocale) !== normalized) {
        void apiFetch('/api/auth/profile', {
          method: 'PATCH',
          body: JSON.stringify({
            firstName: profile.firstName,
            lastName: profile.lastName,
            displayName: profile.displayName,
            preferredLocale: normalized,
          }),
        })
          .then(() => refreshProfile())
          .catch(() => {
            // keep local preference even if offline
          });
      }
    },
    [profile?.id, profile?.firstName, profile?.lastName, profile?.displayName, profile?.preferredLocale, refreshProfile]
  );

  return (
    <I18nContext.Provider
      value={{
        locale,
        dateLocale: LOCALE_META[locale].dateLocale,
        setLocale,
        t: translations[locale],
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      locale: 'es',
      dateLocale: 'es-ES',
      setLocale: () => {},
      t: translations.es,
    };
  }
  return ctx;
}
