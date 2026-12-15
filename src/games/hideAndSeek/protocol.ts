import type { GameAvatarAppearance } from './cosmetics.ts';

export const HIDE_SEEK_PROTOCOL_VERSION = 'hide-seek-v1';
export const HIDE_SEEK_WS_PATH = '/ws/games/hide-and-seek';
export const HIDE_SEEK_MAX_PLAYERS = 8;

export type HideSeekMode = 'HIDE_AND_SEEK' | 'PROP_HUNT';
export type HideSeekVisibility = 'PUBLIC' | 'PRIVATE';
export type HideSeekPhase = 'LOBBY' | 'HIDING' | 'SEEKING' | 'RESULTS';
export type HideSeekRole = 'SEEKER' | 'HIDER';
export type HideSeekTeam = 'SEEKERS' | 'HIDERS' | 'DRAW';
export type HideSeekMapId =
  | 'ciudad'
  | 'instituto'
  | 'supermercado'
  | 'parque'
  | 'centro_comercial'
  | 'viviendas'
  | 'deportivo';

export type HideSeekProp =
  | 'CRATE'
  | 'BARREL'
  | 'TOPIARY'
  | 'STATUE'
  | 'BENCH'
  | 'HYDRANT'
  | 'TRASH_CAN'
  | 'CONE'
  | 'DESK'
  | 'LOCKER'
  | 'SHOPPING_CART'
  | 'SHELF'
  | 'LAMP'
  | 'SOFA'
  | 'BALL_RACK'
  | 'KIOSK_STAND';

export type HideSeekAbility = 'SPRINT' | 'DECOY' | 'CAMOUFLAGE' | 'TRACKER';

export const HIDE_SEEK_ALL_PROPS: readonly HideSeekProp[] = [
  'CRATE',
  'BARREL',
  'TOPIARY',
  'STATUE',
  'BENCH',
  'HYDRANT',
  'TRASH_CAN',
  'CONE',
  'DESK',
  'LOCKER',
  'SHOPPING_CART',
  'SHELF',
  'LAMP',
  'SOFA',
  'BALL_RACK',
  'KIOSK_STAND',
];

export const PROP_LABELS: Record<HideSeekProp, string> = {
  CRATE: 'Caja',
  BARREL: 'Barril',
  TOPIARY: 'Seto',
  STATUE: 'Estatua',
  BENCH: 'Banco',
  HYDRANT: 'Hidrante',
  TRASH_CAN: 'Papelera',
  CONE: 'Cono',
  DESK: 'Pupitre',
  LOCKER: 'Taquilla',
  SHOPPING_CART: 'Carrito',
  SHELF: 'Estantería',
  LAMP: 'Farola',
  SOFA: 'Sofá',
  BALL_RACK: 'Balones',
  KIOSK_STAND: 'Tótem',
};

export interface ResumeCredentials {
  roomId: string;
  resumeToken: string;
}

export interface HideSeekInput {
  sequence: number;
  forward: number;
  strafe: number;
  yaw: number;
  jump: boolean;
  sprint: boolean;
}

export interface AuthMessage {
  protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
  type: 'auth';
  payload: {
    accessToken: string;
    resume?: ResumeCredentials;
  };
}

export type HideSeekClientMessage =
  | AuthMessage
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'room:list'; payload?: Record<string, never> }
  | {
      protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
      type: 'room:create';
      payload: { mode: HideSeekMode; visibility: HideSeekVisibility; mapId?: HideSeekMapId };
    }
  | {
      protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
      type: 'room:join';
      payload: { roomId?: string; inviteCode?: string };
    }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'room:ready'; payload: { ready: boolean } }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'room:set-map'; payload: { mapId: HideSeekMapId } }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'room:leave'; payload?: Record<string, never> }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'room:kick'; payload: { targetProfileId: string } }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'game:start'; payload?: Record<string, never> }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'game:input'; payload: HideSeekInput }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'game:tag'; payload: { targetEntityId: string } }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'game:transform'; payload: { propType: HideSeekProp | null } }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'game:ability'; payload: { ability: HideSeekAbility } }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'game:return-lobby'; payload?: Record<string, never> };

export interface HideSeekPlayerState {
  profileId: string;
  displayName: string;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  seatNumber: number;
  appearance?: GameAvatarAppearance;
}

export interface HideSeekRoomState {
  roomId: string;
  mode: HideSeekMode;
  visibility: HideSeekVisibility;
  mapId: HideSeekMapId;
  inviteCode?: string;
  hostProfileId: string;
  maxPlayers: typeof HIDE_SEEK_MAX_PLAYERS;
  phase: HideSeekPhase;
  players: HideSeekPlayerState[];
  createdAt: string;
}

export interface HideSeekPublicRoom {
  roomId: string;
  mode: HideSeekMode;
  mapId: HideSeekMapId;
  players: number;
  maxPlayers: typeof HIDE_SEEK_MAX_PLAYERS;
}

export interface HideSeekGameEntity {
  entityId: string;
  renderType: 'AVATAR' | HideSeekProp;
  x: number;
  y: number;
  z: number;
  yaw: number;
  velocityX: number;
  velocityZ: number;
  moving: boolean;
  sprinting: boolean;
  camouflaged: boolean;
  connected: boolean;
  profileId?: string;
  displayName?: string;
  role?: HideSeekRole;
  isSelf?: boolean;
  appearance?: GameAvatarAppearance;
}

export interface HideSeekGameEffect {
  id: string;
  kind: 'DECOY';
  x: number;
  y: number;
  z: number;
  expiresAt: number;
}

export interface HideSeekTrackerHint {
  bearing: number;
  distanceBand: 'NEAR' | 'MID' | 'FAR';
  expiresAt: number;
}

export interface HideSeekScore {
  profileId: string;
  displayName: string;
  score: number;
  role: HideSeekRole;
  xpGained?: number;
  coinsGained?: number;
}

export interface HideSeekGameSnapshot {
  roomId: string;
  mode: HideSeekMode;
  phase: Exclude<HideSeekPhase, 'LOBBY'>;
  mapId: HideSeekMapId;
  serverTime: number;
  phaseEndsAt: number;
  remainingMs: number;
  remainingHiders: number;
  winner: HideSeekTeam | null;
  players: HideSeekGameEntity[];
  effects: HideSeekGameEffect[];
  self: {
    role: HideSeekRole;
    propType: HideSeekProp | null;
    score: number;
    lastInputSequence: number;
    transformReadyAt: number;
    abilityReadyAt: Partial<Record<HideSeekAbility, number>>;
  };
  scores: HideSeekScore[];
  trackerHint?: HideSeekTrackerHint;
}

export type HideSeekServerMessage =
  | {
      protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
      type: 'auth:ok';
      payload: { profileId: string; displayName: string };
    }
  | {
      protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
      type: 'room:list';
      payload: { rooms: HideSeekPublicRoom[] };
    }
  | {
      protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
      type: 'room:state';
      payload: { room: HideSeekRoomState };
    }
  | {
      protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
      type: 'room:session';
      payload: { roomId: string; resumeToken: string };
    }
  | {
      protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
      type: 'room:left';
      payload: { roomId: string };
    }
  | {
      protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
      type: 'game:state';
      payload: { state: HideSeekGameSnapshot };
    }
  | {
      protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
      type: 'game:error';
      payload: { code: string; message: string };
    };

export function isHideSeekMode(value: unknown): value is HideSeekMode {
  return value === 'HIDE_AND_SEEK' || value === 'PROP_HUNT';
}

export function isHideSeekVisibility(value: unknown): value is HideSeekVisibility {
  return value === 'PUBLIC' || value === 'PRIVATE';
}

export function isHideSeekMapId(value: unknown): value is HideSeekMapId {
  return (
    value === 'ciudad' ||
    value === 'instituto' ||
    value === 'supermercado' ||
    value === 'parque' ||
    value === 'centro_comercial' ||
    value === 'viviendas' ||
    value === 'deportivo'
  );
}

export function isHideSeekProp(value: unknown): value is HideSeekProp {
  return typeof value === 'string' && (HIDE_SEEK_ALL_PROPS as readonly string[]).includes(value);
}

export function isHideSeekAbility(value: unknown): value is HideSeekAbility {
  return value === 'SPRINT' || value === 'DECOY' || value === 'CAMOUFLAGE' || value === 'TRACKER';
}
