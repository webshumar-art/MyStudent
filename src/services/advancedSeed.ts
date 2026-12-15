import { desc, eq, inArray, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  exchangeCategories,
  missions,
  profiles,
  qaEvents,
  qaQuestions,
  qaQuizCategories,
  qaQuizzes,
  seasonRewards,
  seasons,
} from '../db/schema.ts';

function svgDataUri(svgBody: string, bg1 = '#0f172a', bg2 = '#1e3a8a'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="640" height="360" rx="20" fill="url(#g)"/>
    ${svgBody}
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const TRIANGLE_SVG = svgDataUri(
  `<polygon points="160,280 480,280 160,80" fill="rgba(59,130,246,0.28)" stroke="#60a5fa" stroke-width="4"/>
   <rect x="160" y="254" width="26" height="26" fill="none" stroke="#93c5fd" stroke-width="3"/>
   <text x="122" y="185" fill="#e2e8f0" font-family="sans-serif" font-size="24" font-weight="bold">6 cm</text>
   <text x="300" y="314" fill="#e2e8f0" font-family="sans-serif" font-size="24" font-weight="bold">8 cm</text>
   <text x="345" y="165" fill="#fbbf24" font-family="sans-serif" font-size="26" font-weight="bold">h = ?</text>`,
  '#0f172a',
  '#1d4ed8'
);

const CELL_SVG = svgDataUri(
  `<ellipse cx="320" cy="180" rx="200" ry="125" fill="rgba(16,185,129,0.2)" stroke="#34d399" stroke-width="5"/>
   <circle cx="315" cy="175" r="54" fill="rgba(139,92,246,0.45)" stroke="#c4b5fd" stroke-width="3"/>
   <ellipse cx="430" cy="145" rx="34" ry="18" fill="rgba(245,158,11,0.55)" stroke="#fcd34d" stroke-width="3"/>
   <text x="418" y="115" fill="#fde68a" font-family="sans-serif" font-size="18" font-weight="bold">A</text>
   <text x="308" y="182" fill="#ede9fe" font-family="sans-serif" font-size="22" font-weight="bold">B</text>
   <text x="195" y="245" fill="#a7f3d0" font-family="sans-serif" font-size="18">¿Qué orgánulo marcado con A produce ATP?</text>`,
  '#064e3b',
  '#0f172a'
);

const OBSERVATION_GRID_SVG = svgDataUri(
  `<g font-family="sans-serif" font-weight="bold" text-anchor="middle">
     <rect x="70" y="55" width="110" height="110" rx="16" fill="#2563eb"/><text x="125" y="122" fill="#fff" font-size="40">7</text>
     <rect x="200" y="55" width="110" height="110" rx="16" fill="#10b981"/><text x="255" y="122" fill="#fff" font-size="40">14</text>
     <rect x="330" y="55" width="110" height="110" rx="16" fill="#f59e0b"/><text x="385" y="122" fill="#fff" font-size="40">21</text>
     <rect x="460" y="55" width="110" height="110" rx="16" fill="#8b5cf6"/><text x="515" y="122" fill="#fff" font-size="40">28</text>
     <rect x="135" y="195" width="110" height="110" rx="16" fill="#ec4899"/><text x="190" y="262" fill="#fff" font-size="40">35</text>
     <rect x="265" y="195" width="110" height="110" rx="16" fill="#06b6d4"/><text x="320" y="262" fill="#fff" font-size="40">42</text>
     <rect x="395" y="195" width="110" height="110" rx="16" fill="#ef4444"/><text x="450" y="262" fill="#fff" font-size="40">49</text>
   </g>`,
  '#1e1b4b',
  '#0f172a'
);

const MEMORY_CARDS_SVG = svgDataUri(
  `<g font-family="sans-serif" font-weight="bold" text-anchor="middle">
     <rect x="80" y="90" width="105" height="170" rx="14" fill="#1d4ed8" stroke="#93c5fd" stroke-width="3"/>
     <text x="132" y="165" fill="#fff" font-size="34">H₂O</text><text x="132" y="210" fill="#bfdbfe" font-size="16">1º</text>
     <rect x="205" y="90" width="105" height="170" rx="14" fill="#047857" stroke="#6ee7b7" stroke-width="3"/>
     <text x="257" y="165" fill="#fff" font-size="34">CO₂</text><text x="257" y="210" fill="#a7f3d0" font-size="16">2º</text>
     <rect x="330" y="90" width="105" height="170" rx="14" fill="#b45309" stroke="#fcd34d" stroke-width="3"/>
     <text x="382" y="165" fill="#fff" font-size="34">O₂</text><text x="382" y="210" fill="#fde68a" font-size="16">3º</text>
     <rect x="455" y="90" width="105" height="170" rx="14" fill="#7c3aed" stroke="#c4b5fd" stroke-width="3"/>
     <text x="507" y="165" fill="#fff" font-size="34">N₂</text><text x="507" y="210" fill="#ddd6fe" font-size="16">4º</text>
   </g>`,
  '#0f172a',
  '#312e81'
);

const CIRCUIT_SVG = svgDataUri(
  `<rect x="140" y="90" width="360" height="180" rx="18" fill="none" stroke="#38bdf8" stroke-width="5"/>
   <circle cx="140" cy="180" r="24" fill="#f59e0b"/>
   <text x="140" y="187" text-anchor="middle" fill="#0f172a" font-family="sans-serif" font-size="20" font-weight="bold">12V</text>
   <rect x="285" y="72" width="70" height="36" rx="8" fill="#6366f1" stroke="#c7d2fe" stroke-width="3"/>
   <text x="320" y="96" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="18" font-weight="bold">4 Ω</text>
   <text x="320" y="210" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="22" font-weight="bold">Ley de Ohm: I = V / R</text>`,
  '#0c4a6e',
  '#0f172a'
);

let structuralSeedDone = false;
let quizzesSeedDone = false;

export async function ensureAdvancedCatalogsSeeded() {
  if (!isDatabaseConfigured()) return;

  try {
    if (!structuralSeedDone) {
      // 1. Quiz Categories
      const qaCategories = [
        { slug: 'matematicas', name: 'Matemáticas', description: 'Álgebra, geometría, cálculo y lógica numérica.', icon: 'Calculator', color: '#2563EB', sortOrder: 1 },
        { slug: 'ciencias', name: 'Ciencias Naturales', description: 'Física, química y biología aplicada.', icon: 'Atom', color: '#10B981', sortOrder: 2 },
        { slug: 'historia', name: 'Historia', description: 'Civilizaciones, historia contemporánea y humanidades.', icon: 'Landmark', color: '#D97706', sortOrder: 3 },
        { slug: 'lengua', name: 'Lengua y Literatura', description: 'Gramática, comprensión lectora y autores universales.', icon: 'BookOpen', color: '#EC4899', sortOrder: 4 },
        { slug: 'ingles', name: 'Inglés', description: 'Vocabulario, gramática y expresiones académicas.', icon: 'Languages', color: '#6366F1', sortOrder: 5 },
        { slug: 'tecnologia', name: 'Tecnología e Informática', description: 'Programación, algoritmos, redes y lógica digital.', icon: 'Cpu', color: '#0EA5E9', sortOrder: 6 },
        { slug: 'geografia', name: 'Geografía', description: 'Planeta, climas, capitales y relieves.', icon: 'Globe2', color: '#14B8A6', sortOrder: 7 },
        { slug: 'arte-musica', name: 'Arte y Música', description: 'Movimientos artísticos, arquitectura e historia musical.', icon: 'Palette', color: '#F43F5E', sortOrder: 8 },
        { slug: 'logica', name: 'Lógica y Memoria', description: 'Retos visuales, secuencias y agilidad mental.', icon: 'Brain', color: '#8B5CF6', sortOrder: 9 },
        { slug: 'cultura-general', name: 'Cultura General', description: 'Desafíos transversales para partidas mixtas.', icon: 'Compass', color: '#0284C7', sortOrder: 10 },
      ];
      for (const cat of qaCategories) {
        await db.insert(qaQuizCategories).values(cat).onConflictDoNothing({ target: qaQuizCategories.slug });
      }

      // 2. 8 Quiz Arena Events
      const eventDefs = [
        { key: 'DOUBLE_POINTS', name: 'Puntos Dobles x2', description: 'Toda respuesta correcta en esta ronda suma el doble de puntos.', effectType: 'SCORE_MULTIPLIER', multiplier: '2.00', durationRounds: 1, configJson: { badge: 'x2', color: '#F59E0B' } },
        { key: 'SPEED_ROUND', name: 'Ronda Relámpago', description: 'Tiempo reducido a 10s con bonificación extra de velocidad.', effectType: 'SPEED_BOOST', multiplier: '1.50', durationRounds: 1, configJson: { overrideTimeSec: 10, color: '#0EA5E9' } },
        { key: 'MYSTERY_QUESTION', name: 'Pregunta Misteriosa', description: 'Enunciado sorpresa con recompensa oculta de +350 pts bonus.', effectType: 'MYSTERY_BONUS', multiplier: '1.25', durationRounds: 1, configJson: { flatBonus: 350, color: '#8B5CF6' } },
        { key: 'PERFECT_STREAK', name: 'Racha Perfecta', description: 'Quienes acierten con racha activa reciben +250 pts adicionales.', effectType: 'STREAK_AMPLIFY', multiplier: '1.40', durationRounds: 1, configJson: { streakBonusExtra: 250, color: '#EC4899' } },
        { key: 'TEAM_CHALLENGE', name: 'Desafío de Equipos', description: 'Si todos los miembros activos del equipo aciertan, el equipo gana +500 pts.', effectType: 'TEAM_SYNC', multiplier: '1.30', durationRounds: 1, configJson: { teamSweepBonus: 500, color: '#10B981' } },
        { key: 'FINAL_SHOWDOWN', name: 'Duelo Final', description: 'Última ronda decisiva con multiplicador x2.5 y máxima tensión.', effectType: 'FINAL_MULTIPLIER', multiplier: '2.50', durationRounds: 1, configJson: { color: '#EF4444' } },
        { key: 'MEMORY_FLASH', name: 'Destello de Memoria', description: 'Observa los detalles clave antes de que se oculten.', effectType: 'MEMORY_MODIFIER', multiplier: '1.50', durationRounds: 1, configJson: { revealMs: 3200, color: '#6366F1' } },
        { key: 'OBSERVATION_CHALLENGE', name: 'Reto de Observación', description: 'Inspección visual rápida: ¡cada detalle cuenta!', effectType: 'OBSERVATION_MODIFIER', multiplier: '1.50', durationRounds: 1, configJson: { color: '#14B8A6' } },
      ];
      for (const ev of eventDefs) {
        await db.insert(qaEvents).values(ev).onConflictDoNothing({ target: qaEvents.key });
      }

      // 3. Exchange Categories
      const exchangeCats = [
        { slug: 'apuntes-clase', name: 'Apuntes de Clase', description: 'Apuntes completos tomados y organizados por asignatura.', icon: 'FileText', color: '#2563EB', sortOrder: 1 },
        { slug: 'resumenes-esquemas', name: 'Resúmenes y Esquemas', description: 'Síntesis claras para repasar antes de exámenes.', icon: 'Layers', color: '#10B981', sortOrder: 2 },
        { slug: 'mapas-mentales', name: 'Mapas Mentales', description: 'Diagramas visuales y conexiones entre conceptos.', icon: 'Network', color: '#8B5CF6', sortOrder: 3 },
        { slug: 'ejercicios-resueltos', name: 'Ejercicios Resueltos', description: 'Prácticas paso a paso y problemas comentados.', icon: 'CheckSquare', color: '#F59E0B', sortOrder: 4 },
        { slug: 'examenes-practica', name: 'Exámenes de Práctica', description: 'Simulacros y colecciones de preguntas tipo test.', icon: 'ClipboardCheck', color: '#EF4444', sortOrder: 5 },
        { slug: 'presentaciones', name: 'Presentaciones y Flashcards', description: 'Diapositivas y tarjetas de estudio reutilizables.', icon: 'Presentation', color: '#0EA5E9', sortOrder: 6 },
        { slug: 'quizzes-interactivos', name: 'Quizzes de Quiz Arena', description: 'Quizzes públicos listos para jugar o estudiar.', icon: 'Gamepad2', color: '#EC4899', sortOrder: 7 },
        { slug: 'plantillas-guias', name: 'Plantillas y Guías', description: 'Rúbricas, guías de laboratorio y material complementario.', icon: 'BookMarked', color: '#14B8A6', sortOrder: 8 },
      ];
      for (const cat of exchangeCats) {
        await db.insert(exchangeCategories).values(cat).onConflictDoNothing({ target: exchangeCategories.slug });
      }

      // 4. Seasons (ensure at least one active + upcoming season with tier rewards)
      const now = new Date();
      const existingSeasons = await db.select().from(seasons);
      let activeSeason = existingSeasons.find((s) => s.status === 'ACTIVE');

      if (existingSeasons.length === 0) {
        const startsAt = new Date(now.getTime() - 7 * 86400000);
        const endsAt = new Date(now.getTime() + 45 * 86400000);
        const levelsConfig = Array.from({ length: 10 }, (_, idx) => ({
          level: idx + 1,
          requiredPoints: idx * 250,
          label: `Nivel ${idx + 1}`,
        }));

        const [createdActive] = await db
          .insert(seasons)
          .values({
            slug: 'season-1-horizonte-academico',
            name: 'Temporada 1 · Horizonte Académico',
            description: 'Supera misiones dinámicas, compite en Quiz Arena y comparte recursos en la biblioteca para desbloquear recompensas exclusivas.',
            themeKey: 'cobalt-aurora',
            startsAt,
            endsAt,
            status: 'ACTIVE',
            isPaused: false,
            rewardsConfig: {
              top1: { xp: 500, coins: 250 },
              top2: { xp: 320, coins: 160 },
              top3: { xp: 200, coins: 100 },
              participant: { xp: 60, coins: 30 },
            },
            levelsConfig,
            specialEventsJson: [
              { title: 'Semana Quiz Arena', description: '+25% puntos de temporada al jugar partidas multijugador', multiplier: 1.25 },
              { title: 'Biblioteca Colaborativa', description: 'Bono de temporada por cada recurso aprobado', bonusPoints: 30 },
            ],
          })
          .onConflictDoNothing({ target: seasons.slug })
          .returning();

        activeSeason = createdActive || activeSeason;

        await db
          .insert(seasons)
          .values({
            slug: 'season-2-cumbre-del-saber',
            name: 'Temporada 2 · Cumbre del Saber',
            description: 'Próxima temporada competitiva con nuevos desafíos de lógica, ciencia y trabajo en equipo.',
            themeKey: 'emerald-prism',
            startsAt: new Date(endsAt.getTime() + 86400000),
            endsAt: new Date(endsAt.getTime() + 61 * 86400000),
            status: 'UPCOMING',
            levelsConfig,
            rewardsConfig: {
              top1: { xp: 550, coins: 280 },
              top2: { xp: 350, coins: 180 },
              top3: { xp: 220, coins: 110 },
              participant: { xp: 70, coins: 35 },
            },
          })
          .onConflictDoNothing({ target: seasons.slug });
      }

      if (!activeSeason) {
        const refreshed = await db.select().from(seasons).where(eq(seasons.status, 'ACTIVE')).limit(1);
        activeSeason = refreshed[0];
      }

      if (activeSeason) {
        const rewardDefs = [
          {
            seasonId: activeSeason.id,
            tierLevel: 1,
            requiredPoints: 100,
            title: 'Insignia Horizonte S1',
            description: 'Insignia conmemorativa de inicio en la Temporada 1.',
            rewardType: 'BADGE',
            rewardSlug: 's1-badge-horizonte',
            coinAmount: 20,
            xpAmount: 30,
            previewData: { icon: 'Compass', color: '#2563EB', label: 'Horizonte S1' },
          },
          {
            seasonId: activeSeason.id,
            tierLevel: 2,
            requiredPoints: 250,
            title: 'Marco Cristal Cobalto',
            description: 'Marco luminoso azul zafiro para tu avatar en salas y perfil.',
            rewardType: 'FRAME',
            rewardSlug: 's1-frame-cobalt-crystal',
            coinAmount: 25,
            xpAmount: 40,
            previewData: { ringClass: 'ring-2 ring-sky-400 ring-offset-2', accent: '#0EA5E9' },
          },
          {
            seasonId: activeSeason.id,
            tierLevel: 3,
            requiredPoints: 500,
            title: 'Título: Explorador Curioso',
            description: 'Título exclusivo visible en tu tarjeta de perfil y Quiz Arena.',
            rewardType: 'TITLE',
            rewardSlug: 's1-title-explorador',
            coinAmount: 35,
            xpAmount: 50,
            previewData: { titleText: 'Explorador Curioso', accent: '#6366F1' },
          },
          {
            seasonId: activeSeason.id,
            tierLevel: 4,
            requiredPoints: 800,
            title: 'Avatar Búho Astral',
            description: 'Compañero animado especial para las pistas de Quiz Arena.',
            rewardType: 'AVATAR',
            rewardSlug: 's1-avatar-astral-owl',
            coinAmount: 40,
            xpAmount: 65,
            previewData: { avatarId: 'astral-owl', color: '#6366F1' },
          },
          {
            seasonId: activeSeason.id,
            tierLevel: 5,
            requiredPoints: 1150,
            title: 'Fondo Aurora Boreal',
            description: 'Fondo estacional premium para tu tarjeta y portfolio.',
            rewardType: 'CARD_BG',
            rewardSlug: 's1-bg-aurora',
            coinAmount: 50,
            xpAmount: 80,
            previewData: { gradient: 'from-blue-600/20 via-indigo-500/15 to-emerald-500/20', accent: '#3B82F6' },
          },
          {
            seasonId: activeSeason.id,
            tierLevel: 6,
            requiredPoints: 1550,
            title: 'Accesorio Corona de Enfoque',
            description: 'Accesorio visual dorado para tu personaje en partidas.',
            rewardType: 'ACCESSORY',
            rewardSlug: 's1-acc-focus-crown',
            coinAmount: 65,
            xpAmount: 100,
            previewData: { accessory: 'crown', color: '#F59E0B' },
          },
          {
            seasonId: activeSeason.id,
            tierLevel: 7,
            requiredPoints: 2000,
            title: 'Título: Estratega de Temporada',
            description: 'Reconocimiento máximo de constancia en Temporada 1.',
            rewardType: 'TITLE',
            rewardSlug: 's1-title-estratega',
            coinAmount: 100,
            xpAmount: 140,
            previewData: { titleText: 'Estratega S1', accent: '#F59E0B' },
          },
        ];
        for (const r of rewardDefs) {
          await db
            .insert(seasonRewards)
            .values(r)
            .onConflictDoNothing({ target: [seasonRewards.seasonId, seasonRewards.tierLevel, seasonRewards.rewardSlug] });
        }
      }

      // 5. Dynamic Missions across all categories
      const dynamicMissionDefs = [
        {
          slug: 'quiz-arena-play-1',
          title: 'Primera partida en Quiz Arena',
          description: 'Completa una partida multijugador en cualquier modo de Quiz Arena hoy.',
          frequency: 'DAILY',
          actionType: 'PLAY_QUIZ_ARENA',
          targetCount: 1,
          xpReward: 45,
          coinReward: 15,
          category: 'QUIZ_ARENA',
          icon: 'Gamepad2',
          seasonId: activeSeason?.id || null,
        },
        {
          slug: 'quiz-arena-win-weekly',
          title: 'Podio semanal en Quiz Arena',
          description: 'Gana 2 partidas o queda en top 2 en Quiz Arena esta semana.',
          frequency: 'WEEKLY',
          actionType: 'WIN_QUIZ_ARENA',
          targetCount: 2,
          xpReward: 120,
          coinReward: 35,
          category: 'QUIZ_ARENA',
          icon: 'Trophy',
          seasonId: activeSeason?.id || null,
        },
        {
          slug: 'quiz-arena-streak-5',
          title: 'Mente en racha',
          description: 'Consigue una racha de 5 aciertos seguidos en Quiz Arena.',
          frequency: 'SEASONAL',
          actionType: 'QUIZ_ARENA_STREAK',
          targetCount: 1,
          xpReward: 140,
          coinReward: 40,
          category: 'SEASONAL',
          icon: 'Flame',
          seasonId: activeSeason?.id || null,
        },
        {
          slug: 'exchange-share-resource',
          title: 'Aporte a la biblioteca',
          description: 'Publica un recurso educativo válido en Resource Exchange.',
          frequency: 'WEEKLY',
          actionType: 'PUBLISH_RESOURCE',
          targetCount: 1,
          xpReward: 90,
          coinReward: 25,
          category: 'COMMUNITY',
          icon: 'Share2',
          seasonId: activeSeason?.id || null,
        },
        {
          slug: 'exchange-rate-resource',
          title: 'Curador de calidad',
          description: 'Valora o guarda en colección 2 recursos útiles de la comunidad.',
          frequency: 'DAILY',
          actionType: 'RATE_OR_SAVE_RESOURCE',
          targetCount: 2,
          xpReward: 35,
          coinReward: 12,
          category: 'COMMUNITY',
          icon: 'BookmarkCheck',
          seasonId: activeSeason?.id || null,
        },
        {
          slug: 'portfolio-build-project',
          title: 'Constructor de Portfolio',
          description: 'Añade un proyecto académico o trabajo verificado a tu Portfolio.',
          frequency: 'SPECIAL',
          actionType: 'UPDATE_PORTFOLIO',
          targetCount: 1,
          xpReward: 80,
          coinReward: 25,
          category: 'ACADEMIC',
          icon: 'Briefcase',
          seasonId: null,
        },
        {
          slug: 'seasonal-study-focus-5',
          title: 'Maratón de temporada',
          description: 'Completa 5 sesiones de estudio enfocadas durante esta temporada.',
          frequency: 'SEASONAL',
          actionType: 'STUDY_SESSION',
          targetCount: 5,
          xpReward: 180,
          coinReward: 50,
          category: 'SEASONAL',
          icon: 'Timer',
          seasonId: activeSeason?.id || null,
        },
        {
          slug: 'event-quiz-creator',
          title: 'Creador de desafíos',
          description: 'Publica un quiz propio en Quiz Arena para que otros jueguen.',
          frequency: 'EVENT',
          actionType: 'PUBLISH_QUIZ',
          targetCount: 1,
          xpReward: 110,
          coinReward: 30,
          category: 'EVENT',
          icon: 'Sparkles',
          seasonId: activeSeason?.id || null,
        },
      ];

      for (const m of dynamicMissionDefs) {
        await db.insert(missions).values(m).onConflictDoNothing({ target: missions.slug });
      }

      structuralSeedDone = true;
    }

    // 6. Seed Official Quizzes once at least one profile exists to serve as official creator
    if (!quizzesSeedDone) {
      const [{ value: officialCount }] = await db
        .select({ value: sql<number>`count(*)` })
        .from(qaQuizzes)
        .where(eq(qaQuizzes.isOfficial, true));

      if (Number(officialCount || 0) >= 6) {
        quizzesSeedDone = true;
        return;
      }

      const staffOrFirst = await db
        .select({ id: profiles.id, role: profiles.role })
        .from(profiles)
        .orderBy(desc(profiles.role), profiles.createdAt)
        .limit(10);

      const officialAuthor =
        staffOrFirst.find((p) => p.role === 'SUPERADMIN' || p.role === 'ADMIN') || staffOrFirst[0];

      if (!officialAuthor) {
        // Wait until first user profile is created
        return;
      }

      const cats = await db.select().from(qaQuizCategories);
      const catBySlug = new Map(cats.map((c) => [c.slug, c.id]));

      const officialQuizzes: Array<{
        slug: string;
        categorySlug: string;
        title: string;
        description: string;
        subject: string;
        educationLevel: string;
        tags: string[];
        questions: Array<{
          questionType: string;
          prompt: string;
          explanation: string;
          imageUrl?: string;
          options: Array<{ id: string; text: string }>;
          correctAnswer: Record<string, unknown>;
          revealMs?: number;
          timeLimitSec?: number;
          difficulty?: string;
        }>;
      }> = [
        {
          slug: 'official-math-olympiad',
          categorySlug: 'matematicas',
          title: 'Desafío de Matemáticas Aplicadas',
          description: 'Geometría, álgebra rápida, sucesiones y cálculo mental con todos los tipos de preguntas.',
          subject: 'Matemáticas',
          educationLevel: 'ESO / Bachillerato',
          tags: ['álgebra', 'geometría', 'pitágoras', 'lógica'],
          questions: [
            {
              questionType: 'IMAGE_QUIZ',
              prompt: 'Observa el triángulo rectángulo de catetos 6 cm y 8 cm. ¿Cuánto mide la hipotenusa h?',
              explanation: 'Por el teorema de Pitágoras: h = √(6² + 8²) = √(36 + 64) = √100 = 10 cm.',
              imageUrl: TRIANGLE_SVG,
              options: [
                { id: 'a', text: '10 cm' },
                { id: 'b', text: '12 cm' },
                { id: 'c', text: '14 cm' },
                { id: 'd', text: '9 cm' },
              ],
              correctAnswer: { optionId: 'a' },
              difficulty: 'EASY',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: 'Si 3x - 7 = 14, ¿cuál es el valor de x?',
              explanation: '3x = 14 + 7 = 21, por tanto x = 21 / 3 = 7.',
              options: [
                { id: 'a', text: '5' },
                { id: 'b', text: '7' },
                { id: 'c', text: '8' },
                { id: 'd', text: '6' },
              ],
              correctAnswer: { optionId: 'b' },
              difficulty: 'EASY',
            },
            {
              questionType: 'TRUE_FALSE',
              prompt: 'La suma de los ángulos interiores de cualquier triángulo plano es siempre 180 grados.',
              explanation: 'Verdadero: en geometría euclidiana todo triángulo suma 180° en sus ángulos internos.',
              options: [
                { id: 'true', text: 'Verdadero' },
                { id: 'false', text: 'Falso' },
              ],
              correctAnswer: { optionId: 'true' },
              difficulty: 'EASY',
            },
            {
              questionType: 'SEQUENCE',
              prompt: 'Ordena estos números de menor a mayor según su valor real.',
              explanation: '0.25 < 1/3 (0.333...) < 0.5 < 3/4 (0.75).',
              options: [
                { id: 's1', text: '0,25' },
                { id: 's2', text: '1/3' },
                { id: 's3', text: '0,5' },
                { id: 's4', text: '3/4' },
              ],
              correctAnswer: { order: ['s1', 's2', 's3', 's4'] },
              timeLimitSec: 25,
              difficulty: 'MEDIUM',
            },
            {
              questionType: 'OBSERVATION',
              prompt: 'Mira la tabla de múltiplos de 7 en la imagen. ¿Qué número aparece en el recuadro morado?',
              explanation: 'El recuadro morado superior derecho contiene el 28 (7 × 4).',
              imageUrl: OBSERVATION_GRID_SVG,
              options: [
                { id: 'a', text: '21' },
                { id: 'b', text: '28' },
                { id: 'c', text: '35' },
                { id: 'd', text: '49' },
              ],
              correctAnswer: { optionId: 'b' },
              revealMs: 4000,
              difficulty: 'MEDIUM',
            },
            {
              questionType: 'SHORT_ANSWER',
              prompt: '¿Cuál es el área (en cm²) de un cuadrado cuyo perímetro mide 24 cm?',
              explanation: 'Cada lado mide 24 / 4 = 6 cm, por lo que su área es 6 × 6 = 36 cm².',
              options: [],
              correctAnswer: { accepted: ['36', '36 cm2', '36 cm²'] },
              timeLimitSec: 25,
              difficulty: 'MEDIUM',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: '¿Qué porcentaje representa la fracción 3/5?',
              explanation: '3 dividido entre 5 es 0.60, equivalente al 60%.',
              options: [
                { id: 'a', text: '45%' },
                { id: 'b', text: '55%' },
                { id: 'c', text: '60%' },
                { id: 'd', text: '75%' },
              ],
              correctAnswer: { optionId: 'c' },
              difficulty: 'EASY',
            },
            {
              questionType: 'TRUE_FALSE',
              prompt: 'El número 1 es considerado un número primo por definición moderna.',
              explanation: 'Falso: un número primo tiene exactamente dos divisores positivos distintos (1 y él mismo). El 1 solo tiene uno.',
              options: [
                { id: 'true', text: 'Verdadero' },
                { id: 'false', text: 'Falso' },
              ],
              correctAnswer: { optionId: 'false' },
              difficulty: 'MEDIUM',
            },
          ],
        },
        {
          slug: 'official-science-lab',
          categorySlug: 'ciencias',
          title: 'Laboratorio de Ciencias y Física',
          description: 'Biología celular, química elemental, circuitos y leyes físicas en acción.',
          subject: 'Ciencias Naturales',
          educationLevel: 'ESO / Bachillerato',
          tags: ['biología', 'química', 'física', 'célula'],
          questions: [
            {
              questionType: 'IMAGE_QUIZ',
              prompt: 'Según el esquema de la célula eucariota, ¿qué orgánulo está señalado con la letra A?',
              explanation: 'La mitocondria (A) genera ATP mediante la respiración celular.',
              imageUrl: CELL_SVG,
              options: [
                { id: 'a', text: 'Mitocondria' },
                { id: 'b', text: 'Ribosoma' },
                { id: 'c', text: 'Lisosoma' },
                { id: 'd', text: 'Vacuola' },
              ],
              correctAnswer: { optionId: 'a' },
              difficulty: 'EASY',
            },
            {
              questionType: 'MEMORY',
              prompt: 'Memoriza el orden de las 4 tarjetas químicas que aparecieron en pantalla. ¿Cuál estaba en 3.ª posición?',
              explanation: 'El orden era H₂O (1º), CO₂ (2º), O₂ (3º) y N₂ (4º).',
              imageUrl: MEMORY_CARDS_SVG,
              options: [
                { id: 'a', text: 'H₂O' },
                { id: 'b', text: 'CO₂' },
                { id: 'c', text: 'O₂' },
                { id: 'd', text: 'N₂' },
              ],
              correctAnswer: { optionId: 'c' },
              revealMs: 3500,
              difficulty: 'MEDIUM',
            },
            {
              questionType: 'IMAGE_QUIZ',
              prompt: 'En el circuito de la imagen (12 V y resistencia de 4 Ω), ¿cuál es la intensidad de corriente I?',
              explanation: 'Aplicando la Ley de Ohm: I = V / R = 12 V / 4 Ω = 3 Amperios.',
              imageUrl: CIRCUIT_SVG,
              options: [
                { id: 'a', text: '2 A' },
                { id: 'b', text: '3 A' },
                { id: 'c', text: '4 A' },
                { id: 'd', text: '48 A' },
              ],
              correctAnswer: { optionId: 'b' },
              difficulty: 'MEDIUM',
            },
            {
              questionType: 'SEQUENCE',
              prompt: 'Ordena las etapas del ciclo del agua desde la superficie hacia el retorno.',
              explanation: 'Evaporación → Condensación → Precipitación → Escorrentía/Infiltración.',
              options: [
                { id: 'w1', text: 'Evaporación' },
                { id: 'w2', text: 'Condensación' },
                { id: 'w3', text: 'Precipitación' },
                { id: 'w4', text: 'Escorrentía' },
              ],
              correctAnswer: { order: ['w1', 'w2', 'w3', 'w4'] },
              timeLimitSec: 25,
              difficulty: 'EASY',
            },
            {
              questionType: 'SHORT_ANSWER',
              prompt: '¿Cuál es el símbolo químico del sodio en la tabla periódica?',
              explanation: 'Proviene del latín natrium: Na.',
              options: [],
              correctAnswer: { accepted: ['na'] },
              difficulty: 'EASY',
            },
            {
              questionType: 'TRUE_FALSE',
              prompt: 'Las plantas realizan la fotosíntesis principalmente en los cloroplastos.',
              explanation: 'Verdadero: la clorofila contenida en los cloroplastos capta la energía lumínica.',
              options: [
                { id: 'true', text: 'Verdadero' },
                { id: 'false', text: 'Falso' },
              ],
              correctAnswer: { optionId: 'true' },
              difficulty: 'EASY',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: '¿Qué planeta del Sistema Solar tiene la mayor masa?',
              explanation: 'Júpiter es el gigante gaseoso más masivo del Sistema Solar.',
              options: [
                { id: 'a', text: 'Saturno' },
                { id: 'b', text: 'Urano' },
                { id: 'c', text: 'Júpiter' },
                { id: 'd', text: 'Neptuno' },
              ],
              correctAnswer: { optionId: 'c' },
              difficulty: 'EASY',
            },
          ],
        },
        {
          slug: 'official-world-history',
          categorySlug: 'historia',
          title: 'Crónicas de la Historia Universal',
          description: 'De la Antigüedad al siglo XX: cronología, hitos y civilizaciones clave.',
          subject: 'Historia',
          educationLevel: 'ESO / Bachillerato',
          tags: ['historia', 'cronología', 'civilizaciones'],
          questions: [
            {
              questionType: 'SEQUENCE',
              prompt: 'Ordena cronológicamente estas grandes etapas históricas (de la más antigua a la más reciente).',
              explanation: 'Edad Antigua → Edad Media → Edad Moderna → Edad Contemporánea.',
              options: [
                { id: 'h1', text: 'Edad Antigua' },
                { id: 'h2', text: 'Edad Media' },
                { id: 'h3', text: 'Edad Moderna' },
                { id: 'h4', text: 'Edad Contemporánea' },
              ],
              correctAnswer: { order: ['h1', 'h2', 'h3', 'h4'] },
              difficulty: 'EASY',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: '¿En qué ciudad italiana comenzó principalmente el Renacimiento en el siglo XIV-XV?',
              explanation: 'Florencia fue la cuna del Humanismo y del primer Renacimiento italiano.',
              options: [
                { id: 'a', text: 'Florencia' },
                { id: 'b', text: 'Nápoles' },
                { id: 'c', text: 'Turín' },
                { id: 'd', text: 'Verona' },
              ],
              correctAnswer: { optionId: 'a' },
              difficulty: 'EASY',
            },
            {
              questionType: 'SHORT_ANSWER',
              prompt: '¿En qué año se produjo la Revolución Francesa (toma de la Bastilla)?',
              explanation: 'El 14 de julio de 1789 marcó el inicio de la Revolución Francesa.',
              options: [],
              correctAnswer: { accepted: ['1789'] },
              difficulty: 'EASY',
            },
            {
              questionType: 'TRUE_FALSE',
              prompt: 'La imprenta de tipos móviles moderna en Europa fue perfeccionada por Johannes Gutenberg.',
              explanation: 'Verdadero: alrededor de 1440 revolucionó la difusión del conocimiento.',
              options: [
                { id: 'true', text: 'Verdadero' },
                { id: 'false', text: 'Falso' },
              ],
              correctAnswer: { optionId: 'true' },
              difficulty: 'EASY',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: '¿Qué civilización construyó Machu Picchu en los Andes?',
              explanation: 'Machu Picchu fue construida por el Imperio Inca en el siglo XV.',
              options: [
                { id: 'a', text: 'Maya' },
                { id: 'b', text: 'Azteca' },
                { id: 'c', text: 'Inca' },
                { id: 'd', text: 'Olmeca' },
              ],
              correctAnswer: { optionId: 'c' },
              difficulty: 'EASY',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: '¿Cuál fue el tratado que puso fin formalmente a la Primera Guerra Mundial en 1919?',
              explanation: 'El Tratado de Versalles fue firmado el 28 de junio de 1919.',
              options: [
                { id: 'a', text: 'Tratado de Tordesillas' },
                { id: 'b', text: 'Tratado de Versalles' },
                { id: 'c', text: 'Paz de Westfalia' },
                { id: 'd', text: 'Tratado de Utrecht' },
              ],
              correctAnswer: { optionId: 'b' },
              difficulty: 'MEDIUM',
            },
          ],
        },
        {
          slug: 'official-language-lit',
          categorySlug: 'lengua',
          title: 'Maestro de Lengua y Literatura',
          description: 'Ortografía, figuras retóricas, sintaxis y grandes obras literarias.',
          subject: 'Lengua y Literatura',
          educationLevel: 'ALL',
          tags: ['gramática', 'literatura', 'ortografía'],
          questions: [
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: '¿Qué figura literaria consiste en atribuir cualidades humanas a objetos o animales?',
              explanation: 'La personificación o prosopopeya atribuye rasgos humanos a seres inanimados.',
              options: [
                { id: 'a', text: 'Metáfora' },
                { id: 'b', text: 'Hipérbole' },
                { id: 'c', text: 'Personificación' },
                { id: 'd', text: 'Anáfora' },
              ],
              correctAnswer: { optionId: 'c' },
              difficulty: 'EASY',
            },
            {
              questionType: 'TRUE_FALSE',
              prompt: 'La palabra "exámenes" lleva tilde porque es esdrújula.',
              explanation: 'Verdadero: todas las palabras esdrújulas (acentuadas en la antepenúltima sílaba) llevan tilde.',
              options: [
                { id: 'true', text: 'Verdadero' },
                { id: 'false', text: 'Falso' },
              ],
              correctAnswer: { optionId: 'true' },
              difficulty: 'EASY',
            },
            {
              questionType: 'SHORT_ANSWER',
              prompt: '¿Quién escribió "Don Quijote de la Mancha"? (Apellido completo)',
              explanation: 'Miguel de Cervantes Saavedra publicó la primera parte en 1605.',
              options: [],
              correctAnswer: { accepted: ['cervantes', 'miguel de cervantes', 'miguel de cervantes saavedra'] },
              difficulty: 'EASY',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: '¿Cuál de estas palabras es un adverbio de tiempo?',
              explanation: '"Ayer" indica cuándo ocurre la acción verbal.',
              options: [
                { id: 'a', text: 'Rápido' },
                { id: 'b', text: 'Ayer' },
                { id: 'c', text: 'Bastante' },
                { id: 'd', text: 'Quizá' },
              ],
              correctAnswer: { optionId: 'b' },
              difficulty: 'EASY',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: 'Un soneto clásico español está compuesto por:',
              explanation: 'Dos cuartetos y dos tercetos de versos endecasílabos (14 versos en total).',
              options: [
                { id: 'a', text: '14 versos: dos cuartetos y dos tercetos' },
                { id: 'b', text: '10 versos octosílabos' },
                { id: 'c', text: '12 versos alejandrinos' },
                { id: 'd', text: '8 versos de arte menor' },
              ],
              correctAnswer: { optionId: 'a' },
              difficulty: 'MEDIUM',
            },
            {
              questionType: 'TRUE_FALSE',
              prompt: 'Un hiato ocurre cuando dos vocales juntas se pronuncian en sílabas diferentes.',
              explanation: 'Verdadero: por ejemplo, en "pa-ís" o "a-é-re-o".',
              options: [
                { id: 'true', text: 'Verdadero' },
                { id: 'false', text: 'Falso' },
              ],
              correctAnswer: { optionId: 'true' },
              difficulty: 'EASY',
            },
          ],
        },
        {
          slug: 'official-english-sprint',
          categorySlug: 'ingles',
          title: 'English Academic Sprint',
          description: 'Grammar, idioms, phrasal verbs y comprensión precisa en inglés.',
          subject: 'Inglés',
          educationLevel: 'ALL',
          tags: ['english', 'grammar', 'vocabulary'],
          questions: [
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: 'Choose the correct form: "If she ___ harder, she would pass the exam."',
              explanation: 'Second conditional uses Past Simple in the if-clause: "studied".',
              options: [
                { id: 'a', text: 'studies' },
                { id: 'b', text: 'studied' },
                { id: 'c', text: 'will study' },
                { id: 'd', text: 'studying' },
              ],
              correctAnswer: { optionId: 'b' },
              difficulty: 'MEDIUM',
            },
            {
              questionType: 'SHORT_ANSWER',
              prompt: 'Write the past participle of the irregular verb "write".',
              explanation: 'write → wrote → written.',
              options: [],
              correctAnswer: { accepted: ['written'] },
              difficulty: 'EASY',
            },
            {
              questionType: 'TRUE_FALSE',
              prompt: '"Library" in English means "librería" (a shop where you buy books).',
              explanation: 'False! "Library" means biblioteca; a shop is a "bookshop" or "bookstore".',
              options: [
                { id: 'true', text: 'True' },
                { id: 'false', text: 'False' },
              ],
              correctAnswer: { optionId: 'false' },
              difficulty: 'EASY',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: 'What does the phrasal verb "look forward to" express?',
              explanation: 'It means to feel excited and pleased about something that is going to happen.',
              options: [
                { id: 'a', text: 'Esperar con ilusión' },
                { id: 'b', text: 'Buscar en un diccionario' },
                { id: 'c', text: 'Rendirse pronto' },
                { id: 'd', text: 'Mirar hacia atrás' },
              ],
              correctAnswer: { optionId: 'a' },
              difficulty: 'EASY',
            },
            {
              questionType: 'SEQUENCE',
              prompt: 'Order the words to form a grammatically correct question.',
              explanation: '"How long have you been studying?"',
              options: [
                { id: 'e1', text: 'How long' },
                { id: 'e2', text: 'have you' },
                { id: 'e3', text: 'been' },
                { id: 'e4', text: 'studying?' },
              ],
              correctAnswer: { order: ['e1', 'e2', 'e3', 'e4'] },
              difficulty: 'MEDIUM',
            },
          ],
        },
        {
          slug: 'official-tech-logic',
          categorySlug: 'tecnologia',
          title: 'Informática, Redes y Lógica Digital',
          description: 'Binario, algoritmos, seguridad web y arquitectura de computadores.',
          subject: 'Tecnología',
          educationLevel: 'ALL',
          tags: ['informática', 'binario', 'algoritmos', 'web'],
          questions: [
            {
              questionType: 'SHORT_ANSWER',
              prompt: '¿Qué valor decimal representa el número binario 1010?',
              explanation: '1×8 + 0×4 + 1×2 + 0×1 = 10.',
              options: [],
              correctAnswer: { accepted: ['10'] },
              difficulty: 'EASY',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: '¿Cuál es la complejidad temporal promedio de la búsqueda binaria en un arreglo ordenado?',
              explanation: 'Divide el espacio de búsqueda a la mitad en cada paso: O(log n).',
              options: [
                { id: 'a', text: 'O(1)' },
                { id: 'b', text: 'O(log n)' },
                { id: 'c', text: 'O(n)' },
                { id: 'd', text: 'O(n²)' },
              ],
              correctAnswer: { optionId: 'b' },
              difficulty: 'MEDIUM',
            },
            {
              questionType: 'TRUE_FALSE',
              prompt: 'HTTPS utiliza cifrado TLS para proteger la comunicación entre navegador y servidor.',
              explanation: 'Verdadero: garantiza confidencialidad e integridad en tránsito.',
              options: [
                { id: 'true', text: 'Verdadero' },
                { id: 'false', text: 'Falso' },
              ],
              correctAnswer: { optionId: 'true' },
              difficulty: 'EASY',
            },
            {
              questionType: 'SEQUENCE',
              prompt: 'Ordena las unidades de almacenamiento digital de menor a mayor tamaño.',
              explanation: 'Byte → Kilobyte → Megabyte → Gigabyte.',
              options: [
                { id: 't1', text: 'Byte' },
                { id: 't2', text: 'Kilobyte (KB)' },
                { id: 't3', text: 'Megabyte (MB)' },
                { id: 't4', text: 'Gigabyte (GB)' },
              ],
              correctAnswer: { order: ['t1', 't2', 't3', 't4'] },
              difficulty: 'EASY',
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              prompt: '¿Qué protocolo traduce nombres de dominio como mystudent.app en direcciones IP?',
              explanation: 'DNS (Domain Name System) resuelve nombres legibles a direcciones IP.',
              options: [
                { id: 'a', text: 'FTP' },
                { id: 'b', text: 'SMTP' },
                { id: 'c', text: 'DNS' },
                { id: 'd', text: 'SSH' },
              ],
              correctAnswer: { optionId: 'c' },
              difficulty: 'EASY',
            },
            {
              questionType: 'OBSERVATION',
              prompt: 'Observa la rejilla numérica: ¿de qué color era el recuadro con el número 35?',
              explanation: 'En la fila inferior, el 35 estaba en el recuadro rosa/magenta.',
              imageUrl: OBSERVATION_GRID_SVG,
              options: [
                { id: 'a', text: 'Azul' },
                { id: 'b', text: 'Rosa / Magenta' },
                { id: 'c', text: 'Verde' },
                { id: 'd', text: 'Naranja' },
              ],
              correctAnswer: { optionId: 'b' },
              revealMs: 3800,
              difficulty: 'MEDIUM',
            },
          ],
        },
      ];

      for (const qz of officialQuizzes) {
        const existing = await db
          .select({ id: qaQuizzes.id })
          .from(qaQuizzes)
          .where(eq(qaQuizzes.slug, qz.slug))
          .limit(1);
        if (existing.length > 0) continue;

        const [createdQuiz] = await db
          .insert(qaQuizzes)
          .values({
            slug: qz.slug,
            creatorId: officialAuthor.id,
            categoryId: catBySlug.get(qz.categorySlug) || null,
            title: qz.title,
            description: qz.description,
            subject: qz.subject,
            educationLevel: qz.educationLevel,
            isOfficial: true,
            visibility: 'PUBLIC',
            status: 'PUBLISHED',
            tagsJson: qz.tags,
            defaultTimeSec: 20,
            powerupsEnabled: true,
          })
          .onConflictDoNothing({ target: qaQuizzes.slug })
          .returning();

        if (createdQuiz) {
          for (let i = 0; i < qz.questions.length; i++) {
            const q = qz.questions[i];
            await db.insert(qaQuestions).values({
              quizId: createdQuiz.id,
              position: i,
              questionType: q.questionType,
              prompt: q.prompt,
              explanation: q.explanation,
              imageUrl: q.imageUrl || null,
              optionsJson: q.options,
              correctAnswerJson: q.correctAnswer,
              revealMs: q.revealMs ?? 3500,
              timeLimitSec: q.timeLimitSec ?? 20,
              difficulty: q.difficulty ?? 'MEDIUM',
              pointsBase: 800,
            });
          }
        }
      }

      // Verify seeded count
      const [{ value: finalCount }] = await db
        .select({ value: sql<number>`count(*)` })
        .from(qaQuizzes)
        .where(inArray(qaQuizzes.slug, officialQuizzes.map((x) => x.slug)));
      if (Number(finalCount || 0) >= 6) {
        quizzesSeedDone = true;
      }
    }
  } catch (error) {
    console.error('Error seeding advanced catalogs:', error);
  }
}
