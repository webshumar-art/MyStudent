import React from 'react';
import { createPortal } from 'react-dom';
import { Monitor, ShieldCheck, Square, Video } from 'lucide-react';
import { useGlobalRealtime } from '../../contexts/GlobalRealtimeContext.tsx';
import { ensurePortalRoot, GlobalModal } from '../ui/GlobalModalSystem.tsx';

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

  const alertRoot = ensurePortalRoot('alert');

  return (
    <>
      <GlobalModal
        open={Boolean(screenShareRequest)}
        onClose={() => void respondToScreenShare(false)}
        layer="alert"
        role="alertdialog"
        variant="sheet"
        maxWidthClass="max-w-md"
        eyebrow="Solicitud de soporte y administración"
        title="Compartir tu pantalla en vivo"
        icon={<Monitor className="w-5 h-5" />}
        footer={
          <div className="w-full flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => void respondToScreenShare(false)}
              className="rounded-2xl ms-surface px-4 py-2.5 min-h-[42px] text-xs font-semibold text-[var(--ms-text)]"
            >
              Rechazar
            </button>
            <button
              type="button"
              onClick={() => void respondToScreenShare(true)}
              className="rounded-2xl liquid-btn-primary px-5 py-2.5 min-h-[42px] text-xs font-semibold inline-flex items-center justify-center gap-2 text-white"
            >
              <Video className="w-4 h-4" />
              <span>Aceptar y compartir vídeo</span>
            </button>
          </div>
        }
      >
        {screenShareRequest && (
          <div
            data-mystudent-share-ui="true"
            className="rounded-2xl ms-surface-inset p-4 text-xs sm:text-sm text-[var(--ms-text-muted)] leading-relaxed space-y-2.5"
          >
            <p>
              El administrador <strong className="text-[var(--ms-text)]">{screenShareRequest.adminName}</strong> solicita ver tu pantalla y tu puntero en tiempo real como vídeo fluido.
            </p>
            {supportsNativeScreenShare && (
              <p className="text-xs text-[var(--ms-electric)] font-medium">
                Al aceptar, tu navegador te pedirá seleccionar esta pestaña o ventana para retransmitir vídeo a 60 FPS.
              </p>
            )}
            <div className="flex items-start gap-2 text-[11px] text-[var(--ms-text-muted)] pt-2 border-t ms-hairline">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                Puedes detener la transmisión en cualquier momento pulsando el botón Detener.
              </span>
            </div>
          </div>
        )}
      </GlobalModal>

      {isSharingScreen &&
        alertRoot &&
        createPortal(
          <div
            data-mystudent-share-ui="true"
            className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-[9500] w-[calc(100%-1.5rem)] max-w-lg"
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
          </div>,
          alertRoot
        )}
    </>
  );
}
