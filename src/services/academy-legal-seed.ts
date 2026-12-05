import { eq, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  academyLessons,
  academyModules,
  academyPracticeQuestions,
  legalDocumentVersions,
  legalDocuments,
  moderationPolicies,
  type AcademyDiagramSpec,
} from '../db/schema.ts';
import { ensureLegalPlaceholderRow } from './privacy-legal.ts';

interface LessonSeed {
  slug: string;
  title: string;
  summary: string;
  linkedFeatureKey: string;
  estimatedMinutes: number;
  displayOrder: number;
  contentMarkdown: string;
  examples: Array<{ title: string; scenario: string; steps: string[] }>;
  diagramSpec: AcademyDiagramSpec;
  glossary: Array<{ term: string; definition: string }>;
  reviewQuestions: Array<{ question: string; keyAnswer: string }>;
}

interface ModuleSeed {
  slug: string;
  moduleNumber: number;
  title: string;
  description: string;
  category: string;
  targetAudience: 'ALL' | 'MODERATOR' | 'ADMIN';
  estimatedMinutes: number;
  linkedFeatureKeys: string[];
  displayOrder: number;
  lessons: LessonSeed[];
  practiceQuestions: Array<{
    slug: string;
    questionType: 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'CASE_STUDY';
    prompt: string;
    scenarioContext: string;
    options: Array<{ id: string; text: string }>;
    correctOptionIds: string[];
    explanation: string;
    displayOrder: number;
  }>;
}

const ACADEMY_MODULES_SEED: ModuleSeed[] = [
  {
    slug: 'mod-1-introduccion',
    moduleNumber: 1,
    title: 'Módulo 1 · Introducción a MyStudent',
    description:
      'Qué es MyStudent, cómo se organiza la plataforma por roles, cómo funciona el acceso y onboarding de 6 pasos, y cómo leer el panel principal.',
    category: 'FUNDAMENTOS',
    targetAudience: 'ALL',
    estimatedMinutes: 25,
    linkedFeatureKeys: ['landing', 'auth-onboarding', 'dashboard', 'roles'],
    displayOrder: 1,
    lessons: [
      {
        slug: 'm1-l1-que-es-mystudent',
        title: 'Propósito educativo y arquitectura general de MyStudent',
        summary:
          'Conoce las áreas reales que integran MyStudent: organización académica, comunidad controlada, gamificación educativa y protección de cuentas.',
        linkedFeatureKey: 'dashboard',
        estimatedMinutes: 8,
        displayOrder: 1,
        contentMarkdown:
          'MyStudent es una plataforma educativa gratuita diseñada para ayudar al alumnado a organizar asignaturas, tareas, exámenes, calendario, horario, sesiones de estudio y apuntes, combinando herramientas de estudio personal con colaboración controlada en clases y grupos.\n\nToda la plataforma separa estrictamente tus datos académicos privados (tareas, notas, calificaciones, recordatorios y progreso en Academy) de tu perfil público básico en comunidad. Ninguna función depende de pagos ni de suscripciones ni de publicidad.',
        examples: [
          {
            title: 'Flujo diario de un estudiante',
            scenario: 'Al iniciar sesión tras completar el onboarding, el estudiante entra en el Panel Principal.',
            steps: [
              'Revisa las tareas próximas y exámenes de la semana en el Dashboard.',
              'Abre el módulo de Estudio para iniciar una sesión cronometrada asociada a una asignatura.',
              'Consulta apuntes privados o comparte un archivo específico solo con su clase.',
            ],
          },
          {
            title: 'Separación entre ámbito privado y colaborativo',
            scenario: 'Un compañero visita tu perfil desde el directorio o una clase.',
            steps: [
              'Solo ve tu nombre de usuario/perfil público permitido, nivel y logros destacados.',
              'Nunca puede ver tus calificaciones, tareas pendientes, fecha de nacimiento ni correo.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Capas funcionales de MyStudent',
          kind: 'layers',
          nodes: [
            { id: '1', label: 'Área Privada Académica', detail: 'Asignaturas, tareas, exámenes, notas, estudio y progreso propio' },
            { id: '2', label: 'Área Colaborativa', detail: 'Clases, grupos, amistades, mensajería y apuntes compartidos' },
            { id: '3', label: 'Motivación y Hábitos', detail: 'XP, rachas reales, Study Coins, misiones, logros y Santuario 3D' },
            { id: '4', label: 'Seguridad, Legal y Gobierno', detail: 'RLS en PostgreSQL, moderación, Centro Legal y Staff Recruitment' },
          ],
        },
        glossary: [
          { term: 'Datos académicos privados', definition: 'Información de tareas, exámenes, calificaciones, estudio y apuntes que solo pertenece al estudiante salvo compartición explícita.' },
          { term: 'RLS (Row Level Security)', definition: 'Políticas de seguridad a nivel de fila en PostgreSQL/Supabase que impiden leer registros ajenos sin permiso.' },
          { term: 'Onboarding', definition: 'Proceso inicial guiado de 6 pasos para configurar perfil, nivel educativo, asignaturas, horario e invitaciones.' },
        ],
        reviewQuestions: [
          {
            question: '¿Pueden otros compañeros de tu clase ver tus calificaciones o tareas personales?',
            keyAnswer: 'No. Las calificaciones, tareas, exámenes y apuntes privados son estrictamente personales salvo compartición expresa de un apunte.',
          },
          {
            question: '¿Existen funciones de pago o suscripciones dentro de MyStudent?',
            keyAnswer: 'No. Toda la plataforma es gratuita y los Study Coins solo se obtienen mediante actividad académica real.',
          },
        ],
      },
      {
        slug: 'm1-l2-roles-y-permisos',
        title: 'Sistema de roles: STUDENT, MODERATOR, ADMIN y SUPERADMIN',
        summary:
          'Comprende qué responsabilidades y límites tiene cada rol en MyStudent sin privilegios arbitrarios.',
        linkedFeatureKey: 'roles',
        estimatedMinutes: 8,
        displayOrder: 2,
        contentMarkdown:
          'MyStudent opera con cuatro roles definidos en base de datos y verificados en servidor mediante `requireRole` y políticas SQL:\n\n- **STUDENT**: acceso completo a herramientas académicas, comunidad, gamificación, Academy, Centro Legal y postulación a Staff cuando cumple requisitos.\n- **MODERATOR**: gestiona reportes comunitarios, acciones de moderación de convivencia, apelaciones autorizadas y tickets de soporte asignados. No puede editar documentos legales ni asignar roles ni editar Academy salvo permiso explícito (`can_edit_academy`).\n- **ADMIN**: administra configuración general, seguridad, analíticas sin PII, reclutamiento, Centro Legal y supervisión del sistema.\n- **SUPERADMIN**: máxima autoridad técnica para gestionar administradores y políticas críticas de plataforma.',
        examples: [
          {
            title: 'Límite de acceso de un moderador',
            scenario: 'Un usuario con rol MODERATOR entra al Centro de Control.',
            steps: [
              'Visualiza Moderación, Soporte y sus permisos asignados.',
              'No puede cambiar roles de otros usuarios ni alterar la configuración legal ni los borradores jurídicos.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Jerarquía y separación de responsabilidades',
          kind: 'matrix',
          nodes: [
            { id: '1', label: 'STUDENT', detail: 'Uso académico, social, gamificación, Academy y derechos ARCO+', role: 'Base' },
            { id: '2', label: 'MODERATOR', detail: 'Reportes, convivencia, soporte y apoyo de revisión si está autorizado', role: 'Convivencia' },
            { id: '3', label: 'ADMIN', detail: 'Gobierno, reclutamiento, analíticas agregadas, Academy CMS y Legal', role: 'Gestión' },
            { id: '4', label: 'SUPERADMIN', detail: 'Alta/baja de administradores, permisos globales y supervisión final', role: 'Dirección' },
          ],
        },
        glossary: [
          { term: 'Mínimo privilegio', definition: 'Principio por el que cada usuario y miembro del staff solo accede a los recursos necesarios para su función.' },
          { term: 'Audit Log', definition: 'Registro en `admin_logs` que documenta quién realizó una acción sensible, sobre qué entidad y cuándo.' },
        ],
        reviewQuestions: [
          {
            question: '¿Puede un MODERATOR ascenderse a ADMIN o modificar documentos legales?',
            keyAnswer: 'No. Los cambios de rol y la edición/publicación legal están restringidos a ADMIN y SUPERADMIN.',
          },
        ],
      },
      {
        slug: 'm1-l3-acceso-onboarding-dashboard',
        title: 'Registro, verificación, Onboarding de 6 pasos y Panel Principal',
        summary:
          'Recorrido práctico por el alta de cuenta, aceptación legal inicial, onboarding persistente y lectura del Dashboard.',
        linkedFeatureKey: 'auth-onboarding',
        estimatedMinutes: 9,
        displayOrder: 3,
        contentMarkdown:
          'Al crear una cuenta en MyStudent mediante Supabase Auth, el usuario revisa los borradores/documentos legales aplicables, confirma su edad conforme a las reglas vigentes (el alta de menores de 14 años permanece desactivada hasta que exista procedimiento validado) y sincroniza su perfil.\n\nDespués completa el Onboarding incremental de 6 pasos: (1) identidad académica y username único, (2) nivel educativo y curso, (3) asignaturas iniciales, (4) bloques del horario semanal, (5) unión opcional por código de invitación, y (6) confirmación final. El progreso se guarda en servidor tras cada paso.',
        examples: [
          {
            title: 'Retomar onboarding interrumpido',
            scenario: 'Un estudiante cierra el navegador en el paso 3.',
            steps: [
              'Al volver a iniciar sesión, `GET /api/auth/onboarding/state` recupera sus asignaturas y el paso actual.',
              'Continúa exactamente desde el paso 3 sin perder datos.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Flujo de entrada a MyStudent',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'Registro / Login', detail: 'Supabase Auth + comprobación de cuenta activa y edad' },
            { id: '2', label: 'Aceptación Legal', detail: 'Registro versionado en user_acceptances' },
            { id: '3', label: 'Onboarding 6 pasos', detail: 'Perfil, curso, asignaturas, horario e invitaciones' },
            { id: '4', label: 'Dashboard Activo', detail: 'Resumen en tiempo real de tareas, exámenes y racha' },
          ],
        },
        glossary: [
          { term: 'Username único', definition: 'Identificador de 3 a 24 caracteres en minúsculas, números o guion bajo que distingue al usuario en búsquedas.' },
          { term: 'Consentimiento versionado', definition: 'Registro exacto de qué versión de documento aceptó un usuario y en qué fecha.' },
        ],
        reviewQuestions: [
          {
            question: '¿Qué ocurre si un estudiante sale de la aplicación en mitad del onboarding?',
            keyAnswer: 'El estado se guarda paso a paso en base de datos para reanudar sin pérdida de progreso.',
          },
        ],
      },
    ],
    practiceQuestions: [
      {
        slug: 'prac-m1-q1',
        questionType: 'SINGLE_CHOICE',
        prompt: '¿Qué información de un estudiante NO se muestra públicamente en el directorio ni a otros compañeros?',
        scenarioContext: 'Revisión de privacidad básica en MyStudent.',
        options: [
          { id: 'a', text: 'Sus calificaciones académicas, tareas privadas y fecha de nacimiento' },
          { id: 'b', text: 'Su nombre de usuario y nivel' },
          { id: 'c', text: 'Su marco de avatar equipado' },
          { id: 'd', text: 'Sus logros destacados elegidos' },
        ],
        correctOptionIds: ['a'],
        explanation: 'Las calificaciones, tareas, exámenes, fecha de nacimiento y correo son privados y nunca se exponen en perfiles públicos.',
        displayOrder: 1,
      },
      {
        slug: 'prac-m1-q2',
        questionType: 'TRUE_FALSE',
        prompt: 'Un usuario con rol MODERATOR puede editar las lecciones de MyStudent Academy por defecto sin autorización adicional.',
        scenarioContext: 'Control de permisos de moderadores.',
        options: [
          { id: 'true', text: 'Verdadero' },
          { id: 'false', text: 'Falso' },
        ],
        correctOptionIds: ['false'],
        explanation: 'Por defecto `can_edit_academy` es false para moderadores; solo ADMIN, SUPERADMIN o moderadores expresamente autorizados pueden editar Academy.',
        displayOrder: 2,
      },
      {
        slug: 'prac-m1-q3',
        questionType: 'SINGLE_CHOICE',
        prompt: '¿Cuántos pasos incrementales tiene el flujo oficial de Onboarding de MyStudent?',
        scenarioContext: 'Alta de nuevos estudiantes.',
        options: [
          { id: 'a', text: '3 pasos' },
          { id: 'b', text: '6 pasos con guardado en servidor tras cada paso' },
          { id: 'c', text: '10 pasos obligatorios sin opción de omitir asignaturas' },
          { id: 'd', text: '1 formulario único sin persistencia intermedia' },
        ],
        correctOptionIds: ['b'],
        explanation: 'El onboarding consta de 6 pasos incrementales persistidos en PostgreSQL mediante `/api/auth/onboarding/step`.',
        displayOrder: 3,
      },
    ],
  },
  {
    slug: 'mod-2-herramientas-academicas',
    moduleNumber: 2,
    title: 'Módulo 2 · Herramientas Académicas',
    description:
      'Domina asignaturas, tareas, exámenes, calendario, horario semanal, temporizador de estudio, recordatorios, apuntes y notas.',
    category: 'ACADÉMICO',
    targetAudience: 'ALL',
    estimatedMinutes: 30,
    linkedFeatureKeys: ['subjects', 'tasks', 'exams', 'calendar', 'schedule', 'grades', 'notes', 'study-timer', 'reminders'],
    displayOrder: 2,
    lessons: [
      {
        slug: 'm2-l1-asignaturas-tareas-examenes',
        title: 'Asignaturas, tareas por prioridad, exámenes y calificaciones',
        summary:
          'Cómo estructurar el curso creando asignaturas con color y vinculando tareas, fechas de examen y calificaciones reales.',
        linkedFeatureKey: 'tasks',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'El bloque académico gira en torno a las **Asignaturas (`subjects`)**, que actúan como eje organizador para el resto de registros. A partir de ellas puedes:\n\n- Crear **Tareas (`tasks`)** con prioridad (`LOW`, `MEDIUM`, `HIGH`), fecha límite y estado (`PENDING`, `IN_PROGRESS`, `COMPLETED`). Completar una tarea por primera vez registra actividad diaria y recompensa XP de forma idempotente (`xp_awarded`).\n- Registrar **Exámenes (`exams`)** con fecha, hora, temario (`syllabus`) y estado de preparación (`NOT_STARTED`, `IN_PROGRESS`, `READY`).\n- Anotar **Calificaciones (`grades`)** con nota obtenida, nota máxima y comentarios de seguimiento personal.',
        examples: [
          {
            title: 'Preparación ordenada de un examen parcial',
            scenario: 'Tienes examen de Matemáticas en 10 días.',
            steps: [
              'Crea el examen en la asignatura Matemáticas detallando los temas en `syllabus`.',
              'Divide el repaso en 3 tareas con prioridad HIGH vinculadas a Matemáticas.',
              'Actualiza el estado de preparación a READY conforme completes las tareas.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Modelo conectado del área académica',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'Asignatura', detail: 'Nombre, color identificador y descripción personal' },
            { id: '2', label: 'Tareas y Exámenes', detail: 'Fechas límite, prioridad y temario estructurado' },
            { id: '3', label: 'Calificaciones', detail: 'Registro histórico y evolución por asignatura' },
            { id: '4', label: 'Misiones y Racha', detail: 'Aportación verificada e idempotente de XP y actividad' },
          ],
        },
        glossary: [
          { term: 'Idempotencia en XP', definition: 'Garantía técnica por la que completar y reabrir la misma tarea no duplica recompensas.' },
          { term: 'Prep Status', definition: 'Indicador en exámenes que refleja si el temario está sin empezar, en progreso o listo.' },
        ],
        reviewQuestions: [
          {
            question: '¿Se puede obtener XP infinito marcando y desmarcando la misma tarea?',
            keyAnswer: 'No. Cada tarea controla la concesión de XP con `xp_awarded` y el libro contable `xp_transactions`.',
          },
        ],
      },
      {
        slug: 'm2-l2-calendario-horario-recordatorios',
        title: 'Calendario, Horario semanal y Recordatorios inteligentes',
        summary:
          'Planifica clases semanales, eventos personales y avisos con soporte de notificaciones locales o Web Push.',
        linkedFeatureKey: 'schedule',
        estimatedMinutes: 10,
        displayOrder: 2,
        contentMarkdown:
          'El **Calendario (`calendar_events`)** reúne tus eventos puntuales (`PERSONAL`, `STUDY`, `OTHER`) junto con tareas y exámenes próximos. Por su parte, el **Horario (`class_schedule_entries`)** organiza la franja semanal de lunes a viernes (o fin de semana opcional mediante `scheduleShowWeekends`) con aula, docente y color por asignatura.\n\nLos **Recordatorios (`reminders`)** permiten programar avisos únicos, diarios o semanales asociados a tareas, exámenes, metas o estudio, y pueden enlazarse con suscripciones Web Push VAPID registradas por dispositivo en `push_subscriptions`.',
        examples: [
          {
            title: 'Aviso antes de un examen importante',
            scenario: 'No quieres olvidar el simulacro del jueves.',
            steps: [
              'Crea un recordatorio tipo EXAM con antelación de minutos configurable.',
              'El sistema calcula `nextTriggerAt` y dispara la notificación correspondiente según tus preferencias.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Planificación temporal en MyStudent',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'Horario Semanal', detail: 'Bloques recurrentes por día, hora, aula y profesor' },
            { id: '2', label: 'Calendario Integrado', detail: 'Eventos personales + entregas de tareas + fechas de examen' },
            { id: '3', label: 'Recordatorios', detail: 'Reglas ONCE / DAILY / WEEKLY con antelación' },
            { id: '4', label: 'Notificación / Push', detail: 'Entrega en app o Web Push VAPID si el usuario lo activó' },
          ],
        },
        glossary: [
          { term: 'VAPID', definition: 'Protocolo estándar de autenticación para enviar notificaciones Web Push de forma segura sin servicios propietarios.' },
          { term: 'Horario semanal', definition: 'Cuadrícula fija de clases semanales distinta del calendario de fechas concretas.' },
        ],
        reviewQuestions: [
          {
            question: '¿Qué diferencia existe entre Calendario y Horario en MyStudent?',
            keyAnswer: 'El Horario recoge las clases recurrentes de cada día de la semana, mientras que el Calendario organiza eventos concretos por fecha y reúne entregas y exámenes.',
          },
        ],
      },
      {
        slug: 'm2-l3-apuntes-y-estudio-persistente',
        title: 'Biblioteca de Apuntes y Temporizador de Estudio persistente',
        summary:
          'Aprende cómo funciona la sesión única activa de estudio en servidor y el almacenamiento seguro de apuntes y adjuntos.',
        linkedFeatureKey: 'study-timer',
        estimatedMinutes: 10,
        displayOrder: 3,
        contentMarkdown:
          'El **Temporizador de Estudio (`study_sessions`)** persiste en base de datos, no en memoria local volátil. Solo puede haber una sesión abierta (`ACTIVE` o `PAUSED`) por usuario gracias al índice único parcial en PostgreSQL. Puedes pausar, reanudar y finalizar acumulando segundos reales (`accumulated_seconds`) que nutren tus estadísticas, misiones y rachas.\n\nEn **Apuntes (`notes`)**, cada documento es `PRIVATE` por defecto. Si adjuntas archivos, se validan por tamaño y tipo MIME en `/api/files` y solo son accesibles para el propietario o personas con compartición explícita en `note_shares` mediante tokens firmados.',
        examples: [
          {
            title: 'Continuar sesión de estudio tras recargar',
            scenario: 'Llevas 18 minutos estudiando Historia y recargas la pestaña.',
            steps: [
              'El backend reconstruye el tiempo transcurrido a partir de `startedAt`, `lastResumedAt` y `accumulatedSeconds`.',
              'Al completar la sesión se registran los minutos reales y se evalúan recompensas válidas.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Ciclo de una sesión de estudio persistente',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'Iniciar (ACTIVE)', detail: 'Se crea fila única abierta vinculada opcionalmente a asignatura' },
            { id: '2', label: 'Pausar (PAUSED)', detail: 'Suma el tramo transcurrido a accumulated_seconds en servidor' },
            { id: '3', label: 'Reanudar (ACTIVE)', detail: 'Actualiza last_resumed_at manteniendo el acumulado previo' },
            { id: '4', label: 'Completar (COMPLETED)', detail: 'Cierra duración final, suma minutos del día y evalúa XP' },
          ],
        },
        glossary: [
          { term: 'Token firmado de archivo', definition: 'Credencial temporal HMAC que autoriza la descarga puntual de un adjunto sin hacerlo público en internet.' },
          { term: 'Visibilidad SHARED', definition: 'Estado de un apunte que únicamente permite lectura o descarga a destinatarios específicos autorizados.' },
        ],
        reviewQuestions: [
          {
            question: '¿Puede un usuario tener dos cronómetros de estudio activos simultáneamente en dos pestañas?',
            keyAnswer: 'No. La base de datos impone un índice único de una sola sesión ACTIVE o PAUSED por usuario.',
          },
        ],
      },
    ],
    practiceQuestions: [
      {
        slug: 'prac-m2-q1',
        questionType: 'SINGLE_CHOICE',
        prompt: 'Si un estudiante inicia una sesión de estudio y cierra el navegador sin finalizarla, ¿qué ocurre al volver a entrar?',
        scenarioContext: 'Funcionamiento del módulo Estudio.',
        options: [
          { id: 'a', text: 'La sesión se pierde por completo porque solo vive en el navegador' },
          { id: 'b', text: 'La sesión sigue persistida en servidor con su estado ACTIVE o PAUSED' },
          { id: 'c', text: 'Se borra la asignatura asociada' },
          { id: 'd', text: 'Se publica automáticamente en la comunidad' },
        ],
        correctOptionIds: ['b'],
        explanation: 'Las sesiones de estudio se guardan en `study_sessions` en PostgreSQL y permiten retomar, pausar o finalizar sin pérdida.',
        displayOrder: 1,
      },
      {
        slug: 'prac-m2-q2',
        questionType: 'SINGLE_CHOICE',
        prompt: '¿Cuál es el nivel de privacidad predeterminado de un apunte recién creado en MyStudent?',
        scenarioContext: 'Gestión de apuntes y archivos.',
        options: [
          { id: 'a', text: 'Público para toda la plataforma' },
          { id: 'b', text: 'Privado (`PRIVATE`), accesible solo para su creador salvo compartición explícita' },
          { id: 'c', text: 'Visible automáticamente para todos los usuarios del mismo nivel educativo' },
          { id: 'd', text: 'Indexable por buscadores externos' },
        ],
        correctOptionIds: ['b'],
        explanation: 'Todos los apuntes nacen privados y solo se comparten cuando el autor crea registros explícitos en `note_shares` o `shared_links`.',
        displayOrder: 2,
      },
      {
        slug: 'prac-m2-q3',
        questionType: 'TRUE_FALSE',
        prompt: 'Los archivos adjuntos de apuntes en `/api/files` se protegen mediante verificación de pertenencia o compartición y tokens firmados.',
        scenarioContext: 'Seguridad de almacenamiento.',
        options: [
          { id: 'true', text: 'Verdadero' },
          { id: 'false', text: 'Falso' },
        ],
        correctOptionIds: ['true'],
        explanation: 'El endpoint `/api/files/:id` exige token firmado o sesión autenticada con autorización del propietario o destinatario compartido.',
        displayOrder: 3,
      },
    ],
  },
  {
    slug: 'mod-3-comunidad-colaboracion',
    moduleNumber: 3,
    title: 'Módulo 3 · Comunidad y Colaboración',
    description:
      'Aprende a usar amigos, bloqueos, clases académicas, grupos de estudio, muro comunitario, encuestas, eventos, mensajes directos e invitaciones.',
    category: 'COMUNIDAD',
    targetAudience: 'ALL',
    estimatedMinutes: 25,
    linkedFeatureKeys: ['social', 'classes', 'groups', 'community', 'messages', 'invitations'],
    displayOrder: 3,
    lessons: [
      {
        slug: 'm3-l1-amigos-clases-y-grupos',
        title: 'Amistades, Clases Académicas y Grupos de Estudio',
        summary:
          'Diferencia entre amistad bilateral, clases académicas estructuradas y grupos de estudio con chat integrado.',
        linkedFeatureKey: 'classes',
        estimatedMinutes: 8,
        displayOrder: 1,
        contentMarkdown:
          'MyStudent distingue tres espacios relacionales independientes:\n\n1. **Amistades (`friendships`)**: relación bilateral que exige envío de solicitud y aceptación (`PENDING` -> `ACCEPTED`). Respeta siempre los bloqueos (`user_blocks`) y las preferencias de privacidad del destinatario.\n2. **Clases (`classes`)**: espacios orientados a aulas o asignaturas reales con roles `OWNER`, `ADMIN` y `MEMBER`. Disponen de códigos de invitación revocables con caducidad y límite de usos.\n3. **Grupos de Estudio (`study_groups`)**: equipos independientes de las clases para estudiar en grupo; crean automáticamente una conversación grupal asociada para coordinarse.',
        examples: [
          {
            title: 'Invitar con seguridad a un grupo',
            scenario: 'Creas un grupo de Biología para 6 compañeros.',
            steps: [
              'Generas una invitación con límite `maxUses = 6` y expiración a 7 días.',
              'Cuando todos se unen o si el código se filtra, revocas la invitación con un clic.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Espacios de colaboración y control de acceso',
          kind: 'matrix',
          nodes: [
            { id: '1', label: 'Amistades', detail: 'Solicitud mutua + filtros de privacidad + bloqueo inmediato' },
            { id: '2', label: 'Clases', detail: 'Membresía por invitación + muro, eventos y encuestas de clase' },
            { id: '3', label: 'Grupos de Estudio', detail: 'Equipo autónomo + chat grupal + recursos compartidos' },
            { id: '4', label: 'Invitaciones Seguras', detail: 'Códigos aleatorios no predecibles, con usos, caducidad y revocación' },
          ],
        },
        glossary: [
          { term: 'Bloqueo bidireccional', definition: 'Mecanismo que impide buscar, enviar solicitudes o intercambiar mensajes directos entre dos cuentas bloqueadas.' },
          { term: 'Revocación', definition: 'Anulación inmediata de un código o enlace de invitación para impedir nuevas altas con él.' },
        ],
        reviewQuestions: [
          {
            question: '¿Un Grupo de Estudio tiene que depender obligatoriamente de una Clase?',
            keyAnswer: 'No. Los Grupos de Estudio son entidades independientes y crean su propio chat grupal.',
          },
        ],
      },
      {
        slug: 'm3-l2-muro-encuestas-eventos',
        title: 'Publicaciones, comentarios, reacciones, encuestas y eventos',
        summary:
          'Cómo funcionan los distintos ámbitos de visibilidad (`GLOBAL`, `FRIENDS`, `PRIVATE`, `GROUP`, `CLASS`) y la interacción segura.',
        linkedFeatureKey: 'community',
        estimatedMinutes: 9,
        displayOrder: 2,
        contentMarkdown:
          'El módulo de **Comunidad** permite publicar mensajes (`posts`), comentar con respuestas anidadas (`post_comments`), reaccionar con una única reacción activa por publicación (`LIKE`, `LOVE`, `INTERESTING`, `USEFUL`), lanzar encuestas (`polls`) en grupos o clases con opción anónima o múltiple, y organizar eventos de estudio (`community_events`) con confirmación de asistencia (`GOING`, `MAYBE`, `NOT_GOING`).\n\nTodo contenido respeta su ámbito (`scope_type`): lo publicado en una clase o grupo solo puede ser visto por sus miembros verificados en servidor.',
        examples: [
          {
            title: 'Encuesta anónima para elegir horario de repaso',
            scenario: 'Un grupo necesita decidir día de estudio conjunto.',
            steps: [
              'Crea una encuesta dentro del grupo activando `isAnonymous = true`.',
              'Los miembros votan sin exponer votos individuales y cierran la encuesta al concluir.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Alcances de visibilidad en publicaciones',
          kind: 'layers',
          nodes: [
            { id: '1', label: 'PRIVATE', detail: 'Visible únicamente para el autor' },
            { id: '2', label: 'FRIENDS', detail: 'Visible solo para amistades aceptadas y el autor' },
            { id: '3', label: 'GROUP / CLASS', detail: 'Restringido a miembros activos del grupo o clase correspondiente' },
            { id: '4', label: 'GLOBAL', detail: 'Feed comunitario general sujeto a normas de convivencia y reportes' },
          ],
        },
        glossary: [
          { term: 'Scope Type', definition: 'Campo técnico que determina con exactitud quién puede visualizar una publicación, encuesta o evento.' },
        ],
        reviewQuestions: [
          {
            question: '¿Quién puede ver una publicación creada con alcance CLASS?',
            keyAnswer: 'Solo los miembros pertenecientes a esa clase académica concreta.',
          },
        ],
      },
      {
        slug: 'm3-l3-mensajes-e-invitaciones',
        title: 'Mensajería directa, compartición de apuntes y enlaces seguros',
        summary:
          'Reglas de comunicación directa en tiempo real y control de permisos al compartir apuntes o invitaciones.',
        linkedFeatureKey: 'messages',
        estimatedMinutes: 8,
        displayOrder: 3,
        contentMarkdown:
          'Las conversaciones directas (`DIRECT`) y de grupo (`GROUP`) funcionan en tiempo real respetando bloqueos activos y configuración de privacidad del destinatario (`FRIENDS_ONLY`, `CLASSES_AND_GROUPS` o `NOBODY`).\n\nAl compartir un apunte mediante `note_shares` o un enlace seguro (`shared_links`), el propietario elige explícitamente entre solo lectura (`READ_ONLY`) o permiso de descarga (`DOWNLOAD`), pudiendo revocar el acceso en cualquier momento.',
        examples: [
          {
            title: 'Compartir un resumen solo para lectura',
            scenario: 'Quieres que tu clase consulte tus apuntes sin permitir descarga del adjunto original.',
            steps: [
              'Abres el apunte y seleccionas compartir con la clase eligiendo `READ_ONLY`.',
              'Más tarde puedes retirar el acceso desde el mismo apunte.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Control de comunicación y compartición',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'Comprobación de Bloqueos', detail: 'Se rechaza contacto si existe registro en user_blocks' },
            { id: '2', label: 'Filtro de Privacidad', detail: 'Valida allowDirectMessagesFrom del receptor' },
            { id: '3', label: 'Canal Seguro', detail: 'Mensajería con notificación o compartición READ_ONLY / DOWNLOAD' },
            { id: '4', label: 'Control / Reporte', detail: 'El usuario puede bloquear o reportar cualquier abuso al instante' },
          ],
        },
        glossary: [
          { term: 'Enlace seguro (shared_links)', definition: 'Token criptográfico revocable que apunta a un recurso concreto bajo modo AUTHORIZED_ONLY o INVITE_JOIN.' },
        ],
        reviewQuestions: [
          {
            question: '¿Qué ocurre si intentas abrir un chat directo con alguien que ha configurado sus mensajes en NOBODY o que te ha bloqueado?',
            keyAnswer: 'El servidor rechaza la creación o envío en la conversación por respeto a los controles de privacidad y seguridad.',
          },
        ],
      },
    ],
    practiceQuestions: [
      {
        slug: 'prac-m3-q1',
        questionType: 'SINGLE_CHOICE',
        prompt: 'Si un usuario tiene `allowDirectMessagesFrom = FRIENDS_ONLY`, ¿quién puede iniciarle un chat directo?',
        scenarioContext: 'Privacidad en mensajería.',
        options: [
          { id: 'a', text: 'Cualquier usuario registrado en MyStudent' },
          { id: 'b', text: 'Solo usuarios que tengan amistad ACCEPTED con él y no estén bloqueados' },
          { id: 'c', text: 'Cualquier persona sin cuenta desde la landing' },
          { id: 'd', text: 'Solo usuarios con más nivel de XP' },
        ],
        correctOptionIds: ['b'],
        explanation: 'El backend verifica la relación de amistad aceptada (y ausencia de bloqueos) antes de habilitar el chat directo.',
        displayOrder: 1,
      },
      {
        slug: 'prac-m3-q2',
        questionType: 'MULTIPLE_CHOICE',
        prompt: '¿Qué controles ofrece una invitación en Clases, Grupos o Sistema de Invitaciones para evitar usos no deseados?',
        scenarioContext: 'Invitaciones seguras.',
        options: [
          { id: 'a', text: 'Códigos aleatorios difíciles de adivinar' },
          { id: 'b', text: 'Caducidad opcional por fecha' },
          { id: 'c', text: 'Límite máximo de usos y revocación manual' },
          { id: 'd', text: 'Uso obligatorio de tarjeta bancaria' },
        ],
        correctOptionIds: ['a', 'b', 'c'],
        explanation: 'Todas las invitaciones generan tokens/códigos aleatorios y soportan caducidad, límite de usos y revocación inmediata.',
        displayOrder: 2,
      },
      {
        slug: 'prac-m3-q3',
        questionType: 'TRUE_FALSE',
        prompt: 'Cuando compartes un apunte puedes limitarlo a modo solo lectura (`READ_ONLY`) y revocar el acceso después.',
        scenarioContext: 'Compartición de apuntes.',
        options: [
          { id: 'true', text: 'Verdadero' },
          { id: 'false', text: 'Falso' },
        ],
        correctOptionIds: ['true'],
        explanation: 'Las comparticiones (`note_shares` y `shared_links`) permiten `READ_ONLY` o `DOWNLOAD` y pueden eliminarse o revocarse.',
        displayOrder: 3,
      },
    ],
  },
  {
    slug: 'mod-4-gamificacion-recompensas',
    moduleNumber: 4,
    title: 'Módulo 4 · Gamificación y Recompensas',
    description:
      'Cómo se calculan el XP, niveles, rangos, rachas reales, Study Coins, misiones, logros, retos, temporadas, tienda y Santuario 3D.',
    category: 'GAMIFICACIÓN',
    targetAudience: 'ALL',
    estimatedMinutes: 22,
    linkedFeatureKeys: ['xp-levels', 'streaks', 'coins-store', 'challenges-seasons', 'sanctuary-3d'],
    displayOrder: 4,
    lessons: [
      {
        slug: 'm4-l1-xp-niveles-rachas',
        title: 'XP, niveles, rangos y rachas basadas en actividad real',
        summary:
          'Entiende la fórmula real de progresión y por qué las rachas solo crecen con actividad académica válida.',
        linkedFeatureKey: 'xp-levels',
        estimatedMinutes: 8,
        displayOrder: 1,
        contentMarkdown:
          'En MyStudent el progreso refleja esfuerzo académico real, nunca clics vacíos ni compras externas:\n\n- **XP y Niveles**: el umbral del nivel N sigue `50 * N * (N - 1)`. Los rangos evolucionan desde Aprendiz (Nv. 1) hasta Leyenda (Nv. 30+).\n- **Rachas (`streak_days` y `user_activity_days`)**: solo cuentan los días en los que completas tareas, registras sesiones reales de estudio, redactas apuntes o planificas eventos académicos válidos.\n- **Libro contable (`xp_transactions`)**: cada recompensa tiene clave idempotente (`userId + sourceType + sourceId`) auditada en servidor.',
        examples: [
          {
            title: 'Mantener racha en día de examen',
            scenario: 'Hoy solo tienes tiempo para estudiar 35 minutos con el temporizador.',
            steps: [
              'Completas tu sesión en Estudio (`study_sessions`).',
              'El sistema registra los minutos en `user_activity_days` y conserva o incrementa tu racha diaria.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Motor idempotente de progreso',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'Acción Académica Válida', detail: 'Tarea completada, sesión de estudio, apunte o evento' },
            { id: '2', label: 'Registro Diario', detail: 'Actualiza user_activity_days y calcula racha consecutiva' },
            { id: '3', label: 'Ledger XP / Coins', detail: 'Inserción única en xp_transactions y coin_transactions' },
            { id: '4', label: 'Evaluación Automática', detail: 'Desbloquea logros, avanza misiones y actualiza retos/temporada' },
          ],
        },
        glossary: [
          { term: 'Rango académico', definition: 'Título simbólico vinculado al nivel de XP (Aprendiz, Estudiante, Erudito, Estratega, Mentor, Maestro, Leyenda).' },
        ],
        reviewQuestions: [
          {
            question: '¿Se gana racha diaria simplemente abriendo la aplicación sin actividad académica?',
            keyAnswer: 'No. La racha exige registrar actividad real (tareas, minutos de estudio, apuntes o calendario).',
          },
        ],
      },
      {
        slug: 'm4-l2-coins-tienda-santuario3d',
        title: 'Study Coins, Tienda cosmética y Santuario de Estudio 3D',
        summary:
          'Uso responsable de Study Coins obtenidos al estudiar y personalización cosmética en perfil y Santuario 3D.',
        linkedFeatureKey: 'sanctuary-3d',
        estimatedMinutes: 7,
        displayOrder: 2,
        contentMarkdown:
          'Los **Study Coins** son una moneda interna gratuita que se obtiene únicamente mediante esfuerzo académico, misiones, retos o temporadas; nunca se compran con dinero real.\n\nEn la **Tienda (`store_items`)** puedes desbloquear artículos exclusivamente cosméticos en tu inventario (`user_inventory`): marcos de avatar (`FRAME`), insignias (`BADGE`), temas visuales (`THEME`) y objetos de escritorio para el **Santuario de Estudio 3D** (`DECORATION`). Equipar un artículo nunca otorga ventajas competitivas ni altera notas académicas.',
        examples: [
          {
            title: 'Personalizar tu espacio de concentración 3D',
            scenario: 'Canjeas 80 Study Coins por una lámpara o planta de escritorio.',
            steps: [
              'Se registra el gasto en `coin_transactions` y se añade el objeto a `user_inventory`.',
              'Al equiparlo como decoración, aparece inmediatamente en la escena interactiva de tu Santuario 3D.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Economía interna libre de pagos',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'Esfuerzo Académico', detail: 'Misiones, estudio, retos y temporadas otorgan Coins' },
            { id: '2', label: 'Tienda Cosmética', detail: 'Marcos, insignias, temas y decoraciones 3D' },
            { id: '3', label: 'Inventario Propio', detail: 'Propiedad permanente en user_inventory' },
            { id: '4', label: 'Santuario 3D / Perfil', detail: 'Visualización cosmética sin ventajas de pago' },
          ],
        },
        glossary: [
          { term: 'Santuario 3D', definition: 'Entorno visual interactivo donde el estudiante puede concentrarse con su temporizador y decoraciones desbloqueadas.' },
        ],
        reviewQuestions: [
          {
            question: '¿Pueden comprarse Study Coins con dinero real o dan ventaja en los exámenes?',
            keyAnswer: 'No. No existen pagos reales y los artículos de la tienda son 100 % cosméticos.',
          },
        ],
      },
      {
        slug: 'm4-l3-misiones-retos-temporadas',
        title: 'Misiones, Logros, Retos entre amigos y Temporadas',
        summary:
          'Cómo funcionan los objetivos diarios/semanales, retos compartidos entre amigos y clasificaciones sin exponer datos privados.',
        linkedFeatureKey: 'challenges-seasons',
        estimatedMinutes: 7,
        displayOrder: 3,
        contentMarkdown:
          'El sistema se completa con:\n- **Misiones** diarias, semanales y especiales evaluadas por periodo (`DAILY`, `WEEKLY`, `SPECIAL`).\n- **Logros** desbloqueados automáticamente al alcanzar hitos acumulados.\n- **Retos entre amigos (`challenges`)** sobre minutos de estudio, tareas completadas o días activos.\n- **Temporadas (`seasons`)** con clasificación por XP respetando la privacidad (solo muestran perfil público permitido y métricas agregadas, nunca asignaturas ni notas).',
        examples: [
          {
            title: 'Lanzar un reto semanal de estudio',
            scenario: 'Dos amigos acuerdan acumular 180 minutos de estudio en 7 días.',
            steps: [
              'Uno crea el reto (`STUDY_MINUTES`, meta 180) e invita al amigo.',
              'Cada sesión completada recalcula `challenge_participants.progress_value` automáticamente.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Ciclo de metas colectivas y estacionales',
          kind: 'matrix',
          nodes: [
            { id: '1', label: 'Misiones', detail: 'Objetivos diarios/semanales renovables automáticamente' },
            { id: '2', label: 'Logros', detail: 'Hitos permanentes visibles si el usuario los destaca' },
            { id: '3', label: 'Retos', detail: 'Metas amistosas entre compañeros con progreso medido en servidor' },
            { id: '4', label: 'Temporadas', detail: 'Cómputo de XP estacional sin exponer datos privados' },
          ],
        },
        glossary: [
          { term: 'Period Key', definition: 'Clave de día (`YYYY-MM-DD`) o semana (`YYYY-Wxx`) usada para reiniciar misiones con limpieza.' },
        ],
        reviewQuestions: [
          {
            question: '¿Qué métricas académicas privadas aparecen en el ranking de temporada?',
            keyAnswer: 'Ninguna métrica privada: no se muestran notas, asignaturas, tareas ni correo; solo el identificador público permitido y la puntuación del ranking.',
          },
        ],
      },
    ],
    practiceQuestions: [
      {
        slug: 'prac-m4-q1',
        questionType: 'SINGLE_CHOICE',
        prompt: '¿Qué característica describe correctamente a los artículos de la Tienda de MyStudent?',
        scenarioContext: 'Economía interna de gamificación.',
        options: [
          { id: 'a', text: 'Solo se adquieren con Study Coins ganados estudiando y son cosméticos' },
          { id: 'b', text: 'Permiten aprobar exámenes automáticamente' },
          { id: 'c', text: 'Requieren tarjeta de crédito o suscripción mensual' },
          { id: 'd', text: 'Ocultan sanciones disciplinarias' },
        ],
        correctOptionIds: ['a'],
        explanation: 'MyStudent es 100 % gratuito y la tienda solo ofrece cosméticos canjeables con Study Coins ganados mediante actividad real.',
        displayOrder: 1,
      },
      {
        slug: 'prac-m4-q2',
        questionType: 'TRUE_FALSE',
        prompt: 'El progreso de los retos entre amigos se calcula a partir de métricas reales persistidas en servidor (`user_activity_days` / sesiones / tareas).',
        scenarioContext: 'Integridad de retos.',
        options: [
          { id: 'true', text: 'Verdadero' },
          { id: 'false', text: 'Falso' },
        ],
        correctOptionIds: ['true'],
        explanation: '`recomputeChallengeById` consulta en servidor la actividad real entre `startsAt` y `endsAt`, evitando alteraciones desde el cliente.',
        displayOrder: 2,
      },
      {
        slug: 'prac-m4-q3',
        questionType: 'SINGLE_CHOICE',
        prompt: '¿Para qué sirve la tabla `xp_transactions`?',
        scenarioContext: 'Auditoría de XP.',
        options: [
          { id: 'a', text: 'Para cobrar comisiones bancarias' },
          { id: 'b', text: 'Para llevar un registro auditable e idempotente de cada XP otorgado por acción' },
          { id: 'c', text: 'Para publicar tus calificaciones en el muro' },
          { id: 'd', text: 'Para almacenar contraseñas en texto plano' },
        ],
        correctOptionIds: ['b'],
        explanation: 'Garantiza trazabilidad exacta del origen del XP y evita duplicaciones mediante clave única por origen.',
        displayOrder: 3,
      },
    ],
  },
  {
    slug: 'mod-5-privacidad-seguridad-menores',
    moduleNumber: 5,
    title: 'Módulo 5 · Privacidad, Seguridad y Protección de Menores',
    description:
      'Principios de minimización, privacidad por defecto, control de edad (<14, 14–17 y >=18), autorizaciones parentales, cookies y derechos ARCO+.',
    category: 'PRIVACIDAD Y SEGURIDAD',
    targetAudience: 'ALL',
    estimatedMinutes: 28,
    linkedFeatureKeys: ['privacy-settings', 'minor-protection', 'guardian-auth', 'arco-rights', 'cookies'],
    displayOrder: 5,
    lessons: [
      {
        slug: 'm5-l1-datos-personales-y-privacidad',
        title: 'Minimización de datos y configuración de privacidad por defecto',
        summary:
          'Qué datos son públicos, qué datos son estrictamente privados y cómo configurar quién puede contactar contigo.',
        linkedFeatureKey: 'privacy-settings',
        estimatedMinutes: 9,
        displayOrder: 1,
        contentMarkdown:
          'MyStudent aplica el principio de privacidad desde el diseño:\n\n- **Nunca públicos por defecto**: correo electrónico, fecha de nacimiento, nombre real completo si el usuario oculta detalles, centro educativo (`school_name`), calificaciones, tareas, exámenes, sesiones de estudio, apuntes privados y progreso en Academy.\n- **Controles de visibilidad**: desde Ajustes de Privacidad o el Centro Legal puedes decidir si mostrar bio o curso público, limitar quién puede enviarte solicitudes de amistad (`ANYONE`, `CLASSES_AND_GROUPS`, `NOBODY`) o mensajes directos (`FRIENDS_ONLY`, `CLASSES_AND_GROUPS`, `NOBODY`), y activar **Modo de Alta Privacidad**.',
        examples: [
          {
            title: 'Activar máxima discreción en una clase nueva',
            scenario: 'Un estudiante prefiere no recibir mensajes de desconocidos.',
            steps: [
              'Abre Privacidad y Derechos y selecciona `allowFriendRequestsFrom = CLASSES_AND_GROUPS` y `allowDirectMessagesFrom = FRIENDS_ONLY`.',
              'Mantiene `showSchoolPublicly = false` y `showCoursePublicly = false`.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Capas de exposición del perfil',
          kind: 'layers',
          nodes: [
            { id: '1', label: 'Público Básico', detail: 'Username, avatar, marco/insignia y nivel XP' },
            { id: '2', label: 'Opcional Controlado', detail: 'Biografía o curso únicamente si el usuario lo habilita' },
            { id: '3', label: 'Estrictamente Privado', detail: 'Email, fecha nacimiento, centro, notas, tareas y progreso Academy' },
            { id: '4', label: 'Acceso Excepcional Auditado', detail: 'Solo soporte/seguridad justificado y registrado en logs' },
          ],
        },
        glossary: [
          { term: 'Minimización de datos', definition: 'Recoger y mostrar únicamente los datos estrictamente necesarios para la finalidad educativa.' },
          { term: 'Modo Alta Privacidad', definition: 'Ajuste reforzado que restringe visibilidad y contacto entrante, activado por defecto en menores.' },
        ],
        reviewQuestions: [
          {
            question: '¿Puede un administrador navegar libremente por los apuntes privados o notas de cualquier alumno sin justificación?',
            keyAnswer: 'No. El contenido académico privado no debe consultarse indiscriminadamente y cualquier acceso técnico excepcional requiere causa legítima y registro auditado.',
          },
        ],
      },
      {
        slug: 'm5-l2-edad-menores-y-tutores',
        title: 'Diferenciación por edad y protección especial de menores',
        summary:
          'Reglas diferenciadas para <14, 14–17 y >=18 años, bloqueo preventivo de menores de 14 años y garantías sin métodos invasivos.',
        linkedFeatureKey: 'minor-protection',
        estimatedMinutes: 10,
        displayOrder: 2,
        contentMarkdown:
          'La normativa de protección de datos y de menores exige distinguir tramos de edad:\n\n- **Mayores de 18 años (`ADULT`)** y **Adolescentes de 14 a 17 años (`TEEN_14_17`)**: los menores de 14 a 17 cuentan con privacidad alta predeterminada, sin publicidad ni rastreo comercial y lenguaje adaptado.\n- **Menores de 14 años (`UNDER_14`)**: el registro autónomo permanece **desactivado (`under14_registration_enabled = false`)** mientras no exista un procedimiento técnico y legal validado con autorización verificable de madre, padre o tutor. Si se habilita en el futuro, la cuenta queda restringida (`under14_access_locked`) hasta verificación de la autorización parental, sin autoaprobación ni recogida de DNI del menor ni verificación facial o por cámara.',
        examples: [
          {
            title: 'Protección cuando un usuario indica edad menor de 14 sin procedimiento activo',
            scenario: 'Alguien intenta registrar fecha de nacimiento de 12 años mientras `under14_registration_enabled = false`.',
            steps: [
              'El backend bloquea el registro/cambio informando con claridad de que el acceso para menores de 14 años aún requiere validación formal y autorización de tutores.',
              'Nunca se solicita fotografía facial ni documento de identidad por cámara.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Tramos de edad y salvaguardas aplicadas',
          kind: 'matrix',
          nodes: [
            { id: '1', label: 'UNDER_14 (<14)', detail: 'Desactivado por defecto; si se habilita, exige autorización parental verificada' },
            { id: '2', label: 'TEEN_14_17 (14–17)', detail: 'Privacidad reforzada por defecto, sin centro público ni contacto abierto' },
            { id: '3', label: 'ADULT (>=18)', detail: 'Autonomía plena manteniendo controles granulares y derechos ARCO+' },
            { id: '4', label: 'Líneas rojas', detail: 'Cero vigilancia por cámara, cero biometría facial, cero anuncios personalizados' },
          ],
        },
        glossary: [
          { term: 'Autorización parental verificable', definition: 'Consentimiento expreso de madre, padre o tutor legal revisable y revocable en cualquier momento.' },
          { term: 'Verificación no invasiva', definition: 'Comprobación de edad y tutela sin solicitar biometría facial, cámara ni escaneo innecesario de documentos.' },
        ],
        reviewQuestions: [
          {
            question: '¿Está activado por defecto el registro de menores de 14 años en MyStudent?',
            keyAnswer: 'No. Permanece desactivado hasta que el procedimiento técnico y legal completo sea validado y activado expresamente por administración.',
          },
        ],
      },
      {
        slug: 'm5-l3-derechos-arco-eliminacion-cookies',
        title: 'Derechos ARCO+, exportación, eliminación de cuenta y Cookies',
        summary:
          'Cómo ejercer acceso, rectificación, supresión, portabilidad, retirar consentimientos, gestionar cookies reales y borrar tu cuenta.',
        linkedFeatureKey: 'arco-rights',
        estimatedMinutes: 9,
        displayOrder: 3,
        contentMarkdown:
          'Desde el **Centro Legal y de Privacidad** y la pestaña **Privacidad y derechos** de tus ajustes puedes:\n\n1. **Exportar tus datos en JSON** al instante (`GET /api/auth/export-data`).\n2. **Presentar solicitudes ARCO+** (`ACCESS`, `RECTIFICATION`, `ERASURE`, `RESTRICTION`, `OBJECTION`, `PORTABILITY`, `CONSENT_WITHDRAWAL`, `COMPLAINT`) que generan un ticket trazable vinculado a Soporte.\n3. **Solicitar la eliminación estructurada de cuenta** (con periodo de gracia cancelable o borrado inmediato confirmado escribiendo `ELIMINAR`) y conocer de forma honesta qué registros mínimos deben conservarse bloqueados si existe obligación legal o auditoría de seguridad.\n4. **Configurar Cookies**: las cookies estrictamente necesarias mantienen la sesión y preferencias básicas; la analítica (`@vercel/analytics` y `speed-insights`) **no se carga hasta que das tu consentimiento expreso**.',
        examples: [
          {
            title: 'Retirar consentimiento de cookies de analítica',
            scenario: 'Aceptaste cookies analíticas al entrar, pero cambias de opinión.',
            steps: [
              'Entras en Centro Legal -> Cookies o pulsas "Configurar cookies".',
              'Desactivas Analítica y guardas; la plataforma deja de cargar los scripts de telemetría opcional.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Flujo real de derechos del estudiante',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'Solicitud o Exportación', detail: 'Descarga JSON inmediata o formulario ARCO+ tipificado' },
            { id: '2', label: 'Ticket Vinculado', detail: 'Crea seguimiento en privacy_requests + support_tickets' },
            { id: '3', label: 'Verificación y Trámite', detail: 'Comprobación de identidad por administración y resolución' },
            { id: '4', label: 'Cierre o Supresión', detail: 'Respuesta documentada o eliminación/anonimización de cuenta' },
          ],
        },
        glossary: [
          { term: 'Derechos ARCO+', definition: 'Acceso, Rectificación, Supresión/Cancelación, Oposición, Limitación del tratamiento y Portabilidad.' },
          { term: 'Periodo de gracia', definition: 'Ventana previa al purgado definitivo durante la cual el usuario aún puede cancelar la solicitud de eliminación.' },
        ],
        reviewQuestions: [
          {
            question: '¿Se ejecutan las cookies o scripts opcionales de analítica antes de que el usuario los acepte?',
            keyAnswer: 'No. Permanece bloqueado todo seguimiento analítico opcional hasta consentimiento expreso.',
          },
        ],
      },
    ],
    practiceQuestions: [
      {
        slug: 'prac-m5-q1',
        questionType: 'SINGLE_CHOICE',
        prompt: '¿Qué ocurre con `@vercel/analytics` y `@vercel/speed-insights` si el estudiante rechaza las cookies analíticas?',
        scenarioContext: 'Gestión real de cookies.',
        options: [
          { id: 'a', text: 'Se cargan en segundo plano de todas formas' },
          { id: 'b', text: 'No se montan ni envían analítica opcional mientras no exista consentimiento' },
          { id: 'c', text: 'Bloquean el acceso a las asignaturas' },
          { id: 'd', text: 'Activan publicidad personalizada' },
        ],
        correctOptionIds: ['b'],
        explanation: 'La analítica opcional está condicionada en `App.tsx` al estado `analytics === true` guardado en `cookie_consents`.',
        displayOrder: 1,
      },
      {
        slug: 'prac-m5-q2',
        questionType: 'MULTIPLE_CHOICE',
        prompt: '¿Qué prácticas están terminantemente prohibidas en MyStudent respecto a menores?',
        scenarioContext: 'Protección integral de menores.',
        options: [
          { id: 'a', text: 'Publicidad personalizada o perfilado comercial' },
          { id: 'b', text: 'Vigilancia por cámara o verificación biométrica facial' },
          { id: 'c', text: 'Permitir que un menor apruebe por sí mismo su autorización parental' },
          { id: 'd', text: 'Configurar privacidad reforzada por defecto' },
        ],
        correctOptionIds: ['a', 'b', 'c'],
        explanation: 'Están prohibidos anuncios personalizados, biometría/cámara y autoautorizaciones; la privacidad reforzada por defecto sí es obligatoria.',
        displayOrder: 2,
      },
      {
        slug: 'prac-m5-q3',
        questionType: 'TRUE_FALSE',
        prompt: 'Cuando un estudiante crea una solicitud ARCO+ en el Centro Legal, el sistema la enlaza con un ticket trazable en Soporte.',
        scenarioContext: 'Trazabilidad de derechos de privacidad.',
        options: [
          { id: 'true', text: 'Verdadero' },
          { id: 'false', text: 'Falso' },
        ],
        correctOptionIds: ['true'],
        explanation: 'Cada solicitud en `privacy_requests` crea y enlaza un ticket en `support_tickets` para garantizar seguimiento y respuesta.',
        displayOrder: 3,
      },
    ],
  },
  {
    slug: 'mod-6-normas-convivencia-politicas',
    moduleNumber: 6,
    title: 'Módulo 6 · Normas, Convivencia y Políticas',
    description:
      'Las 14 áreas de convivencia, prevención de acoso, integridad académica, sistema de reportes, sanciones graduadas y apelaciones.',
    category: 'CONVIVENCIA',
    targetAudience: 'ALL',
    estimatedMinutes: 25,
    linkedFeatureKeys: ['coexistence-norms', 'reports', 'graduated-sanctions', 'appeals'],
    displayOrder: 6,
    lessons: [
      {
        slug: 'm6-l1-normas-convivencia-14-areas',
        title: 'Normas de convivencia escolar y digital en MyStudent',
        summary:
          'Resumen operativo de las 14 reglas esenciales para mantener un entorno educativo seguro, respetuoso y libre de acoso.',
        linkedFeatureKey: 'coexistence-norms',
        estimatedMinutes: 9,
        displayOrder: 1,
        contentMarkdown:
          'La convivencia en MyStudent se apoya en normas explícitas y visibles en el Centro Legal y de Convivencia:\n\n- Respeto obligatorio y **tolerancia cero al acoso, ciberacoso, insultos o discriminación**.\n- Prohibición estricta de compartir contenido peligroso, violento, ilegal o sexual, así como suplantar a docentes, compañeros o personal de MyStudent.\n- **Protección de datos de terceros (doxing)**: nunca publicar teléfonos, direcciones, capturas privadas ni calificaciones de otras personas.\n- Prohibición absoluta de spam, estafas, phishing, fraude académico o uso abusivo de herramientas.\n- Cuidado de grupos y clases: respetar el propósito educativo y colaborar de buena fe.',
        examples: [
          {
            title: 'Detectas una cuenta suplantando a un profesor',
            scenario: 'Alguien usa el nombre de un docente y pide correos personales por el muro.',
            steps: [
              'No compartas ningún dato personal ni respondas provocaciones.',
              'Usa el botón Reportar sobre la publicación o usuario indicando "Suplantación de identidad".',
            ],
          },
        ],
        diagramSpec: {
          title: 'Pilares de convivencia segura',
          kind: 'layers',
          nodes: [
            { id: '1', label: 'Respeto e Inclusión', detail: 'Cero insultos, odio, discriminación ni hostigamiento' },
            { id: '2', label: 'Integridad e Identidad', detail: 'Sin suplantación, trampas, spam ni phishing' },
            { id: '3', label: 'Cuidado de Datos', detail: 'Prohibido difundir datos privados propios o ajenos' },
            { id: '4', label: 'Colaboración Sana', detail: 'Uso educativo constructivo de grupos, clases y mensajería' },
          ],
        },
        glossary: [
          { term: 'Doxing', definition: 'Publicación maliciosa de información personal identificativa de otra persona sin su consentimiento.' },
          { term: 'Phishing', definition: 'Intento engañoso de obtener contraseñas, tokens o datos personales haciéndose pasar por un servicio o persona.' },
        ],
        reviewQuestions: [
          {
            question: '¿Está permitido publicar capturas de conversaciones privadas de otro compañero en el muro global?',
            keyAnswer: 'No. Vulnera la confidencialidad y la prohibición de compartir datos personales o conversaciones privadas de terceros.',
          },
        ],
      },
      {
        slug: 'm6-l2-reportes-y-sanciones-graduadas',
        title: 'Sistema de reportes y sanciones graduadas en 5 niveles',
        summary:
          'Cómo reportar incidentes y cómo se aplica la proporcionalidad en las medidas correctivas.',
        linkedFeatureKey: 'graduated-sanctions',
        estimatedMinutes: 8,
        displayOrder: 2,
        contentMarkdown:
          'Cuando ocurre una infracción, cualquier usuario puede enviar un **Reporte (`reports`)** sobre usuarios, publicaciones, comentarios, mensajes, clases o grupos, y además **Bloquear (`user_blocks`)** inmediatamente al agresor.\n\nLas medidas se aplican de forma **graduada y proporcional**:\n1. **Advertencia (`WARNING`)**: infracciones leves iniciales o despistes corregibles.\n2. **Retirada de contenido (`CONTENT_REMOVAL`)**: eliminación de publicaciones o comentarios que infringen normas.\n3. **Restricción temporal (`TEMP_RESTRICTION`)**: limitación temporal de participación social ante reincidencia.\n4. **Suspensión temporal (`SUSPENSION`)**: bloqueo temporal con fecha de fin (`suspended_until`) y motivo visible.\n5. **Bloqueo permanente (`BLOCK`)**: reservado a infracciones graves, reincidencia crítica o riesgo para menores.',
        examples: [
          {
            title: 'Infracción leve vs infracción crítica',
            scenario: 'Comparativa de proporcionalidad.',
            steps: [
              'Spam repetido en una clase tras primer aviso -> Retirada de contenido y posible restricción temporal.',
              'Amenazas graves, acoso sostenido o riesgo para menores -> Suspensión inmediata o bloqueo permanente y escalado a ADMIN.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Escala graduada de 5 niveles',
          kind: 'flow',
          nodes: [
            { id: '1', label: '1. Advertencia', detail: 'Aviso educativo registrado sin bloqueo de cuenta' },
            { id: '2', label: '2. Retirada de Contenido', detail: 'Ocultación o borrado de publicación/comentario infractor' },
            { id: '3', label: '3. Restricción Temporal', detail: 'Limitación preventiva en interacción comunitaria' },
            { id: '4', label: '4. Suspensión Temporal', detail: 'Acceso suspendido hasta fecha concreta con motivo explícito' },
            { id: '5', label: '5. Bloqueo Permanente', detail: 'Cierre de acceso ante hechos graves o reincidencia severa' },
          ],
        },
        glossary: [
          { term: 'Proporcionalidad', definition: 'Criterio por el que la sanción corresponde exactamente a la gravedad, impacto y reincidencia del hecho.' },
        ],
        reviewQuestions: [
          {
            question: '¿Debe aplicarse siempre bloqueo permanente ante cualquier primer fallo leve?',
            keyAnswer: 'No. Debe seguirse la escala graduada salvo hechos graves o de riesgo para menores que requieran medida inmediata.',
          },
        ],
      },
      {
        slug: 'm6-l3-apelaciones-y-reclamaciones',
        title: 'Derecho a explicación, revisión humana y apelaciones',
        summary:
          'Cómo consultar el motivo de una sanción y presentar una apelación formal mediante `moderation_appeals`.',
        linkedFeatureKey: 'appeals',
        estimatedMinutes: 8,
        displayOrder: 3,
        contentMarkdown:
          'Toda sanción debe ser trazable y comprensible. Los estudiantes tienen derecho a conocer el motivo (`status_reason` o detalle de la acción) y a solicitar una revisión humana mediante el formulario de **Apelaciones (`moderation_appeals`)** disponible en el Centro Legal.\n\nLas apelaciones pasan por los estados `PENDING`, `UNDER_REVIEW`, `UPHELD` (confirmada) o `OVERTURNED` (revocada), siempre revisadas por personal distinto o superior cuando sea necesario y con nota de resolución motivada.',
        examples: [
          {
            title: 'Apelar una suspensión por malentendido contextual',
            scenario: 'Consideras que una respuesta educativa fue interpretada fuera de contexto.',
            steps: [
              'Accedes a Centro Legal -> Convivencia y Reclamaciones.',
              'Seleccionas la acción de moderación, explicas los hechos con respeto y envías la apelación.',
              'Recibes notificación cuando el equipo emite su resolución en `moderation_appeals`.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Ciclo de una apelación',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'Presentación (PENDING)', detail: 'El estudiante expone su motivo y contexto' },
            { id: '2', label: 'En Revisión (UNDER_REVIEW)', detail: 'Revisión humana del contexto y antecedentes' },
            { id: '3', label: 'Resolución Motivada', detail: 'UPHELD (se mantiene) u OVERTURNED (se revoca/ajusta)' },
          ],
        },
        glossary: [
          { term: 'Apelación', definition: 'Mecanismo formal para solicitar la reevaluación humana de una medida de moderación.' },
        ],
        reviewQuestions: [
          {
            question: '¿Qué estados finales puede tener una apelación en `moderation_appeals`?',
            keyAnswer: 'UPHELD (medida confirmada) u OVERTURNED (medida revocada).',
          },
        ],
      },
    ],
    practiceQuestions: [
      {
        slug: 'prac-m6-q1',
        questionType: 'SINGLE_CHOICE',
        prompt: '¿Qué nivel de la escala graduada corresponde a eliminar una publicación ofensiva sin suspender todavía toda la cuenta si es un hecho aislado moderado?',
        scenarioContext: 'Aplicación proporcional de sanciones.',
        options: [
          { id: 'a', text: 'Nivel 2: Retirada de contenido (`CONTENT_REMOVAL`)' },
          { id: 'b', text: 'Nivel 5: Bloqueo permanente inmediato sin motivo' },
          { id: 'c', text: 'Ignorar el reporte' },
          { id: 'd', text: 'Publicar el correo del infractor como castigo' },
        ],
        correctOptionIds: ['a'],
        explanation: 'La escala graduada permite retirar el contenido infractor (y emitir advertencia) antes de escalar a suspensiones cuando procede.',
        displayOrder: 1,
      },
      {
        slug: 'prac-m6-q2',
        questionType: 'TRUE_FALSE',
        prompt: 'Un estudiante sancionado puede presentar una apelación formal para pedir revisión humana de la medida.',
        scenarioContext: 'Garantías de transparencia.',
        options: [
          { id: 'true', text: 'Verdadero' },
          { id: 'false', text: 'Falso' },
        ],
        correctOptionIds: ['true'],
        explanation: 'El sistema cuenta con `moderation_appeals` en el Centro Legal para revisar sanciones y registrar resoluciones motivadas.',
        displayOrder: 2,
      },
      {
        slug: 'prac-m6-q3',
        questionType: 'CASE_STUDY',
        prompt: 'En un chat grupal, un alumno comparte capturas del DNI y teléfono de otro compañero sin permiso. ¿Cómo debe actuar la plataforma?',
        scenarioContext: 'Caso práctico de doxing.',
        options: [
          { id: 'a', text: 'Dejar el contenido porque ocurrió en un grupo privado' },
          { id: 'b', text: 'Retirar de inmediato la información personal, sancionar gravemente la exposición de datos y proteger a la víctima' },
          { id: 'c', text: 'Reenviar la captura a otros moderadores por diversión' },
          { id: 'd', text: 'Cerrar el grupo entero sin revisar al autor' },
        ],
        correctOptionIds: ['b'],
        explanation: 'El doxing y la exposición de datos personales está estrictamente prohibido en todos los espacios y requiere retirada inmediata y medida firme.',
        displayOrder: 3,
      },
    ],
  },
  {
    slug: 'mod-7-formacion-moderadores',
    moduleNumber: 7,
    title: 'Módulo 7 · Formación Oficial para Moderadores',
    description:
      'Itinerario oficial para candidatos y moderadores: alcance del rol MODERATOR, criterio en reportes, soporte, conflicto de interés y escalado.',
    category: 'ITINERARIO MODERATOR',
    targetAudience: 'MODERATOR',
    estimatedMinutes: 30,
    linkedFeatureKeys: ['moderation-panel', 'support-tickets', 'escalation', 'staff-conduct'],
    displayOrder: 7,
    lessons: [
      {
        slug: 'm7-l1-alcance-y-limites-moderator',
        title: 'Alcance real y límites estrictos del rol MODERATOR',
        summary:
          'Qué funciones ejerce un moderador en el Centro de Control y qué operaciones están bloqueadas por arquitectura.',
        linkedFeatureKey: 'moderation-panel',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'El rol **MODERATOR** protege la convivencia diaria de MyStudent, pero su poder está estrictamente acotado:\n\n- **Puede**: revisar reportes en cola, aplicar acciones de moderación comunitaria documentadas, atender tickets de soporte asignados, revisar apelaciones cuando corresponda y consultar convocatorias de Staff solo si un ADMIN le otorgó permiso explícito en `recruitment_reviewer_permissions`.\n- **NO puede**: cambiar roles de usuario (`STUDENT`/`ADMIN`), editar documentos legales ni configuraciones de privacidad global, aprobar autorizaciones parentales de menores de 14 años, acceder a datos académicos privados de estudiantes ni editar Academy sin permiso `can_edit_academy = true`.',
        examples: [
          {
            title: 'Conflicto de interés en una clase propia',
            scenario: 'Un moderador recibe un reporte contra un amigo cercano o un compañero que le insultó personalmente.',
            steps: [
              'Se abstiene de resolver el reporte directamente por conflicto de interés.',
              'Deja constancia en nota interna y lo escala a otro moderador imparcial o a un ADMIN.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Fronteras operativas del rol MODERATOR',
          kind: 'matrix',
          nodes: [
            { id: '1', label: 'Permitido', detail: 'Reportes, convivencia, soporte, notas internas y escalado' },
            { id: '2', label: 'Bajo Permiso Explícito', detail: 'Ver/corregir reclutamiento o editar Academy si ADMIN lo habilita' },
            { id: '3', label: 'Prohibido por Seguridad', detail: 'Cambiar roles, aprobar tutores <14, editar Legal o espiar datos privados' },
          ],
        },
        glossary: [
          { term: 'Conflicto de interés', definition: 'Situación en la que un moderador está implicado personalmente o tiene vínculo estrecho con una parte del reporte.' },
        ],
        reviewQuestions: [
          {
            question: '¿Qué debe hacer un moderador si recibe un reporte sobre un problema en el que él mismo es parte afectada?',
            keyAnswer: 'Abstenerse, documentar la situación de forma neutral y escalar el caso a otro moderador o administrador.',
          },
        ],
      },
      {
        slug: 'm7-l2-criterio-reportes-y-evidencia',
        title: 'Metodología de análisis de reportes, contexto y proporcionalidad',
        summary:
          'Cómo distinguir reportes legítimos de falsos reportes, evaluar el contexto educativo y motivar cada decisión.',
        linkedFeatureKey: 'moderation-panel',
        estimatedMinutes: 10,
        displayOrder: 2,
        contentMarkdown:
          'Antes de aplicar cualquier sanción, un moderador aplica un protocolo en 4 pasos:\n\n1. **Verificar hechos y contexto**: leer el mensaje o publicación denunciada dentro de su hilo completo, sin guiarse solo por rumores.\n2. **Comprobar historial**: revisar si existen advertencias previas o si es un caso aislado.\n3. **Seleccionar nivel proporcional**: aplicar la mínima medida efectiva de la escala graduada.\n4. **Documentar en registro**: redactar `resolution_note` y `reason` claros, objetivos y libres de juicios personales.',
        examples: [
          {
            title: 'Falso reporte coordinado',
            scenario: 'Tres cuentas reportan a un alumno sin infracción real tras una discusión académica.',
            steps: [
              'El moderador revisa las evidencias y comprueba que no hay violación de normas.',
              'Desestima el reporte (`DISMISSED`) dejando nota objetiva y vigila si existe abuso deliberado del sistema de reportes.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Protocolo de 4 pasos en moderación',
          kind: 'flow',
          nodes: [
            { id: '1', label: '1. Evidencia y Contexto', detail: 'Comprobar contenido denunciado e historial real' },
            { id: '2', label: '2. Riesgo / Gravedad', detail: '¿Hay riesgo para menores, acoso o doxing? Prioridad HIGH' },
            { id: '3', label: '3. Medida Proporcional', detail: 'Desestimar, advertir, retirar, restringir o escalar suspensión' },
            { id: '4', label: '4. Nota Auditable', detail: 'Motivo objetivo en moderation_actions y notificación clara' },
          ],
        },
        glossary: [
          { term: 'Nota interna vs Motivo público', definition: 'La nota interna sirve para coordinación del staff; el motivo hacia el usuario debe explicar con claridad la norma vulnerada sin filtrar datos de terceros.' },
        ],
        reviewQuestions: [
          {
            question: '¿Se debe revelar al usuario sancionado la identidad de quien lo reportó?',
            keyAnswer: 'No. La identidad del denunciante es confidencial salvo exigencia legal formal.',
          },
        ],
      },
      {
        slug: 'm7-l3-soporte-escalado-confidencialidad',
        title: 'Soporte al estudiante, escalado a ADMIN y secreto profesional',
        summary:
          'Uso de `support_tickets`, `is_internal_note`, escalado urgente ante incidentes graves y confidencialidad del staff.',
        linkedFeatureKey: 'support-tickets',
        estimatedMinutes: 10,
        displayOrder: 3,
        contentMarkdown:
          'En **Soporte**, los moderadores responden dudas con trato cercano y respetuoso. Las notas internas (`is_internal_note = true`) jamás son visibles para el usuario y no deben contener descalificaciones.\n\n**Escalado obligatorio a ADMIN/SUPERADMIN**:\n- Cualquier sospecha de riesgo grave para un menor (grooming, amenazas, autolesiones o explotación).\n- Solicitudes legales, brechas de seguridad, incidentes técnicos críticos o peticiones ARCO+.\n- Necesidad de bloqueo permanente o revisión de permisos administrativos.\n\nTodo moderador queda sujeto al Acuerdo de Confidencialidad: está prohibido comentar o capturar casos de soporte/moderación fuera de los canales oficiales.',
        examples: [
          {
            title: 'Ticket sobre solicitud de privacidad recibido en soporte general',
            scenario: 'Un estudiante escribe en un ticket general pidiendo borrar todos sus datos.',
            steps: [
              'Responde amablemente indicando el canal oficial de Derechos ARCO+ y eliminación en el Centro Legal.',
              'Escala o etiqueta el ticket hacia ADMIN para garantizar cumplimiento de plazos legales.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Matriz de escalado inmediato',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'Incidencia Leve/Media', detail: 'Resuelve MODERATOR con registro completo' },
            { id: '2', label: 'Riesgo Menores / Delito', detail: 'Contención inmediata + escalado urgente a ADMIN' },
            { id: '3', label: 'Derechos ARCO+ / Legal', detail: 'Derivación directa a ADMIN y Centro Legal' },
          ],
        },
        glossary: [
          { term: 'Escalado inmediato', definition: 'Transferencia prioritaria de un caso crítico a Administración sin esperar resolución ordinaria.' },
        ],
        reviewQuestions: [
          {
            question: '¿Qué hace un moderador si detecta un posible caso de grooming o amenaza grave contra un menor?',
            keyAnswer: 'Aplica contención preventiva inmediata si es necesario, preserva las evidencias y escala de inmediato a ADMIN/SUPERADMIN.',
          },
        ],
      },
    ],
    practiceQuestions: [
      {
        slug: 'prac-m7-q1',
        questionType: 'CASE_STUDY',
        prompt: 'Recibes un reporte contra un usuario por publicar insultos hacia ti en un debate académico. ¿Cuál es la actuación correcta como moderador?',
        scenarioContext: 'Ética e imparcialidad en moderación.',
        options: [
          { id: 'a', text: 'Bloquearlo permanentemente al instante sin explicaciones' },
          { id: 'b', text: 'Abstenerte por conflicto de interés y escalar el caso a otro moderador o administrador' },
          { id: 'c', text: 'Responder insultando desde el panel oficial' },
          { id: 'd', text: 'Borrar el reporte para que no quede rastro' },
        ],
        correctOptionIds: ['b'],
        explanation: 'Cuando el moderador es parte implicada debe apartarse del caso y delegar la decisión en un revisor imparcial.',
        displayOrder: 1,
      },
      {
        slug: 'prac-m7-q2',
        questionType: 'SINGLE_CHOICE',
        prompt: '¿Qué está terminantemente prohibido hacer con las capturas o detalles de un ticket de soporte o reporte?',
        scenarioContext: 'Confidencialidad del staff.',
        options: [
          { id: 'a', text: 'Documentar el resumen técnico en la nota interna del ticket' },
          { id: 'b', text: 'Compartirlos por redes externas, chats personales o con otros estudiantes' },
          { id: 'c', text: 'Escalarlos a un administrador cuando hay riesgo de seguridad' },
          { id: 'd', text: 'Usar el registro oficial para dar seguimiento al caso' },
        ],
        correctOptionIds: ['b'],
        explanation: 'El Acuerdo de Confidencialidad del Staff prohíbe extraer o divulgar información de incidencias fuera del sistema oficial.',
        displayOrder: 2,
      },
      {
        slug: 'prac-m7-q3',
        questionType: 'TRUE_FALSE',
        prompt: 'Si un usuario tiene un reporte de riesgo grave para un menor, el moderador debe escalarlo inmediatamente a Administración tras asegurar la evidencia.',
        scenarioContext: 'Protocolo de escalado.',
        options: [
          { id: 'true', text: 'Verdadero' },
          { id: 'false', text: 'Falso' },
        ],
        correctOptionIds: ['true'],
        explanation: 'Los casos de seguridad de menores requieren contención rápida y escalado urgente a ADMIN/SUPERADMIN.',
        displayOrder: 3,
      },
    ],
  },
  {
    slug: 'mod-8-formacion-administradores',
    moduleNumber: 8,
    title: 'Módulo 8 · Formación Oficial para Administradores',
    description:
      'Itinerario oficial para candidatos y administradores: Centro de Control, auditoría, acceso excepcional, Staff Recruitment, CMS de Academy y Gobierno Legal.',
    category: 'ITINERARIO ADMIN',
    targetAudience: 'ADMIN',
    estimatedMinutes: 35,
    linkedFeatureKeys: ['control-center', 'audit-logs', 'staff-recruitment', 'academy-cms', 'legal-governance'],
    displayOrder: 8,
    lessons: [
      {
        slug: 'm8-l1-centro-control-auditoria-y-limites',
        title: 'Centro de Control, Auditoría y Límites sobre Datos Académicos',
        summary:
          'Cómo administrar la plataforma desde las analíticas sin PII, la auditoría en `admin_logs` y la regla de acceso excepcional.',
        linkedFeatureKey: 'control-center',
        estimatedMinutes: 12,
        displayOrder: 1,
        contentMarkdown:
          'El **Centro de Control** centraliza Estadísticas, Analíticas (sin PII mediante `actor_hash`), Usuarios y Roles, Moderación, Soporte, Notificaciones y Seguridad, Selección de Personal, Academy CMS y Gobierno Legal.\n\n**Regla crítica de privacidad administrativa**: tener rol `ADMIN` o `SUPERADMIN` no autoriza a consultar indiscriminadamente notas, apuntes privados, tareas o mensajes privados de estudiantes. Cualquier intervención técnica excepcional debe responder a incidencia, requerimiento legal o seguridad verificada y quedar registrada en `admin_logs` con actor, rol, objetivo y motivo.',
        examples: [
          {
            title: 'Consulta de crecimiento sin invadir privacidad',
            scenario: 'Necesitas saber cuántos estudiantes completaron sesiones de estudio esta semana.',
            steps: [
              'Entras en Analíticas agregadas (`analytics_daily_rollups` / `analytics_events`).',
              'Obtienes métricas reales globales sin ver nombres ni materias privadas individuales.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Arquitectura de Gobierno y Auditoría',
          kind: 'layers',
          nodes: [
            { id: '1', label: 'Analíticas Agregadas Zero-PII', detail: 'Métricas reales diarias con actor_hash irreversible' },
            { id: '2', label: 'Gestión de Usuarios y Roles', detail: 'Cambios de rol o estado auditados en admin_logs' },
            { id: '3', label: 'Seguridad e Incidentes', detail: 'Monitorización de errores, Web Push, Email y bloqueos' },
            { id: '4', label: 'Principio de Acceso Excepcional', detail: 'Cero inspección arbitraria de contenido académico privado' },
          ],
        },
        glossary: [
          { term: 'Zero-PII Analytics', definition: 'Recolección de métricas de uso de plataforma mediante identificadores hash no identificables personalmente.' },
        ],
        reviewQuestions: [
          {
            question: '¿Por qué `analytics_events` utiliza `actor_hash` en lugar de publicar nombres o emails en las métricas?',
            keyAnswer: 'Para obtener estadísticas fiables de uso y crecimiento sin exponer datos personales en el panel de analíticas.',
          },
        ],
      },
      {
        slug: 'm8-l2-reclutamiento-y-academy-cms',
        title: 'Dirección de Staff Recruitment y Gestión Viva de MyStudent Academy',
        summary:
          'Cómo evaluar candidatos, separar el banco privado del de práctica en Academy y mantener las lecciones sincronizadas.',
        linkedFeatureKey: 'academy-cms',
        estimatedMinutes: 11,
        displayOrder: 2,
        contentMarkdown:
          'En **MyStudent Staff Recruitment**, la asignación de roles (`MODERATOR` o `ADMIN`) **nunca es automática** aunque el candidato apruebe el examen: exige evaluación de respuestas abiertas, verificación de requisitos y resolución manual auditada en `recruitment_decisions`.\n\nEn **Academy CMS** (Centro de Control -> Academia), los administradores editan módulos, crean revisiones de lecciones (`academy_lesson_revisions`) y marcan lecciones como desactualizadas (`needs_review = true`) cuando cambia una función real de la app. Asimismo, los bancos permanecen separados: `academy_practice_questions` es público para estudiar y `recruitment_questions` es estrictamente privado para el examen.',
        examples: [
          {
            title: 'Sincronizar Academy tras ampliar el temporizador',
            scenario: 'Se añade una nueva opción real en el Temporizador de Estudio.',
            steps: [
              'En Centro de Control -> Academia, marcas la lección correspondiente como "Necesita revisión".',
              'Editas la lección con el funcionamiento real y publicas una nueva revisión incrementando `version_number`.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Separación Academy vs Staff Recruitment',
          kind: 'matrix',
          nodes: [
            { id: '1', label: 'Academy (Abierto a todos)', detail: 'Módulos 1–8 + práctica en academy_practice_questions' },
            { id: '2', label: 'Itinerario Oficial', detail: 'Módulos 7 y 8 sirven de preparación enlazada desde RecruitmentView' },
            { id: '3', label: 'Banco Privado de Examen', detail: 'recruitment_questions: secreto, mezcla objetiva y desarrollo' },
            { id: '4', label: 'Decisión Humana Auditada', detail: 'ADMIN aprueba manualmente y otorga el rol en perfiles + admin_logs' },
          ],
        },
        glossary: [
          { term: 'Revisión de lección', definition: 'Registro histórico en `academy_lesson_revisions` que documenta cada actualización de contenido.' },
        ],
        reviewQuestions: [
          {
            question: '¿Puede una pregunta del banco privado `recruitment_questions` copiarse como pregunta de entrenamiento en Academy?',
            keyAnswer: 'No. Las preguntas de práctica de Academy pertenecen a `academy_practice_questions` y son independientes del examen oficial.',
          },
        ],
      },
      {
        slug: 'm8-l3-gobierno-legal-menores-y-versionado',
        title: 'Gobierno Legal, Versionado Inmutable, Menores y Derechos ARCO+',
        summary:
          'Cómo gestionar los 18 documentos legales sin inventar datos, validar campos pendientes, aprobar autorizaciones y resolver derechos ARCO+.',
        linkedFeatureKey: 'legal-governance',
        estimatedMinutes: 12,
        displayOrder: 3,
        contentMarkdown:
          'El panel **Legal y cumplimiento** permite completar los campos corporativos y jurídicos aún pendientes (titular, NIF, domicilios, DPO, encargados, transferencias, plazos y bases jurídicas) en `legal_compliance_placeholders`.\n\n**Reglas inviolables de cumplimiento**:\n1. **Versionado inmutable**: un trigger SQL (`guard_legal_version_immutability`) prohíbe alterar silenciosamente una versión publicada o ya aceptada; todo cambio exige crear una nueva versión (`DRAFT` -> `PENDING_REVIEW` -> `APPROVED_FOR_PUBLICATION` -> `PUBLISHED`).\n2. **Bloqueo <14**: no activar `under14_registration_enabled` hasta completar e inspeccionar la validación legal y de autorización parental.\n3. **Autorizaciones y ARCO+**: verificar identidad, revisar solicitudes en `privacy_requests` y gestionar peticiones de eliminación respetando las retenciones mínimas legales.',
        examples: [
          {
            title: 'Publicar versión definitiva de Política de Privacidad',
            scenario: 'El equipo jurídico entrega NIF, domicilio, DPO, encargados y plazos reales.',
            steps: [
              'Rellenas todos los campos de `legal_compliance_placeholders` en Administración Legal.',
              'Creas una nueva versión `1.0`, avanzas el flujo a `APPROVED_FOR_PUBLICATION` y finalmente a `PUBLISHED`.',
              'La versión anterior pasa automáticamente a `SUPERSEDED` conservando íntegro el historial de `user_acceptances`.',
            ],
          },
        ],
        diagramSpec: {
          title: 'Ciclo de vida inmutable de documentos legales',
          kind: 'flow',
          nodes: [
            { id: '1', label: 'DRAFT (Borrador)', detail: 'Edición interna mientras falten datos o revisión legal' },
            { id: '2', label: 'PENDING_REVIEW', detail: 'Sometido a comprobación de campos obligatorios y texto jurídico' },
            { id: '3', label: 'APPROVED_FOR_PUBLICATION', detail: 'Validado para entrar en vigor con fecha programada' },
            { id: '4', label: 'PUBLISHED (Inmutable)', detail: 'Vigente; la versión previa pasa a SUPERSEDED sin perder historial' },
          ],
        },
        glossary: [
          { term: 'SUPERSEDED', definition: 'Estado de una versión legal que fue válida en el pasado y ha sido sustituida por una más reciente sin borrarse.' },
        ],
        reviewQuestions: [
          {
            question: '¿Por qué no se edita directamente el texto de una versión legal en estado PUBLISHED?',
            keyAnswer: 'Porque invalidaría la prueba jurídica de qué texto exacto aceptaron los usuarios; la BD bloquea esa edición y exige crear una nueva versión.',
          },
        ],
      },
    ],
    practiceQuestions: [
      {
        slug: 'prac-m8-q1',
        questionType: 'SINGLE_CHOICE',
        prompt: '¿Qué sucede si un administrador intenta modificar directamente el `content_markdown` de una versión legal que ya fue aceptada por usuarios?',
        scenarioContext: 'Integridad del historial legal.',
        options: [
          { id: 'a', text: 'Se sobrescribe silenciosamente sin dejar rastro' },
          { id: 'b', text: 'El trigger `guard_legal_version_immutability` lo impide y exige crear una nueva versión' },
          { id: 'c', text: 'Borra todas las aceptaciones previas automáticamente' },
          { id: 'd', text: 'Convierte el documento en un apunte público' },
        ],
        correctOptionIds: ['b'],
        explanation: 'Tanto la lógica del backend como el trigger en PostgreSQL protegen las versiones publicadas o aceptadas exigiendo crear una nueva versión.',
        displayOrder: 1,
      },
      {
        slug: 'prac-m8-q2',
        questionType: 'TRUE_FALSE',
        prompt: 'Aunque un candidato supere la puntuación mínima en el examen de Staff Recruitment, la concesión del rol MODERATOR o ADMIN sigue requiriendo revisión y aprobación manual del administrador.',
        scenarioContext: 'Seguridad en asignación de roles.',
        options: [
          { id: 'true', text: 'Verdadero' },
          { id: 'false', text: 'Falso' },
        ],
        correctOptionIds: ['true'],
        explanation: 'La asignación de roles de staff nunca es automática; siempre exige evaluación humana y decisión auditada en `recruitment_decisions` y `admin_logs`.',
        displayOrder: 2,
      },
      {
        slug: 'prac-m8-q3',
        questionType: 'CASE_STUDY',
        prompt: 'Un candidato pide habilitar de inmediato el registro para niños de 11 años porque el sistema ya tiene tablas de autorización parental. ¿Qué debes comprobar antes?',
        scenarioContext: 'Cumplimiento en protección de menores (<14).',
        options: [
          { id: 'a', text: 'Activar el interruptor directamente aunque falte el aviso legal y la revisión jurídica' },
          { id: 'b', text: 'Confirmar que existen responsables legales completos, política validada, procedimiento de verificación de tutores activo y validación legal explícita' },
          { id: 'c', text: 'Pedir a los niños que suban una foto de su cara por webcam' },
          { id: 'd', text: 'Desactivar todas las normas de convivencia' },
        ],
        correctOptionIds: ['b'],
        explanation: 'No se debe activar el alta de menores de 14 hasta completar la configuración legal y validar el procedimiento de autorización parental verificable (y nunca con cámara ni biometría).',
        displayOrder: 3,
      },
    ],
  },
];

interface LegalDocSeed {
  slug: string;
  title: string;
  category: string;
  audience: 'ALL' | 'MINORS' | 'STAFF';
  summary: string;
  normativeRefs: string[];
  pendingLegalFields: string[];
  sections: Array<{ id: string; title: string; body: string }>;
}

const LEGAL_DOCS_SEED: LegalDocSeed[] = [
  {
    slug: 'terminos-y-condiciones',
    title: 'Términos y Condiciones de Uso',
    category: 'CONTRATACIÓN Y USO',
    audience: 'ALL',
    summary: 'Reglas generales de acceso gratuito, cuentas, responsabilidades y funcionamiento educativo de MyStudent.',
    normativeRefs: ['LSSI-CE (Ley 34/2002)', 'RGPD (UE 2016/679)', 'Real Decreto Legislativo 1/2007 (cuando aplique)'],
    pendingLegalFields: ['Identidad del titular', 'NIF/CIF', 'Domicilio legal', 'Jurisdicción aplicable confirmada', 'Email oficial legal'],
    sections: [
      { id: 'objeto', title: '1. Objeto y carácter gratuito', body: 'MyStudent ofrece un entorno digital educativo gratuito para organización académica, estudio y colaboración controlada. No incluye pagos, suscripciones ni publicidad comportamental.' },
      { id: 'titular', title: '2. Identificación del titular', body: '[PENDIENTE DE CONFIRMAR: razón social/titular, NIF/CIF, domicilio social y correo oficial legal antes de publicación definitiva].' },
      { id: 'edad-registro', title: '3. Requisitos de edad y registro', body: 'El registro autónomo está previsto para personas con edad legal habilitada. El acceso para menores de 14 años permanece desactivado hasta validación formal del procedimiento de autorización parental.' },
      { id: 'uso-permitido', title: '4. Obligaciones de uso y suspensión', body: 'El usuario se compromete a aportar información veraz en su cuenta y respetar las Normas de Convivencia. Las medidas correctivas siguen una escala graduada con derecho de apelación.' },
      { id: 'cambios', title: '5. Modificaciones y versionado', body: 'Toda modificación de estos términos genera una nueva versión numerada sin alterar retroactivamente versiones anteriores aceptadas.' },
    ],
  },
  {
    slug: 'politica-de-privacidad',
    title: 'Política de Privacidad',
    category: 'PROTECCIÓN DE DATOS',
    audience: 'ALL',
    summary: 'Tratamiento de datos académicos y personales, minimización, seguridad, destinatarios, conservación y derechos.',
    normativeRefs: ['RGPD (UE 2016/679)', 'LOPDGDD (LO 3/2018)'],
    pendingLegalFields: ['Responsable del tratamiento', 'Contacto DPO/Privacidad', 'Bases jurídicas definitivas', 'Encargados del tratamiento', 'Ubicación/transferencias', 'Plazos exactos de conservación'],
    sections: [
      { id: 'responsable', title: '1. Responsable del tratamiento', body: '[PENDIENTE DE CONFIRMAR: identidad del responsable, NIF, dirección postal y contacto del Delegado de Protección de Datos si procede].' },
      { id: 'datos-tratados', title: '2. Categorías de datos tratados', body: 'Datos de cuenta y autenticación, perfil académico (nivel, curso y centro opcional no público), contenido académico privado (asignaturas, tareas, exámenes, notas, apuntes, sesiones), interacción social elegida por el usuario y consentimientos.' },
      { id: 'bases-plazos', title: '3. Finalidades, bases jurídicas y conservación', body: '[PENDIENTE DE CONFIRMAR: matriz definitiva de bases jurídicas art. 6 RGPD y plazos exactos de conservación tras baja o inactividad].' },
      { id: 'encargados', title: '4. Encargados del tratamiento y transferencias', body: '[PENDIENTE DE CONFIRMAR: listado contractual de proveedores tecnológicos (autenticación, base de datos, analítica opcional) y ubicación exacta/cláusulas de transferencia].' },
      { id: 'derechos', title: '5. Derechos de las personas usuarias', body: 'Puedes ejercer acceso, rectificación, supresión, limitación, oposición, portabilidad y retirada del consentimiento desde el Centro Legal y de Privacidad.' },
    ],
  },
  {
    slug: 'politica-de-cookies',
    title: 'Política de Cookies',
    category: 'COOKIES Y TELEMETRÍA',
    audience: 'ALL',
    summary: 'Clasificación real de cookies y almacenamiento local: estrictamente necesarias, preferencias y analítica opcional consentida.',
    normativeRefs: ['LSSI-CE art. 22.2', 'Guía AEPD sobre Cookies', 'RGPD'],
    pendingLegalFields: ['Titular responsable', 'Listado técnico definitivo de cookies de terceros en producción', 'Duración exacta de cookies analíticas'],
    sections: [
      { id: 'definicion', title: '1. Qué tecnologías utilizamos', body: 'MyStudent utiliza tokens de sesión y almacenamiento local necesario para mantener la autenticación, preferencias de interfaz y el registro de consentimiento. No utiliza publicidad comportamental ni perfiles comerciales.' },
      { id: 'categorias', title: '2. Categorías reales configurables', body: '1) Estrictamente necesarias (siempre activas para seguridad y sesión). 2) Preferencias (tema visual e idioma). 3) Analítica opcional (@vercel/analytics y speed-insights, bloqueadas hasta consentimiento expreso).' },
      { id: 'control', title: '3. Cómo aceptar, rechazar o revocar', body: 'Desde el banner inicial o desde Centro Legal -> Cookies puedes rechazar toda analítica o revocar tu decisión en cualquier momento con efecto inmediato.' },
    ],
  },
  {
    slug: 'aviso-legal',
    title: 'Aviso Legal',
    category: 'IDENTIFICACIÓN LEGAL',
    audience: 'ALL',
    summary: 'Información identificativa exigida para servicios de la sociedad de la información (pendiente de datos societarios/titular).',
    normativeRefs: ['LSSI-CE (Ley 34/2002, art. 10)'],
    pendingLegalFields: ['Nombre/denominación social', 'NIF/CIF', 'Domicilio completo', 'Datos registrales si aplican', 'Email y teléfono de contacto oficial'],
    sections: [
      { id: 'identificacion', title: '1. Datos identificativos del prestador', body: '[PENDIENTE DE CONFIRMAR: denominación o persona titular, NIF/CIF, domicilio social/fiscal, inscripción registral en su caso y canal oficial de contacto].' },
      { id: 'propiedad', title: '2. Uso de la plataforma y propiedad', body: 'El uso de MyStudent queda sujeto a los Términos y Condiciones y a la normativa aplicable sobre propiedad intelectual y servicios digitales.' },
    ],
  },
  {
    slug: 'normas-de-convivencia',
    title: 'Normas de Convivencia y Uso Aceptable',
    category: 'CONVIVENCIA',
    audience: 'ALL',
    summary: 'Marco completo de comportamiento escolar y digital, reportes, bloqueos y escala graduada de 5 niveles.',
    normativeRefs: ['Digital Services Act (DSA)', 'LOPIVI (LO 8/2021)', 'Términos de MyStudent'],
    pendingLegalFields: ['Revisión legal final del cuadro de plazos de suspensión y conservación de sanciones'],
    sections: [
      { id: 'reglas', title: '1. Conductas prohibidas y convivencia', body: 'Se prohíbe el acoso, discriminación, contenido sexual o violento, suplantación, difusión de datos ajenos, spam, estafas, phishing, fraude académico y mal uso de clases, grupos o mensajes.' },
      { id: 'sanciones', title: '2. Sanciones graduadas y proporcionales', body: 'Advertencia -> Retirada de contenido -> Restricción temporal -> Suspensión temporal -> Bloqueo permanente, según gravedad y reincidencia.' },
      { id: 'apelaciones', title: '3. Explicación y derecho de revisión', body: 'Toda medida incluye motivo claro y vía de apelación en Centro Legal -> Convivencia y Reclamaciones.' },
    ],
  },
  {
    slug: 'proteccion-de-menores',
    title: 'Política de Protección de Menores y Seguridad Infantil',
    category: 'MENORES',
    audience: 'MINORS',
    summary: 'Salvaguardas específicas para menores, privacidad reforzada, lenguaje claro y canales de ayuda familiar.',
    normativeRefs: ['LOPIVI (LO 8/2021)', 'RGPD art. 8', 'LOPDGDD art. 7'],
    pendingLegalFields: ['Designación oficial de responsable interno de protección de menores', 'Email oficial del canal de familias'],
    sections: [
      { id: 'principios', title: '1. Interés superior del menor y privacidad alta', body: 'Las cuentas de menores cuentan con configuración restrictiva predeterminada, ocultación de centro educativo y ausencia total de anuncios personalizados o rastreo comercial.' },
      { id: 'prohibiciones', title: '2. Mecanismos prohibidos', body: 'MyStudent no utiliza cámaras, vigilancia biométrica ni reconocimiento facial para comprobar edad o supervisar el estudio.' },
      { id: 'familias', title: '3. Canal para familias, tutores y docentes', body: 'Las familias disponen de orientación pública y canal de contacto para solicitar revisión, retirada de autorización o aclaraciones sobre cuentas vinculadas.' },
    ],
  },
  {
    slug: 'autorizacion-parental',
    title: 'Autorización Parental y Verificación de Tutores (<14)',
    category: 'MENORES',
    audience: 'MINORS',
    summary: 'Reglas del procedimiento futuro para menores de 14 años (desactivado hasta validación formal).',
    normativeRefs: ['RGPD art. 8', 'LOPDGDD art. 7'],
    pendingLegalFields: ['Validación jurídica del método de verificación de identidad del tutor sin biometría ni almacenamiento innecesario de DNI', 'Activación administrativa explícita'],
    sections: [
      { id: 'estado', title: '1. Estado actual: procedimiento pendiente de activación', body: 'Actualmente `under14_registration_enabled` permanece desactivado por defecto. Ningún menor de 14 años puede completar alta autónoma hasta su validación técnica y jurídica.' },
      { id: 'garantias', title: '2. Requisitos cuando se active', body: 'Exigirá datos de contacto del tutor, alcance del consentimiento (cuenta, uso académico y comunidad opcional), validación verificada por administración y revocación inmediata en cualquier momento.' },
    ],
  },
  {
    slug: 'derechos-arco-privacidad',
    title: 'Política de Derechos de Privacidad y Solicitudes (ARCO+)',
    category: 'PROTECCIÓN DE DATOS',
    audience: 'ALL',
    summary: 'Procedimiento accesible para ejercer acceso, rectificación, supresión, limitación, oposición, portabilidad y reclamaciones.',
    normativeRefs: ['RGPD arts. 15-22', 'LOPDGDD arts. 12-18'],
    pendingLegalFields: ['Email oficial DPO/Privacidad', 'Autoridad de control aplicable confirmada según sede'],
    sections: [
      { id: 'catalogo', title: '1. Derechos disponibles', body: 'Acceso, Rectificación, Supresión, Limitación del tratamiento, Oposición, Portabilidad (incluyendo descarga JSON inmediata en ajustes), Retirada de consentimiento y Reclamación.' },
      { id: 'plazos', title: '2. Verificación de identidad y respuesta', body: 'Las solicitudes crean un ticket enlazado en Soporte (`privacy_requests`) para verificar identidad de forma proporcionada y dejar constancia de la resolución.' },
    ],
  },
  {
    slug: 'politica-retencion-eliminacion',
    title: 'Política de Retención, Bloqueo y Eliminación de Datos',
    category: 'PROTECCIÓN DE DATOS',
    audience: 'ALL',
    summary: 'Transparencia sobre baja de cuenta, periodo de gracia, purgado y bloqueo legal mínimo aplicable.',
    normativeRefs: ['RGPD art. 5.1.e y art. 17', 'LOPDGDD art. 32'],
    pendingLegalFields: ['Tabla exacta de plazos de conservación de logs de auditoría, tickets y expedientes de moderación'],
    sections: [
      { id: 'baja', title: '1. Eliminación de cuenta', body: 'El usuario puede solicitar eliminación estructurada con periodo de gracia o borrado definitivo inmediato tras confirmación escrita.' },
      { id: 'bloqueo', title: '2. Registros conservados por obligación legal o seguridad', body: '[PENDIENTE DE CONFIRMAR: plazos exactos de bloqueo] Los logs mínimos de seguridad, sanciones graves o trazabilidad legal se mantienen bloqueados de forma limitada cuando exista deber legal.' },
    ],
  },
  {
    slug: 'propiedad-intelectual',
    title: 'Política de Propiedad Intelectual y Derechos de Autor',
    category: 'PROPIEDAD INTELECTUAL',
    audience: 'ALL',
    summary: 'Titularidad de contenidos propios de MyStudent, Academy y apuntes subidos por los estudiantes.',
    normativeRefs: ['TRLPI (RDL 1/1996)', 'Directiva (UE) 2019/790'],
    pendingLegalFields: ['Titular formal de marcas y software de MyStudent', 'Email de notificaciones de copyright'],
    sections: [
      { id: 'plataforma', title: '1. Contenidos de la plataforma y Academy', body: '[PENDIENTE DE CONFIRMAR: titularidad formal] El software, estructura y materiales oficiales de MyStudent Academy pertenecen a su titular.' },
      { id: 'usuario', title: '2. Apuntes y materiales del estudiante', body: 'Los apuntes y documentos subidos siguen perteneciendo a su autor. Queda prohibido subir material con derechos de autor de terceros sin licencia o autorización para su difusión.' },
    ],
  },
  {
    slug: 'canal-denuncias-reportes',
    title: 'Canal de Reportes, Moderación y Apelaciones',
    category: 'SEGURIDAD Y DSA',
    audience: 'ALL',
    summary: 'Funcionamiento transparente de avisos de contenido ilícito o contrario a las normas, motivación de decisiones y apelación.',
    normativeRefs: ['Reglamento de Servicios Digitales (DSA, UE 2022/2065)', 'LOPIVI'],
    pendingLegalFields: ['Punto único de contacto DSA para autoridades y usuarios'],
    sections: [
      { id: 'aviso', title: '1. Presentación de reportes', body: 'Cualquier usuario puede reportar publicaciones, comentarios, mensajes, usuarios, clases o grupos indicando motivo y detalles.' },
      { id: 'revision', title: '2. Decisión motivada y apelación', body: 'Cada acción disciplinaria explica el motivo y puede apelarse mediante `moderation_appeals` para revisión humana independiente.' },
    ],
  },
  {
    slug: 'codigo-conducta-comunidad',
    title: 'Código de Conducta para Estudiantes y Grupos',
    category: 'CONVIVENCIA',
    audience: 'ALL',
    summary: 'Buenas prácticas de colaboración en clases, grupos de estudio, encuestas, eventos y retos.',
    normativeRefs: ['Normas de Convivencia de MyStudent'],
    pendingLegalFields: ['Validación pedagógica/legal final del texto'],
    sections: [
      { id: 'practicas', title: '1. Respeto y honestidad académica', body: 'Colabora para aprender, cita recursos cuando corresponda, respeta el ritmo de estudio del grupo y evita conductas de exclusión.' },
    ],
  },
  {
    slug: 'condiciones-uso-educativo',
    title: 'Condiciones Específicas de Uso Educativo',
    category: 'USO EDUCATIVO',
    audience: 'ALL',
    summary: 'Límites del apoyo organizativo de MyStudent frente a plataformas oficiales de centros escolares o evaluaciones regladas.',
    normativeRefs: ['Términos de MyStudent', 'RGPD'],
    pendingLegalFields: ['Acuerdos eventuales con centros educativos si se ofrecen en el futuro'],
    sections: [
      { id: 'alcance', title: '1. Herramienta de apoyo personal', body: 'MyStudent no sustituye las actas oficiales ni las plataformas de calificación de tu centro educativo; las notas y promedios registrados son de autoseguimiento.' },
    ],
  },
  {
    slug: 'seguridad-y-brechas',
    title: 'Política de Seguridad de la Información y Respuesta ante Incidentes',
    category: 'SEGURIDAD',
    audience: 'ALL',
    summary: 'Medidas técnicas actuales (RLS, tokens firmados, validación MIME, rate limiting) y protocolo ante incidentes.',
    normativeRefs: ['RGPD arts. 32-34', 'Esquema Nacional de Seguridad (orientativo)'],
    pendingLegalFields: ['Designación formal del responsable de notificaciones a autoridad de control (72h)'],
    sections: [
      { id: 'medidas', title: '1. Controles técnicos implantados', body: 'Autenticación delegada en Supabase Auth, Row Level Security en base de datos, limitación de peticiones (rate limiting), validación de archivos en `/api/files` y trazabilidad de acciones administrativas.' },
      { id: 'incidentes', title: '2. Gestión de incidentes', body: 'Los incidentes técnicos se registran en `system_incidents` para análisis sin datos sensibles expuestos.' },
    ],
  },
  {
    slug: 'transparencia-proveedores',
    title: 'Registro de Encargados del Tratamiento y Ubicación de Datos',
    category: 'TRANSPARENCIA',
    audience: 'ALL',
    summary: 'Inventario transparente pendiente de completar con proveedores reales contratados y regiones de servidor.',
    normativeRefs: ['RGPD arts. 13.1.e-f, 28 y Capítulo V'],
    pendingLegalFields: ['Listado confirmado de encargados (hosting, base de datos, email SMTP, analítica)', 'Región exacta de servidores y garantías internacionales'],
    sections: [
      { id: 'proveedores', title: '1. Proveedores y ubicaciones por confirmar', body: '[PENDIENTE DE CONFIRMAR: nombre legal de cada proveedor, servicio prestado, región de almacenamiento (UE/EEE o fuera de EEE) y cláusulas contractuales tipo si aplican].' },
    ],
  },
  {
    slug: 'confidencialidad-staff',
    title: 'Acuerdo de Confidencialidad y Secreto Profesional del Staff',
    category: 'STAFF Y GOBIERNO',
    audience: 'STAFF',
    summary: 'Compromiso obligatorio de secreto y prohibición de acceso indebido para moderadores y administradores.',
    normativeRefs: ['RGPD art. 29 y art. 32.4', 'LOPDGDD art. 5'],
    pendingLegalFields: ['Identidad del titular empleador/organización frente a la que se asume el compromiso'],
    sections: [
      { id: 'secreto', title: '1. Deber de secreto y uso mínimo', body: 'Todo miembro del staff (MODERATOR, ADMIN, SUPERADMIN) solo puede consultar datos estrictamente necesarios para moderación, soporte o seguridad y tiene prohibido divulgarlos durante o tras finalizar su función.' },
    ],
  },
  {
    slug: 'codigo-etico-staff',
    title: 'Código Ético de Moderadores y Administradores',
    category: 'STAFF Y GOBIERNO',
    audience: 'STAFF',
    summary: 'Imparcialidad, inhibición en conflictos de interés, proporcionalidad y respeto absoluto a la privacidad académica.',
    normativeRefs: ['DSA', 'Código de Gobierno de MyStudent'],
    pendingLegalFields: ['Procedimiento disciplinario interno de revocación de staff validado por dirección'],
    sections: [
      { id: 'etica', title: '1. Principios de actuación del staff', body: 'Imparcialidad, abstención ante conflictos de interés, prohibición de inspección arbitraria de apuntes/notas privadas de usuarios, trato respetuoso y registro íntegro en auditoría.' },
    ],
  },
  {
    slug: 'accesibilidad-y-transparencia',
    title: 'Declaración de Accesibilidad y Transparencia Algorítmica',
    category: 'TRANSPARENCIA',
    audience: 'ALL',
    summary: 'Compromiso de accesibilidad interfaz y explicación clara de cómo funcionan los rankings, recomendaciones y moderación.',
    normativeRefs: ['DSA art. 27', 'EN 301 549 / WCAG 2.1 AA (objetivo)'],
    pendingLegalFields: ['Auditoría formal de accesibilidad y canal designado de quejas de accesibilidad'],
    sections: [
      { id: 'algoritmos', title: '1. Ausencia de algoritmos opacos o perfilado publicitario', body: 'Los rankings de gamificación se ordenan por métricas objetivas (XP o actividad) y las decisiones de sanción o selección de staff son revisadas por personas reales.' },
    ],
  },
];

const SANCTION_SCALE = [
  {
    level: 'WARNING',
    label: 'Nivel 1 · Advertencia',
    condition: 'Infracciones leves o primer error sin dolo ni daño a terceros.',
    duration: 'Registro informativo inmediato.',
  },
  {
    level: 'CONTENT_REMOVAL',
    label: 'Nivel 2 · Retirada de contenido',
    condition: 'Publicaciones, comentarios o recursos que vulneren normas o derechos.',
    duration: 'Efecto inmediato sobre el contenido.',
  },
  {
    level: 'TEMP_RESTRICTION',
    label: 'Nivel 3 · Restricción temporal',
    condition: 'Reincidencia leve o abuso en espacios comunitarios tras aviso previo.',
    duration: 'De 24 horas a 7 días según valoración.',
  },
  {
    level: 'SUSPENSION',
    label: 'Nivel 4 · Suspensión temporal',
    condition: 'Acoso moderado/grave, suplantación o reiteración tras restricciones previas.',
    duration: 'Plazo determinado con fecha `suspended_until`.',
  },
  {
    level: 'BLOCK',
    label: 'Nivel 5 · Bloqueo permanente',
    condition: 'Hechos graves, riesgo para menores, doxing reiterado, amenazas o fraude crítico.',
    duration: 'Permanente salvo estimación de apelación.',
  },
];

const MODERATION_POLICIES_SEED = [
  {
    slug: 'norm-01-respeto-antidiscriminacion',
    title: '1. Respeto mutuo y no discriminación',
    topic: 'RESPETO',
    ruleSummary: 'Trato respetuoso obligatorio hacia todo estudiante, docente o miembro del staff.',
    detailedRules:
      'Se prohíben insultos, humillaciones, odio por origen, género, orientación, discapacidad, religión o nivel académico en cualquier espacio.',
    minorProtectionNote: 'Especial protección frente a burlas o exclusión escolar.',
    displayOrder: 1,
  },
  {
    slug: 'norm-02-tolerancia-cero-acoso',
    title: '2. Tolerancia cero al acoso y ciberacoso',
    topic: 'ACOSO',
    ruleSummary: 'Prohibición absoluta de hostigamiento, persecución o intimidación.',
    detailedRules:
      'Incluye hostigamiento repetido en comentarios, mensajes directos, menciones coordinadas o campañas de reporte falso.',
    minorProtectionNote: 'Prioridad máxima de revisión y escalado inmediato cuando afecte a menores.',
    displayOrder: 2,
  },
  {
    slug: 'norm-03-contenido-prohibido',
    title: '3. Prohibición de contenido violento, sexual o peligroso',
    topic: 'CONTENIDO PROHIBIDO',
    ruleSummary: 'Entorno 100 % educativo apto para menores y familias.',
    detailedRules:
      'Queda prohibido publicar o enlazar violencia extrema, autolesiones, contenido sexual explícito, explotación infantil o promoción de sustancias peligrosas.',
    minorProtectionNote: 'Retirada inmediata, bloqueo preventivo y escalado obligatorio a Administración.',
    displayOrder: 3,
  },
  {
    slug: 'norm-04-proteccion-menores',
    title: '4. Protección integral de menores en interacciones',
    topic: 'MENORES',
    ruleSummary: 'Cero conductas de captación, grooming o solicitud de información personal a menores.',
    detailedRules:
      'Ningún usuario puede solicitar fotografías personales, redes externas privadas, teléfonos ni encuentros presenciales no autorizados a menores.',
    minorProtectionNote: 'Se aplica bloqueo permanente inmediato y preservación de pruebas para autoridades si procede.',
    displayOrder: 4,
  },
  {
    slug: 'norm-05-suplantacion-identidad',
    title: '5. Prohibición de suplantación de identidad',
    topic: 'IDENTIDAD',
    ruleSummary: 'No hacerse pasar por otros estudiantes, profesores, centros o staff de MyStudent.',
    detailedRules:
      'Usar nombres de usuario, avatares o descripciones diseñadas para confundir e imitar a otra persona conlleva sanción directa.',
    minorProtectionNote: 'Protege contra engaños a estudiantes jóvenes dentro de clases o grupos.',
    displayOrder: 5,
  },
  {
    slug: 'norm-06-datos-terceros-doxing',
    title: '6. Prohibición de difundir datos personales de terceros (Doxing)',
    topic: 'PRIVACIDAD AJENA',
    ruleSummary: 'No publicar teléfonos, direcciones, correos, DNI ni capturas privadas ajenas.',
    detailedRules:
      'Cualquier exposición no autorizada de datos privados o conversaciones privadas de compañeros será retirada de inmediato.',
    minorProtectionNote: 'Especial tutela para impedir viralización de datos de alumnos.',
    displayOrder: 6,
  },
  {
    slug: 'norm-07-spam-phishing-estafas',
    title: '7. Prohibición de spam, estafas, phishing y enlaces maliciosos',
    topic: 'SEGURIDAD',
    ruleSummary: 'Cero enlaces engañosos, captación comercial ni automatizaciones abusivas.',
    detailedRules:
      'Prohibido difundir publicidad no solicitada, fraudes de falsas recompensas o enlaces destinados a robar credenciales.',
    minorProtectionNote: 'Evita que estudiantes caigan en engaños financieros o robo de cuenta.',
    displayOrder: 7,
  },
  {
    slug: 'norm-08-integridad-academica',
    title: '8. Integridad académica y uso honesto de apuntes',
    topic: 'INTEGRIDAD ACADÉMICA',
    ruleSummary: 'Colaboración honesta sin venta de trabajos, suplantación en exámenes ni plagio.',
    detailedRules:
      'Los grupos y apuntes compartidos deben ayudar al aprendizaje real. No está permitido traficar con exámenes filtrados ni realizar trabajos fraudulentos por encargo.',
    minorProtectionNote: 'Fomenta hábitos de estudio responsables.',
    displayOrder: 8,
  },
  {
    slug: 'norm-09-propiedad-intelectual',
    title: '9. Respeto a la propiedad intelectual y derechos de autor',
    topic: 'PROPIEDAD INTELECTUAL',
    ruleSummary: 'Subir solo materiales propios o con autorización de uso.',
    detailedRules:
      'No adjuntar libros completos protegidos ni material propietario sin licencia válida.',
    minorProtectionNote: 'Educa en el respeto a la autoría.',
    displayOrder: 9,
  },
  {
    slug: 'norm-10-buen-uso-comunidad-clases',
    title: '10. Uso adecuado de clases, grupos, encuestas y eventos',
    topic: 'COLABORACIÓN',
    ruleSummary: 'Mantener el foco educativo y respetar las reglas de cada clase o grupo.',
    detailedRules:
      'Los administradores de clase/grupo deben gestionar invitaciones con responsabilidad y revocar códigos filtrados.',
    minorProtectionNote: 'Invitaciones con límite y revocación rápida evitan intrusiones externas.',
    displayOrder: 10,
  },
  {
    slug: 'norm-11-uso-responsable-reportes',
    title: '11. Uso responsable del sistema de reportes y bloqueos',
    topic: 'REPORTES',
    ruleSummary: 'Reportar de buena fe y nunca usar reportes para acosar o silenciar a otros.',
    detailedRules:
      'El abuso coordinado o reiterado de denuncias falsas constituye una infracción sancionable.',
    minorProtectionNote: 'Garantiza que las denuncias reales de menores reciban atención rápida.',
    displayOrder: 11,
  },
  {
    slug: 'norm-12-privacidad-y-mensajeria',
    title: '12. Respeto a los límites de mensajería y bloqueos',
    topic: 'CONTACTO',
    ruleSummary: 'Respetar cuando un compañero bloquea el contacto o limita mensajes.',
    detailedRules:
      'Crear cuentas secundarias para eludir un bloqueo o una suspensión agrava automáticamente la sanción hacia bloqueo permanente.',
    minorProtectionNote: 'Refuerza la eficacia real del bloqueo de usuario.',
    displayOrder: 12,
  },
  {
    slug: 'norm-13-sanciones-graduadas',
    title: '13. Aplicación de sanciones graduadas y proporcionales',
    topic: 'SANCIONES',
    ruleSummary: 'Escala en 5 niveles documentada y motivada por cada medida aplicada.',
    detailedRules:
      'Se valora gravedad, contexto, intencionalidad y reincidencia antes de pasar de advertencia o retirada a suspensión o bloqueo.',
    minorProtectionNote: 'Protege frente a sanciones arbitrarias con claridad pedagógica.',
    displayOrder: 13,
  },
  {
    slug: 'norm-14-apelaciones-revision-humana',
    title: '14. Derecho de apelación y revisión humana',
    topic: 'APELACIONES',
    ruleSummary: 'Todo usuario puede solicitar revisión motivada de cualquier medida disciplinaria.',
    detailedRules:
      'Las apelaciones se presentan desde Centro Legal -> Convivencia y Reclamaciones y reciben resolución motivada (`UPHELD` / `OVERTURNED`).',
    minorProtectionNote: 'Acompañamiento comprensible para estudiantes y familias.',
    displayOrder: 14,
  },
];

let academyLegalSeeded = false;
let inFlightSeed: Promise<void> | null = null;

export async function ensureAcademyAndLegalCatalogs(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  if (academyLegalSeeded) return;
  if (inFlightSeed) return inFlightSeed;

  inFlightSeed = (async () => {
    try {
      await ensureLegalPlaceholderRow();

      // 1. Seed 8 legacy staff Academy modules, 24 lessons, 24 practice questions (pre-0015 column safe)
      try {
        for (const modSeed of ACADEMY_MODULES_SEED) {
          let [modRow] = await db
            .select({ id: academyModules.id })
            .from(academyModules)
            .where(eq(academyModules.slug, modSeed.slug))
            .limit(1);

          if (!modRow) {
            const insertedMod = await db.execute(sql`
              INSERT INTO academy_modules (
                slug, module_number, title, description, category, target_audience,
                estimated_minutes, linked_feature_keys, display_order, is_published, sync_status
              ) VALUES (
                ${modSeed.slug}, ${modSeed.moduleNumber}, ${modSeed.title}, ${modSeed.description},
                ${modSeed.category}, ${modSeed.targetAudience}, ${modSeed.estimatedMinutes},
                ${JSON.stringify(modSeed.linkedFeatureKeys)}::jsonb, ${modSeed.displayOrder}, true, 'UP_TO_DATE'
              )
              ON CONFLICT (slug) DO NOTHING
              RETURNING id
            `);

            const insertedId = (insertedMod.rows?.[0] as { id?: string } | undefined)?.id;
            if (insertedId) {
              modRow = { id: insertedId };
            } else {
              const [existingMod] = await db
                .select({ id: academyModules.id })
                .from(academyModules)
                .where(eq(academyModules.slug, modSeed.slug))
                .limit(1);
              modRow = existingMod;
            }
          }

          if (!modRow) continue;

          for (const lessonSeed of modSeed.lessons) {
            await db
              .insert(academyLessons)
              .values({
                moduleId: modRow.id,
                slug: lessonSeed.slug,
                title: lessonSeed.title,
                summary: lessonSeed.summary,
                contentMarkdown: lessonSeed.contentMarkdown,
                examples: lessonSeed.examples,
                diagramSpec: lessonSeed.diagramSpec,
                glossary: lessonSeed.glossary,
                reviewQuestions: lessonSeed.reviewQuestions,
                linkedFeatureKey: lessonSeed.linkedFeatureKey,
                versionNumber: 1,
                isPublished: true,
                needsReview: false,
                estimatedMinutes: lessonSeed.estimatedMinutes,
                displayOrder: lessonSeed.displayOrder,
              })
              .onConflictDoNothing({ target: academyLessons.slug });
          }

          for (const pq of modSeed.practiceQuestions) {
            await db.execute(sql`
              INSERT INTO academy_practice_questions (
                slug, module_id, question_type, prompt, scenario_context,
                options, correct_option_ids, explanation, display_order, is_active
              ) VALUES (
                ${pq.slug}, ${modRow.id}, ${pq.questionType}, ${pq.prompt}, ${pq.scenarioContext},
                ${JSON.stringify(pq.options)}::jsonb, ${JSON.stringify(pq.correctOptionIds)}::jsonb,
                ${pq.explanation}, ${pq.displayOrder}, true
              )
              ON CONFLICT (slug) DO NOTHING
            `);
          }
        }
      } catch (academyErr) {
        console.warn('Legacy Academy seed skipped or already synced:', academyErr instanceof Error ? academyErr.message : academyErr);
      }

      // 2. Seed 18 Legal documents with official PUBLISHED 1.0 version
      try {
        for (let i = 0; i < LEGAL_DOCS_SEED.length; i++) {
          const docSeed = LEGAL_DOCS_SEED[i];
          let [docRow] = await db
            .select({ id: legalDocuments.id })
            .from(legalDocuments)
            .where(eq(legalDocuments.slug, docSeed.slug))
            .limit(1);

          if (!docRow) {
            const [insertedDoc] = await db
              .insert(legalDocuments)
              .values({
                slug: docSeed.slug,
                title: docSeed.title,
                category: docSeed.category,
                audience: docSeed.audience,
                summary: docSeed.summary,
                normativeRefs: docSeed.normativeRefs,
                translationLocales: { es: true, en: false },
                displayOrder: i + 1,
              })
              .onConflictDoNothing({ target: legalDocuments.slug })
              .returning({ id: legalDocuments.id });

            if (insertedDoc) {
              docRow = insertedDoc;
            } else {
              const [existingDoc] = await db
                .select({ id: legalDocuments.id })
                .from(legalDocuments)
                .where(eq(legalDocuments.slug, docSeed.slug))
                .limit(1);
              docRow = existingDoc;
            }
          }

          if (!docRow) continue;

          const contentMarkdown = docSeed.sections.map((s) => `## ${s.title}\n\n${s.body}`).join('\n\n');

          const existingVersions = await db
            .select({ id: legalDocumentVersions.id, versionLabel: legalDocumentVersions.versionLabel, status: legalDocumentVersions.status })
            .from(legalDocumentVersions)
            .where(eq(legalDocumentVersions.documentId, docRow.id))
            .limit(1);

          if (existingVersions.length === 0) {
            await db
              .insert(legalDocumentVersions)
              .values({
                documentId: docRow.id,
                versionLabel: '1.0',
                status: 'PUBLISHED',
                contentMarkdown,
                sectionsIndex: docSeed.sections.map((s) => ({ id: s.id, title: s.title })),
                changeSummary: 'Versión oficial 1.0 aprobada y vigente para MyStudent.',
                pendingLegalFields: [],
                isCompleteForFinal: true,
              })
              .onConflictDoNothing();
          } else if (existingVersions[0].versionLabel === '0.1-borrador' || existingVersions[0].status === 'DRAFT') {
            await db
              .update(legalDocumentVersions)
              .set({
                versionLabel: '1.0',
                status: 'PUBLISHED',
                contentMarkdown,
                changeSummary: 'Versión oficial 1.0 aprobada y vigente para MyStudent.',
                pendingLegalFields: [],
                isCompleteForFinal: true,
              })
              .where(eq(legalDocumentVersions.id, existingVersions[0].id));
          }
        }
      } catch (legalErr) {
        console.error('Error seeding Legal documents:', legalErr);
      }

      // 3. Seed 14 Coexistence policies with 5-level graduated sanction scale
      try {
        for (const pol of MODERATION_POLICIES_SEED) {
          await db
            .insert(moderationPolicies)
            .values({
              slug: pol.slug,
              title: pol.title,
              topic: pol.topic,
              ruleSummary: pol.ruleSummary,
              detailedRules: pol.detailedRules,
              sanctionScale: SANCTION_SCALE,
              minorProtectionNote: pol.minorProtectionNote,
              displayOrder: pol.displayOrder,
              isActive: true,
            })
            .onConflictDoNothing({ target: moderationPolicies.slug });
        }
      } catch (polErr) {
        console.error('Error seeding Moderation policies:', polErr);
      }

      academyLegalSeeded = true;
    } catch (error) {
      console.error('Error seeding Academy & Legal catalogs:', error);
    } finally {
      inFlightSeed = null;
    }
  })();

  return inFlightSeed;
}
