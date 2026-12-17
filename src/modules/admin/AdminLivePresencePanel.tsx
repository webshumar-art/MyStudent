import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  BellRing,
  Clock,
  Eye,
  History,
  Monitor,
  MousePointer2,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Square,
  UserCheck,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useGlobalRealtime } from '../../contexts/GlobalRealtimeContext.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import {
  acquireBodyScrollLock,
  ensurePortalRoot,
  isTopMostModal,
  registerModalInStack,
  releaseBodyScrollLock,
  unregisterModalFromStack,
} from '../../components/ui/GlobalModalSystem.tsx';
import { UserActivityHistoryModal } from './UserActivityHistoryView.tsx';

export interface PresenceDirectoryUser {
  id: string;
  displayName: string;
  username: string | null;
  email: string;
  role: string;
  status: string;
  avatarUrl: string | null;
  isOnline: boolean;
  lastSeenAt: string | null;
  route: string;
  subTab: string;
  activity: string;
  roomContext: string;
  viewportWidth: number;
  viewportHeight: number;
  connectedAt: string | null;
  lastPingAt: string | null;
  activeTabCount: number;
}

export function formatRelativeOfflineTime(iso: string | null): string {
  if (!iso) return 'Sin registro reciente';
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return `Desconectado hace ${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `Desconectado hace ${min} min`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `Desconectado hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `Desconectado hace ${days} d`;
  return `Visto el ${new Date(iso).toLocaleDateString('es-ES')}`;
}

export function formatRouteLabel(route: string, subTab?: string): string {
  const baseMap: Record<string, string> = {
    dashboard: 'Inicio',
    study: 'Estudio',
    party: 'MyStudent Party',
    games: 'Hide & Seek 3D',
    ai: 'MyStudent AI',
    community: 'Comunidad',
    calendar: 'Calendario',
    profile: 'Perfil',
    admin: 'Administración',
  };
  const base = baseMap[route] || route || 'Inicio';
  return subTab ? `${base} / ${subTab}` : base;
}

export function LiveScreenInspectModal({
  targetUser,
  onClose,
  onSendDirectAlert,
  onOpenDossier,
  onOpenHistory,
}: {
  targetUser: PresenceDirectoryUser | null;
  onClose: () => void;
  onSendDirectAlert?: (userId: string) => void;
  onOpenDossier?: (userId: string) => void;
  onOpenHistory?: (user: PresenceDirectoryUser) => void;
}) {
  const {
    startInspectingUser,
    stopInspectingUser,
    activeInspectFrame,
    activeInspectScroll,
    activeInspectPointer,
    remoteInspectVideoStream,
    inspectStatus,
    inspectTargetOffline,
  } = useGlobalRealtime();

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [stageBounds, setStageBounds] = useState({ width: 960, height: 540 });
  const [mobilePanel, setMobilePanel] = useState<'screen' | 'telemetry'>('screen');
  const [videoDims, setVideoDims] = useState<{ w: number; h: number } | null>(null);

  // Double-buffered iframes prevent any white flash when fallback HTML changes
  const [bufferHtmls, setBufferHtmls] = useState<[string, string]>(['', '']);
  const [activeBufIdx, setActiveBufIdx] = useState<0 | 1>(0);
  const lastQueuedHtmlRef = useRef<string>('');

  useEffect(() => {
    if (!targetUser) return;
    setMobilePanel('screen');
    setBufferHtmls(['', '']);
    setActiveBufIdx(0);
    setVideoDims(null);
    lastQueuedHtmlRef.current = '';
    startInspectingUser(targetUser.id);
    return () => {
      stopInspectingUser(targetUser.id);
    };
  }, [targetUser, startInspectingUser, stopInspectingUser]);

  // Attach WebRTC 60 FPS video stream
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (remoteInspectVideoStream) {
      if (vid.srcObject !== remoteInspectVideoStream) {
        vid.srcObject = remoteInspectVideoStream;
      }
      void vid.play().catch(() => {});
    } else {
      vid.srcObject = null;
      setVideoDims(null);
    }
  }, [remoteInspectVideoStream, mobilePanel]);

  // Queue incoming fallback HTML into standby buffer (swap only in onLoad -> zero white flashes)
  useEffect(() => {
    if (!targetUser || !activeInspectFrame || activeInspectFrame.targetUserId !== targetUser.id) {
      return;
    }
    const html = activeInspectFrame.html;
    if (!html || html === lastQueuedHtmlRef.current) return;
    lastQueuedHtmlRef.current = html;

    const standbyIdx: 0 | 1 = activeBufIdx === 0 ? 1 : 0;
    setBufferHtmls((prev) => {
      const next: [string, string] = [prev[0], prev[1]];
      next[standbyIdx] = html;
      return next;
    });
  }, [activeInspectFrame, targetUser, activeBufIdx]);

  useEffect(() => {
    const el = stageWrapRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageBounds({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [targetUser, mobilePanel]);

  if (!targetUser) return null;

  const frameMatches = activeInspectFrame && activeInspectFrame.targetUserId === targetUser.id;
  const scrollMatches = activeInspectScroll && activeInspectScroll.targetUserId === targetUser.id;
  const matchedPointer =
    activeInspectPointer && activeInspectPointer.targetUserId === targetUser.id
      ? activeInspectPointer
      : null;

  const hasVideo = Boolean(remoteInspectVideoStream);
  const vpW = Math.max(
    320,
    hasVideo && videoDims
      ? videoDims.w
      : frameMatches
      ? activeInspectFrame.viewportWidth
      : targetUser.viewportWidth || 1280
  );
  const vpH = Math.max(
    240,
    hasVideo && videoDims
      ? videoDims.h
      : frameMatches
      ? activeInspectFrame.viewportHeight
      : targetUser.viewportHeight || 720
  );
  const scale = Math.min(stageBounds.width / vpW, stageBounds.height / vpH, 1);
  const scaledW = Math.round(vpW * scale);
  const scaledH = Math.round(vpH * scale);

  const liveScrollY = scrollMatches
    ? activeInspectScroll.scrollY
    : frameMatches
    ? activeInspectFrame.scrollY
    : 0;
  const liveScrollHeight = Math.max(
    vpH,
    scrollMatches
      ? activeInspectScroll.scrollHeight
      : frameMatches
      ? activeInspectFrame.scrollHeight
      : vpH
  );

  const activeRoute = frameMatches
    ? formatRouteLabel(activeInspectFrame.route, activeInspectFrame.subTab)
    : formatRouteLabel(targetUser.route, targetUser.subTab);
  const activeActivity = frameMatches
    ? activeInspectFrame.activity
    : targetUser.activity || 'Conectado';
  const activeRoomContext = frameMatches ? activeInspectFrame.roomContext : targetUser.roomContext;
  const modalId = useId();

  useEffect(() => {
    registerModalInStack(modalId);
    acquireBodyScrollLock();
    const onKey = (e: KeyboardEvent) => {
      if (!isTopMostModal(modalId)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      unregisterModalFromStack(modalId);
      releaseBodyScrollLock();
    };
  }, [modalId, onClose]);

  const portalRoot = ensurePortalRoot('modal');
  if (!portalRoot) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-6xl h-[93dvh] sm:h-[90vh] flex flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-700/80 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Top Bar */}
        <div className="px-3.5 sm:px-5 py-3 border-b border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                inspectStatus === 'accepted'
                  ? 'bg-emerald-400'
                  : inspectStatus === 'pending'
                  ? 'bg-amber-400'
                  : 'bg-slate-500'
              }`}
            />
            <Avatar name={targetUser.displayName} src={targetUser.avatarUrl} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-xs sm:text-base font-bold text-white truncate">
                  Pantalla compartida · {targetUser.displayName}
                </h2>
                {hasVideo && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 shrink-0">
                    <Video className="w-3 h-3" />
                    <span>60 FPS</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {inspectStatus === 'pending'
                  ? 'Esperando autorización del usuario en su dispositivo...'
                  : inspectStatus === 'rejected'
                  ? 'Solicitud rechazada por el usuario'
                  : inspectStatus === 'ended_by_user'
                  ? 'Compartición detenida por el usuario'
                  : hasVideo
                  ? 'Retransmisión de vídeo WebRTC fluida en directo'
                  : 'Vista sincronizada fluida con puntero y scroll a 60Hz'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onSendDirectAlert && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSendDirectAlert(targetUser.id);
                }}
                className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-2.5 sm:px-3 py-1.5 min-h-[38px] text-xs font-semibold text-amber-200 hover:bg-amber-500/25 inline-flex items-center gap-1.5"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Enviar alerta</span>
              </button>
            )}
            {onOpenHistory && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHistory(targetUser);
                }}
                className="rounded-xl bg-indigo-500/20 border border-indigo-400/40 px-2.5 sm:px-3 py-1.5 min-h-[38px] text-xs font-semibold text-indigo-200 hover:bg-indigo-500/30 inline-flex items-center gap-1.5"
              >
                <History className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Historial (7d-30d)</span>
              </button>
            )}
            {onOpenDossier && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDossier(targetUser.id);
                }}
                className="rounded-xl bg-slate-800 border border-slate-700 px-2.5 sm:px-3 py-1.5 min-h-[38px] text-xs font-semibold text-slate-200 hover:bg-slate-700 inline-flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Expediente</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-slate-800 hover:bg-slate-700 min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-300"
              aria-label="Cerrar visor en vivo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile View Switcher (Screen vs Telemetry) */}
        <div className="lg:hidden px-3 py-2 border-b border-slate-800 bg-slate-900 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMobilePanel('screen')}
            className={`flex-1 rounded-xl py-2 text-xs font-semibold transition-colors ${
              mobilePanel === 'screen'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Pantalla en vivo
          </button>
          <button
            type="button"
            onClick={() => setMobilePanel('telemetry')}
            className={`flex-1 rounded-xl py-2 text-xs font-semibold transition-colors ${
              mobilePanel === 'telemetry'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Ruta y Telemetría
          </button>
        </div>

        {/* Main Viewport Video / Mirror + Live Telemetry Rail */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          <div
            className={`${
              mobilePanel === 'screen' ? 'flex' : 'hidden'
            } lg:flex lg:col-span-9 bg-slate-950 p-2.5 sm:p-4 flex-col min-h-0`}
          >
            <div
              ref={stageWrapRef}
              className="flex-1 min-h-0 w-full flex items-center justify-center relative overflow-hidden"
            >
              {inspectTargetOffline || inspectStatus === 'offline' ? (
                <div className="w-full h-full rounded-2xl border border-slate-800 bg-slate-900/70 flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                  <WifiOff className="w-8 h-8 text-slate-500" />
                  <p className="text-sm font-semibold text-slate-200">
                    El usuario se ha desconectado
                  </p>
                  <p className="text-xs text-slate-400 max-w-sm">
                    La sesión en directo se reanudará si vuelve a conectarse mientras este visor siga abierto.
                  </p>
                </div>
              ) : inspectStatus === 'rejected' ? (
                <div className="w-full h-full rounded-2xl border border-red-900/60 bg-red-950/20 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <ShieldAlert className="w-9 h-9 text-red-400" />
                  <p className="text-sm font-semibold text-white">
                    El usuario rechazó compartir su pantalla
                  </p>
                  <p className="text-xs text-slate-400 max-w-sm">
                    Por privacidad, la retransmisión requiere aceptación explícita del usuario en el aviso de su pantalla.
                  </p>
                  <button
                    type="button"
                    onClick={() => startInspectingUser(targetUser.id)}
                    className="rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2 min-h-[40px] text-xs font-semibold text-slate-200"
                  >
                    Volver a solicitar permiso
                  </button>
                </div>
              ) : inspectStatus === 'ended_by_user' ? (
                <div className="w-full h-full rounded-2xl border border-amber-900/60 bg-amber-950/20 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <Square className="w-8 h-8 text-amber-400" />
                  <p className="text-sm font-semibold text-white">
                    El usuario detuvo la compartición de pantalla
                  </p>
                  <p className="text-xs text-slate-400 max-w-sm">
                    Puedes enviar una nueva solicitud de compartición si necesitas seguir revisando su problema.
                  </p>
                  <button
                    type="button"
                    onClick={() => startInspectingUser(targetUser.id)}
                    className="rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 min-h-[40px] text-xs font-semibold text-white"
                  >
                    Solicitar de nuevo
                  </button>
                </div>
              ) : hasVideo ? (
                /* 60 FPS Native WebRTC Hardware Video Stream */
                <div
                  className="relative rounded-2xl border border-slate-700/80 bg-slate-950 overflow-hidden shadow-2xl"
                  style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
                >
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      if (v.videoWidth > 0 && v.videoHeight > 0) {
                        setVideoDims({ w: v.videoWidth, h: v.videoHeight });
                      }
                    }}
                    className="w-full h-full object-contain bg-slate-950"
                  />

                  {/* Real-time User Cursor / Touch Overlay */}
                  {matchedPointer && (
                    <div
                      className="pointer-events-none absolute z-30 transition-[left,top] duration-75 ease-out"
                      style={{
                        left: `${matchedPointer.xPct * 100}%`,
                        top: `${matchedPointer.yPct * 100}%`,
                      }}
                    >
                      {matchedPointer.clicking && (
                        <span className="absolute -left-3 -top-3 w-7 h-7 rounded-full border-2 border-blue-500/90 bg-blue-500/20 animate-ping" />
                      )}
                      {matchedPointer.pointerType === 'touch' ? (
                        <div className="-translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
                          <span
                            className={`w-6 h-6 rounded-full border-2 shadow-lg transition-transform ${
                              matchedPointer.clicking
                                ? 'scale-90 border-blue-500 bg-blue-500/40'
                                : 'border-blue-400 bg-blue-500/20'
                            }`}
                          />
                          <span className="mt-1 rounded-md bg-blue-600 text-white px-1.5 py-0.5 text-[10px] font-semibold shadow whitespace-nowrap">
                            {targetUser.displayName.split(' ')[0]}
                          </span>
                        </div>
                      ) : (
                        <div className="relative">
                          <svg
                            width="22"
                            height="22"
                            viewBox="0 0 24 24"
                            fill="none"
                            className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)] -translate-x-0.5 -translate-y-0.5"
                          >
                            <path
                              d="M4 3L20 11L12.5 13.5L9.5 21L4 3Z"
                              fill="#2563EB"
                              stroke="#FFFFFF"
                              strokeWidth="2"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span className="ml-4 -mt-1 inline-block rounded-md bg-blue-600 border border-white/40 text-white px-1.5 py-0.5 text-[10px] font-semibold shadow whitespace-nowrap">
                            {targetUser.displayName.split(' ')[0]}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : frameMatches ? (
                /* Zero-Flash Double-Buffered + 60Hz GPU-Translated Scroll Fallback */
                <div
                  className="relative rounded-2xl border border-slate-700/80 bg-slate-900 overflow-hidden shadow-2xl"
                  style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
                >
                  <div
                    className="origin-top-left relative overflow-hidden"
                    style={{
                      width: `${vpW}px`,
                      height: `${vpH}px`,
                      transform: `scale(${scale})`,
                    }}
                  >
                    <div
                      className="relative w-full will-change-transform"
                      style={{
                        height: `${liveScrollHeight}px`,
                        transform: `translate3d(0, -${liveScrollY}px, 0)`,
                      }}
                    >
                      {([0, 1] as const).map((idx) => {
                        const html = bufferHtmls[idx];
                        if (!html) return null;
                        const isActive = activeBufIdx === idx;
                        return (
                          <iframe
                            key={idx}
                            title={`Pantalla en vivo buffer ${idx}`}
                            sandbox=""
                            srcDoc={html}
                            onLoad={() => {
                              if (!isActive) {
                                setActiveBufIdx(idx);
                              }
                            }}
                            style={{ height: `${liveScrollHeight}px` }}
                            className={`absolute inset-x-0 top-0 w-full border-0 transition-opacity duration-100 ${
                              isActive
                                ? 'opacity-100 z-20'
                                : 'opacity-0 z-10 pointer-events-none'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Real-time User Cursor / Touch Overlay */}
                  {matchedPointer && (
                    <div
                      className="pointer-events-none absolute z-30 transition-[left,top] duration-75 ease-out"
                      style={{
                        left: `${matchedPointer.xPct * 100}%`,
                        top: `${matchedPointer.yPct * 100}%`,
                      }}
                    >
                      {matchedPointer.clicking && (
                        <span className="absolute -left-3 -top-3 w-7 h-7 rounded-full border-2 border-blue-500/90 bg-blue-500/20 animate-ping" />
                      )}
                      {matchedPointer.pointerType === 'touch' ? (
                        <div className="-translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
                          <span
                            className={`w-6 h-6 rounded-full border-2 shadow-lg transition-transform ${
                              matchedPointer.clicking
                                ? 'scale-90 border-blue-500 bg-blue-500/40'
                                : 'border-blue-400 bg-blue-500/20'
                            }`}
                          />
                          <span className="mt-1 rounded-md bg-blue-600 text-white px-1.5 py-0.5 text-[10px] font-semibold shadow whitespace-nowrap">
                            {targetUser.displayName.split(' ')[0]}
                          </span>
                        </div>
                      ) : (
                        <div className="relative">
                          <svg
                            width="22"
                            height="22"
                            viewBox="0 0 24 24"
                            fill="none"
                            className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)] -translate-x-0.5 -translate-y-0.5"
                          >
                            <path
                              d="M4 3L20 11L12.5 13.5L9.5 21L4 3Z"
                              fill="#2563EB"
                              stroke="#FFFFFF"
                              strokeWidth="2"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span className="ml-4 -mt-1 inline-block rounded-md bg-blue-600 border border-white/40 text-white px-1.5 py-0.5 text-[10px] font-semibold shadow whitespace-nowrap">
                            {targetUser.displayName.split(' ')[0]}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="w-full h-full rounded-2xl border border-slate-800 bg-slate-900/70 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  {inspectStatus === 'pending' ? (
                    <Clock className="w-9 h-9 text-amber-400" />
                  ) : (
                    <Monitor className="w-9 h-9 text-blue-400" />
                  )}
                  <p className="text-sm font-semibold text-slate-100">
                    {inspectStatus === 'pending'
                      ? `Esperando que ${targetUser.displayName} acepte compartir su pantalla...`
                      : 'Conectando flujo de vídeo en directo...'}
                  </p>
                  <p className="text-xs text-slate-400 max-w-md">
                    Se ha mostrado un aviso visible en el dispositivo de {targetUser.displayName}. Al aceptar verás la retransmisión fluida y su puntero en vivo.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right Live Telemetry Rail */}
          <aside
            className={`${
              mobilePanel === 'telemetry' ? 'block' : 'hidden'
            } lg:block lg:col-span-3 border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-900/95 p-4 space-y-4 overflow-y-auto text-xs`}
          >
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Ubicación actual
              </p>
              <p className="mt-1 font-semibold text-blue-300">{activeRoute}</p>
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Actividad en curso
              </p>
              <p className="mt-1 text-slate-200 leading-relaxed">{activeActivity}</p>
              {activeRoomContext && (
                <p className="mt-1 font-mono text-[11px] text-amber-300">{activeRoomContext}</p>
              )}
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-400 inline-flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Modo de stream</span>
                </p>
                <span className="font-mono text-[11px] font-semibold text-emerald-300">
                  {hasVideo ? 'WebRTC 60 FPS' : frameMatches ? 'Fluido 60Hz' : 'Conectando'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-400 inline-flex items-center gap-1.5">
                  <MousePointer2 className="w-3.5 h-3.5 text-blue-400" />
                  <span>Puntero en directo</span>
                </p>
                <span className="font-mono text-[11px] text-slate-200 tabular-nums">
                  {matchedPointer
                    ? `${Math.round(matchedPointer.xPct * 100)}%, ${Math.round(
                        matchedPointer.yPct * 100
                      )}%`
                    : 'Esperando movimiento'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800">
              <div>
                <p className="text-[11px] text-slate-400">Resolución</p>
                <p className="font-mono font-semibold tabular-nums text-slate-200">
                  {vpW} × {vpH}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Desplazamiento</p>
                <p className="font-mono font-semibold tabular-nums text-slate-200">
                  {`${liveScrollY}px`}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Tema activo</p>
                <p className="font-semibold text-slate-200">
                  {frameMatches ? (activeInspectFrame.darkMode ? 'Oscuro' : 'Claro') : 'Estándar'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Pestañas</p>
                <p className="font-mono font-semibold tabular-nums text-slate-200">
                  {targetUser.activeTabCount || 1}
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-1">
              <p className="text-[11px] text-slate-400">Última actualización</p>
              <p className="font-mono text-[11px] tabular-nums text-emerald-300">
                {hasVideo
                  ? 'En vivo continuo'
                  : frameMatches
                  ? new Date(activeInspectFrame.ts).toLocaleTimeString('es-ES')
                  : 'Esperando aceptación...'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px] text-slate-400 leading-relaxed">
              Compartición con aviso visible y consentimiento del usuario. En PC se transmite vídeo WebRTC a 60 FPS; en móviles sin captura nativa se usa sincronización de scroll y doble búfer sin parpadeos.
            </div>
          </aside>
        </div>
      </div>
    </div>,
    portalRoot
  );
}

export function AdminLivePresencePanel({
  onOpenDossier,
  onSendDirectAlert,
}: {
  onOpenDossier: (userId: string) => void;
  onSendDirectAlert: (userId: string) => void;
}) {
  const { profile } = useAuth();
  const { onlineUsersById, subscribeAdminPresence } = useGlobalRealtime();

  const [users, setUsers] = useState<PresenceDirectoryUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONLINE' | 'OFFLINE'>('ALL');
  const [inspectTarget, setInspectTarget] = useState<PresenceDirectoryUser | null>(null);
  const [historyTarget, setHistoryTarget] = useState<PresenceDirectoryUser | null>(null);

  const canInspectScreen = profile?.role === 'ADMIN' || profile?.role === 'SUPERADMIN';

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ users?: PresenceDirectoryUser[] }>('/api/admin/presence');
      setUsers(Array.isArray(res.users) ? res.users : []);
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
    subscribeAdminPresence(true);
    return () => {
      subscribeAdminPresence(false);
    };
  }, [loadDirectory, subscribeAdminPresence]);

  // Merge real-time delta map onto REST baseline directory
  const mergedUsers = useMemo(() => {
    const list = users.map((u) => {
      const live = onlineUsersById[u.id];
      if (live) {
        return {
          ...u,
          isOnline: true,
          route: live.route,
          subTab: live.subTab,
          activity: live.activity,
          roomContext: live.roomContext,
          viewportWidth: live.viewportWidth,
          viewportHeight: live.viewportHeight,
          connectedAt: live.connectedAt,
          lastPingAt: live.lastPingAt,
          activeTabCount: live.activeTabCount,
        };
      }
      return {
        ...u,
        isOnline: false,
      };
    });

    list.sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      const ta = a.lastSeenAt ? new Date(a.lastSeenAt).getTime() : 0;
      const tb = b.lastSeenAt ? new Date(b.lastSeenAt).getTime() : 0;
      return tb - ta;
    });
    return list;
  }, [users, onlineUsersById]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mergedUsers.filter((u) => {
      if (statusFilter === 'ONLINE' && !u.isOnline) return false;
      if (statusFilter === 'OFFLINE' && u.isOnline) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.route.toLowerCase().includes(q) ||
        u.activity.toLowerCase().includes(q)
      );
    });
  }, [mergedUsers, query, statusFilter]);

  const onlineTotal = mergedUsers.filter((u) => u.isOnline).length;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl ms-surface p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <Radio className="w-4 h-4" />
              <span>Radar de Presencia y Vídeo en Vivo</span>
            </div>
            <h2 className="mt-1 font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Estado en tiempo real de todos los usuarios
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Visualiza quién está en línea o cuándo fue su última conexión, qué está haciendo y solicita compartir su pantalla en vídeo fluido y puntero en vivo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="rounded-2xl ms-surface-inset px-3.5 py-2 text-xs font-semibold tabular-nums">
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-2" />
              {onlineTotal} en línea · {mergedUsers.length - onlineTotal} desconectados
            </div>
            <button
              type="button"
              onClick={() => void loadDirectory()}
              className="rounded-2xl ms-surface-inset px-3.5 py-2 min-h-[40px] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sincronizar</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar usuario, ruta o actividad..."
              className="w-full rounded-xl ms-surface-inset pl-9 pr-3 py-2.5 min-h-[42px] text-xs"
            />
          </div>

          <div
            className="flex items-center gap-5 border-b border-[var(--ms-border-subtle)] text-xs overflow-x-auto"
            role="tablist"
          >
            {(
              [
                ['ALL', 'Todos'],
                ['ONLINE', 'Solo en línea'],
                ['OFFLINE', 'Desconectados'],
              ] as const
            ).map(([key, label]) => {
              const active = statusFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(key)}
                  className={`relative pb-2.5 pt-1 font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-[var(--ms-electric)]'
                      : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                  }`}
                >
                  <span>{label}</span>
                  {active && (
                    <span className="pointer-events-none absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--ms-electric)]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingState rows={5} label="Cargando presencia de usuarios" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Radio className="w-5 h-5" />}
          title="Sin usuarios coincidentes"
          description="Prueba ajustando el filtro de estado o búsqueda."
        />
      ) : (
        <>
          {/* Mobile & Small Tablet Card Layout */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filtered.map((u) => (
              <div key={u.id} className="rounded-3xl ms-surface p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative shrink-0">
                      <Avatar name={u.displayName} src={u.avatarUrl} size="sm" />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${
                          u.isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {u.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {u.username ? `@${u.username}` : u.email} · {u.role}
                      </p>
                    </div>
                  </div>

                  {u.isOnline ? (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      En línea
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 text-right">
                      {formatRelativeOfflineTime(u.lastSeenAt)}
                    </span>
                  )}
                </div>

                <div className="rounded-2xl bg-slate-50/80 dark:bg-slate-900/55 p-3 space-y-1 text-xs">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    {formatRouteLabel(u.route, u.subTab)}
                    {u.roomContext ? ` · ${u.roomContext}` : ''}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>
                      {u.activity || (u.isOnline ? 'Activo en MyStudent' : 'Última sesión cerrada')}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  {canInspectScreen && (
                    <button
                      type="button"
                      disabled={!u.isOnline}
                      onClick={() => setInspectTarget(u)}
                      className={`flex-1 rounded-xl px-3 py-2.5 min-h-[42px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        u.isOnline
                          ? 'bg-blue-600 text-white hover:bg-blue-700'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver en vivo</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setHistoryTarget(u)}
                    aria-label="Ver historial de última semana y último mes"
                    className="rounded-xl ms-surface-inset px-3 py-2.5 min-h-[42px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-indigo-600 dark:text-indigo-400"
                  >
                    <History className="w-4 h-4" />
                    <span>Historial</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSendDirectAlert(u.id)}
                    aria-label="Enviar alerta modal directa"
                    className="rounded-xl ms-surface-inset px-3 py-2.5 min-h-[42px] min-w-[42px] inline-flex items-center justify-center text-amber-600 dark:text-amber-400"
                  >
                    <BellRing className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDossier(u.id)}
                    aria-label="Abrir expediente completo"
                    className="rounded-xl ms-surface-inset px-3 py-2.5 min-h-[42px] min-w-[42px] inline-flex items-center justify-center text-slate-700 dark:text-slate-200"
                  >
                    <UserCheck className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop & Landscape Tablet Table Layout */}
          <div className="hidden md:block rounded-3xl ms-surface overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200/70 dark:border-white/10 bg-slate-50/70 dark:bg-slate-900/50 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Usuario</th>
                    <th className="px-4 py-3 font-semibold">Estado</th>
                    <th className="px-4 py-3 font-semibold">Dónde está</th>
                    <th className="px-4 py-3 font-semibold">Qué está haciendo</th>
                    <th className="px-4 py-3 font-semibold text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                  {filtered.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="relative">
                            <Avatar name={u.displayName} src={u.avatarUrl} size="sm" />
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${
                                u.isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              {u.displayName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {u.username ? `@${u.username}` : u.email} · {u.role}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                        {u.isOnline ? (
                          <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            <span>En línea</span>
                            {u.activeTabCount > 1 && (
                              <span className="text-[11px] font-mono text-slate-400">
                                ({u.activeTabCount})
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            {formatRelativeOfflineTime(u.lastSeenAt)}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatRouteLabel(u.route, u.subTab)}
                        </p>
                        {u.roomContext && (
                          <p className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                            {u.roomContext}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 max-w-xs">
                        <div className="flex items-start gap-1.5 text-slate-600 dark:text-slate-300">
                          <Activity className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">
                            {u.activity || (u.isOnline ? 'Activo en MyStudent' : 'Última sesión cerrada')}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canInspectScreen && (
                            <button
                              type="button"
                              disabled={!u.isOnline}
                              onClick={() => setInspectTarget(u)}
                              title={
                                u.isOnline
                                  ? 'Solicitar ver pantalla en vídeo 60 FPS y puntero en directo'
                                  : 'Solo disponible cuando el usuario está en línea'
                              }
                              className={`rounded-xl px-3 py-1.5 font-semibold inline-flex items-center gap-1.5 transition-colors ${
                                u.isOnline
                                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                              }`}
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Ver en vivo</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setHistoryTarget(u)}
                            title="Ver historial de última semana y último mes (máx. 30 días)"
                            className="rounded-xl ms-surface-inset px-2.5 py-1.5 font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 inline-flex items-center gap-1"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>Historial</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSendDirectAlert(u.id)}
                            title="Enviar alerta modal directa"
                            className="rounded-xl ms-surface-inset px-2.5 py-1.5 font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                          >
                            <BellRing className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenDossier(u.id)}
                            title="Abrir expediente completo"
                            className="rounded-xl ms-surface-inset px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <LiveScreenInspectModal
        targetUser={inspectTarget}
        onClose={() => setInspectTarget(null)}
        onSendDirectAlert={onSendDirectAlert}
        onOpenDossier={onOpenDossier}
        onOpenHistory={(user) => setHistoryTarget(user)}
      />

      <UserActivityHistoryModal
        user={historyTarget}
        onClose={() => setHistoryTarget(null)}
        onOpenDossier={onOpenDossier}
      />
    </div>
  );
}
