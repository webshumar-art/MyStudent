import assert from 'node:assert/strict';
import test from 'node:test';
import type { HideSeekPlayerState } from '../../../src/games/hideAndSeek/protocol.ts';
import { HIDE_SEEK_RULES } from '../../../src/games/hideAndSeek/config.ts';
import { HIDE_SEEK_MAP_LIST } from '../../../src/games/hideAndSeek/maps.ts';
import { collides, HideSeekGameError, HideSeekSimulation, isHiderVisibleInSeekerView, moveCharacter } from '../../../src/games/hideAndSeek/simulation.ts';

const roomPlayers: HideSeekPlayerState[] = [
  { profileId: 'p1', displayName: 'Ana', ready: true, isHost: true, connected: true, seatNumber: 1 },
  { profileId: 'p2', displayName: 'Leo', ready: true, isHost: false, connected: true, seatNumber: 2 },
  { profileId: 'p3', displayName: 'Sol', ready: true, isHost: false, connected: true, seatNumber: 3 },
];

function makeSimulation(mode: 'HIDE_AND_SEEK' | 'PROP_HUNT' = 'HIDE_AND_SEEK') {
  let now = 100_000;
  let id = 0;
  const game = new HideSeekSimulation('room-1', mode, roomPlayers, {
    now: () => now,
    random: () => 0.01,
    makeEntityId: () => `entity-${++id}`,
  });
  return { game, advance: (ms: number) => { now += ms; } };
}

test('asigna un solo buscador, prop hunt transforma a los escondidos y bloquea posiciones durante la preparación', () => {
  const { game } = makeSimulation('PROP_HUNT');
  const seekerState = game.snapshotFor('p1');
  const hiderState = game.snapshotFor('p2');
  assert.ok(seekerState);
  assert.ok(hiderState);
  assert.equal(seekerState.self.role, 'SEEKER');
  assert.equal(seekerState.phase, 'HIDING');
  assert.equal(seekerState.players.some((player) => player.profileId === 'p2'), false);
  assert.equal(hiderState.self.role, 'HIDER');
  assert.ok(['CRATE', 'BARREL', 'TOPIARY', 'STATUE'].includes(hiderState.self.propType ?? ''));
  assert.ok(hiderState.players.some((player) => player.profileId === 'p1' && player.role === 'SEEKER'));
});

test('rechaza comenzar sin el mínimo de jugadores o con alguien no listo', () => {
  assert.throws(
    () => new HideSeekSimulation('small', 'HIDE_AND_SEEK', roomPlayers.slice(0, 1)),
    (error: unknown) => error instanceof HideSeekGameError && error.code === 'not_enough_players'
  );
  const notReady = roomPlayers.map((player, index) => index === 2 ? { ...player, ready: false } : player);
  assert.throws(
    () => new HideSeekSimulation('not-ready', 'HIDE_AND_SEEK', notReady),
    (error: unknown) => error instanceof HideSeekGameError && error.code === 'players_not_ready'
  );
});

test('cliente y servidor pueden compartir movimiento; respeta límites y colisiones del mapa', () => {
  const base = { x: -7.5, y: 0, z: -14, yaw: 0, velocityX: 0, velocityY: 0, velocityZ: 0, grounded: true, jumpWasDown: false };
  const wall = moveCharacter(base, { forward: 0, strafe: -1, yaw: 0, jump: false, sprint: false }, 0.05, {
    role: 'HIDER', propType: null, sprintActive: false, canMove: true,
  });
  assert.equal(wall.x, base.x, 'no debe atravesar la pared del pabellón');
  const forward = moveCharacter({ ...base, x: 0, z: 0 }, { forward: 1, strafe: 0, yaw: 0, jump: false, sprint: false }, 0.05, {
    role: 'HIDER', propType: null, sprintActive: false, canMove: true,
  });
  assert.ok(forward.z < 0);
  const edge = moveCharacter({ ...base, x: 34.7, z: 0 }, { forward: 0, strafe: 1, yaw: 0, jump: false, sprint: false }, 0.05, {
    role: 'HIDER', propType: null, sprintActive: false, canMove: true,
  });
  assert.ok(edge.x <= 34.8 - HIDE_SEEK_RULES.playerRadius);
});

test('el cono de visión coincide con el frente del avatar y respeta camuflaje y línea de visión', () => {
  const seeker = { x: 0, z: 0, yaw: 0 };
  assert.equal(isHiderVisibleInSeekerView(seeker, { x: 0, z: -5 }), true, 'yaw 0 mira hacia -Z');
  assert.equal(isHiderVisibleInSeekerView(seeker, { x: 0, z: 5 }), false, 'no debe revelar a quien está detrás');
  assert.equal(isHiderVisibleInSeekerView(seeker, { x: 0, z: -16 }), true);
  assert.equal(isHiderVisibleInSeekerView(seeker, { x: 0, z: -16 }, true), false, 'el camuflaje reduce el alcance de detección');
  assert.equal(isHiderVisibleInSeekerView({ x: 4, z: -9, yaw: 0 }, { x: 4, z: -14 }), false, 'una caja del mapa bloquea la visión');
});

test('el servidor limita los inputs a secuencias crecientes y rechaza ejes imposibles', () => {
  const { game } = makeSimulation();
  assert.throws(
    () => game.setInput('p2', { sequence: 1, forward: 2, strafe: 0, yaw: 0, jump: false, sprint: false }),
    (error: unknown) => error instanceof HideSeekGameError && error.code === 'invalid_input'
  );
  game.setInput('p2', { sequence: 1, forward: 1, strafe: 0, yaw: 0, jump: false, sprint: false });
  game.setInput('p2', { sequence: 1, forward: 0, strafe: 0, yaw: 0, jump: false, sprint: false });
  assert.equal(game.snapshotFor('p2')?.self.lastInputSequence, 1);
});

test('el servidor detiene el movimiento cuando deja de recibir inputs recientes', () => {
  const { game, advance } = makeSimulation();
  game.setInput('p2', { sequence: 1, forward: 1, strafe: 0, yaw: 0, jump: false, sprint: false });
  advance(50);
  game.step();
  const moving = game.snapshotFor('p2')?.players.find((player) => player.isSelf);
  assert.ok(moving);
  advance(HIDE_SEEK_RULES.inputStaleAfterMs + 100);
  game.step();
  const stopped = game.snapshotFor('p2')?.players.find((player) => player.isSelf);
  assert.ok(stopped);
  assert.equal(stopped.x, moving.x);
  assert.equal(stopped.z, moving.z);
  assert.equal(stopped.moving, false);
});

test('solo el escondido puede transformarse y existe cooldown de transformación', () => {
  const { game, advance } = makeSimulation();
  assert.throws(
    () => game.transform('p1', 'CRATE'),
    (error: unknown) => error instanceof HideSeekGameError && error.code === 'transform_forbidden'
  );
  game.transform('p2', 'CRATE');
  assert.equal(game.snapshotFor('p2')?.self.propType, 'CRATE');
  assert.throws(
    () => game.transform('p2', 'BARREL'),
    (error: unknown) => error instanceof HideSeekGameError && error.code === 'transform_cooldown'
  );
  advance(HIDE_SEEK_RULES.transformCooldownMs);
  game.transform('p2', 'BARREL');
  assert.equal(game.snapshotFor('p2')?.self.propType, 'BARREL');
});

test('habilidades limitadas por rol, duración y cooldown; el rastreador revela solo una pista aproximada', () => {
  const { game, advance } = makeSimulation();
  assert.throws(
    () => game.ability('p1', 'CAMOUFLAGE'),
    (error: unknown) => error instanceof HideSeekGameError && error.code === 'ability_forbidden'
  );
  game.ability('p2', 'SPRINT');
  assert.throws(
    () => game.ability('p2', 'SPRINT'),
    (error: unknown) => error instanceof HideSeekGameError && error.code === 'ability_cooldown'
  );
  assert.throws(
    () => game.ability('p1', 'TRACKER'),
    (error: unknown) => error instanceof HideSeekGameError && error.code === 'ability_too_early'
  );
  assert.equal(game.snapshotFor('p1')?.trackerHint, undefined);
  advance(HIDE_SEEK_RULES.hideDurationMs);
  game.step();
  assert.equal(game.phase, 'SEEKING');
  game.ability('p1', 'TRACKER');
  const hint = game.snapshotFor('p1')?.trackerHint;
  assert.ok(hint);
  assert.ok(['NEAR', 'MID', 'FAR'].includes(hint.distanceBand));
  assert.equal('x' in hint, false);
  const snapshot = game.snapshotFor('p1');
  assert.deepEqual(snapshot?.players.map((player) => player.profileId), ['p1'], 'los escondidos fuera del cono visual no deben enviar coordenadas al buscador');
  assert.ok(snapshot?.trackerHint, 'el rastreador sólo comunica una pista aproximada');
});

test('el tiempo de preparación y búsqueda termina con victoria del equipo que corresponde', () => {
  const { game, advance } = makeSimulation();
  advance(HIDE_SEEK_RULES.hideDurationMs);
  assert.equal(game.step(), true);
  assert.equal(game.phase, 'SEEKING');
  advance(HIDE_SEEK_RULES.searchDurationMs);
  assert.equal(game.step(), true);
  assert.equal(game.phase, 'RESULTS');
  assert.equal(game.winner, 'HIDERS');
  assert.equal(game.snapshotFor('p2')?.remainingMs, 0);
  assert.equal(game.snapshotFor('p2')?.scores.length, 3);
});

test('los 7 mapas tienen spawns válidos fuera de colisiones y dentro del límite caminable', () => {
  assert.equal(HIDE_SEEK_MAP_LIST.length, 7);
  for (const map of HIDE_SEEK_MAP_LIST) {
    const limit = map.walkableLimit - HIDE_SEEK_RULES.playerRadius;
    assert.ok(Math.abs(map.seekerSpawn.x) <= limit && Math.abs(map.seekerSpawn.z) <= limit, `seekerSpawn fuera de límite en ${map.id}`);
    assert.equal(collides(map.seekerSpawn.x, map.seekerSpawn.z, HIDE_SEEK_RULES.playerRadius, map.colliders), false, `seekerSpawn colisiona en ${map.id}`);
    for (const spawn of map.hiderSpawns) {
      assert.ok(Math.abs(spawn.x) <= limit && Math.abs(spawn.z) <= limit, `hiderSpawn fuera de límite en ${map.id}`);
      assert.equal(collides(spawn.x, spawn.z, HIDE_SEEK_RULES.playerRadius, map.colliders), false, `hiderSpawn (${spawn.x},${spawn.z}) colisiona en ${map.id}`);
    }
    assert.ok(map.propsCatalog.length >= 4, `propsCatalog insuficiente en ${map.id}`);
  }
});

test('cada mapa valida su catálogo de props y genera resumen de partida idempotente con recompensas', () => {
  let now = 50_000;
  let id = 0;
  const game = new HideSeekSimulation('room-mkt', 'PROP_HUNT', roomPlayers, {
    now: () => now,
    random: () => 0.01,
    makeEntityId: () => `ent-${++id}`,
    mapId: 'supermercado',
  });
  assert.equal(game.snapshotFor('p2')?.mapId, 'supermercado');
  assert.equal(game.snapshotFor('p2')?.self.propType, 'SHOPPING_CART');

  assert.throws(
    () => game.transform('p2', 'LOCKER'),
    (error: unknown) => error instanceof HideSeekGameError && error.code === 'invalid_prop'
  );
  game.transform('p2', 'SHELF');
  assert.equal(game.snapshotFor('p2')?.self.propType, 'SHELF');

  assert.equal(game.consumeMatchSummary(), null);
  now += HIDE_SEEK_RULES.hideDurationMs;
  game.step();
  now += HIDE_SEEK_RULES.searchDurationMs;
  game.step();

  const summary = game.consumeMatchSummary();
  assert.ok(summary);
  assert.equal(summary.mapId, 'supermercado');
  assert.equal(summary.winner, 'HIDERS');
  assert.equal(summary.players.length, 3);
  assert.equal(game.consumeMatchSummary(), null, 'consumeMatchSummary debe ser idempotente');

  game.applyRewardResults([{ profileId: 'p2', xpGained: 42, coinsGained: 14 }]);
  const scoreP2 = game.snapshotFor('p2')?.scores.find((s) => s.profileId === 'p2');
  assert.equal(scoreP2?.xpGained, 42);
  assert.equal(scoreP2?.coinsGained, 14);
});

