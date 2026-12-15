import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  HIDE_SEEK_MAX_PLAYERS,
  type HideSeekMapId,
  type HideSeekPhase,
  type HideSeekMode,
  type HideSeekPlayerState,
  type HideSeekPublicRoom,
  type HideSeekRoomState,
  type HideSeekVisibility,
} from '../../../games/hideAndSeek/protocol.ts';
import type { GameAvatarAppearance } from '../../../games/hideAndSeek/cosmetics.ts';
import { HIDE_SEEK_DEFAULT_MAP_ID } from '../../../games/hideAndSeek/maps.ts';

export const HIDE_SEEK_RESERVATION_MS = 30_000;
export const HIDE_SEEK_RESUME_CREDENTIAL_TTL_MS = 24 * 60 * 60 * 1_000;

export class RoomManagerError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'RoomManagerError';
    this.code = code;
  }
}

interface MemberRecord {
  profileId: string;
  displayName: string;
  ready: boolean;
  seatNumber: number;
  appearance?: GameAvatarAppearance;
  resumeTokenHash: string;
  resumeTokenExpiresAt: number;
  connected: boolean;
  expiresAt: number | null;
}

interface RoomRecord {
  roomId: string;
  mode: HideSeekMode;
  visibility: HideSeekVisibility;
  mapId: HideSeekMapId;
  phase: HideSeekPhase;
  inviteCode?: string;
  hostProfileId: string;
  createdAt: string;
  members: Map<string, MemberRecord>;
}

export interface RoomMembership {
  room: HideSeekRoomState;
  resumeToken: string;
}

export interface ExpiredReservation {
  roomId: string;
  profileId: string;
}

export interface RoomManagerOptions {
  now?: () => number;
  makeId?: () => string;
  makeResumeToken?: () => string;
  makeInviteCode?: () => string;
}

/** In-memory lobby state only: no transport, database, timers, or gameplay. */
export class RoomManager {
  private readonly rooms = new Map<string, RoomRecord>();
  private readonly roomByProfile = new Map<string, string>();
  private readonly now: () => number;
  private readonly makeId: () => string;
  private readonly makeResumeToken: () => string;
  private readonly makeInviteCode: () => string;

  constructor(options: RoomManagerOptions = {}) {
    this.now = options.now ?? Date.now;
    this.makeId = options.makeId ?? randomUUID;
    this.makeResumeToken = options.makeResumeToken ?? (() => randomBytes(32).toString('base64url'));
    this.makeInviteCode = options.makeInviteCode ?? (() => randomBytes(12).toString('base64url'));
  }

  createRoom(
    profileId: string,
    displayName: string,
    mode: HideSeekMode,
    visibility: HideSeekVisibility,
    mapId: HideSeekMapId = HIDE_SEEK_DEFAULT_MAP_ID,
    appearance?: GameAvatarAppearance
  ): RoomMembership {
    this.assertNotInRoom(profileId);
    const roomId = this.uniqueRoomId();
    const inviteCode = visibility === 'PRIVATE' ? this.uniqueInviteCode() : undefined;
    const member = this.newMember(profileId, displayName, 1, appearance);
    const room: RoomRecord = {
      roomId,
      mode,
      visibility,
      mapId,
      phase: 'LOBBY',
      ...(inviteCode ? { inviteCode } : {}),
      hostProfileId: profileId,
      createdAt: new Date(this.now()).toISOString(),
      members: new Map([[profileId, member.record]]),
    };
    this.rooms.set(roomId, room);
    this.roomByProfile.set(profileId, roomId);
    return { room: this.toRoomState(room, profileId), resumeToken: member.token };
  }

  joinRoom(
    profileId: string,
    displayName: string,
    input: { roomId?: string; inviteCode?: string },
    appearance?: GameAvatarAppearance
  ): RoomMembership {
    this.assertNotInRoom(profileId);
    this.expireReservations();
    let room: RoomRecord | undefined;
    if (input.inviteCode) {
      const code = input.inviteCode.trim();
      room = [...this.rooms.values()].find((candidate) => candidate.visibility === 'PRIVATE' && candidate.inviteCode === code);
    } else if (input.roomId) {
      room = this.rooms.get(input.roomId);
    }
    if (!room || (room.visibility === 'PRIVATE' && room.inviteCode !== input.inviteCode?.trim())) {
      throw new RoomManagerError('room_not_found', 'Sala no encontrada.');
    }
    if (room.phase !== 'LOBBY') {
      throw new RoomManagerError('game_in_progress', 'La partida ya comenzó.');
    }
    if (room.members.size >= HIDE_SEEK_MAX_PLAYERS) {
      throw new RoomManagerError('room_full', 'La sala está completa.');
    }
    const seatNumber = this.nextSeat(room);
    const member = this.newMember(profileId, displayName, seatNumber, appearance);
    room.members.set(profileId, member.record);
    this.roomByProfile.set(profileId, room.roomId);
    return { room: this.toRoomState(room), resumeToken: member.token };
  }

  setReady(profileId: string, ready: boolean): HideSeekRoomState {
    const { room, member } = this.requireMembership(profileId);
    if (room.phase !== 'LOBBY') throw new RoomManagerError('game_in_progress', 'La partida ya comenzó.');
    member.ready = ready;
    return this.toRoomState(room);
  }

  setMap(hostProfileId: string, mapId: HideSeekMapId): HideSeekRoomState {
    const { room } = this.requireMembership(hostProfileId);
    if (room.hostProfileId !== hostProfileId) {
      throw new RoomManagerError('host_only', 'Solo el anfitrión puede cambiar el mapa.');
    }
    if (room.phase !== 'LOBBY') {
      throw new RoomManagerError('game_in_progress', 'No se puede cambiar el mapa durante una partida.');
    }
    room.mapId = mapId;
    return this.toRoomState(room);
  }

  updateMemberAppearance(profileId: string, appearance: GameAvatarAppearance): HideSeekRoomState | null {
    const { room, member } = this.findMembership(profileId);
    if (!room || !member) return null;
    member.appearance = appearance;
    return this.toRoomState(room);
  }

  leaveRoom(profileId: string): HideSeekRoomState | null {
    const roomId = this.roomByProfile.get(profileId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    if (!room) {
      this.roomByProfile.delete(profileId);
      return null;
    }
    this.removeMember(room, profileId);
    if (room.members.size === 0) {
      this.rooms.delete(room.roomId);
      return null;
    }
    return this.toRoomState(room);
  }

  kick(hostProfileId: string, targetProfileId: string): HideSeekRoomState {
    const { room } = this.requireMembership(hostProfileId);
    if (room.hostProfileId !== hostProfileId) {
      throw new RoomManagerError('host_only', 'Solo el anfitrión puede expulsar jugadores.');
    }
    if (room.phase !== 'LOBBY') throw new RoomManagerError('game_in_progress', 'No se puede expulsar durante una partida.');
    if (hostProfileId === targetProfileId || !room.members.has(targetProfileId)) {
      throw new RoomManagerError('invalid_target', 'Jugador no válido.');
    }
    this.removeMember(room, targetProfileId);
    return this.toRoomState(room);
  }

  disconnect(profileId: string): { room: HideSeekRoomState; expiresAt: string } | null {
    const { room, member } = this.findMembership(profileId);
    if (!room || !member) return null;
    member.connected = false;
    member.expiresAt = this.now() + HIDE_SEEK_RESERVATION_MS;
    return { room: this.toRoomState(room), expiresAt: new Date(member.expiresAt).toISOString() };
  }

  resume(
    profileId: string,
    roomId: string,
    resumeToken: string
  ): RoomMembership {
    this.expireReservations();
    const room = this.rooms.get(roomId);
    const member = room?.members.get(profileId);
    if (
      !room ||
      !member ||
      member.connected ||
      member.expiresAt === null ||
      member.expiresAt <= this.now() ||
      member.resumeTokenExpiresAt <= this.now()
    ) {
      throw new RoomManagerError('resume_invalid', 'La sesión de sala ya no se puede reanudar.');
    }
    const actualHash = this.hashToken(resumeToken);
    if (!this.constantTimeHashEquals(member.resumeTokenHash, actualHash)) {
      throw new RoomManagerError('resume_invalid', 'La sesión de sala ya no se puede reanudar.');
    }
    const replacementToken = this.makeResumeToken();
    member.resumeTokenHash = this.hashToken(replacementToken);
    member.resumeTokenExpiresAt = this.now() + HIDE_SEEK_RESUME_CREDENTIAL_TTL_MS;
    member.connected = true;
    member.expiresAt = null;
    return { room: this.toRoomState(room), resumeToken: replacementToken };
  }

  /** Removes reservations whose 30-second grace period elapsed. */
  expireReservations(): ExpiredReservation[] {
    const now = this.now();
    const expired: ExpiredReservation[] = [];
    for (const room of [...this.rooms.values()]) {
      for (const member of [...room.members.values()]) {
        if (!member.connected && member.expiresAt !== null && member.expiresAt <= now) {
          expired.push({ roomId: room.roomId, profileId: member.profileId });
          this.removeMember(room, member.profileId);
        }
      }
    }
    return expired;
  }

  getRoomForProfile(profileId: string): HideSeekRoomState | null {
    const roomId = this.roomByProfile.get(profileId);
    const room = roomId ? this.rooms.get(roomId) : undefined;
    return room ? this.toRoomState(room) : null;
  }

  getRoomState(roomId: string, revealInviteCodeToHostProfileId?: string): HideSeekRoomState | null {
    const room = this.rooms.get(roomId);
    return room ? this.toRoomState(room, revealInviteCodeToHostProfileId) : null;
  }

  setPhase(roomId: string, phase: HideSeekPhase): HideSeekRoomState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    room.phase = phase;
    return this.toRoomState(room);
  }

  returnToLobby(roomId: string): HideSeekRoomState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    room.phase = 'LOBBY';
    for (const member of room.members.values()) member.ready = false;
    return this.toRoomState(room);
  }

  listPublicRooms(): HideSeekPublicRoom[] {
    this.expireReservations();
    return [...this.rooms.values()]
      .filter((room) => room.visibility === 'PUBLIC' && room.phase === 'LOBBY')
      .map((room) => ({
        roomId: room.roomId,
        mode: room.mode,
        mapId: room.mapId,
        players: room.members.size,
        maxPlayers: HIDE_SEEK_MAX_PLAYERS,
      }));
  }

  listAllRoomsForAdmin(): HideSeekRoomState[] {
    this.expireReservations();
    return [...this.rooms.values()].map((room) => this.toRoomState(room));
  }

  forceKickPlayer(roomId: string, targetProfileId: string): HideSeekRoomState | null {
    const room = this.rooms.get(roomId);
    if (!room || !room.members.has(targetProfileId)) return null;
    this.removeMember(room, targetProfileId);
    if (!this.rooms.has(roomId)) return null;
    return this.toRoomState(room);
  }

  forceCloseRoom(roomId: string): string[] {
    const room = this.rooms.get(roomId);
    if (!room) return [];
    const memberIds = [...room.members.keys()];
    for (const memberId of memberIds) {
      this.roomByProfile.delete(memberId);
    }
    this.rooms.delete(roomId);
    return memberIds;
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  private newMember(profileId: string, displayName: string, seatNumber: number, appearance?: GameAvatarAppearance) {
    const token = this.makeResumeToken();
    return {
      token,
      record: {
        profileId,
        displayName,
        ready: false,
        seatNumber,
        ...(appearance ? { appearance } : {}),
        resumeTokenHash: this.hashToken(token),
        resumeTokenExpiresAt: this.now() + HIDE_SEEK_RESUME_CREDENTIAL_TTL_MS,
        connected: true,
        expiresAt: null,
      } satisfies MemberRecord,
    };
  }

  private requireMembership(profileId: string): { room: RoomRecord; member: MemberRecord } {
    const result = this.findMembership(profileId);
    if (!result.room || !result.member) throw new RoomManagerError('not_in_room', 'No estás en una sala.');
    return { room: result.room, member: result.member };
  }

  private findMembership(profileId: string): { room?: RoomRecord; member?: MemberRecord } {
    const roomId = this.roomByProfile.get(profileId);
    const room = roomId ? this.rooms.get(roomId) : undefined;
    return { room, member: room?.members.get(profileId) };
  }

  private assertNotInRoom(profileId: string) {
    this.expireReservations();
    if (this.roomByProfile.has(profileId)) throw new RoomManagerError('already_in_room', 'Ya perteneces a una sala.');
  }

  private removeMember(room: RoomRecord, profileId: string) {
    if (!room.members.has(profileId)) return;
    room.members.delete(profileId);
    this.roomByProfile.delete(profileId);
    if (room.hostProfileId === profileId && room.members.size > 0) {
      const successor = [...room.members.values()].sort((a, b) => a.seatNumber - b.seatNumber)[0];
      room.hostProfileId = successor.profileId;
    }
    if (room.members.size === 0) this.rooms.delete(room.roomId);
  }

  private nextSeat(room: RoomRecord): number {
    const used = new Set([...room.members.values()].map((member) => member.seatNumber));
    for (let seat = 1; seat <= HIDE_SEEK_MAX_PLAYERS; seat += 1) if (!used.has(seat)) return seat;
    throw new RoomManagerError('room_full', 'La sala está completa.');
  }

  private toRoomState(room: RoomRecord, revealInviteCodeToHostProfileId?: string): HideSeekRoomState {
    const players: HideSeekPlayerState[] = [...room.members.values()]
      .sort((a, b) => a.seatNumber - b.seatNumber)
      .map((member) => ({
        profileId: member.profileId,
        displayName: member.displayName,
        ready: member.ready,
        isHost: member.profileId === room.hostProfileId,
        connected: member.connected,
        seatNumber: member.seatNumber,
        ...(member.appearance ? { appearance: member.appearance } : {}),
      }));
    const mayReveal = room.visibility === 'PRIVATE' && revealInviteCodeToHostProfileId === room.hostProfileId;
    return {
      roomId: room.roomId,
      mode: room.mode,
      visibility: room.visibility,
      mapId: room.mapId,
      ...(mayReveal && room.inviteCode ? { inviteCode: room.inviteCode } : {}),
      hostProfileId: room.hostProfileId,
      maxPlayers: HIDE_SEEK_MAX_PLAYERS,
      phase: room.phase,
      players,
      createdAt: room.createdAt,
    };
  }

  private uniqueRoomId(): string {
    let id = this.makeId();
    while (this.rooms.has(id)) id = this.makeId();
    return id;
  }

  private uniqueInviteCode(): string {
    const existing = new Set([...this.rooms.values()].flatMap((room) => room.inviteCode ? [room.inviteCode] : []));
    let code = this.makeInviteCode();
    while (existing.has(code)) code = this.makeInviteCode();
    return code;
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private constantTimeHashEquals(a: string, b: string): boolean {
    return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  }
}
