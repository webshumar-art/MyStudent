import { Globe } from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext.tsx';
import { LOCALE_META, SUPPORTED_LOCALES, type Locale } from '../../i18n/translations.ts';

interface LanguageSwitcherProps {
  variant?: 'compact' | 'segmented';
  className?: string;
}

export function LanguageSwitcher({ variant = 'segmented', className = '' }: LanguageSwitcherProps) {
  const { locale, setLocale, t } = useI18n();

  if (variant === 'compact') {
    return (
      <div
        className={`inline-flex items-center rounded-xl ms-surface-inset p-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0 ${className}`}
        role="group"
        aria-label={t.common.language}
      >
        {SUPPORTED_LOCALES.map((loc: Locale) => {
          const active = locale === loc;
          return (
            <button
              key={loc}
              type="button"
              onClick={() => setLocale(loc)}
              aria-pressed={active}
              title={LOCALE_META[loc].nativeName}
              className={`rounded-lg px-2 py-1.5 min-h-[30px] transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {LOCALE_META[loc].code}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-2 py-1 text-xs whitespace-nowrap shrink-0 ${className}`}
      role="group"
      aria-label={t.common.language}
    >
      <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
      <div className="inline-flex items-center gap-0.5">
        {SUPPORTED_LOCALES.map((loc: Locale) => {
          const active = locale === loc;
          return (
            <button
              key={loc}
              type="button"
              onClick={() => setLocale(loc)}
              aria-pressed={active}
              className={`rounded-lg px-2.5 py-1 min-h-[30px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70'
              }`}
            >
              {LOCALE_META[loc].nativeName}
            </button>
          );
        })}
      </div>
    </div>
  );
}
