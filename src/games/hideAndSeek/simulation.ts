import type {
  HideSeekAbility,
  HideSeekGameEffect,
  HideSeekGameEntity,
  HideSeekGameSnapshot,
  HideSeekInput,
  HideSeekMapId,
  HideSeekMode,
  HideSeekPhase,
  HideSeekPlayerState,
  HideSeekProp,
  HideSeekRole,
  HideSeekTeam,
} from './protocol.ts';
import type { GameAvatarAppearance } from './cosmetics.ts';
import { HIDE_SEEK_RULES } from './config.ts';
import { getHideSeekMap, HIDE_SEEK_DEFAULT_MAP_ID, type HideSeekMapDefinition } from './maps.ts';
import { HIDE_SEEK_WORLD, type WorldCollider } from './world.ts';

export interface MotionBody {
  x: number;
  y: number;
  z: number;
  yaw: number;
  velocityX: number;
  velocityY: number;
  velocityZ: number;
  grounded: boolean;
  jumpWasDown: boolean;
}

export interface MotionInput {
  forward: number;
  strafe: number;
  yaw: number;
  jump: boolean;
  sprint: boolean;
}

export function moveCharacter(
  body: MotionBody,
  input: MotionInput,
  deltaSeconds: number,
  options: { role: HideSeekRole; propType: HideSeekProp | null; sprintActive: boolean; canMove: boolean },
  colliders: readonly WorldCollider[] = HIDE_SEEK_WORLD.colliders,
  walkableLimit: number = HIDE_SEEK_WORLD.walkableLimit
): MotionBody {
  const dt = Math.max(0, Math.min(deltaSeconds, 0.1));
  if (dt === 0) return { ...body };
  const yaw = Number.isFinite(input.yaw) ? input.yaw : body.yaw;
  const forward = Math.max(-1, Math.min(1, input.forward));
  const strafe = Math.max(-1, Math.min(1, input.strafe));
  const magnitude = Math.hypot(forward, strafe);
  const scale = magnitude > 1 ? 1 / magnitude : 1;
  const f = forward * scale;
  const s = strafe * scale;
  const desiredX = (-Math.sin(yaw) * f + Math.cos(yaw) * s) * (options.canMove ? 1 : 0);
  const desiredZ = (-Math.cos(yaw) * f - Math.sin(yaw) * s) * (options.canMove ? 1 : 0);
  const speed = options.sprintActive && input.sprint && options.propType === null
    ? HIDE_SEEK_RULES.sprintSpeed
    : options.propType
      ? HIDE_SEEK_RULES.propSpeed
      : options.role === 'SEEKER'
        ? HIDE_SEEK_RULES.seekerSpeed
        : HIDE_SEEK_RULES.walkSpeed;
  const dx = desiredX * speed * dt;
  const dz = desiredZ * speed * dt;
  const radius = options.propType ? HIDE_SEEK_RULES.playerRadius * 0.9 : HIDE_SEEK_RULES.playerRadius;
  const limit = walkableLimit - radius;
  let x = Math.max(-limit, Math.min(limit, body.x + dx));
  let z = body.z;
  if (collides(x, z, radius, colliders)) x = body.x;
  const proposedZ = Math.max(-limit, Math.min(limit, body.z + dz));
  if (!collides(x, proposedZ, radius, colliders)) z = proposedZ;

  const jumpPressed = input.jump && !body.jumpWasDown;
  let velocityY = body.velocityY;
  if (jumpPressed && body.grounded && options.canMove) velocityY = HIDE_SEEK_RULES.jumpVelocity;
  velocityY -= HIDE_SEEK_RULES.gravity * dt;
  let y = body.y + velocityY * dt;
  let grounded = false;
  if (y <= 0) {
    y = 0;
    velocityY = 0;
    grounded = true;
  }
  return {
    x,
    y,
    z,
    yaw: normalizeAngle(yaw),
    velocityX: (x - body.x) / dt,
    velocityY,
    velocityZ: (z - body.z) / dt,
    grounded,
    jumpWasDown: input.jump,
  };
}

export function collides(x: number, z: number, radius: number, colliders: readonly WorldCollider[]): boolean {
  return colliders.some((box) =>
    x + radius > box.minX && x - radius < box.maxX && z + radius > box.minZ && z - radius < box.maxZ
  );
}

function hasLineOfSight(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  colliders: readonly WorldCollider[] = HIDE_SEEK_WORLD.colliders
): boolean {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const distance = Math.hypot(dx, dz);
  const steps = Math.ceil(distance / 0.35);
  for (let step = 1; step < steps; step += 1) {
    const t = step / steps;
    if (collides(fromX + dx * t, fromZ + dz * t, 0, colliders)) return false;
  }
  return true;
}

function normalizeAngle(value: number): number {
  let angle = value;
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

export function isHiderVisibleInSeekerView(
  seeker: Pick<MotionBody, 'x' | 'z' | 'yaw'>,
  hider: Pick<MotionBody, 'x' | 'z'>,
  camouflaged = false,
  colliders: readonly WorldCollider[] = HIDE_SEEK_WORLD.colliders
): boolean {
  const dx = hider.x - seeker.x;
  const dz = hider.z - seeker.z;
  const distance = Math.hypot(dx, dz);
  const viewDistance = camouflaged ? HIDE_SEEK_RULES.camouflageViewDistance : HIDE_SEEK_RULES.seekerViewDistance;
  if (distance > viewDistance) return false;
  const bearing = Math.atan2(dx, dz);
  // yaw 0 mueve al personaje hacia -Z; la dirección frontal del avatar/cámara es yaw + π.
  const viewYaw = normalizeAngle(seeker.yaw + Math.PI);
  if (Math.abs(normalizeAngle(bearing - viewYaw)) > HIDE_SEEK_RULES.seekerViewHalfAngle) return false;
  return hasLineOfSight(seeker.x, seeker.z, hider.x, hider.z, colliders);
}

export class HideSeekGameError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'HideSeekGameError';
    this.code = code;
  }
}

interface PlayerInputState extends MotionBody {
  profileId: string;
  displayName: string;
  entityId: string;
  role: HideSeekRole;
  initialRole: HideSeekRole;
  propType: HideSeekProp | null;
  appearance?: GameAvatarAppearance;
  connected: boolean;
  score: number;
  capturesCount: number;
  moving: boolean;
  sprintUntil: number;
  camouflageUntil: number;
  transformReadyAt: number;
  abilityReadyAt: Record<HideSeekAbility, number>;
  lastInputSequence: number;
  lastInputAt: number;
  lastTagAt: number;
  input: HideSeekInput;
}

export interface HideSeekSimulationOptions {
  now?: () => number;
  random?: () => number;
  makeEntityId?: () => string;
  mapId?: HideSeekMapId;
}

export interface HideSeekMatchSummary {
  matchKey: string;
  roomId: string;
  mode: HideSeekMode;
  mapId: HideSeekMapId;
  winner: HideSeekTeam;
  durationSeconds: number;
  players: Array<{
    profileId: string;
    displayName: string;
    role: HideSeekRole;
    initialRole: HideSeekRole;
    score: number;
    capturesCount: number;
    won: boolean;
    xpGained: number;
    coinsGained: number;
  }>;
}

export class HideSeekSimulation {
  readonly roomId: string;
  readonly mode: HideSeekMode;
  readonly mapId: HideSeekMapId;
  readonly map: HideSeekMapDefinition;
  readonly matchKey: string;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly makeEntityId: () => string;
  private readonly players = new Map<string, PlayerInputState>();
  private readonly effects: HideSeekGameEffect[] = [];
  private readonly trackerHints = new Map<string, { bearing: number; distanceBand: 'NEAR' | 'MID' | 'FAR'; expiresAt: number }>();
  private readonly startedAt: number;
  private lastTickAt: number;
  private phaseValue: Exclude<HideSeekPhase, 'LOBBY'> = 'HIDING';
  private phaseEndsAtValue: number;
  private winnerValue: HideSeekTeam | null = null;
  private lastTagAt = 0;
  private rewardsMap = new Map<string, { xpGained: number; coinsGained: number }>();
  private summaryConsumed = false;

  constructor(
    roomId: string,
    mode: HideSeekMode,
    roomPlayers: readonly HideSeekPlayerState[],
    options: HideSeekSimulationOptions = {}
  ) {
    if (roomPlayers.length < HIDE_SEEK_RULES.minPlayers) {
      throw new HideSeekGameError('not_enough_players', 'Se necesitan al menos dos jugadores para iniciar.');
    }
    if (roomPlayers.some((player) => !player.connected || !player.ready)) {
      throw new HideSeekGameError('players_not_ready', 'Todos los jugadores conectados deben estar listos.');
    }
    this.roomId = roomId;
    this.mode = mode;
    this.mapId = options.mapId ?? HIDE_SEEK_DEFAULT_MAP_ID;
    this.map = getHideSeekMap(this.mapId);
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.makeEntityId = options.makeEntityId ?? (() => globalThis.crypto?.randomUUID?.() ?? `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`);
    this.startedAt = this.now();
    this.matchKey = `${roomId}:${this.startedAt}:${this.makeEntityId().slice(0, 8)}`;
    this.lastTickAt = this.startedAt;
    this.phaseEndsAtValue = this.startedAt + HIDE_SEEK_RULES.hideDurationMs;

    const seekerIndex = Math.min(roomPlayers.length - 1, Math.floor(this.random() * roomPlayers.length));
    const spawnOrder = [...this.map.hiderSpawns];
    for (let i = spawnOrder.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.random() * (i + 1));
      [spawnOrder[i], spawnOrder[j]] = [spawnOrder[j], spawnOrder[i]];
    }
    const propCatalog = this.map.propsCatalog;
    let hiderIndex = 0;
    for (let i = 0; i < roomPlayers.length; i += 1) {
      const member = roomPlayers[i];
      const role: HideSeekRole = i === seekerIndex ? 'SEEKER' : 'HIDER';
      const point = role === 'SEEKER' ? this.map.seekerSpawn : spawnOrder[hiderIndex++ % spawnOrder.length];
      const propType = role === 'HIDER' && mode === 'PROP_HUNT'
        ? propCatalog[Math.floor(this.random() * propCatalog.length)]
        : null;
      this.players.set(member.profileId, {
        profileId: member.profileId,
        displayName: member.displayName,
        entityId: this.makeEntityId(),
        role,
        initialRole: role,
        propType,
        ...(member.appearance ? { appearance: member.appearance } : {}),
        x: point.x,
        y: 0,
        z: point.z,
        yaw: role === 'SEEKER' ? Math.PI : 0,
        velocityX: 0,
        velocityY: 0,
        velocityZ: 0,
        grounded: true,
        jumpWasDown: false,
        connected: true,
        score: 0,
        capturesCount: 0,
        moving: false,
        sprintUntil: 0,
        camouflageUntil: 0,
        transformReadyAt: 0,
        abilityReadyAt: { SPRINT: 0, DECOY: 0, CAMOUFLAGE: 0, TRACKER: 0 },
        lastInputSequence: 0,
        lastInputAt: this.startedAt,
        lastTagAt: 0,
        input: { sequence: 0, forward: 0, strafe: 0, yaw: role === 'SEEKER' ? Math.PI : 0, jump: false, sprint: false },
      });
    }
  }

  get phase(): Exclude<HideSeekPhase, 'LOBBY'> {
    return this.phaseValue;
  }

  get winner(): HideSeekTeam | null {
    return this.winnerValue;
  }

  get phaseEndsAt(): number {
    return this.phaseEndsAtValue;
  }

  step(): boolean {
    const now = this.now();
    const delta = Math.max(0, Math.min((now - this.lastTickAt) / 1_000, 0.1));
    this.lastTickAt = now;
    const before = this.phaseValue;
    if (this.phaseValue === 'HIDING' && now >= this.phaseEndsAtValue) {
      this.phaseValue = 'SEEKING';
      this.phaseEndsAtValue = now + HIDE_SEEK_RULES.searchDurationMs;
    }
    if (this.phaseValue !== 'RESULTS') {
      for (const player of this.players.values()) {
        const canMove = player.connected && (this.phaseValue === 'SEEKING' || player.role === 'HIDER');
        const sprintActive = now < player.sprintUntil;
        const previous = { x: player.x, z: player.z };
        const activeInput = now - player.lastInputAt <= HIDE_SEEK_RULES.inputStaleAfterMs
          ? player.input
          : { ...player.input, forward: 0, strafe: 0, jump: false, sprint: false };
        const next = moveCharacter(
          player,
          activeInput,
          delta,
          {
            role: player.role,
            propType: player.propType,
            sprintActive,
            canMove,
          },
          this.map.colliders,
          this.map.walkableLimit
        );
        Object.assign(player, next);
        player.moving = Math.hypot(player.x - previous.x, player.z - previous.z) > 0.005;
      }
      for (let i = this.effects.length - 1; i >= 0; i -= 1) {
        if (this.effects[i].expiresAt <= now) this.effects.splice(i, 1);
      }
      for (const [profileId, hint] of this.trackerHints) {
        if (hint.expiresAt <= now) this.trackerHints.delete(profileId);
      }
      const hiders = this.countRole('HIDER');
      const seekers = this.countRole('SEEKER');
      if (hiders === 0) this.finish('SEEKERS');
      else if (seekers === 0) this.finish('HIDERS');
      else if (this.phaseValue === 'SEEKING' && now >= this.phaseEndsAtValue) this.finish('HIDERS');
    }
    return before !== this.phaseValue;
  }

  setInput(profileId: string, input: HideSeekInput): void {
    const player = this.requirePlayer(profileId);
    if (this.phaseValue === 'RESULTS') return;
    if (!Number.isInteger(input.sequence) || input.sequence <= player.lastInputSequence) return;
    if (
      !Number.isFinite(input.forward) || !Number.isFinite(input.strafe) || !Number.isFinite(input.yaw) ||
      Math.abs(input.forward) > 1 || Math.abs(input.strafe) > 1 || Math.abs(input.yaw) > Math.PI * 4 ||
      typeof input.jump !== 'boolean' || typeof input.sprint !== 'boolean'
    ) {
      throw new HideSeekGameError('invalid_input', 'El movimiento enviado no es válido.');
    }
    player.lastInputSequence = input.sequence;
    player.lastInputAt = this.now();
    player.input = { ...input, yaw: normalizeAngle(input.yaw) };
  }

  tag(profileId: string, targetEntityId: string): void {
    const now = this.now();
    if (this.phaseValue !== 'SEEKING') throw new HideSeekGameError('not_seeking', 'La búsqueda todavía no ha comenzado.');
    const seeker = this.requirePlayer(profileId);
    if (seeker.role !== 'SEEKER') throw new HideSeekGameError('role_forbidden', 'Solo el buscador puede capturar.');
    if (now - this.lastTagAt < HIDE_SEEK_RULES.tagCooldownMs) throw new HideSeekGameError('tag_cooldown', 'Espera un momento antes de volver a capturar.');
    const target = [...this.players.values()].find((candidate) => candidate.entityId === targetEntityId);
    if (!target || target.role !== 'HIDER' || !target.connected) throw new HideSeekGameError('target_unavailable', 'Ese jugador ya no puede ser capturado.');
    const distance = Math.hypot(seeker.x - target.x, seeker.z - target.z);
    if (distance > HIDE_SEEK_RULES.tagRadius) throw new HideSeekGameError('target_too_far', 'Acércate más para capturar.');
    if (!this.isHiderVisibleToSeeker(seeker, target)) throw new HideSeekGameError('target_hidden', 'No puedes capturar a un jugador que no ves.');
    this.lastTagAt = now;
    seeker.score += 2;
    seeker.capturesCount += 1;
    target.role = 'SEEKER';
    target.propType = null;
    target.camouflageUntil = 0;
    target.sprintUntil = 0;
    if (this.countRole('HIDER') === 0) this.finish('SEEKERS');
  }

  transform(profileId: string, propType: HideSeekProp | null): void {
    const player = this.requirePlayer(profileId);
    if (this.phaseValue === 'RESULTS' || player.role !== 'HIDER') {
      throw new HideSeekGameError('transform_forbidden', 'Solo los escondidos pueden transformarse.');
    }
    const now = this.now();
    if (now < player.transformReadyAt) throw new HideSeekGameError('transform_cooldown', 'La transformación todavía se está recargando.');
    if (propType !== null && !this.map.propsCatalog.includes(propType)) {
      throw new HideSeekGameError('invalid_prop', 'Ese objeto no está disponible en este mapa.');
    }
    player.propType = propType;
    player.transformReadyAt = now + HIDE_SEEK_RULES.transformCooldownMs;
  }

  ability(profileId: string, ability: HideSeekAbility): void {
    const player = this.requirePlayer(profileId);
    if (this.phaseValue === 'RESULTS') throw new HideSeekGameError('game_finished', 'La partida ya terminó.');
    const now = this.now();
    if (now < player.abilityReadyAt[ability]) throw new HideSeekGameError('ability_cooldown', 'Esa habilidad todavía se está recargando.');
    const hiderAbility = ability !== 'TRACKER';
    if ((hiderAbility && player.role !== 'HIDER') || (!hiderAbility && player.role !== 'SEEKER')) {
      throw new HideSeekGameError('ability_forbidden', 'Tu rol no puede usar esa habilidad.');
    }
    if (ability === 'TRACKER' && this.phaseValue !== 'SEEKING') {
      throw new HideSeekGameError('ability_too_early', 'El rastreador solo se puede usar durante la búsqueda.');
    }
    const spec = HIDE_SEEK_RULES.abilities[ability];
    const nearestHider = ability === 'TRACKER'
      ? [...this.players.values()]
          .filter((candidate) => candidate.role === 'HIDER' && candidate.connected)
          .map((candidate) => ({ candidate, distance: Math.hypot(candidate.x - player.x, candidate.z - player.z) }))
          .sort((a, b) => a.distance - b.distance)[0]
      : undefined;
    if (ability === 'TRACKER' && !nearestHider) throw new HideSeekGameError('no_targets', 'No quedan jugadores escondidos que rastrear.');
    player.abilityReadyAt[ability] = now + spec.cooldownMs;
    if (ability === 'SPRINT') player.sprintUntil = now + spec.durationMs;
    if (ability === 'CAMOUFLAGE') player.camouflageUntil = now + spec.durationMs;
    if (ability === 'DECOY') {
      const distance = 2.2;
      this.effects.push({
        id: this.makeEntityId(),
        kind: 'DECOY',
        x: player.x - Math.sin(player.yaw) * distance,
        y: 0.05,
        z: player.z - Math.cos(player.yaw) * distance,
        expiresAt: now + spec.durationMs,
      });
    }
    if (ability === 'TRACKER') {
      const dx = nearestHider!.candidate.x - player.x;
      const dz = nearestHider!.candidate.z - player.z;
      this.trackerHints.set(profileId, {
        bearing: Math.atan2(dx, dz),
        distanceBand: nearestHider!.distance < 10 ? 'NEAR' : nearestHider!.distance < 22 ? 'MID' : 'FAR',
        expiresAt: now + spec.durationMs,
      });
    }
  }

  setConnected(profileId: string, connected: boolean): void {
    const player = this.players.get(profileId);
    if (player) player.connected = connected;
  }

  removePlayer(profileId: string): void {
    this.players.delete(profileId);
    if (this.phaseValue === 'RESULTS') return;
    const hiders = this.countRole('HIDER');
    const seekers = this.countRole('SEEKER');
    if (hiders === 0) this.finish('SEEKERS');
    else if (seekers === 0) this.finish('HIDERS');
  }

  consumeMatchSummary(): HideSeekMatchSummary | null {
    if (this.phaseValue !== 'RESULTS' || !this.winnerValue || this.summaryConsumed) return null;
    this.summaryConsumed = true;
    const winner = this.winnerValue;
    const durationSeconds = Math.max(1, Math.round((this.phaseEndsAtValue - this.startedAt) / 1_000));
    const players = [...this.players.values()].map((p) => {
      const won =
        (winner === 'SEEKERS' && p.initialRole === 'SEEKER') ||
        (winner === 'HIDERS' && p.role === 'HIDER');
      const xpGained = won ? 35 + p.score * 4 : 15 + p.score * 3;
      const coinsGained = Math.max(4, Math.min(35, Math.round(xpGained / 3)));
      this.rewardsMap.set(p.profileId, { xpGained, coinsGained });
      return {
        profileId: p.profileId,
        displayName: p.displayName,
        role: p.role,
        initialRole: p.initialRole,
        score: p.score,
        capturesCount: p.capturesCount,
        won,
        xpGained,
        coinsGained,
      };
    });
    return {
      matchKey: this.matchKey,
      roomId: this.roomId,
      mode: this.mode,
      mapId: this.mapId,
      winner,
      durationSeconds,
      players,
    };
  }

  applyRewardResults(rewards: ReadonlyArray<{ profileId: string; xpGained: number; coinsGained: number }>): void {
    for (const r of rewards) {
      this.rewardsMap.set(r.profileId, { xpGained: r.xpGained, coinsGained: r.coinsGained });
    }
  }

  snapshotFor(profileId: string): HideSeekGameSnapshot | null {
    const self = this.players.get(profileId);
    if (!self) return null;
    const now = this.now();
    const players: HideSeekGameEntity[] = [];
    for (const player of this.players.values()) {
      if (this.phaseValue !== 'RESULTS' && self.role === 'SEEKER' && player.role === 'HIDER' && !this.isHiderVisibleToSeeker(self, player)) continue;
      const isSelf = player.profileId === profileId;
      const hideIdentity = this.phaseValue !== 'RESULTS' && self.role === 'SEEKER' && player.role === 'HIDER' && !isSelf;
      players.push({
        entityId: player.entityId,
        renderType: player.propType ?? 'AVATAR',
        x: round(player.x),
        y: round(player.y),
        z: round(player.z),
        yaw: round(player.yaw),
        velocityX: round(player.velocityX),
        velocityZ: round(player.velocityZ),
        moving: player.moving,
        sprinting: now < player.sprintUntil,
        camouflaged: now < player.camouflageUntil,
        connected: player.connected,
        ...(!hideIdentity ? { profileId: player.profileId, displayName: player.displayName } : {}),
        role: player.role,
        ...(player.appearance && !hideIdentity ? { appearance: player.appearance } : {}),
        ...(isSelf ? { isSelf: true } : {}),
      });
    }
    const scores: HideSeekGameSnapshot['scores'] = this.phaseValue === 'RESULTS'
      ? [...this.players.values()].map((player) => {
          const rw = this.rewardsMap.get(player.profileId);
          return {
            profileId: player.profileId,
            displayName: player.displayName,
            score: player.score,
            role: player.role,
            ...(rw ? { xpGained: rw.xpGained, coinsGained: rw.coinsGained } : {}),
          };
        }).sort((a, b) => b.score - a.score)
      : [];
    const hint = this.trackerHints.get(profileId);
    const nowRemaining = this.phaseValue === 'RESULTS' ? 0 : Math.max(0, this.phaseEndsAtValue - now);
    return {
      roomId: this.roomId,
      mode: this.mode,
      phase: this.phaseValue,
      mapId: this.mapId,
      serverTime: now,
      phaseEndsAt: this.phaseEndsAtValue,
      remainingMs: nowRemaining,
      remainingHiders: this.countRole('HIDER'),
      winner: this.winnerValue,
      players,
      effects: self.role === 'SEEKER' ? this.effects.map((effect) => ({ ...effect })) : [],
      self: {
        role: self.role,
        propType: self.propType,
        score: self.score,
        lastInputSequence: self.lastInputSequence,
        transformReadyAt: self.transformReadyAt,
        abilityReadyAt: { ...self.abilityReadyAt },
      },
      scores,
      ...(hint && hint.expiresAt > now ? { trackerHint: { ...hint } } : {}),
    };
  }

  playerProfileIds(): string[] {
    return [...this.players.keys()];
  }

  private isHiderVisibleToSeeker(seeker: PlayerInputState, hider: PlayerInputState): boolean {
    if (this.phaseValue !== 'SEEKING') return false;
    return isHiderVisibleInSeekerView(seeker, hider, this.now() < hider.camouflageUntil, this.map.colliders);
  }

  private requirePlayer(profileId: string): PlayerInputState {
    const player = this.players.get(profileId);
    if (!player) throw new HideSeekGameError('not_in_game', 'No perteneces a esta partida.');
    return player;
  }

  private countRole(role: HideSeekRole): number {
    let count = 0;
    for (const player of this.players.values()) if (player.role === role) count += 1;
    return count;
  }

  private finish(winner: HideSeekTeam): void {
    if (this.phaseValue === 'RESULTS') return;
    this.phaseValue = 'RESULTS';
    this.winnerValue = winner;
    this.phaseEndsAtValue = this.now();
    if (winner === 'HIDERS') {
      for (const player of this.players.values()) if (player.role === 'HIDER') player.score += 5;
    }
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
