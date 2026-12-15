import assert from 'node:assert/strict';
import test from 'node:test';
import { HIDE_SEEK_MAX_PLAYERS } from '../../../src/games/hideAndSeek/protocol.ts';
import { RoomManager, RoomManagerError, HIDE_SEEK_RESERVATION_MS } from '../../../src/services/games/hideAndSeek/RoomManager.ts';

function managerWithClock() {
  let now = 1_000;
  let serial = 0;
  const manager = new RoomManager({
    now: () => now,
    makeId: () => `room-${++serial}`,
    makeResumeToken: () => `resume-token-${++serial}`,
    makeInviteCode: () => `invite-code-${++serial}`,
  });
  return { manager, advance: (milliseconds: number) => { now += milliseconds; } };
}

function publicRoom(manager: RoomManager, host = 'host') {
  return manager.createRoom(host, host, 'HIDE_AND_SEEK', 'PUBLIC');
}

test('limita cada sala a ocho plazas y rechaza el noveno participante', () => {
  const { manager } = managerWithClock();
  const room = publicRoom(manager);
  for (let index = 2; index <= HIDE_SEEK_MAX_PLAYERS; index += 1) {
    manager.joinRoom(`p${index}`, `Jugador ${index}`, { roomId: room.room.roomId });
  }
  assert.equal(manager.getRoomState(room.room.roomId)?.players.length, HIDE_SEEK_MAX_PLAYERS);
  assert.throws(
    () => manager.joinRoom('p9', 'Jugador 9', { roomId: room.room.roomId }),
    (error: unknown) => error instanceof RoomManagerError && error.code === 'room_full'
  );
});

test('código privado aleatorio no se publica y la lista pública omite códigos e identidades', () => {
  const { manager } = managerWithClock();
  const privateRoom = manager.createRoom('host-private', 'Anfitrión', 'PROP_HUNT', 'PRIVATE');
  const publicRoomResult = manager.createRoom('host-public', 'Otra persona', 'HIDE_AND_SEEK', 'PUBLIC');
  const inviteCode = privateRoom.room.inviteCode;

  assert.ok(inviteCode);
  assert.notEqual(inviteCode, privateRoom.room.roomId);
  assert.equal(manager.getRoomState(privateRoom.room.roomId)?.inviteCode, undefined);
  assert.throws(
    () => manager.joinRoom('guest-wrong', 'Invitado', { roomId: privateRoom.room.roomId }),
    (error: unknown) => error instanceof RoomManagerError && error.code === 'room_not_found'
  );
  const joined = manager.joinRoom('guest-private', 'Invitado', { inviteCode });
  assert.equal(joined.room.roomId, privateRoom.room.roomId);

  const listed = manager.listPublicRooms();
  assert.equal(listed.length, 1);
  assert.equal(listed[0]?.roomId, publicRoomResult.room.roomId);
  assert.deepEqual(Object.keys(listed[0] ?? {}).sort(), ['mapId', 'maxPlayers', 'mode', 'players', 'roomId']);
  assert.equal(JSON.stringify(listed).includes('host-public'), false);
  assert.equal(JSON.stringify(listed).includes(inviteCode), false);
});

test('ready actualiza el estado, sólo el anfitrión puede expulsar y el anfitrión cambia al salir', () => {
  const { manager } = managerWithClock();
  const created = publicRoom(manager, 'host');
  manager.joinRoom('guest-a', 'Invitado A', { roomId: created.room.roomId });
  manager.joinRoom('guest-b', 'Invitado B', { roomId: created.room.roomId });

  const ready = manager.setReady('guest-a', true);
  assert.equal(ready.players.find((player) => player.profileId === 'guest-a')?.ready, true);
  assert.equal(ready.players.find((player) => player.profileId === 'guest-a')?.isHost, false);
  assert.throws(
    () => manager.kick('guest-a', 'guest-b'),
    (error: unknown) => error instanceof RoomManagerError && error.code === 'host_only'
  );
  const afterKick = manager.kick('host', 'guest-a');
  assert.equal(afterKick.players.some((player) => player.profileId === 'guest-a'), false);
  const afterHostLeaves = manager.leaveRoom('host');
  assert.equal(afterHostLeaves?.hostProfileId, 'guest-b');
  assert.equal(afterHostLeaves?.players.find((player) => player.profileId === 'guest-b')?.isHost, true);
});

test('un perfil sólo puede pertenecer a una sala a la vez, incluida una plaza reservada', () => {
  const { manager } = managerWithClock();
  const first = publicRoom(manager, 'host-1');
  const second = publicRoom(manager, 'host-2');
  manager.joinRoom('guest', 'Invitado', { roomId: first.room.roomId });
  assert.throws(
    () => manager.joinRoom('guest', 'Invitado', { roomId: second.room.roomId }),
    (error: unknown) => error instanceof RoomManagerError && error.code === 'already_in_room'
  );
  manager.disconnect('guest');
  assert.throws(
    () => manager.createRoom('guest', 'Invitado', 'PROP_HUNT', 'PUBLIC'),
    (error: unknown) => error instanceof RoomManagerError && error.code === 'already_in_room'
  );
});

test('reserva la plaza 30 segundos, reanuda sólo con token válido y rota el token', () => {
  const { manager } = managerWithClock();
  const created = publicRoom(manager, 'host');
  const joined = manager.joinRoom('guest', 'Invitado', { roomId: created.room.roomId });
  manager.disconnect('guest');

  const disconnected = manager.getRoomState(created.room.roomId);
  assert.equal(disconnected?.players.find((player) => player.profileId === 'guest')?.connected, false);
  assert.throws(
    () => manager.resume('guest', created.room.roomId, 'token-incorrecto'),
    (error: unknown) => error instanceof RoomManagerError && error.code === 'resume_invalid'
  );
  const resumed = manager.resume('guest', created.room.roomId, joined.resumeToken);
  assert.notEqual(resumed.resumeToken, joined.resumeToken);
  assert.equal(resumed.room.players.find((player) => player.profileId === 'guest')?.connected, true);
  manager.disconnect('guest');
  assert.throws(
    () => manager.resume('guest', created.room.roomId, joined.resumeToken),
    (error: unknown) => error instanceof RoomManagerError && error.code === 'resume_invalid'
  );
});

test('al expirar la reserva libera la plaza y elimina sólo la sala que quedó vacía', () => {
  const { manager, advance } = managerWithClock();
  const singleMember = publicRoom(manager, 'alone');
  const shared = publicRoom(manager, 'host');
  manager.joinRoom('guest', 'Invitado', { roomId: shared.room.roomId });
  manager.disconnect('alone');
  manager.disconnect('guest');
  advance(HIDE_SEEK_RESERVATION_MS + 1);

  const expired = manager.expireReservations();
  assert.deepEqual(expired.map(({ profileId }) => profileId).sort(), ['alone', 'guest']);
  assert.equal(manager.getRoomState(singleMember.room.roomId), null);
  const sharedState = manager.getRoomState(shared.room.roomId);
  assert.deepEqual(sharedState?.players.map((player) => player.profileId), ['host']);
  assert.equal(manager.getRoomForProfile('guest'), null);
});

test('las operaciones sobre una sala no afectan miembros ni estado de otra sala', () => {
  const { manager } = managerWithClock();
  const first = publicRoom(manager, 'host-1');
  const second = publicRoom(manager, 'host-2');
  manager.joinRoom('guest-1', 'Uno', { roomId: first.room.roomId });
  manager.joinRoom('guest-2', 'Dos', { roomId: second.room.roomId });

  manager.setReady('guest-1', true);
  manager.kick('host-2', 'guest-2');
  assert.equal(manager.getRoomState(first.room.roomId)?.players.find((player) => player.profileId === 'guest-1')?.ready, true);
  assert.deepEqual(manager.getRoomState(second.room.roomId)?.players.map((player) => player.profileId), ['host-2']);
  assert.equal(manager.getRoomForProfile('guest-1')?.roomId, first.room.roomId);
  assert.equal(manager.getRoomForProfile('guest-2'), null);
});

test('solo el anfitrión puede cambiar el mapa en el lobby y se refleja en las salas públicas', () => {
  const { manager } = managerWithClock();
  const created = publicRoom(manager, 'host');
  assert.equal(created.room.mapId, 'ciudad');
  manager.joinRoom('guest', 'Invitado', { roomId: created.room.roomId });

  assert.throws(
    () => manager.setMap('guest', 'instituto'),
    (error: unknown) => error instanceof RoomManagerError && error.code === 'host_only'
  );

  const updated = manager.setMap('host', 'deportivo');
  assert.equal(updated.mapId, 'deportivo');
  const listed = manager.listPublicRooms();
  assert.equal(listed[0]?.mapId, 'deportivo');

  manager.setPhase(created.room.roomId, 'HIDING');
  assert.throws(
    () => manager.setMap('host', 'parque'),
    (error: unknown) => error instanceof RoomManagerError && error.code === 'game_in_progress'
  );
});

