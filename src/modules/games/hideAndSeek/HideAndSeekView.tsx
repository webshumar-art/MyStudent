import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Coins,
  Crown,
  DoorOpen,
  Eye,
  EyeOff,
  Keyboard,
  LoaderCircle,
  LockKeyhole,
  LogIn,
  MapPin,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Settings2,
  ShoppingBag,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { apiFetch } from '../../../lib/api.ts';
import { Select } from '../../../components/ui/FormControls.tsx';
import { useToast } from '../../../contexts/ToastContext.tsx';
import { useVoiceCall } from '../../../contexts/VoiceCallContext.tsx';
import {
  backgroundConnectionManager,
  type HideSeekConnectionSnapshot,
} from '../../../services/activityPersistence/BackgroundConnectionManager.ts';
import { globalSessionManager } from '../../../services/activityPersistence/GlobalSessionManager.ts';
import { useGlobalActivities } from '../../../services/activityPersistence/GlobalActivityManager.tsx';
import { PartyQuickSwitchScreen } from '../../party/PartyQuickSwitchScreen.tsx';
import { PartyQuickSwitchSettingsModal } from '../../party/PartyQuickSwitchSettingsModal.tsx';
import {
  isEditableEventTarget,
  loadQuickSwitchSettings,
  matchesQuickSwitchShortcut,
  saveQuickSwitchSettings,
} from '../../party/partyQuickSwitchStorage.ts';
import type { PartyQuickSwitchSettings } from '../../../types/party.ts';
import {
  HIDE_SEEK_MAX_PLAYERS,
  HIDE_SEEK_PROTOCOL_VERSION,
  PROP_LABELS,
  isHideSeekVisibility,
  type HideSeekAbility,
  type HideSeekClientMessage,
  type HideSeekInput,
  type HideSeekMapId,
  type HideSeekMode,
  type HideSeekProp,
  type HideSeekVisibility,
} from '../../../games/hideAndSeek/protocol.ts';
import type { HideSeekQuality } from '../../../games/hideAndSeek/config.ts';
import {
  AVATAR_COLOR_PALETTE,
  DEFAULT_GAME_APPEARANCE,
  GAME_COSMETICS_CATALOG,
  type GameAvatarAppearance,
  type GameCosmeticSlot,
} from '../../../games/hideAndSeek/cosmetics.ts';
import {
  HIDE_SEEK_DEFAULT_MAP_ID,
  HIDE_SEEK_MAP_LIST,
  getHideSeekMap,
} from '../../../games/hideAndSeek/maps.ts';
import { GameScene } from './client/GameScene.tsx';
import { Lobby3DScene } from './client/Lobby3DScene.tsx';
import { gameSfx } from './client/sfx.ts';

type ConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'unauthenticated';

interface GameCatalogItem {
  slug: string;
  slot: GameCosmeticSlot;
  name: string;
  description: string;
  priceCoins: number;
  minLevel: number;
  accentColor: string;
  storeItemId: string | null;
  owned: boolean;
  levelMet: boolean;
}

interface GameProfileData {
  progression: {
    xp: number;
    level: number;
    rankTitle: string;
    progressPercent: number;
    studyCoins: number;
  };
  appearance: GameAvatarAppearance;
  preferences: {
    preferredMapId: HideSeekMapId;
    lowSpecLobby: boolean;
    soundEnabled: boolean;
  };
  ownedCosmeticSlugs: string[];
  stats: {
    matchesPlayed: number;
    matchesWon: number;
    seekerWins: number;
    hiderWins: number;
    propHuntWins: number;
    capturesCount: number;
    totalScore: number;
  };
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
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButtonClass = `${buttonClass} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800`;
const inputClass =
  'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

export function HideAndSeekView() {
  const { showToast } = useToast();
  const voice = useVoiceCall();
  const { leaveHideSeekMatch } = useGlobalActivities();
  const [hsSnap, setHsSnap] = useState<HideSeekConnectionSnapshot>(() =>
    backgroundConnectionManager.hideSeek.getSnapshot()
  );
  const connection = hsSnap.connection;
  const profileId = hsSnap.profileId;
  const displayName = hsSnap.displayName;
  const rooms = hsSnap.rooms;
  const room = hsSnap.room;
  const gameSnapshot = hsSnap.gameSnapshot;
  const error = hsSnap.error;
  const notice = hsSnap.notice;

  const [quality, setQuality] = useState<HideSeekQuality>('MEDIUM');
  const [mode, setMode] = useState<HideSeekMode>('HIDE_AND_SEEK');
  const [visibility, setVisibility] = useState<HideSeekVisibility>('PUBLIC');
  const [selectedMapId, setSelectedMapId] = useState<HideSeekMapId>(HIDE_SEEK_DEFAULT_MAP_ID);
  const [inviteCode, setInviteCode] = useState('');
  const [quickSwitchActive, setQuickSwitchActive] = useState(false);
  const [qsSettings, setQsSettings] = useState<PartyQuickSwitchSettings>(() =>
    loadQuickSwitchSettings()
  );
  const [qsModalOpen, setQsModalOpen] = useState(false);

  // Games 2.0 Profile, Wardrobe, Low-Spec Lobby & HUD State
  const [gameProfile, setGameProfile] = useState<GameProfileData | null>(null);
  const [cosmeticsCatalog, setCosmeticsCatalog] = useState<GameCatalogItem[]>([]);
  const [appearance, setAppearance] = useState<GameAvatarAppearance>(DEFAULT_GAME_APPEARANCE);
  const [lowSpecLobby, setLowSpecLobby] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [savingLoadout, setSavingLoadout] = useState(false);
  const [purchasingSlug, setPurchasingSlug] = useState<string | null>(null);
  const [hudCollapsed, setHudCollapsed] = useState(false);

  const setError = useCallback((msg: string) => {
    backgroundConnectionManager.hideSeek.setError(msg);
  }, []);

  const setNotice = useCallback((msg: string) => {
    backgroundConnectionManager.hideSeek.setNotice(msg);
  }, []);

  const refreshGameProfile = useCallback(async () => {
    try {
      const [profileRes, catalogRes] = await Promise.all([
        apiFetch<GameProfileData>('/api/games/profile'),
        apiFetch<{ cosmetics: GameCatalogItem[] }>('/api/games/catalog'),
      ]);
      if (profileRes && typeof profileRes === 'object' && profileRes.progression) {
        setGameProfile(profileRes);
        if (profileRes.appearance) {
          setAppearance(profileRes.appearance);
        }
        if (profileRes.preferences) {
          setSelectedMapId(profileRes.preferences.preferredMapId ?? HIDE_SEEK_DEFAULT_MAP_ID);
          setLowSpecLobby(Boolean(profileRes.preferences.lowSpecLobby));
          const nextSound = profileRes.preferences.soundEnabled ?? true;
          setSoundEnabled(nextSound);
          gameSfx.setEnabled(nextSound);
        }
      }
      if (Array.isArray(catalogRes?.cosmetics)) {
        setCosmeticsCatalog(catalogRes.cosmetics);
      }
    } catch {
      // Fallback to default local appearance when offline/unauthenticated
    }
  }, []);

  useEffect(() => {
    void refreshGameProfile();
  }, [refreshGameProfile]);

  // Refresh progression stats when a match reaches RESULTS
  useEffect(() => {
    if (gameSnapshot?.phase === 'RESULTS') {
      const timer = setTimeout(() => {
        void refreshGameProfile();
      }, 900);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [gameSnapshot?.phase, refreshGameProfile]);

  const sendMessage = useCallback((message: HideSeekClientMessage) => {
    return backgroundConnectionManager.hideSeek.sendMessage(message);
  }, []);

  useEffect(() => {
    globalSessionManager.claimExclusiveSocket('hide-seek');
    backgroundConnectionManager.hideSeek.ensureConnected();
    const unsub = backgroundConnectionManager.hideSeek.subscribe((snap) => {
      setHsSnap(snap);
    });
    return () => {
      unsub();
    };
  }, []);

  const saveLoadout = async (
    nextAppearance = appearance,
    nextMapId = selectedMapId,
    nextLowSpec = lowSpecLobby,
    nextSound = soundEnabled
  ) => {
    setSavingLoadout(true);
    try {
      const updated = await apiFetch<{
        appearance: GameAvatarAppearance;
        preferences: {
          preferredMapId: HideSeekMapId;
          lowSpecLobby: boolean;
          soundEnabled: boolean;
        };
      }>('/api/games/loadout', {
        method: 'PUT',
        body: JSON.stringify({
          ...nextAppearance,
          preferredMapId: nextMapId,
          lowSpecLobby: nextLowSpec,
          soundEnabled: nextSound,
        }),
      });
      if (updated?.appearance) {
        setAppearance(updated.appearance);
      }
      if (updated?.preferences) {
        setLowSpecLobby(Boolean(updated.preferences.lowSpecLobby));
        const prefSound = updated.preferences.soundEnabled ?? true;
        setSoundEnabled(prefSound);
        gameSfx.setEnabled(prefSound);
      }
      showToast('Personalización guardada.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el estilo.', 'error');
    } finally {
      setSavingLoadout(false);
    }
  };

  const purchaseCosmetic = async (item: GameCatalogItem) => {
    if (!item.storeItemId) return;
    setPurchasingSlug(item.slug);
    try {
      await apiFetch(`/api/gamification/store/${item.storeItemId}/purchase`, { method: 'POST' });
      const slotPatch: Partial<GameAvatarAppearance> =
        item.slot === 'hat'
          ? { hatSlug: item.slug }
          : item.slot === 'accessory'
            ? { accessorySlug: item.slug }
            : item.slot === 'trail'
              ? { trailSlug: item.slug }
              : { celebrationSlug: item.slug };
      const nextApp = { ...appearance, ...slotPatch };
      setAppearance(nextApp);
      await saveLoadout(nextApp);
      await refreshGameProfile();
      showToast(`¡Desbloqueado y equipado: ${item.name}!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo comprar el cosmético.', 'error');
    } finally {
      setPurchasingSlug(null);
    }
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    gameSfx.setEnabled(next);
    void saveLoadout(appearance, selectedMapId, lowSpecLobby, next);
  };

  const toggleLowSpecLobby = () => {
    const next = !lowSpecLobby;
    setLowSpecLobby(next);
    void saveLoadout(appearance, selectedMapId, next, soundEnabled);
  };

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
      payload: { mode, visibility, mapId: selectedMapId },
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
    leaveHideSeekMatch();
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

  const changeRoomMap = (nextMapId: HideSeekMapId) => {
    setSelectedMapId(nextMapId);
    if (room && room.hostProfileId === profileId && room.phase === 'LOBBY') {
      sendMessage({
        protocol: HIDE_SEEK_PROTOCOL_VERSION,
        type: 'room:set-map',
        payload: { mapId: nextMapId },
      });
    }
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
    backgroundConnectionManager.hideSeek.reconnectNow();
  };

  const connected = connection === 'connected';
  const self = room?.players.find((player) => player.profileId === profileId);
  const isHost = Boolean(room && room.hostProfileId === profileId);
  const allPlayersReady = Boolean(
    room &&
      room.players.length >= 2 &&
      room.players.every((player) => player.connected && player.ready)
  );
  const activeMap = getHideSeekMap(gameSnapshot?.mapId ?? room?.mapId ?? selectedMapId);

  const toggleQuickSwitch = useCallback(
    (forceState?: boolean) => {
      setQuickSwitchActive((prev) => {
        const next = typeof forceState === 'boolean' ? forceState : !prev;
        if (next) {
          if (document.pointerLockElement) {
            try {
              document.exitPointerLock();
            } catch {
              // ignore
            }
          }
          if (qsSettings.muteVoiceOnSwitch && voice.activeCall && !voice.muted) {
            voice.setMuted(true);
          }
        }
        return next;
      });
    },
    [qsSettings.muteVoiceOnSwitch, voice]
  );

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('mystudent:party-quick-switch', { detail: { active: quickSwitchActive } })
    );
    const activity = room
      ? quickSwitchActive
        ? `Hide & Seek 3D (${room.phase}) · Vista rápida activa`
        : room.phase === 'LOBBY'
          ? `En lobby de ${modeLabel(room.mode)} · ${getHideSeekMap(room.mapId).name}`
          : `Jugando ${modeLabel(room.mode)} en ${getHideSeekMap(room.mapId).name}`
      : 'En el lobby 3D de MyStudent Games';
    const roomContext = room ? `HideSeek:${room.roomId.slice(0, 8)}` : '';
    window.dispatchEvent(
      new CustomEvent('mystudent:activity-hint', { detail: { activity, roomContext } })
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent('mystudent:party-quick-switch', { detail: { active: false } })
      );
    };
  }, [room, quickSwitchActive]);

  useEffect(() => {
    if (qsModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableEventTarget(e.target)) return;
      if (matchesQuickSwitchShortcut(e, qsSettings.shortcut)) {
        e.preventDefault();
        e.stopPropagation();
        toggleQuickSwitch();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [qsModalOpen, qsSettings.shortcut, toggleQuickSwitch]);

  const formatTime = (milliseconds: number) => {
    const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1_000));
    return `${Math.floor(totalSeconds / 60)
      .toString()
      .padStart(2, '0')}:${(totalSeconds % 60).toString().padStart(2, '0')}`;
  };

  return (
    <>
      {quickSwitchActive && (
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
          <PartyQuickSwitchScreen
            settings={qsSettings}
            inActiveVoice={Boolean(voice.activeCall)}
            voiceMuted={voice.muted}
            onToggleVoiceMute={() => voice.toggleMute()}
            onReturn={() => toggleQuickSwitch(false)}
          />
        </div>
      )}

      <main
        className={`mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:py-8 ${quickSwitchActive ? 'hidden' : ''}`}
        aria-hidden={quickSwitchActive}
        aria-labelledby="hide-seek-title"
      >
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="mb-1.5 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              <Eye size={14} aria-hidden="true" /> MyStudent Games 2.0 · Multijugador 3D
            </p>
            <h1
              id="hide-seek-title"
              className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl"
            >
              Hide &amp; Seek · Prop Hunt
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
              Personaliza tu avatar, elige entre 7 mapas temáticos y suma XP y Study Coins jugando.
              {connected && displayName ? <span className="ml-1">Conectado como {displayName}.</span> : null}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {gameProfile?.progression && (
              <div className="inline-flex min-h-10 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold tabular-nums text-slate-700 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                  <Award size={14} aria-hidden="true" /> Nv.{gameProfile.progression?.level ?? 1}
                </span>
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                  <Coins size={14} aria-hidden="true" /> {gameProfile.progression?.studyCoins ?? 0}
                </span>
              </div>
            )}
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={toggleSound}
              title={soundEnabled ? 'Silenciar efectos' : 'Activar efectos'}
              aria-label={soundEnabled ? 'Silenciar efectos' : 'Activar efectos'}
            >
              {soundEnabled ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => setWardrobeOpen((prev) => !prev)}
            >
              <Palette size={15} aria-hidden="true" />
              <span>Personalizar</span>
            </button>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => toggleQuickSwitch(true)}
              title={`Activar Vista rápida (${qsSettings.shortcut})`}
            >
              <Keyboard size={15} aria-hidden="true" />
              <span className="hidden sm:inline">{qsSettings.shortcut}</span>
            </button>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => setQsModalOpen(true)}
              title="Configurar Vista rápida"
              aria-label="Configurar Vista rápida"
            >
              <Settings2 size={15} aria-hidden="true" />
            </button>
            <span
              className={`inline-flex min-h-9 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                connected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : connection === 'unauthenticated'
                    ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
              role="status"
              aria-live="polite"
            >
              {connected ? (
                <Wifi size={14} aria-hidden="true" />
              ) : connection === 'unauthenticated' ? (
                <LockKeyhole size={14} aria-hidden="true" />
              ) : (
                <WifiOff size={14} aria-hidden="true" />
              )}
              {statusLabel(connection)}
            </span>
            {!connected && (
              <button type="button" className={secondaryButtonClass} onClick={retryConnection}>
                <RefreshCw size={15} aria-hidden="true" /> Reintentar
              </button>
            )}
          </div>
        </header>

        {error && (
          <div
            className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-200"
            role="alert"
          >
            <AlertCircle className="mt-0.5 shrink-0" size={18} aria-hidden="true" />
            <p className="flex-1">{error}</p>
            <button
              type="button"
              className="rounded-lg p-1 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:hover:bg-rose-900/50"
              onClick={() => setError('')}
              aria-label="Cerrar aviso"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        {notice && !error && (
          <p
            className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800 dark:border-blue-900/70 dark:bg-blue-950/30 dark:text-blue-200"
            role="status"
          >
            {notice}
          </p>
        )}

        {connection === 'unauthenticated' && (
          <section
            className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900"
            aria-labelledby="session-title"
          >
            <LockKeyhole className="mx-auto mb-3 text-slate-400" size={26} aria-hidden="true" />
            <h2 id="session-title" className="font-semibold text-slate-900 dark:text-white">
              Necesitas una sesión activa
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Inicia sesión y vuelve a intentar para conectar con el lobby.
            </p>
          </section>
        )}

        {/* Interactive 3D Lobby & Wardrobe when not inside an active match */}
        {(!room || room.phase === 'LOBBY') && connection !== 'unauthenticated' && (
          <section className="grid gap-5 lg:grid-cols-[1.35fr_1fr]" aria-label="Lobby 3D y perfil de jugador">
            <Lobby3DScene
              players={room?.players ?? []}
              selfProfileId={profileId}
              selfDisplayName={displayName || 'Estudiante'}
              appearance={appearance}
              mapId={room?.mapId ?? selectedMapId}
              lowSpec={lowSpecLobby}
              onToggleLowSpec={toggleLowSpecLobby}
            />
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold text-slate-900 dark:text-white">
                    Tu perfil en Games
                  </h2>
                  {gameProfile?.progression && (
                    <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                      {gameProfile.progression?.rankTitle ?? ''}
                    </span>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                    <p className="text-[11px] font-medium text-slate-500">Partidas</p>
                    <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                      {gameProfile?.stats?.matchesPlayed ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                    <p className="text-[11px] font-medium text-slate-500">Victorias</p>
                    <p className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {gameProfile?.stats?.matchesWon ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                    <p className="text-[11px] font-medium text-slate-500">Capturas</p>
                    <p className="text-lg font-bold tabular-nums text-blue-600 dark:text-blue-400">
                      {gameProfile?.stats?.capturesCount ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                    <p className="text-[11px] font-medium text-slate-500">Prop Hunt</p>
                    <p className="text-lg font-bold tabular-nums text-violet-600 dark:text-violet-400">
                      {gameProfile?.stats?.propHuntWins ?? 0}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  XP y Study Coins unificados con tu perfil académico.
                </span>
                <button
                  type="button"
                  className={`${buttonClass} bg-blue-600 text-white hover:bg-blue-700`}
                  onClick={() => setWardrobeOpen((prev) => !prev)}
                >
                  <Sparkles size={15} aria-hidden="true" />
                  {wardrobeOpen ? 'Ocultar vestuario' : 'Abrir vestuario'}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Wardrobe & Cosmetics Panel */}
        {wardrobeOpen && (!room || room.phase === 'LOBBY') && (
          <section
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6"
            aria-label="Personalización de avatar y tienda"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Vestuario 3D y Cosméticos
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cambia tus colores al instante o desbloquea sombreros, accesorios y estelas con tus Study Coins.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void saveLoadout()}
                  disabled={savingLoadout}
                  className={`${buttonClass} bg-emerald-600 text-white hover:bg-emerald-700`}
                >
                  {savingLoadout ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />}
                  Guardar estilo
                </button>
                <button
                  type="button"
                  onClick={() => setWardrobeOpen(false)}
                  className={secondaryButtonClass}
                >
                  Cerrar
                </button>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-slate-200/80 p-4 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Colores base (gratis)</h3>
                {(
                  [
                    ['Camiseta', 'primaryColor', AVATAR_COLOR_PALETTE.primary],
                    ['Pantalón', 'secondaryColor', AVATAR_COLOR_PALETTE.secondary],
                    ['Cabello', 'hairColor', AVATAR_COLOR_PALETTE.hair],
                    ['Piel', 'skinColor', AVATAR_COLOR_PALETTE.skin],
                  ] as const
                ).map(([label, key, colors]) => (
                  <div key={key} className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{label}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {colors.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setAppearance((prev) => ({ ...prev, [key]: hex }))}
                          aria-label={`${label} ${hex}`}
                          className={`size-6 rounded-full border-2 transition ${
                            appearance[key].toUpperCase() === hex.toUpperCase()
                              ? 'scale-110 border-slate-900 dark:border-white'
                              : 'border-transparent opacity-85 hover:opacity-100'
                          }`}
                          style={{ background: hex }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-200/80 p-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Cosméticos desbloqueables
                  </h3>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <Coins size={13} /> {gameProfile?.progression?.studyCoins ?? 0} Coins
                  </span>
                </div>
                <div className="grid max-h-60 gap-2 overflow-y-auto pr-1">
                  {(cosmeticsCatalog.length > 0
                    ? cosmeticsCatalog
                    : GAME_COSMETICS_CATALOG.map((c) => ({
                        ...c,
                        storeItemId: null,
                        owned: false,
                        levelMet: true,
                      }))
                  ).map((item) => {
                    const equipped =
                      appearance.hatSlug === item.slug ||
                      appearance.accessorySlug === item.slug ||
                      appearance.trailSlug === item.slug ||
                      appearance.celebrationSlug === item.slug;
                    const equipSlot = () => {
                      setAppearance((prev) => {
                        const patch: Partial<GameAvatarAppearance> = {};
                        if (item.slot === 'hat') patch.hatSlug = equipped ? null : item.slug;
                        if (item.slot === 'accessory') patch.accessorySlug = equipped ? null : item.slug;
                        if (item.slot === 'trail') patch.trailSlug = equipped ? null : item.slug;
                        if (item.slot === 'celebration') patch.celebrationSlug = equipped ? null : item.slug;
                        return { ...prev, ...patch };
                      });
                    };
                    return (
                      <div
                        key={item.slug}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {item.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            Nv.{item.minLevel} · {item.priceCoins} Study Coins
                          </p>
                        </div>
                        {item.owned ? (
                          <button
                            type="button"
                            onClick={equipSlot}
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                              equipped
                                ? 'bg-emerald-600 text-white'
                                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                            }`}
                          >
                            {equipped ? 'Equipado' : 'Equipar'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={
                              !item.storeItemId ||
                              !item.levelMet ||
                              purchasingSlug === item.slug ||
                              (gameProfile?.progression?.studyCoins ?? 0) < item.priceCoins
                            }
                            onClick={() => void purchaseCosmetic(item)}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <ShoppingBag size={12} />
                            {purchasingSlug === item.slug
                              ? '…'
                              : !item.levelMet
                                ? `Nv.${item.minLevel}`
                                : `${item.priceCoins}`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Active Match View (NO backdrop-blur anywhere inside WebGL container!) */}
        {room && room.phase !== 'LOBBY' ? (
          <section
            className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-xl"
            aria-labelledby="game-title"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-400/15 text-amber-300">
                  <Eye size={20} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 id="game-title" className="truncate font-bold text-white">
                    {modeLabel(room.mode)} · {activeMap.name}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {room.players.length} jugadores ·{' '}
                    {gameSnapshot?.self.role === 'SEEKER'
                      ? 'Eres el buscador'
                      : 'Eres del equipo escondido'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {gameSnapshot && (
                  <span
                    className="rounded-lg bg-slate-800 px-3 py-2 font-mono text-lg font-bold tabular-nums text-white"
                    aria-live="polite"
                  >
                    {gameSnapshot.phase === 'RESULTS' ? 'FIN' : formatTime(gameSnapshot.remainingMs)}
                  </span>
                )}
                <div
                  role="group"
                  aria-label="Calidad gráfica"
                  className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800/80 p-0.5 text-xs"
                >
                  {(
                    [
                      ['LOW', 'Baja'],
                      ['MEDIUM', 'Media'],
                      ['HIGH', 'Alta'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setQuality(val)}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                        quality === val
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  onClick={() => setHudCollapsed((c) => !c)}
                  title={hudCollapsed ? 'Mostrar controles' : 'Ocultar controles'}
                >
                  {hudCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                  <span>HUD</span>
                </button>
                <button
                  type="button"
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
                  onClick={() => toggleQuickSwitch(true)}
                  title={`Vista rápida (${qsSettings.shortcut})`}
                >
                  <Keyboard size={15} aria-hidden="true" />
                  <span className="hidden sm:inline">{qsSettings.shortcut}</span>
                </button>
                <button
                  type="button"
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
                  onClick={leaveRoom}
                  disabled={!connected}
                >
                  <DoorOpen size={15} aria-hidden="true" /> Salir
                </button>
              </div>
            </div>

            {gameSnapshot && gameSnapshot.roomId === room.roomId ? (
              <div className="relative h-[min(74vh,780px)] min-h-[540px]">
                <GameScene
                  snapshot={gameSnapshot}
                  onInput={sendGameInput}
                  onTag={tagPlayer}
                  onTransform={transformPlayer}
                  onAbility={useAbility}
                  quality={quality}
                  isConnected={connected}
                />

                {/* Top solid-surface HUD (no backdrop-filter over WebGL canvas!) */}
                <div className="pointer-events-none absolute inset-x-0 top-0 z-[3] flex items-start justify-between gap-3 p-3 sm:p-5">
                  <div className="rounded-2xl border border-white/15 bg-slate-950/90 px-4 py-3 text-white shadow-lg">
                    <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                      {gameSnapshot.phase === 'HIDING'
                        ? 'Tiempo para esconderse'
                        : gameSnapshot.phase === 'SEEKING'
                          ? '¡Empieza la búsqueda!'
                          : 'Partida finalizada'}
                    </p>
                    <p className="mt-1 text-sm">
                      {gameSnapshot.self.role === 'SEEKER'
                        ? `Quedan ${gameSnapshot.remainingHiders} escondidos`
                        : gameSnapshot.phase === 'HIDING'
                          ? 'Busca un buen escondite'
                          : 'Evita que te capturen'}
                    </p>
                    {gameSnapshot.self.propType && (
                      <p className="mt-1 text-xs text-emerald-300">
                        Objeto: {PROP_LABELS[gameSnapshot.self.propType]}
                      </p>
                    )}
                    {gameSnapshot.trackerHint && (
                      <p className="mt-1 text-xs text-cyan-300">
                        Rastreador: objetivo{' '}
                        {gameSnapshot.trackerHint.distanceBand === 'NEAR'
                          ? 'cerca'
                          : gameSnapshot.trackerHint.distanceBand === 'MID'
                            ? 'a media distancia'
                            : 'lejos'}
                      </p>
                    )}
                  </div>
                  <div className="rounded-2xl border border-white/15 bg-slate-950/90 px-3.5 py-2.5 text-right text-xs text-slate-100 shadow-lg">
                    <strong className="block text-sm tabular-nums text-white">
                      {gameSnapshot.self.role === 'SEEKER' ? 'Buscador' : 'Escondido'} ·{' '}
                      {gameSnapshot.self.score} pt
                    </strong>
                    <span>
                      {gameSnapshot.phase === 'RESULTS'
                        ? 'Puntuación final'
                        : 'Clic en escena para jugar'}
                    </span>
                  </div>
                </div>

                {/* Bottom Prop Hunt selector & Controls HUD (no backdrop-filter over canvas) */}
                {gameSnapshot.phase !== 'RESULTS' && !hudCollapsed && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[3] flex flex-col items-center gap-2 p-3 sm:p-5">
                    {gameSnapshot.self.role === 'HIDER' && (
                      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/92 px-3 py-2 text-xs text-white shadow-lg">
                        <span className="mr-1 font-semibold text-amber-300">Disfraz (Q):</span>
                        {activeMap.propsCatalog.map((prop) => (
                          <button
                            key={prop}
                            type="button"
                            onClick={() => transformPlayer(prop)}
                            className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                              gameSnapshot.self.propType === prop
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                            }`}
                          >
                            {PROP_LABELS[prop]}
                          </button>
                        ))}
                        {gameSnapshot.self.propType && (
                          <button
                            type="button"
                            onClick={() => transformPlayer(null)}
                            className="rounded-lg bg-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-600"
                          >
                            Avatar
                          </button>
                        )}
                      </div>
                    )}
                    <div className="rounded-xl border border-white/15 bg-slate-950/92 px-4 py-2 text-center text-xs text-white shadow-lg">
                      WASD mover · Espacio saltar · Shift correr · Q transformarse · 1–4 habilidad · clic capturar
                    </div>
                  </div>
                )}

                {gameSnapshot.phase === 'RESULTS' && (
                  <div className="absolute inset-0 z-[4] grid place-items-center bg-slate-950/85 p-4">
                    <div className="w-full max-w-md rounded-3xl border border-white/15 bg-slate-900 p-6 text-center text-white shadow-2xl">
                      <Trophy className="mx-auto mb-2 text-amber-300" size={34} aria-hidden="true" />
                      <h3 className="text-2xl font-bold">
                        {gameSnapshot.winner === 'SEEKERS'
                          ? '¡Ganó el buscador!'
                          : gameSnapshot.winner === 'HIDERS'
                            ? '¡Ganó el equipo escondido!'
                            : 'Empate'}
                      </h3>
                      <p className="mt-1 text-sm text-slate-300">
                        {activeMap.name} · Recompensas aplicadas a tu cuenta
                      </p>
                      <ol className="my-4 space-y-2 text-left">
                        {gameSnapshot.scores.map((score, index) => (
                          <li
                            key={score.profileId}
                            className="flex items-center justify-between gap-2 rounded-xl bg-slate-800 px-3 py-2 text-sm"
                          >
                            <span className="truncate">
                              {index + 1}. {score.displayName}
                            </span>
                            <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
                              {score.xpGained ? (
                                <span className="text-indigo-300">+{score.xpGained} XP</span>
                              ) : null}
                              {score.coinsGained ? (
                                <span className="text-amber-300">+{score.coinsGained} Coins</span>
                              ) : null}
                              <strong className="text-sm text-white">{score.score} pt</strong>
                            </div>
                          </li>
                        ))}
                      </ol>
                      {isHost ? (
                        <button
                          type="button"
                          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500"
                          onClick={returnToLobby}
                          disabled={!connected}
                        >
                          <RefreshCw size={16} aria-hidden="true" /> Volver al lobby
                        </button>
                      ) : (
                        <p className="text-sm text-slate-300">
                          El anfitrión puede devolver a todos al lobby.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div
                className="grid min-h-[420px] place-items-center bg-slate-900 p-6 text-center text-slate-200"
                role="status"
              >
                <div>
                  <LoaderCircle className="mx-auto mb-3 animate-spin text-amber-300" size={30} aria-hidden="true" />
                  <p className="font-semibold">Preparando la partida…</p>
                  <p className="mt-1 text-sm text-slate-400">
                    Esperando el primer snapshot del servidor autoritativo.
                  </p>
                </div>
              </div>
            )}
          </section>
        ) : room ? (
          <section
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
            aria-labelledby="room-title"
          >
            <div className="flex flex-col gap-4 border-b border-slate-100 bg-slate-50/80 p-5 dark:border-slate-800 dark:bg-slate-950/40 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="rounded-lg bg-blue-100 px-2.5 py-1 text-blue-800 dark:bg-blue-950 dark:text-blue-200">
                    {modeLabel(room.mode)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <MapPin size={12} aria-hidden="true" />
                    {getHideSeekMap(room.mapId).name}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {room.visibility === 'PUBLIC' ? (
                      <Eye size={13} aria-hidden="true" />
                    ) : (
                      <EyeOff size={13} aria-hidden="true" />
                    )}
                    {room.visibility === 'PUBLIC' ? 'Pública' : 'Privada'}
                  </span>
                </div>
                <h2 id="room-title" className="text-xl font-bold text-slate-900 dark:text-white">
                  Tu sala
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {room.inviteCode ? (
                    <>
                      Código de invitación:{' '}
                      <strong className="select-all font-mono tracking-wider text-slate-900 dark:text-white">
                        {room.inviteCode}
                      </strong>
                    </>
                  ) : (
                    <>
                      ID de sala: <span className="font-mono">{room.roomId}</span>
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium tabular-nums text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                  <Users size={16} aria-hidden="true" /> {room.players.length}/
                  {room.maxPlayers || HIDE_SEEK_MAX_PLAYERS}
                </span>
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={leaveRoom}
                  disabled={!connected}
                >
                  <DoorOpen size={16} aria-hidden="true" /> Salir
                </button>
              </div>
            </div>

            <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1fr_290px]">
              <div className="space-y-5">
                <div>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      Selector de mapa (7 escenarios)
                    </h3>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {isHost ? 'Puedes cambiar el mapa antes de iniciar' : 'Solo el anfitrión cambia el mapa'}
                    </span>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                    {HIDE_SEEK_MAP_LIST.map((m) => {
                      const active = room.mapId === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={!isHost || !connected}
                          onClick={() => changeRoomMap(m.id)}
                          className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                            active
                              ? 'border-blue-500 bg-blue-50/70 dark:border-blue-600 dark:bg-blue-950/30'
                              : 'border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-70 dark:border-slate-800 dark:bg-slate-950/40'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                              {m.name}
                            </span>
                            <span
                              className="size-2.5 rounded-full"
                              style={{ background: m.accentColor }}
                            />
                          </div>
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {m.subtitle}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="font-semibold text-slate-900 dark:text-white">Jugadores</h3>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {room.players.filter((player) => player.ready).length} listos
                    </span>
                  </div>
                  <ul className="space-y-2" aria-label="Jugadores de la sala">
                    {room.players
                      .slice()
                      .sort((a, b) => a.seatNumber - b.seatNumber)
                      .map((player) => (
                        <li
                          key={player.profileId}
                          className="flex min-h-14 items-center gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40"
                        >
                          <span
                            className="grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold text-white"
                            style={{ background: player.appearance?.primaryColor || '#2563eb' }}
                            aria-hidden="true"
                          >
                            {player.displayName.trim().charAt(0).toLocaleUpperCase() || '?'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {player.displayName}
                              {player.profileId === profileId ? ' (tú)' : ''}
                            </p>
                            <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                              {player.isHost && (
                                <>
                                  <Crown size={12} aria-hidden="true" /> Anfitrión ·{' '}
                                </>
                              )}
                              <span>{player.connected ? 'Conectado' : 'Desconectado'}</span>
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                              player.ready
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {player.ready ? (
                              <Check size={13} aria-hidden="true" />
                            ) : (
                              <CircleHelp size={13} aria-hidden="true" />
                            )}
                            {player.ready ? 'Listo' : 'Esperando'}
                          </span>
                          {isHost && !player.isHost && (
                            <button
                              type="button"
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
                              onClick={() => kickPlayer(player.profileId, player.displayName)}
                              disabled={!connected}
                              aria-label={`Expulsar a ${player.displayName}`}
                              title={`Expulsar a ${player.displayName}`}
                            >
                              <DoorOpen size={16} aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      ))}
                  </ul>
                </div>
              </div>

              <aside className="flex flex-col justify-between gap-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 dark:border-blue-900/60 dark:bg-blue-950/20">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white">Preparación</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Escenario: <strong className="text-slate-900 dark:text-white">{getHideSeekMap(room.mapId).name}</strong>.{' '}
                    {getHideSeekMap(room.mapId).description}
                  </p>
                  {isHost && (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                      <Crown size={14} aria-hidden="true" /> Eres anfitrión
                    </p>
                  )}
                </div>
                <div className="space-y-2.5">
                  <button
                    type="button"
                    className={`${buttonClass} w-full ${
                      self?.ready
                        ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                        : 'bg-blue-600 text-white shadow-sm hover:bg-blue-700'
                    }`}
                    onClick={toggleReady}
                    disabled={!connected || !self}
                  >
                    {self?.ready ? (
                      <>
                        <X size={16} aria-hidden="true" /> Marcar como no listo
                      </>
                    ) : (
                      <>
                        <Check size={16} aria-hidden="true" /> Marcar como listo
                      </>
                    )}
                  </button>
                  {isHost ? (
                    <button
                      type="button"
                      className={`${buttonClass} w-full bg-emerald-600 text-white shadow-sm hover:bg-emerald-700`}
                      onClick={startGame}
                      disabled={!connected || !allPlayersReady}
                    >
                      <Play size={16} aria-hidden="true" /> Iniciar partida
                    </button>
                  ) : (
                    <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                      El anfitrión iniciará cuando todos estén listos.
                    </p>
                  )}
                </div>
              </aside>
            </div>
          </section>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            <section
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6"
              aria-labelledby="create-room-title"
            >
              <div className="mb-5 flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                  <Plus size={20} aria-hidden="true" />
                </span>
                <div>
                  <h2 id="create-room-title" className="font-semibold text-slate-900 dark:text-white">
                    Crear una sala
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Elige el modo, uno de los 7 mapas y la visibilidad.
                  </p>
                </div>
              </div>
              <form className="space-y-4" onSubmit={createRoom}>
                <fieldset className="space-y-2">
                  <legend className="mb-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                    Modo de juego
                  </legend>
                  {(
                    [
                      ['HIDE_AND_SEEK', 'Hide & Seek', 'Un equipo se esconde y el otro busca.'],
                      ['PROP_HUNT', 'Prop Hunt', 'Escóndete a plena vista como objeto del mapa.'],
                    ] as const
                  ).map(([value, label, description]) => (
                    <label
                      key={value}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                        mode === value
                          ? 'border-blue-400 bg-blue-50/70 dark:border-blue-700 dark:bg-blue-950/30'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <input
                        className="mt-1 accent-blue-600"
                        type="radio"
                        name="mode"
                        value={value}
                        checked={mode === value}
                        onChange={() => setMode(value)}
                        disabled={!connected}
                      />
                      <span>
                        <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                          {label}
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">
                          {description}
                        </span>
                      </span>
                    </label>
                  ))}
                </fieldset>

                <Select
                  label="Mapa del escenario"
                  value={selectedMapId}
                  onChange={(val) => setSelectedMapId(val as HideSeekMapId)}
                  disabled={!connected}
                  options={HIDE_SEEK_MAP_LIST.map((m) => ({
                    value: m.id,
                    label: `${m.name} — ${m.subtitle}`,
                  }))}
                />

                <fieldset className="space-y-2">
                  <legend className="mb-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                    Visibilidad de la sala
                  </legend>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['PUBLIC', 'Pública', Eye],
                        ['PRIVATE', 'Privada', EyeOff],
                      ] as const
                    ).map(([value, label, Icon]) => (
                      <label
                        key={value}
                        className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition ${
                          visibility === value
                            ? 'border-blue-400 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/30 dark:text-blue-200'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <input
                          className="sr-only"
                          type="radio"
                          name="visibility"
                          value={value}
                          checked={visibility === value}
                          onChange={() => {
                            if (isHideSeekVisibility(value)) setVisibility(value);
                          }}
                          disabled={!connected}
                        />
                        <Icon size={16} aria-hidden="true" /> {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <button
                  type="submit"
                  className={`${buttonClass} w-full bg-blue-600 text-white shadow-sm hover:bg-blue-700`}
                  disabled={!connected}
                >
                  <Plus size={17} aria-hidden="true" /> Crear sala
                </button>
              </form>
            </section>

            <div className="space-y-5">
              <section
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6"
                aria-labelledby="public-rooms-title"
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                      <Users size={20} aria-hidden="true" />
                    </span>
                    <div>
                      <h2 id="public-rooms-title" className="font-semibold text-slate-900 dark:text-white">
                        Salas públicas
                      </h2>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Únete a una sala con espacio disponible.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-400 dark:hover:bg-slate-800"
                    onClick={requestRoomList}
                    disabled={!connected}
                    aria-label="Actualizar lista de salas públicas"
                    title="Actualizar lista"
                  >
                    <RefreshCw size={17} aria-hidden="true" />
                  </button>
                </div>
                {rooms.length ? (
                  <ul className="space-y-2">
                    {rooms.map((publicRoom) => (
                      <li
                        key={publicRoom.roomId}
                        className="flex items-center gap-3 rounded-xl border border-slate-200/80 p-3 dark:border-slate-800"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {modeLabel(publicRoom.mode)} · {getHideSeekMap(publicRoom.mapId).name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {publicRoom.players}/{publicRoom.maxPlayers || HIDE_SEEK_MAX_PLAYERS} jugadores
                          </p>
                        </div>
                        <button
                          type="button"
                          className={`${buttonClass} bg-blue-600 px-3 text-white hover:bg-blue-700`}
                          onClick={() => joinRoom(publicRoom.roomId)}
                          disabled={!connected || publicRoom.players >= publicRoom.maxPlayers}
                        >
                          <LogIn size={15} aria-hidden="true" /> Unirse
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    {connected ? (
                      'No hay salas públicas disponibles.'
                    ) : (
                      <>
                        <LoaderCircle className="mr-2 inline animate-spin" size={15} aria-hidden="true" />
                        Esperando conexión para cargar salas.
                      </>
                    )}
                  </div>
                )}
              </section>

              <section
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6"
                aria-labelledby="join-code-title"
              >
                <div className="mb-4 flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                    <LogIn size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 id="join-code-title" className="font-semibold text-slate-900 dark:text-white">
                      Unirse con código
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      Introduce el código que te compartieron.
                    </p>
                  </div>
                </div>
                <form className="flex flex-col gap-2 sm:flex-row" onSubmit={joinByCode}>
                  <label className="sr-only" htmlFor="hide-seek-invite-code">
                    Código de invitación
                  </label>
                  <input
                    id="hide-seek-invite-code"
                    className={inputClass}
                    value={inviteCode}
                    onChange={(event) => setInviteCode(event.target.value)}
                    placeholder="Código de invitación"
                    autoComplete="off"
                    disabled={!connected}
                  />
                  <button
                    type="submit"
                    className={`${buttonClass} shrink-0 bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white`}
                    disabled={!connected || !inviteCode.trim()}
                  >
                    <LogIn size={16} aria-hidden="true" /> Unirse
                  </button>
                </form>
              </section>
            </div>
          </div>
        )}

        <footer className="flex items-start gap-2 px-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          <CircleHelp className="mt-0.5 shrink-0" size={14} aria-hidden="true" />
          <p>
            Capacidad máxima: {HIDE_SEEK_MAX_PLAYERS} jugadores · 7 mapas dinámicos con árbitro autoritativo y recompensas integradas.
          </p>
        </footer>
      </main>

      <PartyQuickSwitchSettingsModal
        open={qsModalOpen}
        settings={qsSettings}
        onClose={() => setQsModalOpen(false)}
        onSave={(next) => {
          setQsSettings(next);
          saveQuickSwitchSettings(next);
          showToast(`Vista rápida configurada (${next.shortcut}).`, 'success');
        }}
      />
    </>
  );
}

export default HideAndSeekView;
