export const HIDE_SEEK_PROTOCOL_VERSION = 'hide-seek-v1';
export const HIDE_SEEK_WS_PATH = '/ws/games/hide-and-seek';
export const HIDE_SEEK_MAX_PLAYERS = 8;

export type HideSeekMode = 'HIDE_AND_SEEK' | 'PROP_HUNT';
export type HideSeekVisibility = 'PUBLIC' | 'PRIVATE';
export type HideSeekPhase = 'LOBBY' | 'HIDING' | 'SEEKING' | 'RESULTS';
export type HideSeekRole = 'SEEKER' | 'HIDER';
export type HideSeekTeam = 'SEEKERS' | 'HIDERS' | 'DRAW';
export type HideSeekProp = 'CRATE' | 'BARREL' | 'TOPIARY' | 'STATUE';
export type HideSeekAbility = 'SPRINT' | 'DECOY' | 'CAMOUFLAGE' | 'TRACKER';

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
      payload: { mode: HideSeekMode; visibility: HideSeekVisibility };
    }
  | {
      protocol: typeof HIDE_SEEK_PROTOCOL_VERSION;
      type: 'room:join';
      payload: { roomId?: string; inviteCode?: string };
    }
  | { protocol: typeof HIDE_SEEK_PROTOCOL_VERSION; type: 'room:ready'; payload: { ready: boolean } }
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
}

export interface HideSeekRoomState {
  roomId: string;
  mode: HideSeekMode;
  visibility: HideSeekVisibility;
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
}

export interface HideSeekGameSnapshot {
  roomId: string;
  mode: HideSeekMode;
  phase: Exclude<HideSeekPhase, 'LOBBY'>;
  mapId: string;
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

export function isHideSeekProp(value: unknown): value is HideSeekProp {
  return value === 'CRATE' || value === 'BARREL' || value === 'TOPIARY' || value === 'STATUE';
}

export function isHideSeekAbility(value: unknown): value is HideSeekAbility {
  return value === 'SPRINT' || value === 'DECOY' || value === 'CAMOUFLAGE' || value === 'TRACKER';
}
