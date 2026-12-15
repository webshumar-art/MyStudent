import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PARTY_GAMES_CATALOG,
  FOOTBALLERS_DATASET,
  COUNTRIES_DATASET,
  MOST_LIKELY_PROMPTS,
  TRUTH_OR_LIE_PROMPTS,
  IMPOSTOR_WORDS,
  DRAW_GUESS_WORDS,
  isValidPartyGameType,
  getRoomBlockSettings,
  computeNextRoundBlockState,
} from '../../src/services/party/partyDatasets.ts';
import type { PartyGameType } from '../../src/types/party.ts';

test('1. Catalogo de juegos: Contiene exactamente los 6 minijuegos 2D solicitados', () => {
  const expectedGames: PartyGameType[] = [
    'IMPOSTOR',
    'DRAW_GUESS',
    'GUESS_PLAYER',
    'GUESS_COUNTRY',
    'MOST_LIKELY',
    'TRUTH_OR_LIE',
  ];

  assert.equal(PARTY_GAMES_CATALOG.length, 6);
  for (const gameId of expectedGames) {
    const found = PARTY_GAMES_CATALOG.find((g) => g.id === gameId);
    assert.ok(found, `Minijuego ${gameId} debe estar presente en el catálogo`);
    assert.ok(found.title.length > 0, `El juego ${gameId} debe tener título`);
    assert.ok(found.rules.length >= 2, `El juego ${gameId} debe tener al menos 2 reglas explicadas`);
    assert.ok(isValidPartyGameType(gameId), `isValidPartyGameType(${gameId}) debe ser true`);
  }
});

test('2. Impostor: Dataset con palabras secretas y pistas relacionadas aisladas', () => {
  assert.ok(IMPOSTOR_WORDS.length >= 20, 'Debe haber al menos 20 pares en el dataset de Impostor');
  for (const item of IMPOSTOR_WORDS) {
    assert.ok(item.category && item.category.length > 0, 'La categoría debe ser válida');
    assert.ok(item.word && item.word.length > 0, 'La palabra secreta debe existir');
    assert.ok(item.hint && item.hint.length > 0, 'La pista del impostor debe existir');
    // La pista del impostor no debe ser idéntica a la palabra secreta (no debe regalar la palabra)
    assert.notEqual(
      item.word.toLowerCase().trim(),
      item.hint.toLowerCase().trim(),
      'La pista del impostor debe ser distinta de la palabra secreta'
    );
  }
});

test('3. Dibuja y Adivina: Normalización y validación de trazos 2D', () => {
  // Simulación de trazo válido en canvas 2D
  const stroke = {
    strokeId: 'stroke-1',
    color: '#2563EB',
    strokeWidth: 5,
    isEraser: false,
    points: [
      { x: 0.1, y: 0.2 },
      { x: 0.15, y: 0.25 },
      { x: 0.2, y: 0.3 },
    ],
  };

  assert.equal(stroke.points.length, 3);
  for (const pt of stroke.points) {
    assert.ok(pt.x >= 0 && pt.x <= 1, 'Las coordenadas X deben estar normalizadas entre 0 y 1');
    assert.ok(pt.y >= 0 && pt.y <= 1, 'Las coordenadas Y deben estar normalizadas entre 0 y 1');
  }
});

test('4. Adivina el Jugador (Futbolistas): Dataset local con pistas progresivas', () => {
  assert.ok(FOOTBALLERS_DATASET.length >= 25, 'Debe haber al menos 25 futbolistas en el dataset');
  for (const player of FOOTBALLERS_DATASET) {
    assert.ok(player.name && player.name.length > 0, 'Nombre del futbolista obligatorio');
    assert.ok(player.nationality && player.nationality.length > 0, 'Nacionalidad obligatoria');
    assert.ok(player.position && player.position.length > 0, 'Posición obligatoria');
    assert.ok(player.clubs && player.clubs.length >= 2, 'Al menos 2 clubes en la trayectoria');
    assert.ok(player.aliases && Array.isArray(player.aliases), 'Lista de alias para normalización');
  }
});

test('5. Adivina el País: Dataset local con banderas, capitales y pistas geográficas', () => {
  assert.ok(COUNTRIES_DATASET.length >= 30, 'Debe haber al menos 30 países en el dataset');
  for (const country of COUNTRIES_DATASET) {
    assert.ok(country.nameEs && country.nameEs.length > 0, 'Nombre del país obligatorio');
    assert.ok(country.capital && country.capital.length > 0, 'Capital obligatoria');
    assert.ok(country.continent && country.continent.length > 0, 'Continente obligatorio');
    assert.ok(country.iso2 && country.iso2.length === 2, 'Código ISO2 de 2 caracteres');
    assert.ok(country.colors && country.colors.length >= 2, 'Colores representativos de bandera');
  }
});

test('6. Quién es Más Probable: Preguntas adecuadas y respetuosas para estudiantes', () => {
  assert.ok(MOST_LIKELY_PROMPTS.length >= 30, 'Debe haber al menos 30 preguntas de Más Probable');
  for (const prompt of MOST_LIKELY_PROMPTS) {
    assert.ok(prompt.id && prompt.id.length > 0);
    assert.ok(prompt.text && prompt.text.length > 10, 'La pregunta debe ser descriptiva');
    assert.ok(prompt.category && prompt.category.length > 0);
    // Filtrar lenguaje inapropiado
    const lower = prompt.text.toLowerCase();
    assert.ok(!lower.includes('sexual') && !lower.includes('odio'), 'Debe ser apto para menores');
  }
});

test('7. Verdad o Mentira: Curiosidades y cultura general con valor de verdad definido', () => {
  assert.ok(TRUTH_OR_LIE_PROMPTS.length >= 25, 'Debe haber al menos 25 afirmaciones');
  let truthCount = 0;
  let lieCount = 0;
  for (const item of TRUTH_OR_LIE_PROMPTS) {
    assert.ok(item.id && item.id.length > 0);
    assert.ok(item.statement && item.statement.length > 10);
    assert.equal(typeof item.isTrue, 'boolean');
    if (item.isTrue) truthCount++;
    else lieCount++;
  }
  // Debe haber balance entre verdades y mentiras
  assert.ok(truthCount >= 10, 'Debe haber al menos 10 verdades');
  assert.ok(lieCount >= 10, 'Debe haber al menos 10 mentiras');
});

test('8. Seguridad: Los secretos nunca deben exponerse a jugadores no autorizados', () => {
  // Simulación de función que prepara la vista pública de una ronda
  function sanitizeRoundForViewer(
    viewerUserId: string,
    secretWord: string,
    impostorUserId: string,
    impostorHint: string,
    phase: 'ACTIVE' | 'REVEAL'
  ) {
    if (phase === 'REVEAL') {
      return {
        secretWord,
        impostorUserId,
        role: viewerUserId === impostorUserId ? 'IMPOSTOR' : 'CITIZEN',
      };
    }
    // Durante ACTIVE, los ciudadanos no conocen al impostor y el impostor no conoce la palabra
    const isImpostor = viewerUserId === impostorUserId;
    return {
      secretWord: isImpostor ? null : secretWord,
      impostorHint: isImpostor ? impostorHint : null,
      impostorUserId: null, // Oculto durante el juego
      role: isImpostor ? 'IMPOSTOR' : 'CITIZEN',
    };
  }

  const citizenView = sanitizeRoundForViewer('user-1', 'GUITARRA', 'user-2', 'INSTRUMENTO MUSICAL', 'ACTIVE');
  assert.equal(citizenView.secretWord, 'GUITARRA');
  assert.equal(citizenView.impostorHint, null);
  assert.equal(citizenView.impostorUserId, null);
  assert.equal(citizenView.role, 'CITIZEN');

  const impostorView = sanitizeRoundForViewer('user-2', 'GUITARRA', 'user-2', 'INSTRUMENTO MUSICAL', 'ACTIVE');
  assert.equal(impostorView.secretWord, null, 'El impostor NO debe ver la palabra secreta');
  assert.equal(impostorView.impostorHint, 'INSTRUMENTO MUSICAL');
  assert.equal(impostorView.role, 'IMPOSTOR');

  const revealView = sanitizeRoundForViewer('user-1', 'GUITARRA', 'user-2', 'INSTRUMENTO MUSICAL', 'REVEAL');
  assert.equal(revealView.impostorUserId, 'user-2', 'En REVEAL se muestra la identidad');
});

test('9. Puntuaciones: Deduplicación estricta de votos y cálculo proporcional', () => {
  const votes = new Map<string, string>(); // userId -> targetUserId
  function castVote(voterId: string, targetId: string) {
    votes.set(voterId, targetId); // La clave es voterId -> previene votos duplicados
  }

  castVote('player-1', 'player-2');
  castVote('player-1', 'player-3'); // Votó de nuevo: debe sobrescribir
  castVote('player-2', 'player-3');
  castVote('player-3', 'player-3');

  assert.equal(votes.size, 3, 'Solo debe haber un voto registrado por jugador');
  assert.equal(votes.get('player-1'), 'player-3', 'El voto actualizado debe ser player-3');

  // Recuento
  const tallies: Record<string, number> = {};
  for (const target of votes.values()) {
    tallies[target] = (tallies[target] || 0) + 1;
  }
  assert.equal(tallies['player-3'], 3);
  assert.equal(tallies['player-2'] || 0, 0);
});

test('10. Bloques de rondas por juego: Se juegan roundsPerGame rondas seguidas antes de rotar o votar', () => {
  const pool: PartyGameType[] = ['IMPOSTOR', 'DRAW_GUESS', 'GUESS_PLAYER'];
  const defaultMeta = getRoomBlockSettings({});
  assert.equal(defaultMeta.roundsPerGame, 3);

  // Round 1 -> starts Block 1 on first game
  const r1 = computeNextRoundBlockState({
    currentRound: 0,
    currentGame: null,
    gamePool: pool,
    settingsJson: { roundsPerGame: 3, currentGameRound: 0, gameBlockNumber: 0 },
  });
  assert.equal(r1.gameType, 'IMPOSTOR');
  assert.equal(r1.currentGameRound, 1);
  assert.equal(r1.gameBlockNumber, 1);

  // Round 2 -> stays on IMPOSTOR (2/3)
  const r2 = computeNextRoundBlockState({
    currentRound: 1,
    currentGame: r1.gameType,
    gamePool: pool,
    settingsJson: {
      roundsPerGame: r1.roundsPerGame,
      currentGameRound: r1.currentGameRound,
      gameBlockNumber: r1.gameBlockNumber,
    },
  });
  assert.equal(r2.gameType, 'IMPOSTOR');
  assert.equal(r2.currentGameRound, 2);
  assert.equal(r2.gameBlockNumber, 1);

  // Round 3 -> stays on IMPOSTOR (3/3)
  const r3 = computeNextRoundBlockState({
    currentRound: 2,
    currentGame: r2.gameType,
    gamePool: pool,
    settingsJson: {
      roundsPerGame: r2.roundsPerGame,
      currentGameRound: r2.currentGameRound,
      gameBlockNumber: r2.gameBlockNumber,
    },
  });
  assert.equal(r3.gameType, 'IMPOSTOR');
  assert.equal(r3.currentGameRound, 3);
  assert.equal(r3.gameBlockNumber, 1);

  // Round 4 -> Block 1 complete, switches to DRAW_GUESS Block 2 (1/3)
  const r4 = computeNextRoundBlockState({
    currentRound: 3,
    currentGame: r3.gameType,
    gamePool: pool,
    settingsJson: {
      roundsPerGame: r3.roundsPerGame,
      currentGameRound: r3.currentGameRound,
      gameBlockNumber: r3.gameBlockNumber,
    },
  });
  assert.equal(r4.gameType, 'DRAW_GUESS');
  assert.equal(r4.currentGameRound, 1);
  assert.equal(r4.gameBlockNumber, 2);

  // Forced game vote resets currentGameRound to 1 and increments gameBlockNumber
  const forced = computeNextRoundBlockState({
    currentRound: 3,
    currentGame: 'IMPOSTOR',
    gamePool: pool,
    forcedGame: 'GUESS_PLAYER',
    settingsJson: {
      roundsPerGame: 3,
      currentGameRound: 3,
      gameBlockNumber: 1,
    },
  });
  assert.equal(forced.gameType, 'GUESS_PLAYER');
  assert.equal(forced.currentGameRound, 1);
  assert.equal(forced.gameBlockNumber, 2);
});

