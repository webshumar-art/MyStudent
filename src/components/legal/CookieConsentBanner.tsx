import { useEffect, useState } from 'react';
import { Cookie, Settings, ShieldCheck, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';

export const COOKIE_CONSENT_STORAGE_KEY = 'mystudent_cookie_consent';

export interface CookieConsentState {
  necessary: boolean;
  analytics: boolean;
  preferences: boolean;
  clientConsentId: string;
  policyVersion: string;
}

export function getLocalCookieConsent(): CookieConsentState | null {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function CookieConsentBanner({
  onOpenLegalDoc,
}: {
  onOpenLegalDoc?: (slug: string) => void;
}) {
  const [consent, setConsent] = useState<CookieConsentState | null>(() => getLocalCookieConsent());
  const [showPreferencesModal, setShowPreferencesModal] = useState(false);
  const [analyticsChecked, setAnalyticsChecked] = useState(false);
  const [preferencesChecked, setPreferencesChecked] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handler = (evt: Event) => {
      const custom = evt as CustomEvent<CookieConsentState>;
      if (custom.detail) {
        setConsent(custom.detail);
        setAnalyticsChecked(custom.detail.analytics);
        setPreferencesChecked(custom.detail.preferences);
      }
    };
    window.addEventListener('mystudent:cookie-consent-updated', handler as EventListener);
    return () =>
      window.removeEventListener('mystudent:cookie-consent-updated', handler as EventListener);
  }, []);

  const saveConsent = async (analytics: boolean, preferences: boolean) => {
    setSaving(true);
    const clientConsentId =
      consent?.clientConsentId ||
      `c-${Math.random().toString(36).substring(2, 12)}-${Date.now()}`;
    const next: CookieConsentState = {
      necessary: true,
      analytics,
      preferences,
      clientConsentId,
      policyVersion: '0.1-borrador',
    };

    try {
      localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(next));
      setConsent(next);
      setShowPreferencesModal(false);

      window.dispatchEvent(
        new CustomEvent('mystudent:cookie-consent-updated', { detail: next })
      );

      await apiFetch('/api/legal/cookies', {
        method: 'POST',
        body: JSON.stringify(next),
      });
    } catch {
      // Local storage already saved
    } finally {
      setSaving(false);
    }
  };

  if (consent && !showPreferencesModal) {
    return null;
  }

  return (
    <>
      {!consent && (
        <div className="fixed bottom-0 inset-x-0 z-50 p-4 sm:p-6 ms-spotlight-glass border-x-0 border-b-0 text-slate-900 dark:text-slate-100">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 max-w-3xl">
              <div className="w-9 h-9 rounded-xl bg-blue-600/12 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                <Cookie className="w-5 h-5" />
              </div>
              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Privacidad y Cookies en MyStudent · Compromiso de transparencia
                </p>
                <p className="text-slate-600 dark:text-slate-400 text-xs">
                  Utilizamos cookies estrictamente necesarias para autenticación y seguridad.{' '}
                  <strong className="text-slate-800 dark:text-slate-200">No utilizamos publicidad comportamental ni rastreo comercial</strong>. La
                  telemetría analítica opcional permanece bloqueada hasta que otorgas tu
                  consentimiento. Consulta nuestra{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalDoc?.('politica-de-cookies')}
                    className="text-blue-600 dark:text-blue-400 hover:underline inline font-medium"
                  >
                    Política de Cookies
                  </button>{' '}
                  y{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalDoc?.('politica-de-privacidad')}
                    className="text-blue-600 dark:text-blue-400 hover:underline inline font-medium"
                  >
                    Política de Privacidad
                  </button>
                  .
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
              <button
                type="button"
                onClick={() => setShowPreferencesModal(true)}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-xl ms-surface-inset px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Configurar</span>
              </button>
              <button
                type="button"
                onClick={() => saveConsent(false, false)}
                disabled={saving}
                className="flex-1 sm:flex-initial rounded-xl ms-surface-inset px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                Solo necesarias
              </button>
              <button
                type="button"
                onClick={() => saveConsent(true, true)}
                disabled={saving}
                className="w-full sm:w-auto rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors disabled:opacity-60"
              >
                Aceptar todas
              </button>
            </div>
          </div>
        </div>
      )}

      {showPreferencesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Configuración de cookies y seguimiento
                  </h3>
                  <p className="text-xs text-slate-500">
                    Controla qué tecnologías opcionales autorizas en tu navegador.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPreferencesModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50 dark:bg-slate-950 flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Estrictamente necesarias
                    </span>
                    <span className="rounded-full bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-slate-700 dark:text-slate-300">
                      Obligatorias
                    </span>
                  </div>
                  <p className="text-slate-500 text-[11px] leading-relaxed">
                    Mantienen tu sesión activa mediante tokens seguros, protegen contra ataques
                    CSRF y guardan tu elección de consentimiento. No se pueden desactivar.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked
                  disabled
                  className="mt-1 h-4 w-4 rounded text-blue-600 border-slate-300 dark:border-slate-700 opacity-60 cursor-not-allowed"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-white dark:bg-slate-900 flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Preferencias de interfaz
                  </span>
                  <p className="text-slate-500 text-[11px] leading-relaxed">
                    Recuerdan el modo oscuro/claro y el idioma preferido de la plataforma entre
                    sesiones.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={preferencesChecked}
                  onChange={(e) => setPreferencesChecked(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded text-blue-600 border-slate-300 dark:border-slate-700 focus:ring-blue-500 cursor-pointer"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-white dark:bg-slate-900 flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Analítica y rendimiento opcional
                  </span>
                  <p className="text-slate-500 text-[11px] leading-relaxed">
                    Permite evaluar el rendimiento técnico y uso general sin identificadores
                    personales (@vercel/analytics y speed-insights).{' '}
                    <strong>No recopila perfiles publicitarios ni datos de asignaturas</strong>.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={analyticsChecked}
                  onChange={(e) => setAnalyticsChecked(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded text-blue-600 border-slate-300 dark:border-slate-700 focus:ring-blue-500 cursor-pointer"
                />
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => saveConsent(false, preferencesChecked)}
                disabled={saving}
                className="w-full sm:w-auto rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Rechazar opcionales
              </button>
              <button
                type="button"
                onClick={() => saveConsent(analyticsChecked, preferencesChecked)}
                disabled={saving}
                className="w-full sm:w-auto rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors"
              >
                Guardar mis preferencias
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
