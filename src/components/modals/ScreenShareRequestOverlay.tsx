import React from 'react';
import { Monitor, ShieldCheck, Square, Video, X } from 'lucide-react';
import { useGlobalRealtime } from '../../contexts/GlobalRealtimeContext.tsx';

export function ScreenShareRequestOverlay() {
  const {
    screenShareRequest,
    isSharingScreen,
    isSharingNativeVideo,
    supportsNativeScreenShare,
    sharingAdminName,
    respondToScreenShare,
    upgradeToNativeVideoShare,
    stopSharingScreen,
  } = useGlobalRealtime();

  return (
    <>
      {screenShareRequest && (
        <div
          data-mystudent-share-ui="true"
          className="fixed inset-0 z-[105] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="screen-share-req-title"
        >
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-3xl ms-spotlight-glass border border-blue-200/80 dark:border-blue-500/30 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Monitor className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    Solicitud de soporte y administración
                  </span>
                  <h2
                    id="screen-share-req-title"
                    className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug"
                  >
                    Compartir tu pantalla en vivo
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void respondToScreenShare(false)}
                aria-label="Rechazar solicitud"
                className="rounded-xl p-2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-900/70 border border-slate-200/70 dark:border-white/10 p-3.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed space-y-2">
              <p>
                El administrador <strong className="text-slate-900 dark:text-white">{screenShareRequest.adminName}</strong> solicita ver tu pantalla y tu puntero en tiempo real como vídeo fluido.
              </p>
              {supportsNativeScreenShare && (
                <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                  Al aceptar, tu navegador te pedirá seleccionar esta pestaña o ventana para retransmitir vídeo a 60 FPS.
                </p>
              )}
              <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/60 dark:border-white/10">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Puedes detener la transmisión en cualquier momento pulsando el botón Detener.
                </span>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void respondToScreenShare(false)}
                className="rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Rechazar
              </button>
              <button
                type="button"
                onClick={() => void respondToScreenShare(true)}
                className="rounded-2xl liquid-btn-primary px-5 py-2.5 min-h-[44px] text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Video className="w-4 h-4" />
                <span>Aceptar y compartir vídeo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isSharingScreen && (
        <div
          data-mystudent-share-ui="true"
          className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-[95] w-[calc(100%-1.5rem)] max-w-lg"
        >
          <div className="rounded-2xl bg-slate-900/95 dark:bg-slate-950/95 border border-emerald-500/40 text-white px-3.5 py-2.5 shadow-2xl backdrop-blur-md flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">
                  Compartiendo con {sharingAdminName}
                </p>
                <p className="text-[11px] text-slate-300 truncate">
                  {isSharingNativeVideo
                    ? 'Vídeo WebRTC en directo (60 FPS)'
                    : 'Vista fluida + puntero activo'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isSharingNativeVideo && supportsNativeScreenShare && (
                <button
                  type="button"
                  onClick={() => void upgradeToNativeVideoShare()}
                  className="rounded-xl bg-blue-600 hover:bg-blue-700 px-2.5 py-2 min-h-[38px] text-[11px] font-semibold text-white inline-flex items-center gap-1"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Vídeo 60 FPS</span>
                </button>
              )}
              <button
                type="button"
                onClick={stopSharingScreen}
                className="rounded-xl bg-red-600 hover:bg-red-700 px-3 py-2 min-h-[38px] text-[11px] font-semibold text-white inline-flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Detener</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
