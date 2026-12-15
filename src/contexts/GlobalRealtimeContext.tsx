import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { apiFetch, getAuthToken } from '../lib/api.ts';
import { useAuth } from './AuthContext.tsx';
import type { AppRoute } from '../types/mystudent.ts';

export interface LivePresenceRecord {
  profileId: string;
  displayName: string;
  role: string;
  route: string;
  subTab: string;
  activity: string;
  roomContext: string;
  viewportWidth: number;
  viewportHeight: number;
  connectedAt: string;
  lastPingAt: string;
  activeTabCount: number;
}

export interface LiveInspectFrameData {
  targetUserId: string;
  html: string;
  route: string;
  subTab: string;
  activity: string;
  roomContext: string;
  scrollY: number;
  scrollHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  darkMode: boolean;
  ts: string;
}

export interface LiveInspectScrollData {
  targetUserId: string;
  scrollY: number;
  scrollHeight: number;
  ts: string;
}

export interface LiveInspectPointerData {
  targetUserId: string;
  xPct: number;
  yPct: number;
  clicking: boolean;
  pointerType: 'mouse' | 'touch';
  ts: string;
}

export interface ScreenShareRequest {
  requestId: string;
  adminId?: string;
  adminName: string;
  requestedAt: string;
}

export type InspectSessionStatus =
  | 'idle'
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'ended_by_user'
  | 'offline';

export interface TargetedModalAlert {
  id: string;
  title: string;
  message: string;
  category: string;
  priority: 'NORMAL' | 'IMPORTANT' | 'URGENT' | string;
  displayMode?: string;
  requiresAck?: boolean;
  ctaLabel?: string;
  ctaPath?: string;
  sentAt: string;
  expiresAt?: string | null;
}

const INSPECT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

interface GlobalRealtimeContextValue {
  wsConnected: boolean;
  onlineUsersById: Record<string, LivePresenceRecord>;
  pendingAlerts: TargetedModalAlert[];
  acknowledgeAlert: (id: string, action?: 'ack' | 'dismiss') => Promise<void>;
  reportNavigationState: (
    route: AppRoute,
    subTab?: string,
    activity?: string,
    roomContext?: string
  ) => void;
  subscribeAdminPresence: (enabled: boolean) => void;
  startInspectingUser: (targetUserId: string) => void;
  stopInspectingUser: (targetUserId: string) => void;
  activeInspectFrame: LiveInspectFrameData | null;
  activeInspectScroll: LiveInspectScrollData | null;
  activeInspectPointer: LiveInspectPointerData | null;
  remoteInspectVideoStream: MediaStream | null;
  inspectStatus: InspectSessionStatus;
  inspectTargetOffline: boolean;
  inspectTargetId: string | null;
  screenShareRequest: ScreenShareRequest | null;
  isSharingScreen: boolean;
  isSharingNativeVideo: boolean;
  supportsNativeScreenShare: boolean;
  sharingAdminName: string;
  respondToScreenShare: (accepted: boolean) => Promise<void>;
  upgradeToNativeVideoShare: () => Promise<boolean>;
  stopSharingScreen: () => void;
}

const GlobalRealtimeContext = createContext<GlobalRealtimeContextValue | null>(null);

const ROUTE_ACTIVITY_LABELS: Record<string, string> = {
  dashboard: 'En el panel principal',
  study: 'En la zona de estudio',
  party: 'En MyStudent Party',
  games: 'En Hide & Seek 3D',
  ai: 'Usando MyStudent AI',
  community: 'En Comunidad',
  calendar: 'Organizando calendario y horario',
  profile: 'En su perfil y ajustes',
  admin: 'En el Centro de Control',
};

const SUBTAB_ACTIVITY_LABELS: Record<string, string> = {
  academic: 'Gestionando asignaturas, tareas y notas',
  focus: 'En sesión de estudio y enfoque',
  study_rooms: 'En Salas de Estudio',
  academy: 'En MyStudent Academy',
  gamification: 'Viendo progreso, tienda y logros',
  social: 'Viendo el muro de actividad',
  network: 'En Amigos y Grupos',
  classes: 'En Clases',
  messages: 'En Mensajes directos',
  schedule: 'Consultando horario semanal',
  reminders: 'Gestionando recordatorios',
  notifications: 'Configurando notificaciones',
  support: 'En soporte y tickets',
};

function describeDefaultActivity(route: string, subTab?: string): string {
  if (subTab && SUBTAB_ACTIVITY_LABELS[subTab]) {
    return SUBTAB_ACTIVITY_LABELS[subTab];
  }
  return ROUTE_ACTIVITY_LABELS[route] || 'Navegando en MyStudent';
}

function quickHashStr(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + ':' + input.length;
}

function collectStyleSnapshotTags(): string {
  const parts: string[] = [];
  try {
    const nodes = document.querySelectorAll('head style, head link[rel="stylesheet"]');
    nodes.forEach((el) => {
      if (el.tagName === 'LINK') {
        const href = (el as HTMLLinkElement).href;
        if (href && !href.startsWith('javascript:')) {
          parts.push(`<link rel="stylesheet" href="${href.replace(/"/g, '&quot;')}" />`);
        }
      } else if (el.tagName === 'STYLE') {
        const css = el.textContent || '';
        if (css.length > 0 && css.length < 95_000) {
          parts.push(`<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`);
        }
      }
    });
  } catch {
    // ignore stylesheet inspection restrictions
  }
  return parts.join('\n');
}

function buildSanitizedMirrorHtml(darkMode: boolean): {
  html: string;
  scrollY: number;
  scrollHeight: number;
} {
  const root =
    document.getElementById('mystudent-app-root') ||
    document.getElementById('root') ||
    document.body;

  const clone = root.cloneNode(true) as HTMLElement;

  // Strip executable elements, alert modal overlays, and sharing consent UI
  clone
    .querySelectorAll(
      'script, iframe, object, embed, [data-mystudent-alert-modal="true"], [data-mystudent-share-ui="true"]'
    )
    .forEach((el) => el.remove());

  const originalInputs = root.querySelectorAll('input, textarea, select');
  const clonedInputs = clone.querySelectorAll('input, textarea, select');

  clonedInputs.forEach((el, index) => {
    const orig = originalInputs[index];
    if (el instanceof HTMLInputElement) {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (
        type === 'password' ||
        el.name?.toLowerCase().includes('password') ||
        el.name?.toLowerCase().includes('token')
      ) {
        el.setAttribute('value', '••••••••');
        el.value = '••••••••';
      } else if (type === 'checkbox' || type === 'radio') {
        if (orig instanceof HTMLInputElement && orig.checked) {
          el.setAttribute('checked', 'checked');
        } else {
          el.removeAttribute('checked');
        }
      } else if (orig instanceof HTMLInputElement) {
        el.setAttribute('value', orig.value.slice(0, 200));
      }
    } else if (el instanceof HTMLTextAreaElement && orig instanceof HTMLTextAreaElement) {
      el.textContent = orig.value.slice(0, 600);
    } else if (el instanceof HTMLSelectElement && orig instanceof HTMLSelectElement) {
      el.value = orig.value;
    }
  });

  // Remove inline on* handlers and javascript: href/src attributes
  const allElements = [clone, ...Array.from(clone.querySelectorAll('*'))];
  for (const node of allElements) {
    const attrs = Array.from(node.attributes);
    for (const attr of attrs) {
      const nameLower = attr.name.toLowerCase();
      const valLower = attr.value.trim().toLowerCase();
      if (nameLower.startsWith('on')) {
        node.removeAttribute(attr.name);
      } else if (
        (nameLower === 'href' || nameLower === 'src' || nameLower === 'action') &&
        valLower.startsWith('javascript:')
      ) {
        node.removeAttribute(attr.name);
      }
    }
  }

  // Replace live canvas elements with compact visual badges or scaled snapshot when tiny
  const origCanvases = root.querySelectorAll('canvas');
  const cloneCanvases = clone.querySelectorAll('canvas');
  cloneCanvases.forEach((cEl, idx) => {
    const orig = origCanvases[idx];
    const placeholder = document.createElement('div');
    placeholder.className = cEl.className || '';
    placeholder.setAttribute(
      'style',
      'display:flex;align-items:center;justify-content:center;min-height:180px;background:#0f172a;color:#94a3b8;font-size:12px;border-radius:12px;border:1px solid rgba(148,163,184,0.25);'
    );
    try {
      if (orig && orig.width > 0 && orig.height > 0) {
        const dataUrl = orig.toDataURL('image/jpeg', 0.45);
        if (dataUrl.length < 48_000) {
          const img = document.createElement('img');
          img.src = dataUrl;
          img.alt = 'Vista canvas';
          img.className = cEl.className || '';
          img.setAttribute(
            'style',
            'width:100%;height:auto;max-height:360px;object-fit:contain;border-radius:12px;'
          );
          cEl.replaceWith(img);
          return;
        }
      }
    } catch {
      // WebGL canvas without preserveDrawingBuffer falls back cleanly to label
    }
    placeholder.textContent = 'Lienzo interactivo en ejecución (2D / WebGL)';
    cEl.replaceWith(placeholder);
  });

  const scrollY = Math.round(window.scrollY || document.documentElement.scrollTop || 0);
  const scrollHeight = Math.round(document.documentElement.scrollHeight || root.scrollHeight || 0);
  const styleTags = collectStyleSnapshotTags();
  const rootClasses = document.documentElement.className || (darkMode ? 'dark' : '');
  const bodyClasses = document.body.className || '';

  // Render full scrollable document height without freezing scrollY inside HTML
  // so 60Hz inspect:scroll updates can GPU-translate without reloading the iframe.
  const docHtml = `<!doctype html>
<html lang="es" class="${rootClasses.replace(/"/g, '')}">
<head>
<meta charset="utf-8" />
${styleTags}
<style>
  html, body {
    height: auto !important;
    min-height: 100vh !important;
    overflow: visible !important;
    pointer-events: none !important;
    user-select: none !important;
  }
</style>
</head>
<body class="${bodyClasses.replace(/"/g, '')}">
${clone.outerHTML}
</body>
</html>`;

  return {
    html: docHtml.slice(0, 250_000),
    scrollY,
    scrollHeight,
  };
}

export function GlobalRealtimeProvider({ children }: { children: React.ReactNode }) {
  const { supabaseUser, profile, darkMode } = useAuth();
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineUsersById, setOnlineUsersById] = useState<Record<string, LivePresenceRecord>>({});
  const [pendingAlerts, setPendingAlerts] = useState<TargetedModalAlert[]>([]);

  // Admin inspector states
  const [inspectTargetId, setInspectTargetId] = useState<string | null>(null);
  const [activeInspectFrame, setActiveInspectFrame] = useState<LiveInspectFrameData | null>(null);
  const [activeInspectScroll, setActiveInspectScroll] = useState<LiveInspectScrollData | null>(
    null
  );
  const [activeInspectPointer, setActiveInspectPointer] =
    useState<LiveInspectPointerData | null>(null);
  const [remoteInspectVideoStream, setRemoteInspectVideoStream] = useState<MediaStream | null>(
    null
  );
  const [inspectStatus, setInspectStatus] = useState<InspectSessionStatus>('idle');
  const [inspectTargetOffline, setInspectTargetOffline] = useState(false);

  // Target user consent & sharing states
  const [screenShareRequest, setScreenShareRequest] = useState<ScreenShareRequest | null>(null);
  const [isSharingScreen, setIsSharingScreen] = useState(false);
  const [isSharingNativeVideo, setIsSharingNativeVideo] = useState(false);
  const [sharingAdminName, setSharingAdminName] = useState('Administrador');

  const supportsNativeScreenShare =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

  const wsRef = useRef<WebSocket | null>(null);
  const aliveRef = useRef(true);
  const adminSubscribedRef = useRef(false);
  const inspectTargetRef = useRef<string | null>(null);
  const inspectTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const debouncedFrameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFrameHashRef = useRef<string>('');
  const lastFrameSentAtRef = useRef<number>(0);

  // WebRTC Refs (Sender + Admin Receiver)
  const screenStreamRef = useRef<MediaStream | null>(null);
  const senderPeerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const senderPendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const activeWatcherAdminIdsRef = useRef<Set<string>>(new Set());

  const adminPeerConnRef = useRef<RTCPeerConnection | null>(null);
  const adminPendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  const darkModeRef = useRef(darkMode);
  darkModeRef.current = darkMode;

  const currentTelemetryRef = useRef({
    route: 'dashboard',
    subTab: '',
    activity: 'En el panel principal',
    roomContext: '',
  });

  const sendWs = useCallback((type: string, payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify({ type, payload }));
      return true;
    } catch {
      return false;
    }
  }, []);

  const closeAllSenderPeers = useCallback(() => {
    for (const pc of senderPeerConnsRef.current.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    senderPeerConnsRef.current.clear();
    senderPendingIceRef.current.clear();
  }, []);

  const closeNativeScreenStream = useCallback(() => {
    const stream = screenStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      screenStreamRef.current = null;
    }
    setIsSharingNativeVideo(false);
    closeAllSenderPeers();
  }, [closeAllSenderPeers]);

  const closeAdminReceiverPeer = useCallback(() => {
    if (adminPeerConnRef.current) {
      try {
        adminPeerConnRef.current.close();
      } catch {
        // ignore
      }
      adminPeerConnRef.current = null;
    }
    adminPendingIceRef.current = [];
    setRemoteInspectVideoStream(null);
  }, []);

  const stopScreenCapture = useCallback(() => {
    if (inspectTimerRef.current) {
      clearInterval(inspectTimerRef.current);
      inspectTimerRef.current = null;
    }
    if (debouncedFrameTimerRef.current) {
      clearTimeout(debouncedFrameTimerRef.current);
      debouncedFrameTimerRef.current = null;
    }
    lastFrameHashRef.current = '';
    activeWatcherAdminIdsRef.current.clear();
    closeNativeScreenStream();
    setIsSharingScreen(false);
  }, [closeNativeScreenStream]);

  const createAndSendOfferToAdmin = useCallback(
    async (adminId: string) => {
      const stream = screenStreamRef.current;
      if (!adminId || !stream) return;
      const videoTracks = stream.getVideoTracks();
      if (videoTracks.length === 0 || videoTracks[0].readyState !== 'live') return;

      const existing = senderPeerConnsRef.current.get(adminId);
      if (existing) {
        try {
          existing.close();
        } catch {
          // ignore
        }
      }
      senderPendingIceRef.current.delete(adminId);

      const pc = new RTCPeerConnection({ iceServers: INSPECT_ICE_SERVERS });
      senderPeerConnsRef.current.set(adminId, pc);

      for (const track of videoTracks) {
        try {
          track.contentHint = 'motion';
        } catch {
          // ignore unsupported browser property
        }
        const sender = pc.addTrack(track, stream);
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          params.encodings[0].maxFramerate = 60;
          params.encodings[0].maxBitrate = 4_000_000;
          params.degradationPreference = 'maintain-framerate';
          await sender.setParameters(params);
        } catch {
          // ignore if browser restricts setParameters on screen capture
        }
      }

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          sendWs('inspect:rtc:ice', {
            targetAdminId: adminId,
            candidate: evt.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (senderPeerConnsRef.current.get(adminId) === pc) {
            senderPeerConnsRef.current.delete(adminId);
          }
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendWs('inspect:rtc:offer', {
          targetAdminId: adminId,
          sdp: offer,
        });
      } catch {
        // ignore negotiation abort
      }
    },
    [sendWs]
  );

  const emitMirrorFrame = useCallback(
    (force = false) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      try {
        const snap = buildSanitizedMirrorHtml(darkModeRef.current);
        const hash = quickHashStr(snap.html);
        const now = Date.now();
        // Skip duplicate HTML snapshots so scrolling never triggers a white flash reload
        if (!force && hash === lastFrameHashRef.current && now - lastFrameSentAtRef.current < 4000) {
          return;
        }
        lastFrameHashRef.current = hash;
        lastFrameSentAtRef.current = now;
        const cur = currentTelemetryRef.current;
        sendWs('inspect:frame', {
          html: snap.html,
          route: cur.route,
          subTab: cur.subTab,
          activity: cur.activity,
          roomContext: cur.roomContext,
          scrollY: snap.scrollY,
          scrollHeight: snap.scrollHeight,
          viewportWidth: window.innerWidth || 1280,
          viewportHeight: window.innerHeight || 720,
          darkMode: darkModeRef.current,
        });
      } catch {
        // Never break host UI on snapshot serialization issues
      }
    },
    [sendWs]
  );

  const startScreenCapture = useCallback(
    (adminName?: string, watcherAdminIds?: string[]) => {
      if (inspectTimerRef.current) {
        clearInterval(inspectTimerRef.current);
        inspectTimerRef.current = null;
      }
      if (adminName) setSharingAdminName(adminName);
      if (Array.isArray(watcherAdminIds)) {
        for (const id of watcherAdminIds) {
          if (id) activeWatcherAdminIdsRef.current.add(id);
        }
      }
      setIsSharingScreen(true);
      emitMirrorFrame(true);

      // If native 60 FPS video stream is ready, immediately open WebRTC to all active watcher admins
      if (screenStreamRef.current) {
        for (const adminId of activeWatcherAdminIdsRef.current) {
          void createAndSendOfferToAdmin(adminId);
        }
      }

      // Backup heartbeat ONLY checks HTML hash diff (ignored when unchanged, zero scroll flashes)
      inspectTimerRef.current = setInterval(() => {
        emitMirrorFrame(false);
      }, 900);
    },
    [emitMirrorFrame, createAndSendOfferToAdmin]
  );

  const captureNativeDisplayStream = useCallback(async (): Promise<MediaStream | null> => {
    if (!supportsNativeScreenShare) return null;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 60, min: 30, max: 60 },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'include',
      } as DisplayMediaStreamOptions);

      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }

      closeNativeScreenStream();
      screenStreamRef.current = stream;
      setIsSharingNativeVideo(true);

      videoTrack.addEventListener('ended', () => {
        // User stopped sharing from Chrome's built-in floating bar
        stopScreenCapture();
        sendWs('inspect:stop_by_user', {});
      });

      return stream;
    } catch {
      return null;
    }
  }, [supportsNativeScreenShare, closeNativeScreenStream, stopScreenCapture, sendWs]);

  const upgradeToNativeVideoShare = useCallback(async (): Promise<boolean> => {
    const stream = await captureNativeDisplayStream();
    if (!stream) return false;
    for (const adminId of activeWatcherAdminIdsRef.current) {
      void createAndSendOfferToAdmin(adminId);
    }
    return true;
  }, [captureNativeDisplayStream, createAndSendOfferToAdmin]);

  const respondToScreenShare = useCallback(
    async (accepted: boolean) => {
      if (!screenShareRequest) return;
      const req = screenShareRequest;
      setScreenShareRequest(null);

      if (!accepted) {
        sendWs('inspect:consent', { requestId: req.requestId, accepted: false });
        stopScreenCapture();
        return;
      }

      if (req.adminId) {
        activeWatcherAdminIdsRef.current.add(req.adminId);
      }

      // Invoke getDisplayMedia immediately on user gesture for 60 FPS WebRTC video when supported
      if (supportsNativeScreenShare) {
        const stream = await captureNativeDisplayStream();
        if (stream && req.adminId) {
          activeWatcherAdminIdsRef.current.add(req.adminId);
        }
      }

      sendWs('inspect:consent', {
        requestId: req.requestId,
        accepted: true,
      });
      startScreenCapture(req.adminName, req.adminId ? [req.adminId] : undefined);
    },
    [
      screenShareRequest,
      sendWs,
      stopScreenCapture,
      supportsNativeScreenShare,
      captureNativeDisplayStream,
      startScreenCapture,
    ]
  );

  const stopSharingScreen = useCallback(() => {
    stopScreenCapture();
    sendWs('inspect:stop_by_user', {});
  }, [stopScreenCapture, sendWs]);

  // Stream 60Hz pointer + 60Hz scroll + debounced DOM diffs while sharing is active
  useEffect(() => {
    if (!isSharingScreen) return;

    let lastPointerSentAt = 0;
    let lastScrollSentAt = 0;

    const sendPointer = (
      clientX: number,
      clientY: number,
      clicking: boolean,
      pointerType: 'mouse' | 'touch',
      force = false
    ) => {
      const now = Date.now();
      if (!force && now - lastPointerSentAt < 16) return; // up to 60 FPS pointer updates
      lastPointerSentAt = now;
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      sendWs('inspect:pointer', {
        xPct: Math.min(1, Math.max(0, clientX / vw)),
        yPct: Math.min(1, Math.max(0, clientY / vh)),
        clicking,
        pointerType,
      });
    };

    const scheduleQuickFrame = () => {
      if (debouncedFrameTimerRef.current) {
        clearTimeout(debouncedFrameTimerRef.current);
      }
      debouncedFrameTimerRef.current = setTimeout(() => {
        emitMirrorFrame(false);
      }, 140);
    };

    const onMouseMove = (e: MouseEvent) => {
      sendPointer(e.clientX, e.clientY, (e.buttons & 1) === 1, 'mouse');
    };
    const onMouseDown = (e: MouseEvent) => {
      sendPointer(e.clientX, e.clientY, true, 'mouse', true);
      scheduleQuickFrame();
    };
    const onMouseUp = (e: MouseEvent) => {
      sendPointer(e.clientX, e.clientY, false, 'mouse', true);
      scheduleQuickFrame();
    };
    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      sendPointer(t.clientX, t.clientY, true, 'touch', true);
      scheduleQuickFrame();
    };
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      sendPointer(t.clientX, t.clientY, true, 'touch');
    };
    const onTouchEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (!t) return;
      sendPointer(t.clientX, t.clientY, false, 'touch', true);
      scheduleQuickFrame();
    };
    const onScroll = () => {
      const now = Date.now();
      if (now - lastScrollSentAt < 16) return; // ~60 FPS scroll sync without HTML reload!
      lastScrollSentAt = now;
      const root =
        document.getElementById('mystudent-app-root') ||
        document.getElementById('root') ||
        document.body;
      sendWs('inspect:scroll', {
        scrollY: Math.round(window.scrollY || document.documentElement.scrollTop || 0),
        scrollHeight: Math.round(document.documentElement.scrollHeight || root.scrollHeight || 0),
      });
    };
    const onInputOrChange = () => {
      scheduleQuickFrame();
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mousedown', onMouseDown, { passive: true });
    window.addEventListener('mouseup', onMouseUp, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('input', onInputOrChange, { passive: true });
    window.addEventListener('change', onInputOrChange, { passive: true });

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('input', onInputOrChange);
      window.removeEventListener('change', onInputOrChange);
    };
  }, [isSharingScreen, sendWs, emitMirrorFrame]);

  const fetchPendingAlerts = useCallback(async () => {
    try {
      const res = await apiFetch<{ alerts?: TargetedModalAlert[] }>(
        '/api/notifications/announcements/pending'
      );
      if (Array.isArray(res.alerts)) {
        setPendingAlerts(res.alerts);
      }
    } catch {
      // silent fallback
    }
  }, []);

  const acknowledgeAlert = useCallback(async (id: string, action: 'ack' | 'dismiss' = 'ack') => {
    setPendingAlerts((prev) => prev.filter((a) => a.id !== id));
    try {
      await apiFetch(`/api/notifications/announcements/${encodeURIComponent(id)}/ack`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
    } catch {
      // ignore network error after local dismissal
    }
  }, []);

  const reportNavigationState = useCallback(
    (route: AppRoute, subTab?: string, activity?: string, roomContext?: string) => {
      const resolvedSub = subTab || '';
      const resolvedActivity = activity || describeDefaultActivity(route, resolvedSub);
      const resolvedRoom = roomContext ?? '';
      currentTelemetryRef.current = {
        route,
        subTab: resolvedSub,
        activity: resolvedActivity,
        roomContext: resolvedRoom,
      };
      sendWs('presence:update', {
        ...currentTelemetryRef.current,
        viewportWidth: window.innerWidth || 1280,
        viewportHeight: window.innerHeight || 720,
      });
      if (isSharingScreen) {
        setTimeout(() => emitMirrorFrame(true), 80);
      }
    },
    [sendWs, isSharingScreen, emitMirrorFrame]
  );

  useEffect(() => {
    const handler = (evt: Event) => {
      const custom = evt as CustomEvent<{ activity?: string; roomContext?: string }>;
      if (!custom.detail) return;
      currentTelemetryRef.current = {
        ...currentTelemetryRef.current,
        ...(custom.detail.activity !== undefined ? { activity: custom.detail.activity } : {}),
        ...(custom.detail.roomContext !== undefined
          ? { roomContext: custom.detail.roomContext }
          : {}),
      };
      sendWs('presence:update', {
        ...currentTelemetryRef.current,
        viewportWidth: window.innerWidth || 1280,
        viewportHeight: window.innerHeight || 720,
      });
    };
    window.addEventListener('mystudent:activity-hint', handler as EventListener);
    return () => window.removeEventListener('mystudent:activity-hint', handler as EventListener);
  }, [sendWs]);

  const subscribeAdminPresence = useCallback(
    (enabled: boolean) => {
      adminSubscribedRef.current = enabled;
      sendWs(enabled ? 'admin:presence:subscribe' : 'admin:presence:unsubscribe', {});
    },
    [sendWs]
  );

  const startInspectingUser = useCallback(
    (targetUserId: string) => {
      if (inspectTargetRef.current && inspectTargetRef.current !== targetUserId) {
        sendWs('admin:inspect:stop', { targetUserId: inspectTargetRef.current });
      }
      closeAdminReceiverPeer();
      inspectTargetRef.current = targetUserId;
      setInspectTargetId(targetUserId);
      setActiveInspectFrame(null);
      setActiveInspectScroll(null);
      setActiveInspectPointer(null);
      setInspectTargetOffline(false);
      setInspectStatus('pending');
      sendWs('admin:inspect:start', { targetUserId });
    },
    [sendWs, closeAdminReceiverPeer]
  );

  const stopInspectingUser = useCallback(
    (targetUserId: string) => {
      if (inspectTargetRef.current === targetUserId) {
        inspectTargetRef.current = null;
        setInspectTargetId(null);
        setActiveInspectFrame(null);
        setActiveInspectScroll(null);
        setActiveInspectPointer(null);
        setInspectTargetOffline(false);
        setInspectStatus('idle');
        closeAdminReceiverPeer();
      }
      sendWs('admin:inspect:stop', { targetUserId });
    },
    [sendWs, closeAdminReceiverPeer]
  );

  useEffect(() => {
    if (!supabaseUser || !profile?.onboardingCompleted) {
      stopScreenCapture();
      closeAdminReceiverPeer();
      setScreenShareRequest(null);
      setPendingAlerts([]);
      setWsConnected(false);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      return;
    }

    aliveRef.current = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    void fetchPendingAlerts();

    const connect = async () => {
      if (!aliveRef.current) return;
      const existing = wsRef.current;
      if (
        existing &&
        (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }

      const token = await getAuthToken();
      if (!token || !aliveRef.current) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setWsConnected(true);
        sendWs('presence:update', {
          ...currentTelemetryRef.current,
          viewportWidth: window.innerWidth || 1280,
          viewportHeight: window.innerHeight || 720,
        });
        if (adminSubscribedRef.current) {
          sendWs('admin:presence:subscribe', {});
        }
        if (inspectTargetRef.current) {
          sendWs('admin:inspect:start', { targetUserId: inspectTargetRef.current });
        }
      };

      ws.onmessage = async (evt) => {
        try {
          const msg = JSON.parse(String(evt.data || '{}')) as {
            type?: string;
            payload?: Record<string, unknown>;
          };
          const payload = msg.payload || {};

          switch (msg.type) {
            case 'ws:connected':
              setWsConnected(true);
              break;
            case 'inspect:request': {
              const reqId = typeof payload.requestId === 'string' ? payload.requestId : '';
              const adminName =
                typeof payload.adminName === 'string' ? payload.adminName : 'Administrador';
              const requestedAt =
                typeof payload.requestedAt === 'string'
                  ? payload.requestedAt
                  : new Date().toISOString();
              if (reqId) {
                setScreenShareRequest({
                  requestId: reqId,
                  adminId: typeof payload.adminId === 'string' ? payload.adminId : undefined,
                  adminName,
                  requestedAt,
                });
              }
              break;
            }
            case 'inspect:request_resolved':
              setScreenShareRequest(null);
              break;
            case 'inspect:start': {
              setScreenShareRequest(null);
              const adminIds = Array.isArray(payload.watcherAdminIds)
                ? (payload.watcherAdminIds as string[])
                : typeof payload.adminId === 'string' && payload.adminId
                ? [payload.adminId]
                : [];
              startScreenCapture(
                typeof payload.adminName === 'string' ? payload.adminName : undefined,
                adminIds
              );
              break;
            }
            case 'inspect:stop':
              setScreenShareRequest(null);
              stopScreenCapture();
              break;
            case 'inspect:rtc:answer': {
              const fromAdminId = typeof payload.fromAdminId === 'string' ? payload.fromAdminId : '';
              const pc = senderPeerConnsRef.current.get(fromAdminId);
              if (pc && payload.sdp) {
                await pc.setRemoteDescription(
                  new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit)
                );
                const queued = senderPendingIceRef.current.get(fromAdminId) || [];
                senderPendingIceRef.current.delete(fromAdminId);
                for (const c of queued) {
                  await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
                }
              }
              break;
            }
            case 'inspect:rtc:ice': {
              const fromAdminId = typeof payload.fromAdminId === 'string' ? payload.fromAdminId : '';
              const pc = senderPeerConnsRef.current.get(fromAdminId);
              if (payload.candidate && pc) {
                const cand = payload.candidate as RTCIceCandidateInit;
                if (pc.remoteDescription) {
                  await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                } else {
                  const arr = senderPendingIceRef.current.get(fromAdminId) || [];
                  arr.push(cand);
                  senderPendingIceRef.current.set(fromAdminId, arr);
                }
              }
              break;
            }
            case 'admin:inspect:rtc:offer': {
              const targetUserId =
                typeof payload.targetUserId === 'string' ? payload.targetUserId : '';
              if (targetUserId !== inspectTargetRef.current || !payload.sdp) break;

              closeAdminReceiverPeer();
              const pc = new RTCPeerConnection({ iceServers: INSPECT_ICE_SERVERS });
              adminPeerConnRef.current = pc;

              pc.ontrack = (trackEvt) => {
                const stream =
                  trackEvt.streams[0] || new MediaStream([trackEvt.track]);
                setRemoteInspectVideoStream(stream);
                setInspectStatus('accepted');
                setInspectTargetOffline(false);
              };

              pc.onicecandidate = (iceEvt) => {
                if (iceEvt.candidate) {
                  sendWs('inspect:rtc:ice', {
                    targetUserId,
                    candidate: iceEvt.candidate.toJSON(),
                  });
                }
              };

              await pc.setRemoteDescription(
                new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit)
              );
              const queued = adminPendingIceRef.current;
              adminPendingIceRef.current = [];
              for (const c of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
              }
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              sendWs('inspect:rtc:answer', {
                targetUserId,
                sdp: answer,
              });
              break;
            }
            case 'admin:inspect:rtc:ice': {
              const targetUserId =
                typeof payload.targetUserId === 'string' ? payload.targetUserId : '';
              if (targetUserId !== inspectTargetRef.current || !payload.candidate) break;
              const cand = payload.candidate as RTCIceCandidateInit;
              const pc = adminPeerConnRef.current;
              if (pc && pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              } else {
                adminPendingIceRef.current.push(cand);
              }
              break;
            }
            case 'ADMIN_ALERT_MODAL': {
              const alertItem = payload as unknown as TargetedModalAlert;
              if (alertItem?.id && alertItem?.title) {
                setPendingAlerts((prev) => {
                  if (prev.some((a) => a.id === alertItem.id)) return prev;
                  return [alertItem, ...prev];
                });
              }
              break;
            }
            case 'admin:presence:snapshot': {
              const list = Array.isArray(payload.onlineUsers)
                ? (payload.onlineUsers as LivePresenceRecord[])
                : [];
              const nextMap: Record<string, LivePresenceRecord> = {};
              for (const u of list) {
                nextMap[u.profileId] = u;
              }
              setOnlineUsersById(nextMap);
              break;
            }
            case 'admin:presence:delta': {
              const isOnline = Boolean(payload.online);
              if (isOnline && payload.presence) {
                const rec = payload.presence as LivePresenceRecord;
                setOnlineUsersById((prev) => ({ ...prev, [rec.profileId]: rec }));
              } else if (!isOnline && typeof payload.profileId === 'string') {
                const pid = payload.profileId;
                setOnlineUsersById((prev) => {
                  const copy = { ...prev };
                  delete copy[pid];
                  return copy;
                });
              }
              break;
            }
            case 'admin:inspect:pending':
              if (payload.targetUserId === inspectTargetRef.current) {
                setInspectTargetOffline(false);
                setInspectStatus('pending');
              }
              break;
            case 'admin:inspect:accepted':
              if (payload.targetUserId === inspectTargetRef.current) {
                setInspectTargetOffline(false);
                setInspectStatus('accepted');
              }
              break;
            case 'admin:inspect:rejected':
              if (payload.targetUserId === inspectTargetRef.current) {
                setInspectTargetOffline(false);
                setInspectStatus('rejected');
                closeAdminReceiverPeer();
              }
              break;
            case 'admin:inspect:ended_by_user':
              if (payload.targetUserId === inspectTargetRef.current) {
                setInspectStatus('ended_by_user');
                setActiveInspectPointer(null);
                closeAdminReceiverPeer();
              }
              break;
            case 'admin:inspect:pointer': {
              const ptr = payload as unknown as LiveInspectPointerData;
              if (ptr?.targetUserId === inspectTargetRef.current) {
                setActiveInspectPointer(ptr);
              }
              break;
            }
            case 'admin:inspect:scroll': {
              const scr = payload as unknown as LiveInspectScrollData;
              if (scr?.targetUserId === inspectTargetRef.current) {
                setActiveInspectScroll(scr);
              }
              break;
            }
            case 'admin:inspect:frame': {
              const frame = payload as unknown as LiveInspectFrameData;
              if (frame?.targetUserId === inspectTargetRef.current) {
                setInspectTargetOffline(false);
                setInspectStatus('accepted');
                setActiveInspectFrame(frame);
                setActiveInspectScroll({
                  targetUserId: frame.targetUserId,
                  scrollY: frame.scrollY,
                  scrollHeight: frame.scrollHeight,
                  ts: frame.ts,
                });
              }
              break;
            }
            case 'admin:inspect:offline': {
              if (payload.targetUserId === inspectTargetRef.current) {
                setInspectTargetOffline(true);
                setInspectStatus('offline');
                setActiveInspectPointer(null);
                closeAdminReceiverPeer();
              }
              break;
            }
            default:
              break;
          }
        } catch {
          // ignore malformed event
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        setWsConnected(false);
        stopScreenCapture();
        closeAdminReceiverPeer();
        if (!aliveRef.current) return;
        attempt += 1;
        const delay = Math.min(12_000, 1000 * 2 ** Math.min(attempt - 1, 4));
        reconnectTimer = setTimeout(() => {
          void connect();
        }, delay);
      };
    };

    void connect();

    keepaliveTimer = setInterval(() => {
      sendWs('presence:update', {
        ...currentTelemetryRef.current,
        viewportWidth: window.innerWidth || 1280,
        viewportHeight: window.innerHeight || 720,
      });
    }, 25_000);

    return () => {
      aliveRef.current = false;
      stopScreenCapture();
      closeAdminReceiverPeer();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (keepaliveTimer) clearInterval(keepaliveTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [
    supabaseUser,
    profile?.onboardingCompleted,
    fetchPendingAlerts,
    sendWs,
    startScreenCapture,
    stopScreenCapture,
    closeAdminReceiverPeer,
  ]);

  return (
    <GlobalRealtimeContext.Provider
      value={{
        wsConnected,
        onlineUsersById,
        pendingAlerts,
        acknowledgeAlert,
        reportNavigationState,
        subscribeAdminPresence,
        startInspectingUser,
        stopInspectingUser,
        activeInspectFrame,
        activeInspectScroll,
        activeInspectPointer,
        remoteInspectVideoStream,
        inspectStatus,
        inspectTargetOffline,
        inspectTargetId,
        screenShareRequest,
        isSharingScreen,
        isSharingNativeVideo,
        supportsNativeScreenShare,
        sharingAdminName,
        respondToScreenShare,
        upgradeToNativeVideoShare,
        stopSharingScreen,
      }}
    >
      {children}
    </GlobalRealtimeContext.Provider>
  );
}

export function useGlobalRealtime() {
  const ctx = useContext(GlobalRealtimeContext);
  if (!ctx) {
    throw new Error('useGlobalRealtime debe usarse dentro de GlobalRealtimeProvider.');
  }
  return ctx;
}
