import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CircleHelp,
  Crown,
  DoorOpen,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  LogIn,
  Plus,
  RefreshCw,
  Play,
  ShieldAlert,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { getAuthToken } from '../../../lib/api.ts';
import {
  HIDE_SEEK_MAX_PLAYERS,
  HIDE_SEEK_PROTOCOL_VERSION,
  HIDE_SEEK_WS_PATH,
  isHideSeekVisibility,
  type HideSeekClientMessage,
  type HideSeekAbility,
  type HideSeekGameSnapshot,
  type HideSeekInput,
  type HideSeekMode,
  type HideSeekProp,
  type HideSeekPublicRoom,
  type HideSeekRoomState,
  type HideSeekServerMessage,
  type HideSeekVisibility,
  type ResumeCredentials,
} from '../../../games/hideAndSeek/protocol.ts';
import type { HideSeekQuality } from '../../../games/hideAndSeek/config.ts';
import { GameScene } from './client/GameScene.tsx';

type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'unauthenticated';

const RESUME_STORAGE_KEY = 'mystudent:hide-seek:resume';
const CONNECTION_TIMEOUT_MS = 10_000;
const MAX_RECONNECT_DELAY_MS = 15_000;

function readResumeCredentials(): ResumeCredentials | null {
  try {
    const stored = window.sessionStorage.getItem(RESUME_STORAGE_KEY);
    if (!stored) return null;
    const value: unknown = JSON.parse(stored);
    if (
      typeof value === 'object' &&
      value !== null &&
      'roomId' in value &&
      'resumeToken' in value &&
      typeof value.roomId === 'string' &&
      typeof value.resumeToken === 'string' &&
      value.roomId.length > 0 &&
      value.resumeToken.length > 0
    ) {
      return { roomId: value.roomId, resumeToken: value.resumeToken };
    }
  } catch {
    // sessionStorage puede no estar disponible en algunos contextos del navegador.
  }
  return null;
}

function clearStoredResume() {
  try {
    window.sessionStorage.removeItem(RESUME_STORAGE_KEY);
  } catch {
    // La salida local sigue funcionando aunque el navegador bloquee sessionStorage.
  }
}

function modeLabel(mode: HideSeekMode) {
  return mode === 'HIDE_AND_SEEK' ? 'Hide & Seek' : 'Prop Hunt';
}

function statusLabel(status: ConnectionState) {
  switch (status) {
    case 'connected':
      return 'Conectado';
    case 'reconnecting':
      return 'Reconectando';
    case 'unauthenticated':
      return 'Sin sesión';
    default:
      return 'Conectando';
  }
}

const buttonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButtonClass =
  `${buttonClass} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800`;
const inputClass =
  'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

export function HideAndSeekView() {
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [profileId, setProfileId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [rooms, setRooms] = useState<HideSeekPublicRoom[]>([]);
  const [room, setRoom] = useState<HideSeekRoomState | null>(null);
  const [gameSnapshot, setGameSnapshot] = useState<HideSeekGameSnapshot | null>(null);
  const [quality, setQuality] = useState<HideSeekQuality>('MEDIUM');
  const [mode, setMode] = useState<HideSeekMode>('HIDE_AND_SEEK');
  const [visibility, setVisibility] = useState<HideSeekVisibility>('PUBLIC');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const socketRef = useRef<WebSocket | null>(null);
  const authenticatedRef = useRef(false);
  const aliveRef = useRef(false);
  const connectingRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const resumeRef = useRef<ResumeCredentials | null>(null);
  const connectRef = useRef<() => Promise<void>>(async () => {});

  const sendMessage = useCallback((message: HideSeekClientMessage) => {
    const socket = socketRef.current;
    if (!authenticatedRef.current || !socket || socket.readyState !== WebSocket.OPEN) {
      setError('No hay una conexión autenticada con el servidor. Espera o vuelve a intentar.');
      return false;
    }
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      setError('No se pudo enviar la solicitud. Comprueba tu conexión e inténtalo de nuevo.');
      return false;
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    let stopped = false;

    const clearConnectionTimeout = () => {
      if (connectionTimeoutRef.current) {
        clearTimeout(connectionTimeoutRef.current);
        connectionTimeoutRef.current = null;
      }
    };

    const scheduleReconnect = () => {
      if (stopped || reconnectTimerRef.current) return;
      reconnectAttemptRef.current += 1;
      const exponent = Math.min(reconnectAttemptRef.current - 1, 5);
      const delay = Math.min(MAX_RECONNECT_DELAY_MS, 800 * 2 ** exponent);
      setConnection('reconnecting');
      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        void connectRef.current();
      }, delay);
    };

    connectRef.current = async () => {
      if (stopped || connectingRef.current) return;
      const existing = socketRef.current;
      if (
        existing &&
        (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }

      connectingRef.current = true;
      setConnection(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');
      setError('');
      try {
        const accessToken = await getAuthToken();
        if (stopped) return;
        if (!accessToken) {
          authenticatedRef.current = false;
          setConnection('unauthenticated');
          setError('Inicia sesión en MyStudent para acceder al lobby.');
          return;
        }

        const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${wsProtocol}//${window.location.host}${HIDE_SEEK_WS_PATH}`;
        let socket: WebSocket;
        try {
          socket = new WebSocket(wsUrl);
        } catch {
          setError('No se pudo abrir la conexión con el servidor de juego.');
          scheduleReconnect();
          return;
        }
        socketRef.current = socket;
        authenticatedRef.current = false;
        clearConnectionTimeout();
        connectionTimeoutRef.current = setTimeout(() => {
          if (socketRef.current !== socket || socket.readyState === WebSocket.OPEN) {
            // Si ya abrió, este mismo límite cubre la espera de auth:ok.
            if (socketRef.current !== socket) return;
          }
          setError('La conexión tardó demasiado. Se volverá a intentar automáticamente.');
          try {
            socket.close();
          } catch {
            // El cierre puede haberse producido ya.
          }
        }, CONNECTION_TIMEOUT_MS);

        socket.onopen = () => {
          if (stopped || socketRef.current !== socket) {
            socket.close();
            return;
          }
          const authMessage: HideSeekClientMessage = {
            protocol: HIDE_SEEK_PROTOCOL_VERSION,
            type: 'auth',
            payload: {
              accessToken,
              ...(resumeRef.current ? { resume: resumeRef.current } : {}),
            },
          };
          try {
            // La autenticación es deliberadamente el primer mensaje de aplicación.
            socket.send(JSON.stringify(authMessage));
          } catch {
            setError('No se pudo autenticar la conexión.');
            socket.close();
          }
        };

        socket.onmessage = (event) => {
          if (stopped || socketRef.current !== socket) return;
          let parsed: unknown;
          try {
            parsed = JSON.parse(String(event.data));
          } catch {
            setError('El servidor respondió con un mensaje ilegible.');
            return;
          }
          if (
            typeof parsed !== 'object' ||
            parsed === null ||
            !('protocol' in parsed) ||
            parsed.protocol !== HIDE_SEEK_PROTOCOL_VERSION ||
            !('type' in parsed) ||
            typeof parsed.type !== 'string'
          ) {
            setError('El servidor no respondió con el protocolo de lobby esperado.');
            return;
          }

          const message = parsed as HideSeekServerMessage;
          switch (message.type) {
            case 'auth:ok': {
              clearConnectionTimeout();
              authenticatedRef.current = true;
              reconnectAttemptRef.current = 0;
              setConnection('connected');
              setError('');
              setProfileId(message.payload.profileId);
              setDisplayName(message.payload.displayName);
              sendMessage({
                protocol: HIDE_SEEK_PROTOCOL_VERSION,
                type: 'room:list',
                payload: {},
              });
              break;
            }
            case 'room:list':
              setRooms(Array.isArray(message.payload.rooms) ? message.payload.rooms : []);
              break;
            case 'room:state':
              setRoom(message.payload.room);
              if (message.payload.room.phase === 'LOBBY') setGameSnapshot(null);
              setNotice('');
              break;
            case 'game:state':
              setGameSnapshot(message.payload.state);
              break;
            case 'room:session': {
              const credentials: ResumeCredentials = {
                roomId: message.payload.roomId,
                resumeToken: message.payload.resumeToken,
              };
              resumeRef.current = credentials;
              try {
                // El token de reanudación solo se guarda en almacenamiento de esta pestaña.
                window.sessionStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(credentials));
              } catch {
                setNotice('No se pudo guardar la reanudación en esta pestaña; si se corta la conexión, quizá debas volver a entrar.');
              }
              break;
            }
            case 'room:left':
              setRoom(null);
              setGameSnapshot(null);
              resumeRef.current = null;
              clearStoredResume();
              setNotice('Has salido de la sala.');
              break;
            case 'game:error':
              if (message.payload.code === 'resume_invalid') {
                resumeRef.current = null;
                clearStoredResume();
                setRoom(null);
                setGameSnapshot(null);
                setNotice('La plaza anterior expiró. Ya puedes crear o unirte a otra sala.');
                socket.close(4003, 'Resume token expired');
                break;
              }
              setError(message.payload.message || `El servidor rechazó la solicitud (${message.payload.code}).`);
              break;
            default:
              break;
          }
        };

        socket.onerror = () => {
          if (socketRef.current === socket) {
            setError('Error de red al conectar con el servidor del lobby.');
          }
        };

        socket.onclose = () => {
          clearConnectionTimeout();
          if (socketRef.current === socket) socketRef.current = null;
          authenticatedRef.current = false;
          if (stopped) return;
          setConnection('reconnecting');
          if (!error) setError('La conexión se cerró. Intentando reconectar…');
          scheduleReconnect();
        };
      } catch {
        if (!stopped) {
          setError('No se pudo comprobar la sesión. Comprueba tu conexión e inténtalo de nuevo.');
          scheduleReconnect();
        }
      } finally {
        connectingRef.current = false;
      }
    };

    resumeRef.current = readResumeCredentials();
    void connectRef.current();

    return () => {
      stopped = true;
      aliveRef.current = false;
      authenticatedRef.current = false;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
      clearConnectionTimeout();
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        try {
          socket.close();
        } catch {
          // El socket ya estaba cerrado.
        }
      }
    };
  }, [sendMessage]);

  const requestRoomList = () => {
    setError('');
    sendMessage({ protocol: HIDE_SEEK_PROTOCOL_VERSION, type: 'room:list', payload: {} });
  };

  const createRoom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    sendMessage({
      protocol: HIDE_SEEK_PROTOCOL_VERSION,
      type: 'room:create',
      payload: { mode, visibility },
    });
  };

  const joinByCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = inviteCode.trim();
    if (!code) {
      setError('Escribe el código de invitación.');
      return;
    }
    setError('');
    sendMessage({
      protocol: HIDE_SEEK_PROTOCOL_VERSION,
      type: 'room:join',
      payload: { inviteCode: code },
    });
  };

  const joinRoom = (roomId: string) => {
    setError('');
    sendMessage({
      protocol: HIDE_SEEK_PROTOCOL_VERSION,
      type: 'room:join',
      payload: { roomId },
    });
  };

  const leaveRoom = () => {
    const sent = sendMessage({
      protocol: HIDE_SEEK_PROTOCOL_VERSION,
      type: 'room:leave',
      payload: {},
    });
    if (!sent) return;
    resumeRef.current = null;
    clearStoredResume();
    setRoom(null);
    setGameSnapshot(null);
    setNotice('Has salido de la sala.');
  };

  const toggleReady = () => {
    if (!room) return;
    const self = room.players.find((player) => player.profileId === profileId);
    sendMessage({
      protocol: HIDE_SEEK_PROTOCOL_VERSION,
      type: 'room:ready',
      payload: { ready: !self?.ready },
    });
  };

  const kickPlayer = (targetProfileId: string, targetName: string) => {
    if (!room || room.hostProfileId !== profileId) return;
    if (!window.confirm(`¿Quieres expulsar a ${targetName} de la sala?`)) return;
    setError('');
    sendMessage({
      protocol: HIDE_SEEK_PROTOCOL_VERSION,
      type: 'room:kick',
      payload: { targetProfileId },
    });
  };

  const startGame = () => {
    setError('');
    sendMessage({ protocol: HIDE_SEEK_PROTOCOL_VERSION, type: 'game:start', payload: {} });
  };

  const sendGameInput = (input: HideSeekInput) => {
    sendMessage({ protocol: HIDE_SEEK_PROTOCOL_VERSION, type: 'game:input', payload: input });
  };

  const tagPlayer = (targetEntityId: string) => {
    sendMessage({ protocol: HIDE_SEEK_PROTOCOL_VERSION, type: 'game:tag', payload: { targetEntityId } });
  };

  const transformPlayer = (propType: HideSeekProp | null) => {
    sendMessage({ protocol: HIDE_SEEK_PROTOCOL_VERSION, type: 'game:transform', payload: { propType } });
  };

  const useAbility = (ability: HideSeekAbility) => {
    sendMessage({ protocol: HIDE_SEEK_PROTOCOL_VERSION, type: 'game:ability', payload: { ability } });
  };

  const returnToLobby = () => {
    sendMessage({ protocol: HIDE_SEEK_PROTOCOL_VERSION, type: 'game:return-lobby', payload: {} });
  };

  const retryConnection = () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    const socket = socketRef.current;
    if (socket) {
      socket.onclose = null;
      socket.close();
      socketRef.current = null;
    }
    authenticatedRef.current = false;
    reconnectAttemptRef.current = 0;
    setConnection('connecting');
    setError('');
    void connectRef.current();
  };

  const connected = connection === 'connected';
  const self = room?.players.find((player) => player.profileId === profileId);
  const isHost = Boolean(room && room.hostProfileId === profileId);
  const allPlayersReady = Boolean(room && room.players.length >= 2 && room.players.every((player) => player.connected && player.ready));

  const formatTime = (milliseconds: number) => {
    const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1_000));
    return `${Math.floor(totalSeconds / 60).toString().padStart(2, '0')}:${(totalSeconds % 60).toString().padStart(2, '0')}`;
  };

  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:py-8" aria-labelledby="hide-seek-title">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
            <Eye size={14} aria-hidden="true" /> MyStudent Games · Multijugador 3D
          </p>
          <h1 id="hide-seek-title" className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Hide &amp; Seek
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Crea una sala, coordina el lobby y juega a Hide &amp; Seek o Prop Hunt.
            {connected && displayName ? <span className="ml-1">Conectado como {displayName}.</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
              connected
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                : connection === 'unauthenticated'
                  ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
            role="status"
            aria-live="polite"
          >
            {connected ? <Wifi size={14} aria-hidden="true" /> : connection === 'unauthenticated' ? <LockKeyhole size={14} aria-hidden="true" /> : <WifiOff size={14} aria-hidden="true" />}
            {statusLabel(connection)}
          </span>
          {!connected && (
            <button type="button" className={secondaryButtonClass} onClick={retryConnection}>
              <RefreshCw size={15} aria-hidden="true" /> Reintentar
            </button>
          )}
        </div>
      </header>

      {(!room || room.phase === 'LOBBY') && <aside className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/25 dark:text-amber-100" aria-label="Estado del juego">
        <ShieldAlert className="mt-0.5 shrink-0" size={19} aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">Partida 3D multijugador con árbitro en el servidor.</p>
          <p className="text-amber-900/90 dark:text-amber-200/90">
            Las salas y partidas viven en memoria del proceso Node. El servidor local aún debe habilitarse en un hosting compatible antes del juego entre redes.
          </p>
        </div>
      </aside>}

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-200" role="alert">
          <AlertCircle className="mt-0.5 shrink-0" size={18} aria-hidden="true" />
          <p className="flex-1">{error}</p>
          <button type="button" className="rounded-lg p-1 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:hover:bg-rose-900/50" onClick={() => setError('')} aria-label="Cerrar aviso">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {notice && !error && (
        <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800 dark:border-blue-900/70 dark:bg-blue-950/30 dark:text-blue-200" role="status">
          {notice}
        </p>
      )}

      {connection === 'unauthenticated' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900" aria-labelledby="session-title">
          <LockKeyhole className="mx-auto mb-3 text-slate-400" size={26} aria-hidden="true" />
          <h2 id="session-title" className="font-semibold text-slate-900 dark:text-white">Necesitas una sesión activa</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Inicia sesión y vuelve a intentar para conectar con el lobby.</p>
        </section>
      )}

      {room && room.phase !== 'LOBBY' ? (
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-xl" aria-labelledby="game-title">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-400/15 text-amber-300"><Eye size={20} aria-hidden="true" /></span>
              <div className="min-w-0">
                <h2 id="game-title" className="truncate font-bold text-white">{modeLabel(room.mode)} · Patio de MyStudent</h2>
                <p className="text-xs text-slate-400">{room.players.length} jugadores · {gameSnapshot?.self.role === 'SEEKER' ? 'Eres el buscador' : 'Eres del equipo escondido'}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {gameSnapshot && <span className="rounded-lg bg-slate-800 px-3 py-2 font-mono text-lg font-bold tabular-nums text-white" aria-live="polite">{gameSnapshot.phase === 'RESULTS' ? 'FIN' : formatTime(gameSnapshot.remainingMs)}</span>}
              <label className="flex items-center gap-2 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300">
                Calidad
                <select value={quality} onChange={(event) => setQuality(event.target.value as HideSeekQuality)} className="bg-transparent font-semibold text-white outline-none" aria-label="Calidad gráfica">
                  <option value="LOW" className="text-slate-900">Baja</option><option value="MEDIUM" className="text-slate-900">Media</option><option value="HIGH" className="text-slate-900">Alta</option>
                </select>
              </label>
              <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800" onClick={leaveRoom} disabled={!connected}><DoorOpen size={15} aria-hidden="true" /> Salir</button>
            </div>
          </div>
          {gameSnapshot && gameSnapshot.roomId === room.roomId ? (
            <div className="relative h-[min(72vh,760px)] min-h-[520px]">
              <GameScene snapshot={gameSnapshot} onInput={sendGameInput} onTag={tagPlayer} onTransform={transformPlayer} onAbility={useAbility} quality={quality} isConnected={connected} />
              <div className="pointer-events-none absolute inset-x-0 top-0 z-[3] flex items-start justify-between gap-3 p-3 sm:p-5">
                <div className="rounded-2xl border border-white/15 bg-slate-950/75 px-4 py-3 text-white shadow-lg backdrop-blur">
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">{gameSnapshot.phase === 'HIDING' ? 'Tiempo para esconderse' : gameSnapshot.phase === 'SEEKING' ? '¡Empieza la búsqueda!' : 'Partida finalizada'}</p>
                  <p className="mt-1 text-sm">{gameSnapshot.self.role === 'SEEKER' ? `Quedan ${gameSnapshot.remainingHiders} escondidos` : gameSnapshot.phase === 'HIDING' ? 'Busca un buen escondite' : 'Evita que te capturen'}</p>
                  {gameSnapshot.self.propType && <p className="mt-1 text-xs text-emerald-200">Transformación: {gameSnapshot.self.propType === 'TOPIARY' ? 'seto' : gameSnapshot.self.propType === 'CRATE' ? 'caja' : gameSnapshot.self.propType === 'BARREL' ? 'barril' : 'estatua'}</p>}
                  {gameSnapshot.trackerHint && <p className="mt-1 text-xs text-cyan-200">Rastreador: objetivo {gameSnapshot.trackerHint.distanceBand === 'NEAR' ? 'cerca' : gameSnapshot.trackerHint.distanceBand === 'MID' ? 'a media distancia' : 'lejos'}</p>}
                </div>
                <div className="rounded-2xl border border-white/15 bg-slate-950/75 px-3 py-2 text-right text-xs text-slate-100 shadow-lg backdrop-blur">
                  <strong className="block text-sm text-white">{gameSnapshot.self.role === 'SEEKER' ? 'Buscador' : 'Escondido'} · {gameSnapshot.self.score} pt</strong>
                  <span>{gameSnapshot.phase === 'RESULTS' ? 'Puntuación final' : 'WASD mover · ratón mirar'}</span>
                </div>
              </div>
              {gameSnapshot.phase !== 'RESULTS' && <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[3] flex justify-center p-3 sm:p-5"><div className="rounded-xl border border-white/15 bg-slate-950/75 px-4 py-2 text-center text-xs text-white shadow-lg backdrop-blur">WASD mover · Espacio saltar · Shift correr · Q transformarse · 1–4 habilidad · clic capturar (buscador)</div></div>}
              {gameSnapshot.phase === 'RESULTS' && <div className="absolute inset-0 z-[4] grid place-items-center bg-slate-950/55 p-4 backdrop-blur-sm">
                <div className="w-full max-w-md rounded-3xl border border-white/15 bg-slate-900/95 p-6 text-center text-white shadow-2xl">
                  <Trophy className="mx-auto mb-2 text-amber-300" size={34} aria-hidden="true" />
                  <h3 className="text-2xl font-bold">{gameSnapshot.winner === 'SEEKERS' ? '¡Ganó el buscador!' : gameSnapshot.winner === 'HIDERS' ? '¡Ganó el equipo escondido!' : 'Empate'}</h3>
                  <p className="mt-1 text-sm text-slate-300">Puntuación de la partida</p>
                  <ol className="my-4 space-y-2 text-left">{gameSnapshot.scores.map((score, index) => <li key={score.profileId} className="flex items-center justify-between rounded-xl bg-slate-800 px-3 py-2 text-sm"><span>{index + 1}. {score.displayName}</span><strong>{score.score} pt</strong></li>)}</ol>
                  {isHost ? <button type="button" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500" onClick={returnToLobby} disabled={!connected}><RefreshCw size={16} aria-hidden="true" /> Volver al lobby</button> : <p className="text-sm text-slate-300">El anfitrión puede devolver a todos al lobby.</p>}
                </div>
              </div>}
            </div>
          ) : <div className="grid min-h-[420px] place-items-center bg-slate-900 p-6 text-center text-slate-200" role="status"><div><LoaderCircle className="mx-auto mb-3 animate-spin text-amber-300" size={30} aria-hidden="true" /><p className="font-semibold">Preparando la partida…</p><p className="mt-1 text-sm text-slate-400">Esperando el primer snapshot del servidor autoritativo.</p></div></div>}
        </section>
      ) : room ? (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900" aria-labelledby="room-title">
          <div className="flex flex-col gap-4 border-b border-slate-100 bg-slate-50/80 p-5 dark:border-slate-800 dark:bg-slate-950/40 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-200">{modeLabel(room.mode)}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/70 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {room.visibility === 'PUBLIC' ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
                  {room.visibility === 'PUBLIC' ? 'Pública' : 'Privada'}
                </span>
                <span className="rounded-full bg-slate-200/70 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">Lobby</span>
              </div>
              <h2 id="room-title" className="text-xl font-bold text-slate-900 dark:text-white">Tu sala</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {room.inviteCode ? <>Código de invitación: <strong className="select-all font-mono tracking-wider text-slate-900 dark:text-white">{room.inviteCode}</strong></> : <>ID de sala: <span className="font-mono">{room.roomId}</span></>}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                <Users size={16} aria-hidden="true" /> {room.players.length}/{room.maxPlayers || HIDE_SEEK_MAX_PLAYERS}
              </span>
              <button type="button" className={secondaryButtonClass} onClick={leaveRoom} disabled={!connected}>
                <DoorOpen size={16} aria-hidden="true" /> Salir
              </button>
            </div>
          </div>

          <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1fr_270px]">
            <div>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="font-semibold text-slate-900 dark:text-white">Jugadores</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">{room.players.filter((player) => player.ready).length} listos</span>
              </div>
              <ul className="space-y-2" aria-label="Jugadores de la sala">
                {room.players
                  .slice()
                  .sort((a, b) => a.seatNumber - b.seatNumber)
                  .map((player) => (
                    <li key={player.profileId} className="flex min-h-14 items-center gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40">
                      <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold ${player.isHost ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200' : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200'}`} aria-hidden="true">
                        {player.displayName.trim().charAt(0).toLocaleUpperCase() || '?'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {player.displayName}{player.profileId === profileId ? ' (tú)' : ''}
                        </p>
                        <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          {player.isHost && <><Crown size={12} aria-hidden="true" /> Anfitrión · </>}
                          <span>{player.connected ? 'Conectado' : 'Desconectado'}</span>
                        </p>
                      </div>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${player.ready ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                        {player.ready ? <Check size={13} aria-hidden="true" /> : <CircleHelp size={13} aria-hidden="true" />}
                        {player.ready ? 'Listo' : 'Esperando'}
                      </span>
                      {isHost && !player.isHost && (
                        <button type="button" className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:hover:bg-rose-950/50 dark:hover:text-rose-300" onClick={() => kickPlayer(player.profileId, player.displayName)} disabled={!connected} aria-label={`Expulsar a ${player.displayName}`} title={`Expulsar a ${player.displayName}`}>
                          <DoorOpen size={16} aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
              {room.players.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-950/50 dark:text-slate-400">Esperando a los jugadores…</p>}
            </div>

            <aside className="flex flex-col justify-between gap-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 dark:border-blue-900/60 dark:bg-blue-950/20">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-white">Preparación</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Marca si estás listo. Este control solo actualiza tu estado en el lobby; no inicia una partida.
                </p>
                {isHost && <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300"><Crown size={14} aria-hidden="true" /> Eres anfitrión</p>}
              </div>
              <button
                type="button"
                className={`${buttonClass} w-full ${self?.ready ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800' : 'bg-blue-600 text-white shadow-sm hover:bg-blue-700'}`}
                onClick={toggleReady}
                disabled={!connected || !self}
              >
                {self?.ready ? <><X size={16} aria-hidden="true" /> Marcar como no listo</> : <><Check size={16} aria-hidden="true" /> Marcar como listo</>}
              </button>
              {isHost ? <button type="button" className={`${buttonClass} w-full bg-emerald-600 text-white shadow-sm hover:bg-emerald-700`} onClick={startGame} disabled={!connected || !allPlayersReady}><Play size={16} aria-hidden="true" /> Iniciar partida</button> : <p className="text-center text-xs text-slate-500 dark:text-slate-400">El anfitrión iniciará cuando todas las personas estén listas.</p>}
            </aside>
          </div>
        </section>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6" aria-labelledby="create-room-title">
            <div className="mb-5 flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"><Plus size={20} aria-hidden="true" /></span>
              <div>
                <h2 id="create-room-title" className="font-semibold text-slate-900 dark:text-white">Crear una sala</h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Elige el modo y quién puede encontrarla.</p>
              </div>
            </div>
            <form className="space-y-4" onSubmit={createRoom}>
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium text-slate-800 dark:text-slate-200">Modo de juego</legend>
                {([
                  ['HIDE_AND_SEEK', 'Hide & Seek', 'Un equipo se esconde y el otro busca.'],
                  ['PROP_HUNT', 'Prop Hunt', 'Escóndete a plena vista como objeto.'],
                ] as const).map(([value, label, description]) => (
                  <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${mode === value ? 'border-blue-400 bg-blue-50/70 dark:border-blue-700 dark:bg-blue-950/30' : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'}`}>
                    <input className="mt-1 accent-blue-600" type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} disabled={!connected} />
                    <span><span className="block text-sm font-semibold text-slate-900 dark:text-white">{label}</span><span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">{description}</span></span>
                  </label>
                ))}
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium text-slate-800 dark:text-slate-200">Visibilidad de la sala</legend>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['PUBLIC', 'Pública', Eye],
                    ['PRIVATE', 'Privada', EyeOff],
                  ] as const).map(([value, label, Icon]) => (
                    <label key={value} className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition ${visibility === value ? 'border-blue-400 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/30 dark:text-blue-200' : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800/50'}`}>
                      <input className="sr-only" type="radio" name="visibility" value={value} checked={visibility === value} onChange={() => { if (isHideSeekVisibility(value)) setVisibility(value); }} disabled={!connected} />
                      <Icon size={16} aria-hidden="true" /> {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <button type="submit" className={`${buttonClass} w-full bg-blue-600 text-white shadow-sm hover:bg-blue-700`} disabled={!connected}>
                <Plus size={17} aria-hidden="true" /> Crear sala
              </button>
            </form>
          </section>

          <div className="space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6" aria-labelledby="public-rooms-title">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"><Users size={20} aria-hidden="true" /></span>
                  <div>
                    <h2 id="public-rooms-title" className="font-semibold text-slate-900 dark:text-white">Salas públicas</h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Únete a una sala con espacio disponible.</p>
                  </div>
                </div>
                <button type="button" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-400 dark:hover:bg-slate-800" onClick={requestRoomList} disabled={!connected} aria-label="Actualizar lista de salas públicas" title="Actualizar lista">
                  <RefreshCw size={17} aria-hidden="true" />
                </button>
              </div>
              {rooms.length ? (
                <ul className="space-y-2">
                  {rooms.map((publicRoom) => (
                    <li key={publicRoom.roomId} className="flex items-center gap-3 rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{modeLabel(publicRoom.mode)}</p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{publicRoom.players}/{publicRoom.maxPlayers || HIDE_SEEK_MAX_PLAYERS} jugadores</p>
                      </div>
                      <button type="button" className={`${buttonClass} bg-blue-600 px-3 text-white hover:bg-blue-700`} onClick={() => joinRoom(publicRoom.roomId)} disabled={!connected || publicRoom.players >= publicRoom.maxPlayers}>
                        <LogIn size={15} aria-hidden="true" /> Unirse
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  {connected ? 'No hay salas públicas disponibles.' : <><LoaderCircle className="mr-2 inline animate-spin" size={15} aria-hidden="true" /> Esperando conexión para cargar salas.</>}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6" aria-labelledby="join-code-title">
              <div className="mb-4 flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"><LogIn size={20} aria-hidden="true" /></span>
                <div>
                  <h2 id="join-code-title" className="font-semibold text-slate-900 dark:text-white">Unirse con código</h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Introduce el código que te compartieron.</p>
                </div>
              </div>
              <form className="flex flex-col gap-2 sm:flex-row" onSubmit={joinByCode}>
                <label className="sr-only" htmlFor="hide-seek-invite-code">Código de invitación</label>
                <input id="hide-seek-invite-code" className={inputClass} value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} placeholder="Código de invitación" autoComplete="off" disabled={!connected} />
                <button type="submit" className={`${buttonClass} shrink-0 bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white`} disabled={!connected || !inviteCode.trim()}>
                  <LogIn size={16} aria-hidden="true" /> Unirse
                </button>
              </form>
            </section>
          </div>
        </div>
      )}

      <footer className="flex items-start gap-2 px-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        <CircleHelp className="mt-0.5 shrink-0" size={14} aria-hidden="true" />
        <p>Capacidad máxima: {HIDE_SEEK_MAX_PLAYERS} jugadores. Las acciones de sala solo se envían cuando la conexión autenticada está disponible; no se inicia ni simula una partida.</p>
      </footer>
    </main>
  );
}

export default HideAndSeekView;
