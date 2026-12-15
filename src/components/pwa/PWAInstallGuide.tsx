import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  Lock,
  MonitorDown,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  Sparkles,
  Star,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';

type GuidePlatform = 'pc' | 'android' | 'ios';

function detectDefaultPlatform(): GuidePlatform {
  if (typeof navigator === 'undefined') return 'pc';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'pc';
}

export function PWAInstallGuide({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [platform, setPlatform] = useState<GuidePlatform>(() => detectDefaultPlatform());
  const [stepIdx, setStepIdx] = useState<number>(0);

  useEffect(() => {
    setStepIdx(0);
    const timer = setInterval(() => {
      setStepIdx((prev) => (prev + 1) % 3);
    }, 2400);
    return () => clearInterval(timer);
  }, [platform]);

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      {/* Platform Selector Tabs + Direct Install Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 rounded-2xl ms-surface-inset p-1 overflow-x-auto max-w-full"
          role="tablist"
          aria-label="Seleccionar dispositivo para instalar MyStudent"
        >
          <button
            type="button"
            role="tab"
            aria-selected={platform === 'pc'}
            onClick={() => setPlatform('pc')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
              platform === 'pc'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Laptop className="w-4 h-4" />
            <span>Ordenador (PC / Mac)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={platform === 'android'}
            onClick={() => setPlatform('android')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
              platform === 'android'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>Android</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={platform === 'ios'}
            onClick={() => setPlatform('ios')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
              platform === 'ios'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>iPhone / iPad (iOS)</span>
          </button>
        </div>

        {isInstalled ? (
          <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4" />
            <span>Ya instalada en este dispositivo</span>
          </div>
        ) : (
          isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="liquid-btn-primary rounded-xl px-4 py-2.5 min-h-[42px] text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Instalar ahora en 1 clic</span>
            </button>
          )
        )}
      </div>

      {/* Interactive Animated Visual + Clear Step-by-Step Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        {/* Visual Animated Example Stage */}
        <div className="lg:col-span-7">
          {platform === 'pc' && (
            <div className="rounded-3xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-100/90 dark:bg-slate-900/90 p-4 sm:p-5 shadow-lg overflow-hidden">
              {/* Simulated Desktop Browser Window */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-sm overflow-visible">
                {/* Browser Tab Strip */}
                <div className="px-3 pt-2.5 pb-1.5 bg-slate-100 dark:bg-slate-900 flex items-center gap-2 border-b border-slate-200/70 dark:border-slate-800 rounded-t-2xl">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  </div>
                  <div className="ml-2 rounded-t-lg bg-white dark:bg-slate-950 px-3 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 border border-b-0 border-slate-200 dark:border-slate-800 flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded bg-blue-600 text-white text-[9px] font-bold flex items-center justify-center">
                      M
                    </span>
                    <span>MyStudent</span>
                  </div>
                </div>

                {/* Browser Address Bar Highlighting Install Icon Next to Bookmark Star */}
                <div className="p-3 bg-white dark:bg-slate-950 border-b border-slate-200/70 dark:border-slate-800">
                  <div className="relative rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 text-xs text-slate-600 dark:text-slate-300">
                      <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="font-mono truncate">mystudent.app</span>
                    </div>

                    {/* Right side of Address Bar: Install Icon + Bookmark Star */}
                    <div className="flex items-center gap-1.5 shrink-0 relative">
                      <div
                        className={`relative rounded-lg px-2 py-1 flex items-center gap-1 border transition-colors ${
                          stepIdx >= 0
                            ? 'bg-blue-600/15 border-blue-500 text-blue-600 dark:text-blue-400 pwa-pulse-ring'
                            : 'border-transparent text-slate-500'
                        }`}
                      >
                        <MonitorDown className="w-4 h-4" />
                        <span className="hidden sm:inline text-[10px] font-bold">Instalar</span>

                        {/* Animated Desktop Cursor */}
                        <div className="pointer-events-none absolute -bottom-5 -right-2 z-20 pwa-cursor-anim">
                          <svg
                            width="22"
                            height="22"
                            viewBox="0 0 24 24"
                            fill="none"
                            className="drop-shadow-md"
                          >
                            <path
                              d="M4 3L20 11L12.5 13.5L9.5 21L4 3Z"
                              fill="#2563EB"
                              stroke="#FFFFFF"
                              strokeWidth="2"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </div>

                        {/* Animated Chrome/Edge Install Popover */}
                        <div className="pwa-popover-anim absolute right-0 top-10 z-30 w-56 rounded-2xl border border-blue-200 dark:border-blue-500/40 bg-white dark:bg-slate-900 p-3 shadow-2xl text-left">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                              M
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white">
                                ¿Instalar MyStudent?
                              </p>
                              <p className="text-[10px] text-slate-500 truncate">mystudent.app</p>
                            </div>
                          </div>
                          <div className="mt-2.5 flex justify-end gap-1.5">
                            <span className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] text-slate-500">
                              Cancelar
                            </span>
                            <span className="rounded-lg bg-blue-600 px-2.5 py-1 text-[10px] font-semibold text-white shadow-xs">
                              Instalar
                            </span>
                          </div>
                        </div>
                      </div>

                      <div
                        className="rounded-lg p-1 text-amber-500 bg-amber-500/10 border border-amber-400/40"
                        title="Estrellita de marcadores"
                      >
                        <Star className="w-4 h-4 fill-amber-400/40" />
                      </div>
                    </div>
                  </div>

                  <p className="mt-2 text-[11px] text-center font-medium text-blue-600 dark:text-blue-400">
                    ↑ Mira justo al lado izquierdo de la estrellita de marcadores (☆)
                  </p>
                </div>

                {/* Simulated App Window Preview */}
                <div className="p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between gap-3 rounded-b-2xl">
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Acceso directo en tu escritorio y barra de tareas
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Se abrirá en su propia ventana sin pestañas ni distracciones.
                    </p>
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-sky-500 text-white font-display font-bold text-xl flex items-center justify-center shadow-md shrink-0">
                    M
                  </div>
                </div>
              </div>
            </div>
          )}

          {platform === 'android' && (
            <div className="rounded-3xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-100/90 dark:bg-slate-900/90 p-4 sm:p-5 shadow-lg flex justify-center">
              {/* Simulated Android Chrome Mockup */}
              <div className="w-full max-w-[300px] rounded-[2rem] border-4 border-slate-800 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-2xl overflow-hidden">
                {/* Phone Status + Chrome Top Bar */}
                <div className="px-3.5 pt-2.5 pb-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 relative">
                  <div className="flex-1 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-emerald-600 shrink-0" />
                    <span className="truncate">mystudent.app</span>
                  </div>

                  <div
                    className={`rounded-full p-1.5 transition-all ${
                      stepIdx === 0
                        ? 'bg-blue-600 text-white scale-110 pwa-pulse-ring'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </div>
                </div>

                {/* Animated Android Dropdown Menu + Home Icon Result */}
                <div className="p-3.5 min-h-[210px] relative bg-gradient-to-b from-blue-50/60 to-white dark:from-slate-900 dark:to-slate-950 flex flex-col justify-between">
                  <div
                    className={`ml-auto w-56 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2 space-y-1 transition-all duration-300 ${
                      stepIdx >= 1
                        ? 'opacity-100 translate-y-0'
                        : 'opacity-50 -translate-y-1'
                    }`}
                  >
                    <div className="px-2.5 py-1.5 text-[11px] text-slate-400">Nueva pestaña</div>
                    <div
                      className={`px-2.5 py-2 rounded-xl flex items-center gap-2 text-xs font-semibold transition-colors ${
                        stepIdx === 1
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      }`}
                    >
                      <MonitorDown className="w-4 h-4 shrink-0" />
                      <span>Instalar aplicación</span>
                    </div>
                    <div className="px-2.5 py-1.5 text-[11px] text-slate-400">Compartir...</div>
                  </div>

                  <div
                    className={`mt-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/40 px-3 py-2.5 flex items-center gap-3 transition-all duration-300 ${
                      stepIdx === 2 ? 'scale-[1.03] shadow-md' : 'opacity-85'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-xl bg-blue-600 text-white font-display font-bold text-base flex items-center justify-center shadow-sm shrink-0">
                      M
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">MyStudent</p>
                      <p className="text-[10px] text-emerald-700 dark:text-emerald-300">
                        Añadida a tu pantalla de inicio
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {platform === 'ios' && (
            <div className="rounded-3xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-100/90 dark:bg-slate-900/90 p-4 sm:p-5 shadow-lg flex justify-center">
              {/* Simulated iPhone Safari Mockup */}
              <div className="w-full max-w-[300px] rounded-[2rem] border-4 border-slate-800 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-2xl overflow-hidden flex flex-col">
                <div className="p-3.5 min-h-[205px] bg-gradient-to-b from-blue-50/70 to-white dark:from-slate-900 dark:to-slate-950 flex flex-col justify-end space-y-2.5">
                  {/* Animated iOS Share Sheet */}
                  <div
                    className={`rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2.5 space-y-2 transition-all duration-300 ${
                      stepIdx >= 1
                        ? 'opacity-100 translate-y-0'
                        : 'opacity-45 translate-y-2'
                    }`}
                  >
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                        Menú Compartir de Safari
                      </span>
                      <span className="text-[10px] text-slate-400">iOS</span>
                    </div>
                    <div
                      className={`px-3 py-2 rounded-xl flex items-center justify-between text-xs font-semibold transition-colors ${
                        stepIdx === 1
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      }`}
                    >
                      <span>Añadir a pantalla de inicio</span>
                      <PlusSquare className="w-4 h-4 shrink-0" />
                    </div>
                  </div>

                  <div
                    className={`rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/40 px-3 py-2 flex items-center gap-3 transition-all duration-300 ${
                      stepIdx === 2 ? 'scale-[1.03] shadow-md' : 'opacity-85'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-xl bg-blue-600 text-white font-display font-bold text-sm flex items-center justify-center shadow-sm shrink-0">
                      M
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">MyStudent</p>
                      <p className="text-[10px] text-emerald-700 dark:text-emerald-300">
                        Icono listo en tu iPhone / iPad
                      </p>
                    </div>
                  </div>
                </div>

                {/* Safari Bottom Bar Highlighting Share Icon */}
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-slate-500">
                  <span className="text-xs font-mono">‹ ›</span>
                  <div
                    className={`rounded-xl px-3 py-1 flex items-center gap-1.5 text-xs font-semibold transition-all ${
                      stepIdx === 0
                        ? 'bg-blue-600 text-white scale-110 pwa-pulse-ring'
                        : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    <Share className="w-4 h-4" />
                    <span>Compartir</span>
                  </div>
                  <span className="text-[11px] font-mono">AA</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Clear Numbered Steps Column */}
        <div className="lg:col-span-5 space-y-3">
          {platform === 'pc' && (
            <>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Google Chrome o Microsoft Edge</span>
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Instálala en tu ordenador en 2 segundos
              </h3>
              <ol className="space-y-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                <li
                  className={`rounded-2xl p-3 border transition-colors flex items-start gap-3 ${
                    stepIdx === 0
                      ? 'border-blue-400/70 bg-blue-50/80 dark:bg-blue-950/30'
                      : 'border-slate-200/70 dark:border-white/10 ms-surface-inset'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Mira la esquina derecha de la barra de direcciones, justo <strong>al lado de la estrellita de marcadores (☆)</strong>. Verás el icono de instalar{' '}
                    <MonitorDown className="w-3.5 h-3.5 inline text-blue-600 dark:text-blue-400" />.
                  </span>
                </li>
                <li
                  className={`rounded-2xl p-3 border transition-colors flex items-start gap-3 ${
                    stepIdx === 1
                      ? 'border-blue-400/70 bg-blue-50/80 dark:bg-blue-950/30'
                      : 'border-slate-200/70 dark:border-white/10 ms-surface-inset'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Haz clic en ese icono y confirma pulsando <strong>Instalar</strong> en el aviso emergente.
                  </span>
                </li>
                <li
                  className={`rounded-2xl p-3 border transition-colors flex items-start gap-3 ${
                    stepIdx === 2
                      ? 'border-blue-400/70 bg-blue-50/80 dark:bg-blue-950/30'
                      : 'border-slate-200/70 dark:border-white/10 ms-surface-inset'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-emerald-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>
                    ¡Listo! Tendrás el icono de <strong>MyStudent</strong> en tu escritorio, menú Inicio o Dock de Mac como una app nativa.
                  </span>
                </li>
              </ol>
            </>
          )}

          {platform === 'android' && (
            <>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Android con Chrome o Edge</span>
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Pon MyStudent en tu pantalla de inicio
              </h3>
              <ol className="space-y-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                <li
                  className={`rounded-2xl p-3 border transition-colors flex items-start gap-3 ${
                    stepIdx === 0
                      ? 'border-blue-400/70 bg-blue-50/80 dark:bg-blue-950/30'
                      : 'border-slate-200/70 dark:border-white/10 ms-surface-inset'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Abre MyStudent en Google Chrome y toca el menú de tres puntos{' '}
                    <strong className="inline-flex items-center">
                      <MoreVertical className="w-3.5 h-3.5" />
                    </strong>{' '}
                    arriba a la derecha.
                  </span>
                </li>
                <li
                  className={`rounded-2xl p-3 border transition-colors flex items-start gap-3 ${
                    stepIdx === 1
                      ? 'border-blue-400/70 bg-blue-50/80 dark:bg-blue-950/30'
                      : 'border-slate-200/70 dark:border-white/10 ms-surface-inset'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Pulsa en <strong>«Instalar aplicación»</strong> o{' '}
                    <strong>«Añadir a pantalla de inicio»</strong>.
                  </span>
                </li>
                <li
                  className={`rounded-2xl p-3 border transition-colors flex items-start gap-3 ${
                    stepIdx === 2
                      ? 'border-blue-400/70 bg-blue-50/80 dark:bg-blue-950/30'
                      : 'border-slate-200/70 dark:border-white/10 ms-surface-inset'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-emerald-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>
                    Confirma <strong>Instalar</strong> y aparecerá al instante entre tus aplicaciones del móvil sin ocupar memoria extra.
                  </span>
                </li>
              </ol>
            </>
          )}

          {platform === 'ios' && (
            <>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>iPhone e iPad con Safari</span>
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Añádela a pantalla de inicio en iOS
              </h3>
              <ol className="space-y-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                <li
                  className={`rounded-2xl p-3 border transition-colors flex items-start gap-3 ${
                    stepIdx === 0
                      ? 'border-blue-400/70 bg-blue-50/80 dark:bg-blue-950/30'
                      : 'border-slate-200/70 dark:border-white/10 ms-surface-inset'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Abre MyStudent en <strong>Safari</strong> y toca el botón{' '}
                    <strong className="inline-flex items-center gap-1">
                      <Share className="w-3.5 h-3.5 text-blue-600" /> Compartir
                    </strong>{' '}
                    de la barra inferior (o superior en iPad).
                  </span>
                </li>
                <li
                  className={`rounded-2xl p-3 border transition-colors flex items-start gap-3 ${
                    stepIdx === 1
                      ? 'border-blue-400/70 bg-blue-50/80 dark:bg-blue-950/30'
                      : 'border-slate-200/70 dark:border-white/10 ms-surface-inset'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Desliza hacia abajo en el menú y selecciona{' '}
                    <strong className="inline-flex items-center gap-1">
                      <PlusSquare className="w-3.5 h-3.5 text-blue-600" /> Añadir a pantalla de inicio
                    </strong>
                    .
                  </span>
                </li>
                <li
                  className={`rounded-2xl p-3 border transition-colors flex items-start gap-3 ${
                    stepIdx === 2
                      ? 'border-blue-400/70 bg-blue-50/80 dark:bg-blue-950/30'
                      : 'border-slate-200/70 dark:border-white/10 ms-surface-inset'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-emerald-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>
                    Pulsa <strong>Añadir</strong> arriba a la derecha y ábrela desde tu pantalla de inicio a pantalla completa.
                  </span>
                </li>
              </ol>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
