import type { HideSeekAbility, HideSeekGameSnapshot, HideSeekInput, HideSeekPhase, HideSeekProp, HideSeekRoomState } from '../../../games/hideAndSeek/protocol.ts';
import { HideSeekGameError, HideSeekSimulation, type HideSeekMatchSummary, type HideSeekSimulationOptions } from '../../../games/hideAndSeek/simulation.ts';

export class GameSessionManager {
  private readonly sessions = new Map<string, HideSeekSimulation>();
  private readonly simulationOptions: HideSeekSimulationOptions;

  constructor(options: HideSeekSimulationOptions = {}) {
    this.simulationOptions = options;
  }

  start(room: HideSeekRoomState): HideSeekGameSnapshot {
    if (this.sessions.has(room.roomId)) throw new HideSeekGameError('game_already_started', 'La partida ya está en curso.');
    if (room.phase !== 'LOBBY') throw new HideSeekGameError('game_in_progress', 'La sala ya no está en el lobby.');
    const game = new HideSeekSimulation(room.roomId, room.mode, room.players, {
      ...this.simulationOptions,
      mapId: room.mapId,
    });
    this.sessions.set(room.roomId, game);
    const hostProfileId = room.hostProfileId;
    const snapshot = game.snapshotFor(hostProfileId);
    if (!snapshot) throw new HideSeekGameError('not_in_game', 'No se pudo crear la partida.');
    return snapshot;
  }

  consumeMatchSummary(roomId: string): HideSeekMatchSummary | null {
    return this.sessions.get(roomId)?.consumeMatchSummary() ?? null;
  }

  applyRewardResults(roomId: string, rewards: ReadonlyArray<{ profileId: string; xpGained: number; coinsGained: number }>): void {
    this.sessions.get(roomId)?.applyRewardResults(rewards);
  }

  getSnapshot(roomId: string, profileId: string): HideSeekGameSnapshot | null {
    return this.sessions.get(roomId)?.snapshotFor(profileId) ?? null;
  }

  getPhase(roomId: string): Exclude<HideSeekPhase, 'LOBBY'> | null {
    return this.sessions.get(roomId)?.phase ?? null;
  }

  setInput(roomId: string, profileId: string, input: HideSeekInput): void {
    this.requireGame(roomId).setInput(profileId, input);
  }

  tag(roomId: string, profileId: string, targetEntityId: string): void {
    this.requireGame(roomId).tag(profileId, targetEntityId);
  }

  transform(roomId: string, profileId: string, propType: HideSeekProp | null): void {
    this.requireGame(roomId).transform(profileId, propType);
  }

  ability(roomId: string, profileId: string, ability: HideSeekAbility): void {
    this.requireGame(roomId).ability(profileId, ability);
  }

  setConnected(roomId: string, profileId: string, connected: boolean): void {
    this.sessions.get(roomId)?.setConnected(profileId, connected);
  }

  reconcileMembers(roomId: string, activeProfileIds: readonly string[]): void {
    const game = this.sessions.get(roomId);
    if (!game) return;
    const active = new Set(activeProfileIds);
    for (const profileId of game.playerProfileIds()) {
      if (!active.has(profileId)) game.removePlayer(profileId);
    }
  }

  removePlayer(roomId: string, profileId: string): void {
    this.sessions.get(roomId)?.removePlayer(profileId);
  }

  tick(): Array<{ roomId: string; phase: Exclude<HideSeekPhase, 'LOBBY'> }> {
    const transitions: Array<{ roomId: string; phase: Exclude<HideSeekPhase, 'LOBBY'> }> = [];
    for (const [roomId, game] of this.sessions) {
      if (game.step()) transitions.push({ roomId, phase: game.phase });
    }
    return transitions;
  }

  roomIds(): string[] {
    return [...this.sessions.keys()];
  }

  delete(roomId: string): void {
    this.sessions.delete(roomId);
  }

  private requireGame(roomId: string): HideSeekSimulation {
    const game = this.sessions.get(roomId);
    if (!game) throw new HideSeekGameError('game_not_started', 'La partida todavía no ha comenzado.');
    return game;
  }
}
