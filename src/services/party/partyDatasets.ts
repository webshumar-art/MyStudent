import type { PartyCatalogGame, PartyGameType } from '../../types/party.ts';

export const PARTY_GAMES_CATALOG: PartyCatalogGame[] = [
  {
    id: 'IMPOSTOR',
    title: 'Impostor',
    shortTitle: 'Impostor',
    subtitle: 'Deducción social y pistas ocultas',
    description:
      'Todos reciben la misma palabra secreta excepto el impostor, que solo ve una pista relacionada. Dad pistas por turnos sin regalar la palabra y descubrid quién miente.',
    minPlayersLabel: '3–8 jugadores (2+ en sala privada)',
    durationHint: '60–120 s',
    accentHex: '#2563EB',
    rules: [
      'Cada jugador da una pista breve por turnos sin decir la palabra exacta.',
      'En el debate podréis votar para desenmascarar al impostor o adelantar la votación.',
      'Si el impostor es descubierto, tiene una última oportunidad de adivinar la palabra secreta.',
    ],
  },
  {
    id: 'DRAW_GUESS',
    title: 'Dibuja y Adivina',
    shortTitle: 'Dibuja',
    subtitle: 'Pizarra en vivo contra reloj',
    description:
      'Un jugador dibuja la palabra secreta en tiempo real mientras el resto intenta adivinarla antes de que acabe el tiempo.',
    minPlayersLabel: '2–8 jugadores',
    durationHint: '60–90 s',
    accentHex: '#0284C7',
    rules: [
      'Quien dibuja dispone de colores, grosor de pincel, goma, deshacer y limpiar.',
      'No está permitido escribir letras o números directos de la palabra.',
      'Cuanto antes aciertes en el cuadro de respuestas, más puntos ganas.',
    ],
  },
  {
    id: 'GUESS_PLAYER',
    title: 'Adivina el Jugador',
    shortTitle: 'Jugador',
    subtitle: 'Pistas progresivas de fútbol',
    description:
      'Identifica al futbolista oculto usando pistas progresivas de nacionalidad, posición, clubes, ligas y estilo de juego.',
    minPlayersLabel: '2–8 jugadores',
    durationHint: '45–75 s',
    accentHex: '#0EA5E9',
    rules: [
      'Cada nueva pista desbloqueada reduce ligeramente la puntuación máxima de la ronda.',
      'Puedes escribir el nombre libremente o usar las 4 opciones rápidas.',
      'Se aceptan variaciones comunes y escritura sin tildes.',
    ],
  },
  {
    id: 'GUESS_COUNTRY',
    title: 'Adivina el País',
    shortTitle: 'País',
    subtitle: 'Geografía, bandera y pistas',
    description:
      'Descubre el país oculto a partir de su bandera, continente, capital, idioma y pistas geográficas progresivas.',
    minPlayersLabel: '2–8 jugadores',
    durationHint: '45–75 s',
    accentHex: '#1D4ED8',
    rules: [
      'Responde escribiendo en español o inglés, o elige entre 4 opciones.',
      'Las pistas aparecen de forma progresiva: acertar antes otorga mayor puntuación.',
      'Al terminar se muestra el país con su bandera y curiosidades clave.',
    ],
  },
  {
    id: 'MOST_LIKELY',
    title: 'Quién es Más Probable',
    shortTitle: 'Más Probable',
    subtitle: 'Votación secreta entre amigos',
    description:
      'Vota en secreto qué compañero de la sala encaja mejor con situaciones divertidas, sanas y cotidianas de clase y estudio.',
    minPlayersLabel: '2–8 jugadores',
    durationHint: '30–45 s',
    accentHex: '#3B82F6',
    rules: [
      'Todos los votos permanecen ocultos hasta que vota el grupo o finaliza el tiempo.',
      'La persona más votada y quienes acertaron la mayoría reciben puntos.',
      'Cualquier jugador puede pedir saltar o reportar una pregunta si no le convence.',
    ],
  },
  {
    id: 'TRUTH_OR_LIE',
    title: 'Verdad o Mentira',
    shortTitle: 'Verdad/Mentira',
    subtitle: '¿Hecho real o invento convincente?',
    description:
      'El presentador lanza una afirmación de curiosidades, cultura general o invención rápida y el resto vota si es verdad o mentira.',
    minPlayersLabel: '2–8 jugadores',
    durationHint: '40–60 s',
    accentHex: '#2563EB',
    rules: [
      'El presentador elige una categoría o escribe su propia frase segura.',
      'Nadie está obligado a compartir datos personales ni información privada.',
      'El presentador suma puntos por cada jugador al que logre despistar.',
    ],
  },
];

export const PARTY_COSMETICS_SEED = [
  // Free starter cosmetics are implicitly available; these are unlockable/purchasable styles
  {
    slug: 'hair_curly_puff',
    category: 'HAIR',
    itemKey: 'curly_puff',
    name: 'Rizos Esponjosos',
    description: 'Peinado voluminoso estilo cartoon para tu avatar Party.',
    priceCoins: 25,
    unlockCondition: null,
  },
  {
    slug: 'hair_ponytail',
    category: 'HAIR',
    itemKey: 'ponytail',
    name: 'Coleta Dinámica',
    description: 'Estilo ágil ideal para partidas rápidas.',
    priceCoins: 30,
    unlockCondition: null,
  },
  {
    slug: 'hair_beanie',
    category: 'HAIR',
    itemKey: 'beanie',
    name: 'Gorro Urbano',
    description: 'Gorro suave de estudio y ocio en azul hielo.',
    priceCoins: 45,
    unlockCondition: 'PARTY_FIRST_WIN',
  },
  {
    slug: 'outfit_varsity',
    category: 'OUTFIT',
    itemKey: 'varsity',
    name: 'Chaqueta Campus',
    description: 'Chaqueta universitaria clásica de dos tonos.',
    priceCoins: 40,
    unlockCondition: null,
  },
  {
    slug: 'outfit_blazer',
    category: 'OUTFIT',
    itemKey: 'blazer',
    name: 'Blazer Detective',
    description: 'Atuendo elegante para destacar en Impostor.',
    priceCoins: 55,
    unlockCondition: null,
  },
  {
    slug: 'acc_glasses',
    category: 'ACCESSORY',
    itemKey: 'glasses',
    name: 'Gafas Enfoque',
    description: 'Montura ligera transparente de inspiración académica.',
    priceCoins: 25,
    unlockCondition: null,
  },
  {
    slug: 'acc_headphones',
    category: 'ACCESSORY',
    itemKey: 'headphones',
    name: 'Auriculares Studio',
    description: 'Diadema inalámbrica azul cobalto.',
    priceCoins: 45,
    unlockCondition: null,
  },
  {
    slug: 'acc_crown',
    category: 'ACCESSORY',
    itemKey: 'crown',
    name: 'Corona MVP',
    description: 'Corona dorada para campeones de MyStudent Party.',
    priceCoins: 80,
    unlockCondition: 'PARTY_MVP_UNLOCK',
  },
  {
    slug: 'expr_cool',
    category: 'EXPRESSION',
    itemKey: 'cool',
    name: 'Mirada Segura',
    description: 'Expresión confiada para tus partidas.',
    priceCoins: 20,
    unlockCondition: null,
  },
  {
    slug: 'bg_aurora',
    category: 'BG',
    itemKey: 'aurora',
    name: 'Fondo Aurora Glass',
    description: 'Brillo azul cielo y violeta translúcido.',
    priceCoins: 35,
    unlockCondition: null,
  },
  {
    slug: 'bg_gold',
    category: 'BG',
    itemKey: 'gold',
    name: 'Fondo Podio Dorado',
    description: 'Halo suave dorado de campeón.',
    priceCoins: 60,
    unlockCondition: null,
  },
];

// Text normalization & typo-tolerant fuzzy matching for guesses
export function normalizeGuessText(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

export function isAcceptedAnswer(guess: string, candidates: string[]): boolean {
  const normGuess = normalizeGuessText(guess);
  if (!normGuess || normGuess.length < 2) return false;
  for (const cand of candidates) {
    const normCand = normalizeGuessText(cand);
    if (!normCand) continue;
    if (normGuess === normCand) return true;
    const maxDist = normCand.length >= 9 ? 2 : normCand.length >= 5 ? 1 : 0;
    if (maxDist > 0 && levenshteinDistance(normGuess, normCand) <= maxDist) {
      return true;
    }
  }
  return false;
}

const BLOCKED_CONTENT_PATTERNS = [
  /\b(puta|puto|gilipollas|subnormal|imbecil|maricon|zorra|cabron|mierda|joder|follar|porn|sexo|nazi|suicid|matar|violar|drogas)\b/i,
  /(https?:\/\/|www\.)/i,
];

export function sanitizePartyText(raw: string, maxLen = 200): { ok: boolean; clean: string; reason?: string } {
  const clean = String(raw || '')
    .replace(/[<>]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  if (!clean) {
    return { ok: false, clean: '', reason: 'El texto no puede estar vacío.' };
  }
  for (const rx of BLOCKED_CONTENT_PATTERNS) {
    if (rx.test(clean)) {
      return { ok: false, clean: '', reason: 'El mensaje incumple las normas de convivencia de MyStudent Party.' };
    }
  }
  return { ok: true, clean };
}

export interface ImpostorWordEntry {
  id: string;
  category: string;
  word: string;
  hint: string;
}

export const IMPOSTOR_WORDS: ImpostorWordEntry[] = [
  { id: 'imp-1', category: 'Vida Escolar', word: 'Biblioteca', hint: 'Silencio y consulta' },
  { id: 'imp-2', category: 'Vida Escolar', word: 'Pizarra', hint: 'Explicación visual en clase' },
  { id: 'imp-3', category: 'Vida Escolar', word: 'Microscopio', hint: 'Aumentar lo invisible' },
  { id: 'imp-4', category: 'Vida Escolar', word: 'Calculadora', hint: 'Operaciones rápidas' },
  { id: 'imp-5', category: 'Vida Escolar', word: 'Mochila', hint: 'Transporte diario' },
  { id: 'imp-6', category: 'Vida Escolar', word: 'Laboratorio', hint: 'Pruebas y experimentos' },
  { id: 'imp-7', category: 'Vida Escolar', word: 'Diccionario', hint: 'Significados y orden alfabético' },
  { id: 'imp-8', category: 'Ciencia', word: 'Fotosíntesis', hint: 'Energía con luz solar' },
  { id: 'imp-9', category: 'Ciencia', word: 'Gravedad', hint: 'Atracción invisible' },
  { id: 'imp-10', category: 'Ciencia', word: 'Volcán', hint: 'Presión interior y lava' },
  { id: 'imp-11', category: 'Ciencia', word: 'Galaxia', hint: 'Conjunto inmenso en el espacio' },
  { id: 'imp-12', category: 'Ciencia', word: 'Glaciar', hint: 'Masa helada en movimiento lento' },
  { id: 'imp-13', category: 'Ciencia', word: 'Brújula', hint: 'Orientación magnética' },
  { id: 'imp-14', category: 'Tecnología', word: 'Auriculares', hint: 'Audio personal' },
  { id: 'imp-15', category: 'Tecnología', word: 'Teclado', hint: 'Entrada por pulsación' },
  { id: 'imp-16', category: 'Tecnología', word: 'Satélite', hint: 'Órbita y señal' },
  { id: 'imp-17', category: 'Tecnología', word: 'Algoritmo', hint: 'Pasos ordenados para resolver algo' },
  { id: 'imp-18', category: 'Tecnología', word: 'Impresora', hint: 'De digital a papel' },
  { id: 'imp-19', category: 'Tecnología', word: 'Batería', hint: 'Reserva portátil de energía' },
  { id: 'imp-20', category: 'Deportes', word: 'Portería', hint: 'Objetivo defendido en equipo' },
  { id: 'imp-21', category: 'Deportes', word: 'Maratón', hint: 'Resistencia de larga distancia' },
  { id: 'imp-22', category: 'Deportes', word: 'Raqueta', hint: 'Golpear por encima de la red' },
  { id: 'imp-23', category: 'Deportes', word: 'Estadio', hint: 'Gradas y evento multitudinario' },
  { id: 'imp-24', category: 'Deportes', word: 'Cronómetro', hint: 'Medición exacta de marcas' },
  { id: 'imp-25', category: 'Deportes', word: 'Ajedrez', hint: 'Estrategia por turnos' },
  { id: 'imp-26', category: 'Comida', word: 'Paella', hint: 'Receta tradicional en sartén ancha' },
  { id: 'imp-27', category: 'Comida', word: 'Croissant', hint: 'Hojaldre horneado de desayuno' },
  { id: 'imp-28', category: 'Comida', word: 'Heladería', hint: 'Sabores fríos en cucurucho' },
  { id: 'imp-29', category: 'Comida', word: 'Limonada', hint: 'Bebida cítrica refrescante' },
  { id: 'imp-30', category: 'Comida', word: 'Tostadora', hint: 'Crujiente por la mañana' },
  { id: 'imp-31', category: 'Comida', word: 'Chocolate', hint: 'Derivado del cacao' },
  { id: 'imp-32', category: 'Lugares', word: 'Aeropuerto', hint: 'Embarque y equipaje' },
  { id: 'imp-33', category: 'Lugares', word: 'Museo', hint: 'Exposición cultural' },
  { id: 'imp-34', category: 'Lugares', word: 'Faro', hint: 'Guía luminosa en la costa' },
  { id: 'imp-35', category: 'Lugares', word: 'Observatorio', hint: 'Cúpula mirando al cielo' },
  { id: 'imp-36', category: 'Lugares', word: 'Teatro', hint: 'Escenario y telón' },
  { id: 'imp-37', category: 'Lugares', word: 'Acuario', hint: 'Especies marinas tras el cristal' },
  { id: 'imp-38', category: 'Animales', word: 'Camaleón', hint: 'Adaptación visual al entorno' },
  { id: 'imp-39', category: 'Animales', word: 'Pingüino', hint: 'Ave adaptada al frío y al agua' },
  { id: 'imp-40', category: 'Animales', word: 'Delfín', hint: 'Mamífero inteligente del océano' },
  { id: 'imp-41', category: 'Animales', word: 'Búho', hint: 'Visión nocturna y giro de cabeza' },
  { id: 'imp-42', category: 'Animales', word: 'Canguro', hint: 'Saltos y bolsa marsupial' },
  { id: 'imp-43', category: 'Música y Arte', word: 'Guitarra', hint: 'Cuerdas y caja de resonancia' },
  { id: 'imp-44', category: 'Música y Arte', word: 'Acuarela', hint: 'Pigmento diluido en agua' },
  { id: 'imp-45', category: 'Música y Arte', word: 'Orquesta', hint: 'Varios instrumentos bajo dirección' },
  { id: 'imp-46', category: 'Música y Arte', word: 'Fotografía', hint: 'Capturar un instante con luz' },
  { id: 'imp-47', category: 'Música y Arte', word: 'Escultura', hint: 'Dar volumen a un material' },
  { id: 'imp-48', category: 'Ocio', word: 'Camping', hint: 'Noche al aire libre bajo lona' },
  { id: 'imp-49', category: 'Ocio', word: 'Montaña rusa', hint: 'Subidas, caídas y adrenalina' },
  { id: 'imp-50', category: 'Ocio', word: 'Rompecabezas', hint: 'Piezas que encajan poco a poco' },
];

export interface DrawWordEntry {
  id: string;
  category: string;
  word: string;
  aliases: string[];
  difficulty: 'Fácil' | 'Medio' | 'Difícil';
}

export const DRAW_GUESS_WORDS: DrawWordEntry[] = [
  { id: 'drw-1', category: 'Objetos', word: 'Reloj', aliases: ['reloj'], difficulty: 'Fácil' },
  { id: 'drw-2', category: 'Naturaleza', word: 'Arcoiris', aliases: ['arco iris', 'arcoiris'], difficulty: 'Fácil' },
  { id: 'drw-3', category: 'Comida', word: 'Pizza', aliases: ['pizza'], difficulty: 'Fácil' },
  { id: 'drw-4', category: 'Transporte', word: 'Cohete', aliases: ['cohete espacial', 'nave'], difficulty: 'Fácil' },
  { id: 'drw-5', category: 'Animales', word: 'Gato', aliases: ['gato', 'gatito'], difficulty: 'Fácil' },
  { id: 'drw-6', category: 'Estudio', word: 'Libro', aliases: ['libro', 'cuaderno'], difficulty: 'Fácil' },
  { id: 'drw-7', category: 'Naturaleza', word: 'Volcán', aliases: ['volcan'], difficulty: 'Fácil' },
  { id: 'drw-8', category: 'Objetos', word: 'Paraguas', aliases: ['paraguas', 'sombrilla'], difficulty: 'Fácil' },
  { id: 'drw-9', category: 'Música', word: 'Guitarra', aliases: ['guitarra'], difficulty: 'Fácil' },
  { id: 'drw-10', category: 'Deportes', word: 'Balón', aliases: ['balon', 'pelota'], difficulty: 'Fácil' },
  { id: 'drw-11', category: 'Lugares', word: 'Faro', aliases: ['faro'], difficulty: 'Medio' },
  { id: 'drw-12', category: 'Ciencia', word: 'Telescopio', aliases: ['telescopio'], difficulty: 'Medio' },
  { id: 'drw-13', category: 'Transporte', word: 'Submarino', aliases: ['submarino'], difficulty: 'Medio' },
  { id: 'drw-14', category: 'Animales', word: 'Pulpo', aliases: ['pulpo', 'calamar'], difficulty: 'Medio' },
  { id: 'drw-15', category: 'Tecnología', word: 'Auriculares', aliases: ['auriculares', 'cascos'], difficulty: 'Medio' },
  { id: 'drw-16', category: 'Comida', word: 'Hamburguesa', aliases: ['hamburguesa'], difficulty: 'Fácil' },
  { id: 'drw-17', category: 'Estudio', word: 'Microscopio', aliases: ['microscopio'], difficulty: 'Medio' },
  { id: 'drw-18', category: 'Naturaleza', word: 'Cactus', aliases: ['cactus'], difficulty: 'Fácil' },
  { id: 'drw-19', category: 'Objetos', word: 'Brújula', aliases: ['brujula'], difficulty: 'Medio' },
  { id: 'drw-20', category: 'Deportes', word: 'Trofeo', aliases: ['trofeo', 'copa'], difficulty: 'Fácil' },
  { id: 'drw-21', category: 'Lugares', word: 'Castillo', aliases: ['castillo'], difficulty: 'Fácil' },
  { id: 'drw-22', category: 'Transporte', word: 'Globo aerostático', aliases: ['globo', 'globo aerostatico'], difficulty: 'Medio' },
  { id: 'drw-23', category: 'Animales', word: 'Jirafa', aliases: ['jirafa'], difficulty: 'Fácil' },
  { id: 'drw-24', category: 'Comida', word: 'Sandía', aliases: ['sandia'], difficulty: 'Fácil' },
  { id: 'drw-25', category: 'Ciencia', word: 'Átomo', aliases: ['atomo'], difficulty: 'Medio' },
  { id: 'drw-26', category: 'Ocio', word: 'Cámara', aliases: ['camara', 'camara de fotos'], difficulty: 'Fácil' },
  { id: 'drw-27', category: 'Objetos', word: 'Llave', aliases: ['llave'], difficulty: 'Fácil' },
  { id: 'drw-28', category: 'Naturaleza', word: 'Cascada', aliases: ['cascada', 'catarata'], difficulty: 'Medio' },
  { id: 'drw-29', category: 'Tecnología', word: 'Robot', aliases: ['robot'], difficulty: 'Fácil' },
  { id: 'drw-30', category: 'Animales', word: 'Pingüino', aliases: ['pinguino'], difficulty: 'Fácil' },
  { id: 'drw-31', category: 'Deportes', word: 'Patinete', aliases: ['patinete', 'monopatin', 'skate'], difficulty: 'Medio' },
  { id: 'drw-32', category: 'Estudio', word: 'Mochila', aliases: ['mochila'], difficulty: 'Fácil' },
  { id: 'drw-33', category: 'Lugares', word: 'Iglú', aliases: ['iglu'], difficulty: 'Fácil' },
  { id: 'drw-34', category: 'Comida', word: 'Palomitas', aliases: ['palomitas'], difficulty: 'Medio' },
  { id: 'drw-35', category: 'Música', word: 'Piano', aliases: ['piano'], difficulty: 'Fácil' },
  { id: 'drw-36', category: 'Naturaleza', word: 'Relámpago', aliases: ['relampago', 'rayo'], difficulty: 'Fácil' },
  { id: 'drw-37', category: 'Objetos', word: 'Linterna', aliases: ['linterna'], difficulty: 'Fácil' },
  { id: 'drw-38', category: 'Ciencia', word: 'Satélite', aliases: ['satelite'], difficulty: 'Difícil' },
  { id: 'drw-39', category: 'Ocio', word: 'Noria', aliases: ['noria'], difficulty: 'Difícil' },
  { id: 'drw-40', category: 'Animales', word: 'Mariposa', aliases: ['mariposa'], difficulty: 'Fácil' },
];

export interface FootballerEntry {
  id: string;
  name: string;
  aliases: string[];
  nationality: string;
  position: string;
  leagueOrEra: string;
  clubs: string;
  nationalTeam: string;
  trajectoryHint: string;
  playstyle: string;
  decoyOptions: [string, string, string];
}

export const FOOTBALLERS_DATASET: FootballerEntry[] = [
  {
    id: 'fb-1',
    name: 'Lamine Yamal',
    aliases: ['lamine yamal', 'yamal', 'lamine'],
    nationality: 'España',
    position: 'Extremo derecho',
    leagueOrEra: 'LaLiga (actual)',
    clubs: 'FC Barcelona',
    nationalTeam: 'Selección de España (campeón Euro 2024)',
    trajectoryHint: 'Formado en La Masía, debutó en primera con apenas 15 años.',
    playstyle: 'Zurdo eléctrico con gran regate, recorte hacia dentro y pase filtrado.',
    decoyOptions: ['Nico Williams', 'Pedri', 'Arda Güler'],
  },
  {
    id: 'fb-2',
    name: 'Kylian Mbappé',
    aliases: ['mbappe', 'kylian mbappe'],
    nationality: 'Francia',
    position: 'Delantero centro / Extremo izquierdo',
    leagueOrEra: 'LaLiga y Ligue 1 (actual)',
    clubs: 'AS Mónaco, PSG, Real Madrid',
    nationalTeam: 'Selección de Francia (campeón del mundo 2018)',
    trajectoryHint: 'Brilló en el Mundial de Rusia con 19 años y firmó un hat-trick en la final de 2022.',
    playstyle: 'Velocidad explosiva al espacio, arrancada letal y definición al palo largo.',
    decoyOptions: ['Ousmane Dembélé', 'Vinícius Júnior', 'Antoine Griezmann'],
  },
  {
    id: 'fb-3',
    name: 'Jude Bellingham',
    aliases: ['bellingham', 'jude bellingham'],
    nationality: 'Inglaterra',
    position: 'Centrocampista ofensivo',
    leagueOrEra: 'LaLiga (actual)',
    clubs: 'Birmingham City, Borussia Dortmund, Real Madrid',
    nationalTeam: 'Selección de Inglaterra',
    trajectoryHint: 'Lleva el dorsal 5 en Madrid y fue elegido mejor jugador joven en Alemania.',
    playstyle: 'Llegador incansable desde segunda línea, físico imponente y liderazgo.',
    decoyOptions: ['Phil Foden', 'Declan Rice', 'Federico Valverde'],
  },
  {
    id: 'fb-4',
    name: 'Lionel Messi',
    aliases: ['messi', 'leo messi', 'lionel messi'],
    nationality: 'Argentina',
    position: 'Extremo derecho / Mediapunta',
    leagueOrEra: 'LaLiga, Ligue 1 y MLS (leyenda en activo)',
    clubs: 'FC Barcelona, PSG, Inter Miami',
    nationalTeam: 'Selección de Argentina (campeón del mundo 2022)',
    trajectoryHint: 'Máximo ganador del Balón de Oro en la historia del fútbol.',
    playstyle: 'Control en corto inigualable, visión de pase, faltas y definición precisa con la zurda.',
    decoyOptions: ['Ángel Di María', 'Diego Maradona', 'Julián Álvarez'],
  },
  {
    id: 'fb-5',
    name: 'Cristiano Ronaldo',
    aliases: ['cristiano ronaldo', 'ronaldo', 'cr7'],
    nationality: 'Portugal',
    position: 'Delantero / Extremo',
    leagueOrEra: 'Premier, LaLiga, Serie A (leyenda en activo)',
    clubs: 'Sporting CP, Manchester United, Real Madrid, Juventus, Al-Nassr',
    nationalTeam: 'Selección de Portugal (campeón Euro 2016)',
    trajectoryHint: 'Máximo goleador histórico de la UEFA Champions League.',
    playstyle: 'Remate aéreo poderoso, potencia física, disparo lejano y mentalidad competitiva.',
    decoyOptions: ['Bruno Fernandes', 'Karim Benzema', 'Luis Figo'],
  },
  {
    id: 'fb-6',
    name: 'Rodri Hernández',
    aliases: ['rodri', 'rodrigo hernandez', 'rodri hernandez'],
    nationality: 'España',
    position: 'Pivote / Mediocentro defensivo',
    leagueOrEra: 'Premier League (actual)',
    clubs: 'Villarreal, Atlético de Madrid, Manchester City',
    nationalTeam: 'Selección de España (MVP Euro 2024)',
    trajectoryHint: 'Ganador del Balón de Oro 2024 y autor del gol en la final de Champions 2023.',
    playstyle: 'Equilibrio táctico perfecto, lectura de juego, pase seguro y disparo desde la frontal.',
    decoyOptions: ['Sergio Busquets', 'Martín Zubimendi', 'Declan Rice'],
  },
  {
    id: 'fb-7',
    name: 'Erling Haaland',
    aliases: ['haaland', 'erling haaland'],
    nationality: 'Noruega',
    position: 'Delantero centro',
    leagueOrEra: 'Premier League (actual)',
    clubs: 'Molde, RB Salzburgo, Borussia Dortmund, Manchester City',
    nationalTeam: 'Selección de Noruega',
    trajectoryHint: 'Batió el récord de goles en una sola temporada de Premier League en su primer año.',
    playstyle: 'Rematador voraz al primer toque, zancada potente y juego de área letal.',
    decoyOptions: ['Robert Lewandowski', 'Viktor Gyökeres', 'Harry Kane'],
  },
  {
    id: 'fb-8',
    name: 'Vinícius Júnior',
    aliases: ['vinicius', 'vinicius junior', 'vini jr', 'vini'],
    nationality: 'Brasil',
    position: 'Extremo izquierdo',
    leagueOrEra: 'LaLiga (actual)',
    clubs: 'Flamengo, Real Madrid',
    nationalTeam: 'Selección de Brasil',
    trajectoryHint: 'Marcó goles decisivos en dos finales de Champions League (2022 y 2024).',
    playstyle: 'Desborde constante en el uno contra uno, cambio de ritmo y desmarques profundos.',
    decoyOptions: ['Rodrygo', 'Neymar', 'Raphinha'],
  },
  {
    id: 'fb-9',
    name: 'Aitana Bonmatí',
    aliases: ['aitana', 'aitana bonmati', 'bonmati'],
    nationality: 'España',
    position: 'Centrocampista',
    leagueOrEra: 'Liga F (actual)',
    clubs: 'FC Barcelona',
    nationalTeam: 'Selección de España (campeona del mundo 2023)',
    trajectoryHint: 'Ganadora de múltiples Balones de Oro consecutivos y líder del centro del campo.',
    playstyle: 'Giro técnico en espacios reducidos, conducción elegante y llegada al área.',
    decoyOptions: ['Alexia Putellas', 'Salma Paralluelo', 'Caroline Graham Hansen'],
  },
  {
    id: 'fb-10',
    name: 'Pedri González',
    aliases: ['pedri', 'pedri gonzalez'],
    nationality: 'España',
    position: 'Centrocampista interior',
    leagueOrEra: 'LaLiga (actual)',
    clubs: 'UD Las Palmas, FC Barcelona',
    nationalTeam: 'Selección de España',
    trajectoryHint: 'Premio Golden Boy 2021 nacido en Tenerife.',
    playstyle: 'Pausa elegante, control orientado, visión entre líneas y trabajo sin balón.',
    decoyOptions: ['Gavi', 'Fabián Ruiz', 'Dani Olmo'],
  },
  {
    id: 'fb-11',
    name: 'Luka Modrić',
    aliases: ['modric', 'luka modric'],
    nationality: 'Croacia',
    position: 'Centrocampista',
    leagueOrEra: 'Premier y LaLiga (leyenda)',
    clubs: 'Dinamo Zagreb, Tottenham, Real Madrid',
    nationalTeam: 'Selección de Croacia (subcampeón mundial 2018)',
    trajectoryHint: 'Ganó el Balón de Oro en 2018 rompiendo una década de dominio de Messi y Cristiano.',
    playstyle: 'Pases con el exterior del pie, resistencia inagotable y dominio del ritmo.',
    decoyOptions: ['Toni Kroos', 'Ivan Rakitić', 'Mateo Kovačić'],
  },
  {
    id: 'fb-12',
    name: 'Andrés Iniesta',
    aliases: ['iniesta', 'andres iniesta'],
    nationality: 'España',
    position: 'Centrocampista',
    leagueOrEra: 'LaLiga (leyenda retirada)',
    clubs: 'FC Barcelona, Vissel Kobe, Emirates Club',
    nationalTeam: 'Selección de España (autor del gol del Mundial 2010)',
    trajectoryHint: 'Su volea en la prórroga de Johannesburgo dio a España su primera estrella.',
    playstyle: 'La croqueta como sello personal, serenidad bajo presión y fútbol asociativo.',
    decoyOptions: ['Xavi Hernández', 'David Silva', 'Cesc Fàbregas'],
  },
  {
    id: 'fb-13',
    name: 'Zinedine Zidane',
    aliases: ['zidane', 'zinedine zidane', 'zizou'],
    nationality: 'Francia',
    position: 'Mediapunta',
    leagueOrEra: 'Serie A y LaLiga (leyenda)',
    clubs: 'Cannes, Girondins, Juventus, Real Madrid',
    nationalTeam: 'Selección de Francia (campeón Mundial 1998 y Euro 2000)',
    trajectoryHint: 'Famoso por su volea en Glasgow 2002 y por ganar tres Champions seguidas como técnico.',
    playstyle: 'Elegancia absoluta, ruleta sobre el balón y control estético.',
    decoyOptions: ['Thierry Henry', 'Michel Platini', 'Karim Benzema'],
  },
  {
    id: 'fb-14',
    name: 'Bukayo Saka',
    aliases: ['saka', 'bukayo saka'],
    nationality: 'Inglaterra',
    position: 'Extremo derecho',
    leagueOrEra: 'Premier League (actual)',
    clubs: 'Arsenal',
    nationalTeam: 'Selección de Inglaterra',
    trajectoryHint: 'Canterano convertido en el gran referente y capitán ocasional del norte de Londres.',
    playstyle: 'Zurda precisa para centrar o disparar tras diagonal hacia dentro.',
    decoyOptions: ['Cole Palmer', 'Marcus Rashford', 'Phil Foden'],
  },
  {
    id: 'fb-15',
    name: 'Florian Wirtz',
    aliases: ['wirtz', 'florian wirtz'],
    nationality: 'Alemania',
    position: 'Mediapunta',
    leagueOrEra: 'Bundesliga (actual)',
    clubs: 'Bayer Leverkusen',
    nationalTeam: 'Selección de Alemania',
    trajectoryHint: 'Lideró una Bundesliga invicta histórica en la temporada 2023-24.',
    playstyle: 'Creatividad pura en tres cuartos de campo, asociaciones rápidas y toque sutil.',
    decoyOptions: ['Jamal Musiala', 'Kai Havertz', 'Julian Brandt'],
  },
  {
    id: 'fb-16',
    name: 'Mohamed Salah',
    aliases: ['salah', 'mohamed salah', 'mo salah'],
    nationality: 'Egipto',
    position: 'Extremo derecho',
    leagueOrEra: 'Premier League (actual)',
    clubs: 'Basilea, Chelsea, Fiorentina, AS Roma, Liverpool',
    nationalTeam: 'Selección de Egipto',
    trajectoryHint: 'Ha ganado múltiples Botas de Oro en Inglaterra jugando en Anfield.',
    playstyle: 'Diagonal veloz desde la banda derecha hacia su pierna izquierda letal.',
    decoyOptions: ['Sadio Mané', 'Riyad Mahrez', 'Luis Díaz'],
  },
  {
    id: 'fb-17',
    name: 'Lautaro Martínez',
    aliases: ['lautaro', 'lautaro martinez'],
    nationality: 'Argentina',
    position: 'Delantero centro',
    leagueOrEra: 'Serie A (actual)',
    clubs: 'Racing Club, Inter de Milán',
    nationalTeam: 'Selección de Argentina (máximo goleador Copa América 2024)',
    trajectoryHint: 'Capitán y goleador del conjunto nerazzurro.',
    playstyle: 'Presión intensa a los centrales, desmarque corto y remate potente.',
    decoyOptions: ['Julián Álvarez', 'Paulo Dybala', 'Victor Osimhen'],
  },
  {
    id: 'fb-18',
    name: 'Iker Casillas',
    aliases: ['casillas', 'iker casillas'],
    nationality: 'España',
    position: 'Portero',
    leagueOrEra: 'LaLiga (leyenda)',
    clubs: 'Real Madrid, FC Porto',
    nationalTeam: 'Selección de España (capitán campeón en 2008, 2010 y 2012)',
    trajectoryHint: 'Apodado el Santo, protagonizó paradas históricas en la final de Sudáfrica.',
    playstyle: 'Reflejos felinos en el mano a mano y agilidad bajo palos.',
    decoyOptions: ['Gianluigi Buffon', 'Thibaut Courtois', 'Víctor Valdés'],
  },
  {
    id: 'fb-19',
    name: 'Ronaldinho',
    aliases: ['ronaldinho', 'ronaldinho gaucho'],
    nationality: 'Brasil',
    position: 'Extremo izquierdo / Mediapunta',
    leagueOrEra: 'LaLiga y Serie A (leyenda)',
    clubs: 'Grêmio, PSG, FC Barcelona, AC Milan',
    nationalTeam: 'Selección de Brasil (campeón Mundial 2002)',
    trajectoryHint: 'Ganó el Balón de Oro en 2005 jugando con una eterna sonrisa.',
    playstyle: 'Elásticas, sombreros, pases sin mirar y faltas por debajo de la barrera.',
    decoyOptions: ['Kaká', 'Neymar', 'Ronaldo Nazário'],
  },
  {
    id: 'fb-20',
    name: 'Harry Kane',
    aliases: ['kane', 'harry kane'],
    nationality: 'Inglaterra',
    position: 'Delantero centro',
    leagueOrEra: 'Premier y Bundesliga (actual)',
    clubs: 'Tottenham Hotspur, Bayern Múnich',
    nationalTeam: 'Selección de Inglaterra (máximo goleador histórico)',
    trajectoryHint: 'Cambió Londres por Múnich tras convertirse en leyenda spur.',
    playstyle: 'Goleador completo capaz de bajar a recibir y lanzar cambios de orientación.',
    decoyOptions: ['Ollie Watkins', 'Robert Lewandowski', 'Declan Rice'],
  },
  {
    id: 'fb-21',
    name: 'Antoine Griezmann',
    aliases: ['griezmann', 'antoine griezmann'],
    nationality: 'Francia',
    position: 'Segundo delantero / Mediapunta',
    leagueOrEra: 'LaLiga (actual)',
    clubs: 'Real Sociedad, Atlético de Madrid, FC Barcelona',
    nationalTeam: 'Selección de Francia (campeón Mundial 2018)',
    trajectoryHint: 'Máximo goleador histórico del Atlético de Madrid.',
    playstyle: 'Sacrificio defensivo, juego al primer toque, visión y voleas con la zurda.',
    decoyOptions: ['Olivier Giroud', 'Julián Álvarez', 'Koke'],
  },
  {
    id: 'fb-22',
    name: 'Thibaut Courtois',
    aliases: ['courtois', 'thibaut courtois'],
    nationality: 'Bélgica',
    position: 'Portero',
    leagueOrEra: 'LaLiga y Premier (actual)',
    clubs: 'Genk, Atlético de Madrid, Chelsea, Real Madrid',
    nationalTeam: 'Selección de Bélgica',
    trajectoryHint: 'Fue MVP de la final de la Champions League 2022 en París.',
    playstyle: 'Envergadura cercana a los dos metros, dominio aéreo y paradas imposibles abajo.',
    decoyOptions: ['Jan Oblak', 'Marc-André ter Stegen', 'Alisson Becker'],
  },
  {
    id: 'fb-23',
    name: 'Robert Lewandowski',
    aliases: ['lewandowski', 'robert lewandowski'],
    nationality: 'Polonia',
    position: 'Delantero centro',
    leagueOrEra: 'Bundesliga y LaLiga (actual)',
    clubs: 'Lech Poznań, Borussia Dortmund, Bayern Múnich, FC Barcelona',
    nationalTeam: 'Selección de Polonia',
    trajectoryHint: 'Marcó cinco goles en apenas nueve minutos en la liga alemana.',
    playstyle: 'Colocación impecable dentro del área, juego de espaldas y eficacia letal.',
    decoyOptions: ['Erling Haaland', 'Karim Benzema', 'Luis Suárez'],
  },
  {
    id: 'fb-24',
    name: 'Kevin De Bruyne',
    aliases: ['de bruyne', 'kevin de bruyne', 'kdb'],
    nationality: 'Bélgica',
    position: 'Centrocampista',
    leagueOrEra: 'Premier League (actual)',
    clubs: 'Genk, Chelsea, Wolfsburgo, Manchester City',
    nationalTeam: 'Selección de Bélgica',
    trajectoryHint: 'Uno de los mayores asistentes de la historia moderna de la liga inglesa.',
    playstyle: 'Centros tensos con rosca milimétrica y golpeo seco con ambas piernas.',
    decoyOptions: ['Bernardo Silva', 'Martin Ødegaard', 'Bruno Fernandes'],
  },
  {
    id: 'fb-25',
    name: 'Alexia Putellas',
    aliases: ['alexia', 'alexia putellas', 'putellas'],
    nationality: 'España',
    position: 'Centrocampista / Mediapunta',
    leagueOrEra: 'Liga F (actual)',
    clubs: 'Espanyol, Levante, FC Barcelona',
    nationalTeam: 'Selección de España (campeona mundial 2023)',
    trajectoryHint: 'Primera futbolista española en ganar dos Balones de Oro (2021 y 2022).',
    playstyle: 'Visión de juego total, último pase y liderazgo en el vestuario.',
    decoyOptions: ['Aitana Bonmatí', 'Jenni Hermoso', 'Mariona Caldentey'],
  },
  {
    id: 'fb-26',
    name: 'Sergio Ramos',
    aliases: ['ramos', 'sergio ramos'],
    nationality: 'España',
    position: 'Defensa central',
    leagueOrEra: 'LaLiga (leyenda)',
    clubs: 'Sevilla FC, Real Madrid, PSG',
    nationalTeam: 'Selección de España (campeón Mundial 2010 y dos Eurocopas)',
    trajectoryHint: 'Autor del célebre cabezazo en el minuto 92:48 en Lisboa.',
    playstyle: 'Anticipación contundente, juego aéreo goleador y personalidad en grandes citas.',
    decoyOptions: ['Carles Puyol', 'Gerard Piqué', 'Pepe'],
  },
  {
    id: 'fb-27',
    name: 'Nico Williams',
    aliases: ['nico williams', 'nico'],
    nationality: 'España',
    position: 'Extremo izquierdo',
    leagueOrEra: 'LaLiga (actual)',
    clubs: 'Athletic Club',
    nationalTeam: 'Selección de España (marcó en la final de la Euro 2024)',
    trajectoryHint: 'Comparte vestuario en San Mamés con su hermano mayor Iñaki.',
    playstyle: 'Ambidiestro eléctrico en banda, bicicleta rápida y diagonales verticales.',
    decoyOptions: ['Lamine Yamal', 'Alejandro Garnacho', 'Rafael Leão'],
  },
  {
    id: 'fb-28',
    name: 'Diego Maradona',
    aliases: ['maradona', 'diego maradona'],
    nationality: 'Argentina',
    position: 'Mediapunta',
    leagueOrEra: 'Años 80 y 90 (leyenda eterna)',
    clubs: 'Argentinos Juniors, Boca Juniors, FC Barcelona, Nápoles',
    nationalTeam: 'Selección de Argentina (campeón Mundial 1986)',
    trajectoryHint: 'Dejó en el mismo partido de 1986 el Gol del Siglo y la Mano de Dios.',
    playstyle: 'Zurda mágica, conducción pegada al pie y fantasía pura.',
    decoyOptions: ['Pelé', 'Lionel Messi', 'Mario Kempes'],
  },
];

export interface CountryEntry {
  id: string;
  iso2: string;
  nameEs: string;
  aliases: string[];
  continent: string;
  capital: string;
  language: string;
  geographyClue: string;
  landmarkClue: string;
  colors: [string, string, string];
  decoyOptions: [string, string, string];
}

export const COUNTRIES_DATASET: CountryEntry[] = [
  {
    id: 'co-1',
    iso2: 'ES',
    nameEs: 'España',
    aliases: ['espana', 'spain'],
    continent: 'Europa',
    capital: 'Madrid',
    language: 'Español',
    geographyClue: 'Ocupa la mayor parte de la península ibérica entre el Atlántico y el Mediterráneo.',
    landmarkClue: 'Hogar de la Alhambra, el Museo del Prado y la Sagrada Familia.',
    colors: ['#C60B1E', '#FFC400', '#C60B1E'],
    decoyOptions: ['Portugal', 'Italia', 'México'],
  },
  {
    id: 'co-2',
    iso2: 'JP',
    nameEs: 'Japón',
    aliases: ['japon', 'japan'],
    continent: 'Asia',
    capital: 'Tokio',
    language: 'Japonés',
    geographyClue: 'Archipiélago volcánico en el océano Pacífico al este del continente asiático.',
    landmarkClue: 'Conocido por el monte Fuji, los trenes bala Shinkansen y Kioto.',
    colors: ['#FFFFFF', '#BC002D', '#FFFFFF'],
    decoyOptions: ['Corea del Sur', 'China', 'Tailandia'],
  },
  {
    id: 'co-3',
    iso2: 'BR',
    nameEs: 'Brasil',
    aliases: ['brasil', 'brazil'],
    continent: 'América del Sur',
    capital: 'Brasilia',
    language: 'Portugués',
    geographyClue: 'Es el país más extenso de Sudamérica y alberga la mayor parte de la Amazonía.',
    landmarkClue: 'Famoso por el Cristo Redentor, el carnaval de Río y el fútbol.',
    colors: ['#009C3B', '#FFDF00', '#002776'],
    decoyOptions: ['Argentina', 'Colombia', 'Portugal'],
  },
  {
    id: 'co-4',
    iso2: 'FR',
    nameEs: 'Francia',
    aliases: ['francia', 'france'],
    continent: 'Europa',
    capital: 'París',
    language: 'Francés',
    geographyClue: 'Se extiende desde el canal de la Mancha hasta los Pirineos y los Alpes.',
    landmarkClue: 'Alberga la Torre Eiffel, el Museo del Louvre y el Mont-Saint-Michel.',
    colors: ['#0055A4', '#FFFFFF', '#EF4135'],
    decoyOptions: ['Bélgica', 'Países Bajos', 'Italia'],
  },
  {
    id: 'co-5',
    iso2: 'IT',
    nameEs: 'Italia',
    aliases: ['italia', 'italy'],
    continent: 'Europa',
    capital: 'Roma',
    language: 'Italiano',
    geographyClue: 'Península con forma de bota bañada por el mar Mediterráneo.',
    landmarkClue: 'Cuna del Renacimiento, con el Coliseo, Venecia y Florencia.',
    colors: ['#009246', '#FFFFFF', '#CE2B37'],
    decoyOptions: ['Grecia', 'España', 'Hungría'],
  },
  {
    id: 'co-6',
    iso2: 'DE',
    nameEs: 'Alemania',
    aliases: ['alemania', 'germany', 'deutschland'],
    continent: 'Europa',
    capital: 'Berlín',
    language: 'Alemán',
    geographyClue: 'Situado en Europa central, atravesado por ríos como el Rin y el Elba.',
    landmarkClue: 'Destaca por la Puerta de Brandeburgo y la región alpina de Baviera.',
    colors: ['#111827', '#DD0000', '#FFCE00'],
    decoyOptions: ['Austria', 'Bélgica', 'Suiza'],
  },
  {
    id: 'co-7',
    iso2: 'AR',
    nameEs: 'Argentina',
    aliases: ['argentina'],
    continent: 'América del Sur',
    capital: 'Buenos Aires',
    language: 'Español',
    geographyClue: 'Abarca desde los Andes y la Pampa hasta la Patagonia y Tierra del Fuego.',
    landmarkClue: 'Tierra de las cataratas del Iguazú, el glaciar Perito Moreno y el tango.',
    colors: ['#74ACDF', '#FFFFFF', '#74ACDF'],
    decoyOptions: ['Uruguay', 'Chile', 'Paraguay'],
  },
  {
    id: 'co-8',
    iso2: 'MX',
    nameEs: 'México',
    aliases: ['mexico', 'mejico'],
    continent: 'América del Norte',
    capital: 'Ciudad de México',
    language: 'Español',
    geographyClue: 'Conecta Norteamérica y Centroamérica entre el Pacífico y el golfo homónimo.',
    landmarkClue: 'Hogar de Chichén Itzá, Teotihuacán y una gastronomía patrimonio cultural.',
    colors: ['#006847', '#FFFFFF', '#CE1126'],
    decoyOptions: ['Colombia', 'Perú', 'Italia'],
  },
  {
    id: 'co-9',
    iso2: 'GB',
    nameEs: 'Reino Unido',
    aliases: ['reino unido', 'inglaterra', 'uk', 'united kingdom', 'gran bretana'],
    continent: 'Europa',
    capital: 'Londres',
    language: 'Inglés',
    geographyClue: 'Estado insular formado por Gran Bretaña e Irlanda del Norte.',
    landmarkClue: 'Conocido por el Big Ben, Stonehenge y las tierras altas de Escocia.',
    colors: ['#012169', '#FFFFFF', '#C8102E'],
    decoyOptions: ['Irlanda', 'Estados Unidos', 'Canadá'],
  },
  {
    id: 'co-10',
    iso2: 'US',
    nameEs: 'Estados Unidos',
    aliases: ['estados unidos', 'eeuu', 'usa', 'united states'],
    continent: 'América del Norte',
    capital: 'Washington D. C.',
    language: 'Inglés',
    geographyClue: 'Tercer país más grande del mundo por superficie, con 50 estados.',
    landmarkClue: 'Alberga el Gran Cañón, la Estatua de la Libertad y el puente Golden Gate.',
    colors: ['#B22234', '#FFFFFF', '#3C3B6E'],
    decoyOptions: ['Canadá', 'Reino Unido', 'Australia'],
  },
  {
    id: 'co-11',
    iso2: 'CA',
    nameEs: 'Canadá',
    aliases: ['canada'],
    continent: 'América del Norte',
    capital: 'Ottawa',
    language: 'Inglés y Francés',
    geographyClue: 'Segundo país más grande del planeta, con la costa más larga del mundo.',
    landmarkClue: 'Su bandera lleva una hoja de arce roja y comparte las cataratas del Niágara.',
    colors: ['#FF0000', '#FFFFFF', '#FF0000'],
    decoyOptions: ['Estados Unidos', 'Suiza', 'Noruega'],
  },
  {
    id: 'co-12',
    iso2: 'EG',
    nameEs: 'Egipto',
    aliases: ['egipto', 'egypt'],
    continent: 'África',
    capital: 'El Cairo',
    language: 'Árabe',
    geographyClue: 'Une el noreste de África con Asia a través de la península del Sinaí y el río Nilo.',
    landmarkClue: 'Famoso por las pirámides de Guiza, la Esfinge y el valle de los Reyes.',
    colors: ['#CE1126', '#FFFFFF', '#111827'],
    decoyOptions: ['Marruecos', 'Jordania', 'Túnez'],
  },
  {
    id: 'co-13',
    iso2: 'MA',
    nameEs: 'Marruecos',
    aliases: ['marruecos', 'morocco'],
    continent: 'África',
    capital: 'Rabat',
    language: 'Árabe y Amazigh',
    geographyClue: 'Situado en el noroeste de África frente al estrecho de Gibraltar.',
    landmarkClue: 'Conocido por Marrakech, Chefchaouen y la cordillera del Atlas.',
    colors: ['#C1272D', '#006233', '#C1272D'],
    decoyOptions: ['Argelia', 'Túnez', 'Egipto'],
  },
  {
    id: 'co-14',
    iso2: 'AU',
    nameEs: 'Australia',
    aliases: ['australia'],
    continent: 'Oceanía',
    capital: 'Canberra',
    language: 'Inglés',
    geographyClue: 'País continente rodeado por los océanos Índico y Pacífico.',
    landmarkClue: 'Hogar de la Ópera de Sídney, la Gran Barrera de Coral y los canguros.',
    colors: ['#00008B', '#FFFFFF', '#FF0000'],
    decoyOptions: ['Nueva Zelanda', 'Reino Unido', 'Sudáfrica'],
  },
  {
    id: 'co-15',
    iso2: 'KR',
    nameEs: 'Corea del Sur',
    aliases: ['corea del sur', 'south korea', 'corea'],
    continent: 'Asia',
    capital: 'Seúl',
    language: 'Coreano',
    geographyClue: 'Ocupa la mitad meridional de la península de Corea en Asia oriental.',
    landmarkClue: 'Referente global en tecnología, palacios reales de Seúl y cultura K-pop.',
    colors: ['#FFFFFF', '#CD2E3A', '#0047A0'],
    decoyOptions: ['Japón', 'China', 'Vietnam'],
  },
  {
    id: 'co-16',
    iso2: 'PT',
    nameEs: 'Portugal',
    aliases: ['portugal'],
    continent: 'Europa',
    capital: 'Lisboa',
    language: 'Portugués',
    geographyClue: 'Situado en el extremo occidental de Europa frente al océano Atlántico.',
    landmarkClue: 'Célebre por el fado, los tranvías amarillos, Oporto y los pasteles de nata.',
    colors: ['#006600', '#FF0000', '#FFCC00'],
    decoyOptions: ['España', 'Brasil', 'Italia'],
  },
  {
    id: 'co-17',
    iso2: 'CO',
    nameEs: 'Colombia',
    aliases: ['colombia'],
    continent: 'América del Sur',
    capital: 'Bogotá',
    language: 'Español',
    geographyClue: 'Único país de Sudamérica con costas tanto en el Pacífico como en el Caribe.',
    landmarkClue: 'Famoso por su café de altura, Cartagena de Indias y el valle de Cocora.',
    colors: ['#FCD116', '#003893', '#CE1126'],
    decoyOptions: ['Ecuador', 'Venezuela', 'Perú'],
  },
  {
    id: 'co-18',
    iso2: 'PE',
    nameEs: 'Perú',
    aliases: ['peru'],
    continent: 'América del Sur',
    capital: 'Lima',
    language: 'Español',
    geographyClue: 'Combina costa desértica, cordillera andina y selva amazónica.',
    landmarkClue: 'Alberga Machu Picchu, el lago Titicaca y las líneas de Nazca.',
    colors: ['#D91023', '#FFFFFF', '#D91023'],
    decoyOptions: ['Bolivia', 'Chile', 'Ecuador'],
  },
  {
    id: 'co-19',
    iso2: 'NO',
    nameEs: 'Noruega',
    aliases: ['noruega', 'norway'],
    continent: 'Europa',
    capital: 'Oslo',
    language: 'Noruego',
    geographyClue: 'País escandinavo famoso por sus profundos fiordos en el Atlántico Norte.',
    landmarkClue: 'Uno de los mejores lugares del mundo para observar auroras boreales.',
    colors: ['#BA0C2F', '#FFFFFF', '#00205B'],
    decoyOptions: ['Suecia', 'Finlandia', 'Islandia'],
  },
  {
    id: 'co-20',
    iso2: 'GR',
    nameEs: 'Grecia',
    aliases: ['grecia', 'greece'],
    continent: 'Europa',
    capital: 'Atenas',
    language: 'Griego',
    geographyClue: 'Península balcánica rodeada de miles de islas en los mares Egeo y Jónico.',
    landmarkClue: 'Cuna de la democracia y los Juegos Olímpicos, con el Partenón y Santorini.',
    colors: ['#0D5EAF', '#FFFFFF', '#0D5EAF'],
    decoyOptions: ['Chipre', 'Italia', 'Turquía'],
  },
  {
    id: 'co-21',
    iso2: 'CH',
    nameEs: 'Suiza',
    aliases: ['suiza', 'switzerland'],
    continent: 'Europa',
    capital: 'Berna',
    language: 'Alemán, Francés e Italiano',
    geographyClue: 'País alpino sin salida al mar en el corazón de Europa.',
    landmarkClue: 'Bandera cuadrada roja con cruz blanca, famosa por sus Alpes y relojería.',
    colors: ['#FF0000', '#FFFFFF', '#FF0000'],
    decoyOptions: ['Austria', 'Dinamarca', 'Suecia'],
  },
  {
    id: 'co-22',
    iso2: 'IN',
    nameEs: 'India',
    aliases: ['india'],
    continent: 'Asia',
    capital: 'Nueva Delhi',
    language: 'Hindi e Inglés',
    geographyClue: 'Gran subcontinente del sur de Asia limitado al norte por el Himalaya.',
    landmarkClue: 'Hogar del Taj Mahal, Jaipur y el río Ganges.',
    colors: ['#FF9933', '#FFFFFF', '#138808'],
    decoyOptions: ['Pakistán', 'Nepal', 'Irlanda'],
  },
  {
    id: 'co-23',
    iso2: 'CL',
    nameEs: 'Chile',
    aliases: ['chile'],
    continent: 'América del Sur',
    capital: 'Santiago',
    language: 'Español',
    geographyClue: 'Larga y estrecha franja entre la cordillera de los Andes y el océano Pacífico.',
    landmarkClue: 'Alberga el desierto de Atacama, Torres del Paine y la isla de Pascua.',
    colors: ['#0039A6', '#FFFFFF', '#D52B1E'],
    decoyOptions: ['Argentina', 'Perú', 'Uruguay'],
  },
  {
    id: 'co-24',
    iso2: 'NL',
    nameEs: 'Países Bajos',
    aliases: ['paises bajos', 'holanda', 'netherlands'],
    continent: 'Europa',
    capital: 'Ámsterdam',
    language: 'Neerlandés',
    geographyClue: 'Gran parte de su territorio llano se encuentra por debajo del nivel del mar.',
    landmarkClue: 'Conocido por sus canales, bicicletas, campos de tulipanes y molinos.',
    colors: ['#AE1C28', '#FFFFFF', '#21468B'],
    decoyOptions: ['Luxemburgo', 'Francia', 'Bélgica'],
  },
  {
    id: 'co-25',
    iso2: 'SE',
    nameEs: 'Suecia',
    aliases: ['suecia', 'sweden'],
    continent: 'Europa',
    capital: 'Estocolmo',
    language: 'Sueco',
    geographyClue: 'País nórdico con miles de islas y extensos bosques boreales.',
    landmarkClue: 'Sede de los premios Nobel y famoso por el museo Vasa en Estocolmo.',
    colors: ['#006AA7', '#FECC02', '#006AA7'],
    decoyOptions: ['Noruega', 'Finlandia', 'Dinamarca'],
  },
  {
    id: 'co-26',
    iso2: 'TR',
    nameEs: 'Turquía',
    aliases: ['turquia', 'turkey', 'turkiye'],
    continent: 'Asia y Europa',
    capital: 'Ankara',
    language: 'Turco',
    geographyClue: 'País transcontinental unido por el estrecho del Bósforo entre Europa y Asia.',
    landmarkClue: 'Famoso por los globos de Capadocia, Estambul y Santa Sofía.',
    colors: ['#E30A17', '#FFFFFF', '#E30A17'],
    decoyOptions: ['Grecia', 'Egipto', 'Líbano'],
  },
  {
    id: 'co-27',
    iso2: 'PL',
    nameEs: 'Polonia',
    aliases: ['polonia', 'poland'],
    continent: 'Europa',
    capital: 'Varsovia',
    language: 'Polaco',
    geographyClue: 'Extensas llanuras entre el mar Báltico y los montes Cárpatos.',
    landmarkClue: 'Destaca por Cracovia, los montes Tatra y las minas de sal de Wieliczka.',
    colors: ['#FFFFFF', '#DC143C', '#FFFFFF'],
    decoyOptions: ['Austria', 'República Checa', 'Alemania'],
  },
  {
    id: 'co-28',
    iso2: 'IE',
    nameEs: 'Irlanda',
    aliases: ['irlanda', 'ireland'],
    continent: 'Europa',
    capital: 'Dublín',
    language: 'Inglés e Irlandés',
    geographyClue: 'Conocida como la isla esmeralda en el extremo occidental europeo.',
    landmarkClue: 'Famosa por los acantilados de Moher, la calzada del Gigante y Trinity College.',
    colors: ['#169B62', '#FFFFFF', '#FF883E'],
    decoyOptions: ['Reino Unido', 'Costa de Marfil', 'Italia'],
  },
  {
    id: 'co-29',
    iso2: 'HR',
    nameEs: 'Croacia',
    aliases: ['croacia', 'croatia'],
    continent: 'Europa',
    capital: 'Zagreb',
    language: 'Croata',
    geographyClue: 'Costa mediterránea salpicada de más de mil islas en el mar Adriático.',
    landmarkClue: 'Conocida por las murallas de Dubrovnik y los lagos de Plitvice.',
    colors: ['#FF0000', '#FFFFFF', '#171796'],
    decoyOptions: ['Eslovenia', 'Serbia', 'Grecia'],
  },
  {
    id: 'co-30',
    iso2: 'TH',
    nameEs: 'Tailandia',
    aliases: ['tailandia', 'thailand'],
    continent: 'Asia',
    capital: 'Bangkok',
    language: 'Tailandés',
    geographyClue: 'En el corazón del Sudeste Asiático, bañada por el golfo homónimo y el mar de Andamán.',
    landmarkClue: 'Reconocida por sus templos dorados, mercados flotantes y playas tropicales.',
    colors: ['#A51931', '#FFFFFF', '#2D2A4A'],
    decoyOptions: ['Vietnam', 'Malasia', 'Indonesia'],
  },
  {
    id: 'co-31',
    iso2: 'CR',
    nameEs: 'Costa Rica',
    aliases: ['costa rica'],
    continent: 'América Central',
    capital: 'San José',
    language: 'Español',
    geographyClue: 'Puente natural entre el mar Caribe y el océano Pacífico sin ejército propio.',
    landmarkClue: 'Famoso por el volcán Arenal, bosques nubosos y su enorme biodiversidad.',
    colors: ['#002B7F', '#FFFFFF', '#CE1126'],
    decoyOptions: ['Panamá', 'Colombia', 'Nicaragua'],
  },
  {
    id: 'co-32',
    iso2: 'ZA',
    nameEs: 'Sudáfrica',
    aliases: ['sudafrica', 'south africa'],
    continent: 'África',
    capital: 'Pretoria, Ciudad del Cabo y Bloemfontein',
    language: 'Inglés, Zulú y Xhosa',
    geographyClue: 'Ocupa el extremo sur del continente africano donde confluyen dos océanos.',
    landmarkClue: 'Hogar de la Montaña de la Mesa y el parque nacional Kruger.',
    colors: ['#007A4D', '#FFB612', '#DE3831'],
    decoyOptions: ['Kenia', 'Australia', 'Namibia'],
  },
];

export interface MostLikelyPrompt {
  id: string;
  category: string;
  text: string;
}

export const MOST_LIKELY_PROMPTS: MostLikelyPrompt[] = [
  { id: 'ml-1', category: 'Clase', text: '¿Quién es más probable que entregue una tarea un minuto antes de que cierre el plazo?' },
  { id: 'ml-2', category: 'Clase', text: '¿Quién es más probable que tenga los apuntes mejor organizados con colores y esquemas?' },
  { id: 'ml-3', category: 'Hábitos', text: '¿Quién es más probable que diga "solo cinco minutos más" y acabe estudiando dos horas?' },
  { id: 'ml-4', category: 'Amigos', text: '¿Quién es más probable que proponga un plan improvisado un viernes por la tarde?' },
  { id: 'ml-5', category: 'Viajes', text: '¿Quién es más probable que prepare un itinerario minuto a minuto antes de un viaje?' },
  { id: 'ml-6', category: 'Creatividad', text: '¿Quién es más probable que resuelva un acertijo antes que nadie del grupo?' },
  { id: 'ml-7', category: 'Clase', text: '¿Quién es más probable que se olvide del cargador del portátil justo antes de empezar?' },
  { id: 'ml-8', category: 'Ocio', text: '¿Quién es más probable que gane una partida de estrategia siendo súper silencioso?' },
  { id: 'ml-9', category: 'Amigos', text: '¿Quién es más probable que anime al grupo cuando todos están cansados?' },
  { id: 'ml-10', category: 'Hábitos', text: '¿Quién es más probable que tenga diez pestañas abiertas investigando una curiosidad al azar?' },
  { id: 'ml-11', category: 'Viajes', text: '¿Quién es más probable que pierda la noción del tiempo sacando fotos en una excursión?' },
  { id: 'ml-12', category: 'Clase', text: '¿Quién es más probable que recuerde exactamente qué dijo el profesor hace tres semanas?' },
  { id: 'ml-13', category: 'Ocio', text: '¿Quién es más probable que se ría primero en un reto donde no se puede reír?' },
  { id: 'ml-14', category: 'Amigos', text: '¿Quién es más probable que sepa una canción de cualquier época o género?' },
  { id: 'ml-15', category: 'Hábitos', text: '¿Quién es más probable que empiece a estudiar con música lo-fi y café o té al lado?' },
  { id: 'ml-16', category: 'Creatividad', text: '¿Quién es más probable que improvise la mejor presentación sin haberla ensayado?' },
  { id: 'ml-17', category: 'Viajes', text: '¿Quién es más probable que quiera probar el plato más exótico de la carta?' },
  { id: 'ml-18', category: 'Ocio', text: '¿Quién es más probable que convierta cualquier juego amistoso en una final mundial?' },
  { id: 'ml-19', category: 'Clase', text: '¿Quién es más probable que ayude a explicar un tema difícil la noche antes del examen?' },
  { id: 'ml-20', category: 'Amigos', text: '¿Quién es más probable que llegue primero al punto de encuentro y espere al resto?' },
  { id: 'ml-21', category: 'Hábitos', text: '¿Quién es más probable que use alarmas cada cinco minutos para despertarse?' },
  { id: 'ml-22', category: 'Creatividad', text: '¿Quién es más probable que invente una historia tan convincente en Verdad o Mentira que engañe a todos?' },
  { id: 'ml-23', category: 'Ocio', text: '¿Quién es más probable que recomiende una película o serie de la que nadie había oído hablar?' },
  { id: 'ml-24', category: 'Amigos', text: '¿Quién es más probable que conserve objetos o recuerdos de hace años perfectamente guardados?' },
  { id: 'ml-25', category: 'Clase', text: '¿Quién es más probable que encuentre un error en el enunciado del examen antes que el propio profesor?' },
  { id: 'ml-26', category: 'Viajes', text: '¿Quién es más probable que se oriente sin mapa en una ciudad que visita por primera vez?' },
  { id: 'ml-27', category: 'Hábitos', text: '¿Quién es más probable que tenga la mochila o el escritorio siempre impecablemente ordenados?' },
  { id: 'ml-28', category: 'Creatividad', text: '¿Quién es más probable que dibuje la pista más extraña en Dibuja y Adivina y aun así la acierten?' },
  { id: 'ml-29', category: 'Ocio', text: '¿Quién es más probable que conozca datos curiosos de geografía o fútbol cuando menos te lo esperas?' },
  { id: 'ml-30', category: 'Amigos', text: '¿Quién es más probable que organice el grupo de chat para que nadie falte a la quedada?' },
  { id: 'ml-31', category: 'Clase', text: '¿Quién es más probable que empiece a repasar dos semanas antes mientras los demás aún buscan los apuntes?' },
  { id: 'ml-32', category: 'Creatividad', text: '¿Quién es más probable que pase desapercibido cuando le toca ser el Impostor?' },
];

export interface TruthOrLiePrompt {
  id: string;
  mode: 'PERSONAL_SAFE' | 'CURIOSIDADES' | 'CULTURA_GENERAL' | 'SITUACIONES' | 'RAPIDAS';
  statement: string;
  isTrue: boolean;
  explanation: string;
}

export const TRUTH_OR_LIE_PROMPTS: TruthOrLiePrompt[] = [
  {
    id: 'tl-1',
    mode: 'CURIOSIDADES',
    statement: 'Los pulpos tienen tres corazones y su sangre es de color azul.',
    isTrue: true,
    explanation: 'Tienen dos corazones para las branquias y uno para el cuerpo, además de hemocianina rica en cobre.',
  },
  {
    id: 'tl-2',
    mode: 'CULTURA_GENERAL',
    statement: 'La Gran Muralla China puede verse claramente a simple vista desde la Luna.',
    isTrue: false,
    explanation: 'Es un mito extendido; desde la Luna no se distingue ninguna construcción humana a simple vista.',
  },
  {
    id: 'tl-3',
    mode: 'CURIOSIDADES',
    statement: 'Un día en el planeta Venus dura más que un año venusiano.',
    isTrue: true,
    explanation: 'Venus tarda unos 243 días terrestres en rotar sobre sí mismo y 225 en rodear al Sol.',
  },
  {
    id: 'tl-4',
    mode: 'CULTURA_GENERAL',
    statement: 'Sídney es la capital oficial de Australia.',
    isTrue: false,
    explanation: 'La capital de Australia es Canberra, elegida en 1908 como punto intermedio entre Sídney y Melbourne.',
  },
  {
    id: 'tl-5',
    mode: 'CURIOSIDADES',
    statement: 'La miel natural en un tarro hermético prácticamente nunca caduca.',
    isTrue: true,
    explanation: 'Su baja humedad y pH ácido impiden la proliferación de bacterias durante siglos.',
  },
  {
    id: 'tl-6',
    mode: 'CULTURA_GENERAL',
    statement: 'Albert Einstein recibió el Premio Nobel de Física por la Teoría de la Relatividad.',
    isTrue: false,
    explanation: 'Lo recibió en 1921 principalmente por explicar el efecto fotoeléctrico.',
  },
  {
    id: 'tl-7',
    mode: 'RAPIDAS',
    statement: 'El corazón de una ballena azul es tan grande como un coche pequeño.',
    isTrue: true,
    explanation: 'Puede pesar alrededor de 180 kilogramos y bombear miles de litros de sangre.',
  },
  {
    id: 'tl-8',
    mode: 'RAPIDAS',
    statement: 'Los humanos solo utilizamos el 10 % de nuestro cerebro.',
    isTrue: false,
    explanation: 'Las neuroimágenes demuestran que casi todo el cerebro está activo incluso realizando tareas cotidianas.',
  },
  {
    id: 'tl-9',
    mode: 'CURIOSIDADES',
    statement: 'En su juventud, la Torre Eiffel crece unos centímetros en verano por la dilatación del hierro.',
    isTrue: true,
    explanation: 'El calor expande su estructura metálica hasta unos 15 centímetros en días muy calurosos.',
  },
  {
    id: 'tl-10',
    mode: 'CULTURA_GENERAL',
    statement: 'Brasil es el único país de América donde el portugués es idioma oficial.',
    isTrue: true,
    explanation: 'Es el único Estado soberano lusófono en el continente americano.',
  },
  {
    id: 'tl-11',
    mode: 'SITUACIONES',
    statement: 'En Islandia no existen mosquitos en estado silvestre debido a sus bruscos cambios de temperatura.',
    isTrue: true,
    explanation: 'Los ciclos rápidos de congelación y deshielo impiden completar su ciclo larvario.',
  },
  {
    id: 'tl-12',
    mode: 'SITUACIONES',
    statement: 'El agua conduce electricidad igual de bien aunque sea 100 % pura sin minerales.',
    isTrue: false,
    explanation: 'El agua destilada pura es muy mal conductor; son las sales disueltas las que conducen la corriente.',
  },
  {
    id: 'tl-13',
    mode: 'PERSONAL_SAFE',
    statement: 'Alguna vez he preparado una lista de reproducción entera antes de empezar a estudiar.',
    isTrue: true,
    explanation: 'Afirmación elegida del banco rápido seguro (el presentador decide Verdad o Mentira si la personaliza).',
  },
  {
    id: 'tl-14',
    mode: 'RAPIDAS',
    statement: 'Los plátanos son botánicamente bayas, mientras que las fresas no lo son.',
    isTrue: true,
    explanation: 'En botánica, el plátano cumple la definición de baya y la fresa es un fruto agregado.',
  },
  {
    id: 'tl-15',
    mode: 'CULTURA_GENERAL',
    statement: 'La Universidad de Bolonia, fundada en 1088, está entre las más antiguas del mundo aún activas.',
    isTrue: true,
    explanation: 'Es considerada la universidad en funcionamiento continuo más antigua de Europa.',
  },
  {
    id: 'tl-16',
    mode: 'SITUACIONES',
    statement: 'El sonido viaja más rápido en el aire que bajo el agua.',
    isTrue: false,
    explanation: 'En el agua el sonido viaja más de cuatro veces más rápido porque sus moléculas están más juntas.',
  },
  {
    id: 'tl-17',
    mode: 'CURIOSIDADES',
    statement: 'Las huellas dactilares de un koala son casi idénticas a las de un ser humano.',
    isTrue: true,
    explanation: 'Incluso bajo microscopio electrónico, las crestas de sus dedos pueden confundirse con huellas humanas.',
  },
  {
    id: 'tl-18',
    mode: 'CULTURA_GENERAL',
    statement: 'El monte Everest sigue siendo la montaña más alta si medimos desde el fondo del océano hasta la cima.',
    isTrue: false,
    explanation: 'El Mauna Kea en Hawái supera los 10.000 metros desde su base en el lecho marino, aunque el Everest tiene mayor altitud sobre el nivel del mar.',
  },
  {
    id: 'tl-19',
    mode: 'RAPIDAS',
    statement: 'Las cebras tienen piel oscura debajo de su pelaje blanco y negro.',
    isTrue: true,
    explanation: 'Si se afeitara una cebra, su piel es fundamentalmente negra.',
  },
  {
    id: 'tl-20',
    mode: 'CURIOSIDADES',
    statement: 'El Oxford University Press existía antes de que se fundara el Imperio Azteca.',
    isTrue: true,
    explanation: 'La enseñanza en Oxford comenzó hacia 1096, siglos antes de la fundación de Tenochtitlán en 1325.',
  },
  {
    id: 'tl-21',
    mode: 'CULTURA_GENERAL',
    statement: 'Rusia abarca un solo continente por completo sin presencia territorial en Europa.',
    isTrue: false,
    explanation: 'Rusia es un país transcontinental con territorio tanto en Europa oriental como en Asia septentrional.',
  },
  {
    id: 'tl-22',
    mode: 'SITUACIONES',
    statement: 'El metal galio puede derretirse literalmente en la palma de tu mano.',
    isTrue: true,
    explanation: 'Su punto de fusión ronda los 29,8 °C, por debajo de la temperatura corporal humana.',
  },
  {
    id: 'tl-23',
    mode: 'RAPIDAS',
    statement: 'Los tiburones tienen más huesos en el cuerpo que los seres humanos.',
    isTrue: false,
    explanation: 'El esqueleto de los tiburones está formado por cartílago ligero en lugar de hueso rígido.',
  },
  {
    id: 'tl-24',
    mode: 'CURIOSIDADES',
    statement: 'Una nube cúmulo blanca promedio puede pesar cientos de toneladas.',
    isTrue: true,
    explanation: 'Contiene millones de diminutas gotas de agua suspendidas en grandes volúmenes de aire.',
  },
  {
    id: 'tl-25',
    mode: 'CULTURA_GENERAL',
    statement: 'El idioma más hablado del mundo por número de hablantes nativos es el inglés.',
    isTrue: false,
    explanation: 'Por hablantes nativos lidera el chino mandarín, seguido del español y después el inglés.',
  },
  {
    id: 'tl-26',
    mode: 'PERSONAL_SAFE',
    statement: 'Alguna vez he confundido la sala de examen o el aula el primer día de clase.',
    isTrue: true,
    explanation: 'Afirmación rápida personal: el presentador decide si es verdad o mentira.',
  },
  {
    id: 'tl-27',
    mode: 'SITUACIONES',
    statement: 'El agua caliente puede llegar a congelarse más rápido que el agua fría en determinadas condiciones.',
    isTrue: true,
    explanation: 'Se conoce como efecto Mpemba y depende de la evaporación, convección y enfriamiento previo.',
  },
  {
    id: 'tl-28',
    mode: 'RAPIDAS',
    statement: 'Las mariposas saborean las flores y hojas con receptores en sus patas.',
    isTrue: true,
    explanation: 'Al posarse sobre una planta, detectan azúcares y sustancias químicas mediante sensores en sus patas.',
  },
];

export function pickRandomItem<T>(arr: T[], excludeIndices: number[] = []): { item: T; index: number } {
  const candidates = arr
    .map((item, index) => ({ item, index }))
    .filter(({ index }) => !excludeIndices.includes(index));
  const pool = candidates.length > 0 ? candidates : arr.map((item, index) => ({ item, index }));
  return pool[Math.floor(Math.random() * pool.length)];
}

export function isValidPartyGameType(val: unknown): val is PartyGameType {
  return (
    val === 'IMPOSTOR' ||
    val === 'DRAW_GUESS' ||
    val === 'GUESS_PLAYER' ||
    val === 'GUESS_COUNTRY' ||
    val === 'MOST_LIKELY' ||
    val === 'TRUTH_OR_LIE'
  );
}

export interface RoomBlockSettings {
  roundsPerGame: number;
  currentGameRound: number;
  gameBlockNumber: number;
}

export function getRoomBlockSettings(settingsJson: unknown): RoomBlockSettings {
  const raw = (settingsJson && typeof settingsJson === 'object' ? settingsJson : {}) as Record<
    string,
    unknown
  >;
  const rpgRaw = Number(raw.roundsPerGame);
  const roundsPerGame =
    Number.isFinite(rpgRaw) && rpgRaw >= 1 ? Math.max(1, Math.min(6, Math.round(rpgRaw))) : 3;
  const cgrRaw = Number(raw.currentGameRound);
  const currentGameRound =
    Number.isFinite(cgrRaw) && cgrRaw >= 0 ? Math.max(0, Math.round(cgrRaw)) : 0;
  const gbnRaw = Number(raw.gameBlockNumber);
  const gameBlockNumber =
    Number.isFinite(gbnRaw) && gbnRaw >= 0 ? Math.max(0, Math.round(gbnRaw)) : 0;
  return { roundsPerGame, currentGameRound, gameBlockNumber };
}

export function computeNextRoundBlockState(params: {
  currentRound: number;
  currentGame: PartyGameType | null;
  gamePool: PartyGameType[];
  forcedGame?: PartyGameType;
  settingsJson: unknown;
}): {
  gameType: PartyGameType;
  roundsPerGame: number;
  currentGameRound: number;
  gameBlockNumber: number;
} {
  const meta = getRoomBlockSettings(params.settingsJson);
  const pool: PartyGameType[] = params.gamePool.length > 0 ? params.gamePool : ['IMPOSTOR'];
  const validForced =
    params.forcedGame && pool.includes(params.forcedGame)
      ? params.forcedGame
      : params.forcedGame && isValidPartyGameType(params.forcedGame)
      ? params.forcedGame
      : undefined;

  if (params.currentRound <= 0) {
    return {
      gameType: validForced || pool[0],
      roundsPerGame: meta.roundsPerGame,
      currentGameRound: 1,
      gameBlockNumber: 1,
    };
  }

  // Stay on the current game until all roundsPerGame rounds of this block are played (unless forced override)
  if (!validForced && params.currentGame && meta.currentGameRound < meta.roundsPerGame) {
    return {
      gameType: params.currentGame,
      roundsPerGame: meta.roundsPerGame,
      currentGameRound: meta.currentGameRound + 1,
      gameBlockNumber: Math.max(1, meta.gameBlockNumber),
    };
  }

  const nextBlockNumber = Math.max(1, meta.gameBlockNumber) + 1;
  let nextGame = validForced;
  if (!nextGame) {
    const curIdx = params.currentGame ? pool.indexOf(params.currentGame) : -1;
    const nextIdx = curIdx >= 0 ? (curIdx + 1) % pool.length : (nextBlockNumber - 1) % pool.length;
    nextGame = pool[nextIdx];
  }

  return {
    gameType: nextGame,
    roundsPerGame: meta.roundsPerGame,
    currentGameRound: 1,
    gameBlockNumber: nextBlockNumber,
  };
}
