import type { Locale } from './translations.ts';
import {
  COMPOUND_TERMS,
  VOCAB_DICT,
  lookupWithInflection,
  contractCatalan,
  fixEnglishGrammar,
} from './vocabDict.ts';

type TranslationPair = { ca: string; en: string };

/**
 * Exhaustive UI phrase dictionary mapping source Spanish (es) copy across all MyStudent
 * modules to natural Catalan (ca) and English (en).
 * Keys are compared after trimming surrounding whitespace cleanly.
 */
export const PHRASE_DICT: Record<string, TranslationPair> = {
  // Navigation & Top-level routes
  'Inicio': { ca: 'Inici', en: 'Home' },
  'Estudio': { ca: 'Estudi', en: 'Study' },
  'Comunidad': { ca: 'Comunitat', en: 'Community' },
  'Calendario': { ca: 'Calendari', en: 'Calendar' },
  'Administración': { ca: 'Administració', en: 'Administration' },
  'Moderación': { ca: 'Moderació', en: 'Moderation' },
  'Gestión': { ca: 'Gestió', en: 'Management' },
  'Perfil': { ca: 'Perfil', en: 'Profile' },
  'Buscar': { ca: 'Cerca', en: 'Search' },
  'Buscar...': { ca: 'Cerca...', en: 'Search...' },
  'Cerrar sesión': { ca: 'Tanca sessió', en: 'Sign out' },
  'Modo claro': { ca: 'Mode clar', en: 'Light mode' },
  'Modo oscuro': { ca: 'Mode fosc', en: 'Dark mode' },
  'Más': { ca: 'Més', en: 'More' },
  'Idioma': { ca: 'Idioma', en: 'Language' },
  'Español': { ca: 'Espanyol', en: 'Spanish' },
  'Catalán': { ca: 'Català', en: 'Catalan' },
  'Inglés': { ca: 'Anglès', en: 'English' },
  'Analíticas': { ca: 'Analítiques', en: 'Analytics' },
  'Centro de Control': { ca: 'Centre de Control', en: 'Control Center' },
  'Administración · Analíticas': { ca: 'Administració · Analítiques', en: 'Administration · Analytics' },

  // Common buttons & status
  'Guardar': { ca: 'Desa', en: 'Save' },
  'Guardando...': { ca: 'Desant...', en: 'Saving...' },
  'Guardando…': { ca: 'Desant…', en: 'Saving…' },
  'Guardar cambios': { ca: 'Desar canvis', en: 'Save changes' },
  'Guardado automáticamente': { ca: 'Desat automàticament', en: 'Saved automatically' },
  'Autoguardado activo': { ca: 'Autodesat actiu', en: 'Autosave active' },
  'Error al guardar': { ca: 'Error en desar', en: 'Error saving' },
  'Cancelar': { ca: 'Cancel·la', en: 'Cancel' },
  'Eliminar': { ca: 'Elimina', en: 'Delete' },
  'Eliminando...': { ca: 'Eliminant...', en: 'Deleting...' },
  'Editar': { ca: 'Edita', en: 'Edit' },
  'Crear': { ca: 'Crea', en: 'Create' },
  'Añadir': { ca: 'Afegeix', en: 'Add' },
  'Cerrar': { ca: 'Tanca', en: 'Close' },
  'Entendido': { ca: 'Entès', en: 'Got it' },
  'Confirmar': { ca: 'Confirma', en: 'Confirm' },
  'Confirmar borrado': { ca: "Confirma l'eliminació", en: 'Confirm deletion' },
  'Aceptar': { ca: 'Accepta', en: 'Accept' },
  'Rechazar': { ca: 'Rebutja', en: 'Decline' },
  'Reintentar': { ca: 'Torna-ho a provar', en: 'Retry' },
  'Actualizar': { ca: 'Actualitza', en: 'Refresh' },
  'Descargar': { ca: 'Descarrega', en: 'Download' },
  'Subir': { ca: 'Puja', en: 'Upload' },
  'Compartir': { ca: 'Comparteix', en: 'Share' },
  'Copiar': { ca: 'Copia', en: 'Copy' },
  'Copiado': { ca: 'Copiat', en: 'Copied' },
  'Enviar': { ca: 'Envia', en: 'Send' },
  'Enviando...': { ca: 'Enviant...', en: 'Sending...' },
  'Cargando...': { ca: 'Carregant...', en: 'Loading...' },
  'Cargando datos...': { ca: 'Carregant dades...', en: 'Loading data...' },
  'Sin información disponible': { ca: 'Sense informació disponible', en: 'No information available' },
  'Ver todo': { ca: 'Mostra-ho tot', en: 'View all' },
  'Mostrar todo': { ca: 'Mostra-ho tot', en: 'Show all' },
  'Ocultar': { ca: 'Amaga', en: 'Hide' },
  'Volver': { ca: 'Torna', en: 'Back' },
  'Siguiente': { ca: 'Següent', en: 'Next' },
  'Anterior': { ca: 'Anterior', en: 'Previous' },
  'Hoy': { ca: 'Avui', en: 'Today' },
  'Mañana': { ca: 'Demà', en: 'Tomorrow' },
  'Esta semana': { ca: 'Aquesta setmana', en: 'This week' },
  'Este mes': { ca: 'Aquest mes', en: 'This month' },
  'Todos': { ca: 'Tots', en: 'All' },
  'Todas': { ca: 'Totes', en: 'All' },
  'Activo': { ca: 'Actiu', en: 'Active' },
  'Activa': { ca: 'Activa', en: 'Active' },
  'Inactivo': { ca: 'Inactiu', en: 'Inactive' },
  'En línea': { ca: 'En línia', en: 'Online' },
  'Desconectado': { ca: 'Desconnectat', en: 'Offline' },
  'Offline': { ca: 'Sense connexió', en: 'Offline' },
  'Estado': { ca: 'Estat', en: 'Status' },
  'Acciones': { ca: 'Accions', en: 'Actions' },
  'Ajustes': { ca: 'Ajustos', en: 'Settings' },
  'Preferencias': { ca: 'Preferències', en: 'Preferences' },
  'Filtros': { ca: 'Filtres', en: 'Filters' },
  'Limpiar': { ca: 'Neteja', en: 'Clear' },
  'Reiniciar': { ca: 'Reinicia', en: 'Reset' },
  'Pausar': { ca: 'Pausa', en: 'Pause' },
  'Reanudar': { ca: 'Reprèn', en: 'Resume' },
  'Salir': { ca: 'Surt', en: 'Leave' },
  'Unirse': { ca: 'Uneix-te', en: 'Join' },
  'Abrir': { ca: 'Obre', en: 'Open' },
  'Ver': { ca: 'Visualitza', en: 'View' },

  // Focus Mode & Whiteboards
  'Modo Focus': { ca: 'Mode Focus', en: 'Focus Mode' },
  'Modo Focus · Página completa': { ca: 'Mode Focus · Pàgina completa', en: 'Focus Mode · Full page' },
  'Vista a pantalla completa': { ca: 'Vista a pantalla completa', en: 'Fullscreen view' },
  'Salir de pantalla completa': { ca: 'Surt de pantalla completa', en: 'Exit fullscreen' },
  'Salir de Modo Focus': { ca: 'Surt del Mode Focus', en: 'Exit Focus Mode' },
  'Ampliar': { ca: 'Amplia', en: 'Expand' },
  'Reducir': { ca: 'Redueix', en: 'Collapse' },
  'Pizarra interactiva': { ca: 'Pissarra interactiva', en: 'Interactive Whiteboard' },
  'Pizarra interactiva paso a paso': { ca: 'Pissarra interactiva pas a pas', en: 'Step-by-step interactive whiteboard' },
  'Pizarra IA': { ca: 'Pissarra IA', en: 'AI Whiteboard' },
  'Explicar en Pizarra': { ca: 'Explica a la Pissarra', en: 'Explain on Whiteboard' },
  'Explicar en Pizarra IA': { ca: 'Explica a la Pissarra IA', en: 'Explain on AI Whiteboard' },
  'Abrir en Pizarra': { ca: 'Obre a la Pissarra', en: 'Open in Whiteboard' },
  'Repasar en Pizarra': { ca: 'Repassa a la Pissarra', en: 'Review on Whiteboard' },
  'Preparando pizarra...': { ca: 'Preparant pissarra...', en: 'Preparing whiteboard...' },
  'Escribiendo en directo': { ca: 'Escrivint en directe', en: 'Writing live' },
  'Generando siguiente bloque en la pizarra...': { ca: 'Generant el bloc següent a la pissarra...', en: 'Generating next whiteboard block...' },
  'Siguiente paso': { ca: 'Pas següent', en: 'Next step' },
  'Auto-escribir': { ca: 'Auto-escriure', en: 'Auto-write' },
  'Procedimiento completo': { ca: 'Procediment complet', en: 'Full procedure' },
  'Guardar en apuntes': { ca: 'Desa als apunts', en: 'Save to notes' },
  'Guardado en apuntes': { ca: 'Desat als apunts', en: 'Saved to notes' },
  'Preguntar sobre este paso': { ca: 'Pregunta sobre aquest pas', en: 'Ask about this step' },
  'Conclusión final': { ca: 'Conclusió final', en: 'Final conclusion' },
  'La Pizarra IA está lista para explicar paso a paso': {
    ca: 'La Pissarra IA és a punt per explicar pas a pas',
    en: 'The AI Whiteboard is ready to explain step by step',
  },
  'Escribe un ejercicio de matemáticas, física o química, adjunta una fotografía o solicita un esquema interactivo en el chat.': {
    ca: "Escriu un exercici de matemàtiques, física o química, adjunta una fotografia o demana un esquema interactiu al xat.",
    en: 'Write a math, physics, or chemistry problem, attach a photo, or request an interactive diagram in chat.',
  },
  'Pizarra colaborativa': { ca: 'Pissarra col·laborativa', en: 'Collaborative Whiteboard' },
  'Edición compartida en tiempo real · Ctrl+Z deshacer · Supr borrar selección': {
    ca: 'Edició compartida en temps real · Ctrl+Z desfà · Supr esborra selecció',
    en: 'Real-time shared editing · Ctrl+Z undo · Del delete selection',
  },
  'Modo solo lectura en directo': { ca: 'Mode només lectura en directe', en: 'Live read-only mode' },
  'Edición activa · clic o arrastra sobre el lienzo': {
    ca: 'Edició activa · fes clic o arrossega sobre el llenç',
    en: 'Editing active · click or drag on the canvas',
  },
  'Pizarra colaborativa lista': { ca: 'Pissarra col·laborativa a punt', en: 'Collaborative whiteboard ready' },
  'Dibuja trazos, inserta fórmulas KaTeX, tablas, esquemas o pide a MyStudent AI que escriba una explicación paso a paso.': {
    ca: 'Dibuixa traços, insereix fórmules KaTeX, taules, esquemes o demana a MyStudent AI que escrigui una explicació pas a pas.',
    en: 'Draw strokes, insert KaTeX formulas, tables, diagrams, or ask MyStudent AI to write a step-by-step explanation.',
  },
  'Ocultar Pizarra IA': { ca: 'Amaga Pissarra IA', en: 'Hide AI Whiteboard' },
  'Ver Pizarra IA': { ca: 'Mostra Pissarra IA', en: 'Show AI Whiteboard' },
  'Versiones': { ca: 'Versions', en: 'Versions' },
  'Deshacer': { ca: 'Desfés', en: 'Undo' },
  'Rehacer': { ca: 'Refés', en: 'Redo' },
  'Alejar': { ca: 'Allunya', en: 'Zoom out' },
  'Acercar': { ca: 'Apropa', en: 'Zoom in' },
  'Restablecer vista': { ca: 'Restableix la vista', en: 'Reset view' },
  'Sincronizando…': { ca: 'Sincronitzant…', en: 'Syncing…' },
  'Sincronizado': { ca: 'Sincronitzat', en: 'Synced' },
  'Cambios pendientes': { ca: 'Canvis pendents', en: 'Pending changes' },
  'Error de sincronización · Reintentar': {
    ca: 'Error de sincronització · Torna-ho a provar',
    en: 'Sync error · Retry',
  },
  'Insertar fórmula KaTeX': { ca: 'Insereix fórmula KaTeX', en: 'Insert KaTeX formula' },
  'Nueva nota adhesiva': { ca: 'Nova nota adhesiva', en: 'New sticky note' },
  'Insertar bloque de texto': { ca: 'Insereix bloc de text', en: 'Insert text block' },
  'Repetir foto': { ca: 'Repeteix la foto', en: 'Retake photo' },
  'La imagen no se distingue con suficiente claridad': {
    ca: 'La imatge no es distingeix amb prou claredat',
    en: 'The image is not clear enough to read reliably',
  },

  // Landing Page (Complete interactive copy)
  'Horario & Agenda': { ca: 'Horari i Agenda', en: 'Schedule & Planner' },
  'Tutor IA': { ca: 'Tutor IA', en: 'AI Tutor' },
  'Instalar App': { ca: "Instal·lar App", en: 'Install App' },
  'Seguridad': { ca: 'Seguretat', en: 'Security' },
  'Iniciar sesión': { ca: 'Inicia sessió', en: 'Sign in' },
  'Crear cuenta gratis': { ca: 'Crea compte gratis', en: 'Create free account' },
  'Horario semanal y Agenda académica': {
    ca: 'Horari setmanal i Agenda acadèmica',
    en: 'Weekly Schedule & Academic Planner',
  },
  'MyStudent Academy (Flashcards y Tests)': {
    ca: 'MyStudent Academy (Targetes i Tests)',
    en: 'MyStudent Academy (Flashcards & Quizzes)',
  },
  'MyStudent AI Tutor & Resúmenes': {
    ca: 'MyStudent AI Tutor i Resums',
    en: 'MyStudent AI Tutor & Summaries',
  },
  'Study Rooms (Pizarra y Pomodoro en vivo)': {
    ca: 'Study Rooms (Pissarra i Pomodoro en viu)',
    en: 'Study Rooms (Live Whiteboard & Pomodoro)',
  },
  'Comunidad, Clases y Grupos': {
    ca: 'Comunitat, Classes i Grups',
    en: 'Community, Classes & Groups',
  },
  'Instalar en PC, Android e iOS': {
    ca: 'Instal·lar a PC, Android i iOS',
    en: 'Install on PC, Android & iOS',
  },
  'Seguridad, Privacidad y Menores': {
    ca: 'Seguretat, Privacitat i Menors',
    en: 'Security, Privacy & Minors',
  },
  'Lunes': { ca: 'Dilluns', en: 'Monday' },
  'Martes': { ca: 'Dimarts', en: 'Tuesday' },
  'Miércoles': { ca: 'Dimecres', en: 'Wednesday' },
  'Jueves': { ca: 'Dijous', en: 'Thursday' },
  'Viernes': { ca: 'Divendres', en: 'Friday' },
  'Sábado': { ca: 'Dissabte', en: 'Saturday' },
  'Domingo': { ca: 'Diumenge', en: 'Sunday' },
  'Matemáticas Avanzadas': { ca: 'Matemàtiques Avançades', en: 'Advanced Mathematics' },
  'Física y Química': { ca: 'Física i Química', en: 'Physics & Chemistry' },
  'Lengua y Literatura': { ca: 'Llengua i Literatura', en: 'Language & Literature' },
  'Historia Contemporánea': { ca: 'Història Contemporània', en: 'Contemporary History' },
  'Inglés C1 / B2': { ca: 'Anglès C1 / B2', en: 'English C1 / B2' },
  'Biología y Geología': { ca: 'Biologia i Geologia', en: 'Biology & Geology' },
  'Tecnología y Código': { ca: 'Tecnologia i Codi', en: 'Technology & Coding' },
  'Filosofía y Debate': { ca: 'Filosofia i Debat', en: 'Philosophy & Debate' },
  'Tutoría Académica': { ca: 'Tutoria Acadèmica', en: 'Academic Tutoring' },
  'Educación Física': { ca: 'Educació Física', en: 'Physical Education' },
  'Sesión de Estudio Guiado': { ca: "Sessió d'Estudi Guiat", en: 'Guided Study Session' },
  'Matemáticas': { ca: 'Matemàtiques', en: 'Mathematics' },
  'Química': { ca: 'Química', en: 'Chemistry' },
  'Historia': { ca: 'Història', en: 'History' },
  'Literatura': { ca: 'Literatura', en: 'Literature' },
  'Física': { ca: 'Física', en: 'Physics' },
  '¿Cuál es la fórmula del Teorema de Pitágoras?': {
    ca: 'Quina és la fórmula del Teorema de Pitàgores?',
    en: 'What is the Pythagorean Theorem formula?',
  },
  '¿Qué define a un enlace covalente polar?': {
    ca: 'Què defineix un enllaç covalent polar?',
    en: 'What defines a polar covalent bond?',
  },
  '¿Qué acontecimiento marcó el inicio de la Revolución Industrial?': {
    ca: 'Quin esdeveniment va marcar l’inici de la Revolució Industrial?',
    en: 'What event marked the start of the Industrial Revolution?',
  },
  '¿Qué significa el phrasal verb "bring up"?': {
    ca: 'Què vol dir el phrasal verb "bring up"?',
    en: 'What does the phrasal verb "bring up" mean?',
  },
  'Analogía visual de derivadas': { ca: 'Analogia visual de derivades', en: 'Visual analogy of derivatives' },
  'Causas de la 1.ª Guerra Mundial': { ca: 'Causes de la 1a Guerra Mundial', en: 'Causes of World War I' },
  'Generar flashcards de Biología': { ca: 'Genera targetes de Biologia', en: 'Generate Biology flashcards' },
  '¿MyStudent es completamente gratis?': { ca: 'MyStudent és completament gratuït?', en: 'Is MyStudent completely free?' },
  '¿Qué incluye MyStudent Academy para los alumnos?': {
    ca: 'Què inclou MyStudent Academy per a l’alumnat?',
    en: 'What does MyStudent Academy include for students?',
  },
  '¿Cómo funcionan las Salas de Estudio (Study Rooms)?': {
    ca: 'Com funcionen les Sales d’Estudi (Study Rooms)?',
    en: 'How do Study Rooms work?',
  },
  '¿Cómo ayuda MyStudent AI sin reemplazar mi esfuerzo?': {
    ca: 'Com ajuda MyStudent AI sense substituir el meu esforç?',
    en: 'How does MyStudent AI help without replacing my effort?',
  },
  '¿Cómo protege MyStudent la privacidad de los menores de 14 años?': {
    ca: 'Com protegeix MyStudent la privacitat dels menors de 14 anys?',
    en: 'How does MyStudent protect the privacy of minors under 14?',
  },
  '¿Puedo usar MyStudent en el móvil, tableta y ordenador?': {
    ca: 'Puc utilitzar MyStudent al mòbil, tauleta i ordinador?',
    en: 'Can I use MyStudent on mobile, tablet, and computer?',
  },
  'Tu campus digital completo en un solo lugar': {
    ca: 'El teu campus digital complet en un sol lloc',
    en: 'Your complete digital campus in one place',
  },
  'Todo lo que necesitas para estudiar, aprobar y colaborar': {
    ca: 'Tot el que necessites per estudiar, aprovar i col·laborar',
    en: 'Everything you need to study, pass exams, and collaborate',
  },
  'Empezar gratis ahora': { ca: 'Comença gratis ara', en: 'Start free now' },
  'Explorar funciones': { ca: 'Explora les funcions', en: 'Explore features' },
  'Preguntas frecuentes': { ca: 'Preguntes freqüents', en: 'Frequently asked questions' },
  'Contacto directo': { ca: 'Contacte directe', en: 'Direct contact' },
  'Enviar mensaje': { ca: 'Envia missatge', en: 'Send message' },
  'Política de Privacidad': { ca: 'Política de Privacitat', en: 'Privacy Policy' },
  'Política de Cookies': { ca: 'Política de Cookies', en: 'Cookie Policy' },
  'Términos de uso': { ca: "Condicions d'ús", en: 'Terms of Use' },
  'Aviso Legal': { ca: 'Avís Legal', en: 'Legal Notice' },

  // Auth & Onboarding
  'Portada': { ca: 'Portada', en: 'Home' },
  'Plataforma educativa y social para ESO, Bachillerato y Universidad': {
    ca: 'Plataforma educativa i social per a ESO, Batxillerat i Universitat',
    en: 'Educational & social platform for High School and University',
  },
  'Organiza tus estudios, colabora con tu clase y mide tu progreso real.': {
    ca: 'Organitza els teus estudis, col·labora amb la teva classe i mesura el teu progrés real.',
    en: 'Organize your studies, collaborate with your class, and track real progress.',
  },
  'MyStudent reúne asignaturas, deberes, exámenes, apuntes, calendario, calificaciones y comunidad estudiantil en un espacio limpio, rápido y sin distracciones.': {
    ca: "MyStudent reuneix assignatures, deures, exàmens, apunts, calendari, qualificacions i comunitat estudiantil en un espai net, ràpid i sense distraccions.",
    en: 'MyStudent brings together subjects, homework, exams, notes, calendar, grades, and student community in one clean, fast, distraction-free space.',
  },
  'Planificación académica': { ca: 'Planificació acadèmica', en: 'Academic planning' },
  'Deberes, exámenes y calendario unificado por asignaturas.': {
    ca: 'Deures, exàmens i calendari unificat per assignatures.',
    en: 'Homework, exams, and unified calendar by subject.',
  },
  'Apuntes y notas': { ca: 'Apunts i notes', en: 'Notes & grades' },
  'Guarda tus resúmenes y calcula tus medias reales automáticamente.': {
    ca: 'Desa els teus resums i calcula les teves mitjanes reals automàticament.',
    en: 'Save your summaries and automatically calculate your real GPA.',
  },
  'Clases y grupos': { ca: 'Classes i grups', en: 'Classes & groups' },
  'Únete mediante código de invitación o crea grupos de estudio.': {
    ca: "Uneix-te mitjançant codi d'invitació o crea grups d'estudi.",
    en: 'Join via invite code or create study groups.',
  },
  'Mensajería en tiempo real': { ca: 'Missatgeria en temps real', en: 'Real-time messaging' },
  'Conversaciones privadas y chat de grupo con Supabase Realtime.': {
    ca: 'Converses privades i xat de grup amb Supabase Realtime.',
    en: 'Private chats and group channels powered by Supabase Realtime.',
  },
  'Autenticación y datos con Supabase · Perfiles controlados · Sin datos ficticios': {
    ca: 'Autenticació i dades amb Supabase · Perfils controlats · Sense dades fictícies',
    en: 'Auth & data with Supabase · Verified profiles · No mock data',
  },
  'Bienvenido de nuevo': { ca: 'Benvingut de nou', en: 'Welcome back' },
  'Crea tu cuenta de estudiante': { ca: "Crea el teu compte d'estudiant", en: 'Create your student account' },
  'Recuperar contraseña': { ca: 'Recupera la contrasenya', en: 'Reset password' },
  'Nueva contraseña': { ca: 'Contrasenya nova', en: 'New password' },
  'Continuar con Google': { ca: 'Continua amb Google', en: 'Continue with Google' },
  'Correo electrónico': { ca: 'Correu electrònic', en: 'Email address' },
  'Contraseña': { ca: 'Contrasenya', en: 'Password' },
  '¿Olvidaste tu contraseña?': { ca: 'Has oblidat la contrasenya?', en: 'Forgot your password?' },
  'Nombre': { ca: 'Nom', en: 'First name' },
  'Apellidos': { ca: 'Cognoms', en: 'Last name' },
  'Usuario': { ca: 'Usuari', en: 'Username' },
  'Nombre de usuario': { ca: "Nom d'usuari", en: 'Username' },
  'Nivel educativo': { ca: 'Nivell educatiu', en: 'Education level' },
  'Nivel Educativo': { ca: 'Nivell Educatiu', en: 'Education Level' },
  'Curso': { ca: 'Curs', en: 'Grade / Year' },
  'Bachillerato': { ca: 'Batxillerat', en: 'High School (Bachillerato)' },
  'Formación Profesional': { ca: 'Formació Professional', en: 'Vocational Training' },
  'Universidad': { ca: 'Universitat', en: 'University' },
  'Otro': { ca: 'Altre', en: 'Other' },
  'Entrar': { ca: 'Entra', en: 'Sign in' },
  'Crear cuenta': { ca: 'Crea compte', en: 'Sign up' },
  '¿No tienes cuenta? Regístrate': { ca: "No tens compte? Registra't", en: "Don't have an account? Sign up" },
  '¿Ya tienes cuenta? Inicia sesión': { ca: 'Ja tens compte? Inicia sessió', en: 'Already have an account? Sign in' },
  'Enviar enlace de recuperación': { ca: 'Envia enllaç de recuperació', en: 'Send recovery link' },

  // Navigation Sub-tabs & Sections
  'Tareas y exámenes': { ca: 'Tasques i exàmens', en: 'Tasks & Exams' },
  'Apuntes': { ca: 'Apunts', en: 'Notes' },
  'Notas y media': { ca: 'Notes i mitjana', en: 'Grades & GPA' },
  'Asignaturas': { ca: 'Assignatures', en: 'Subjects' },
  'Estudio y Pomodoro': { ca: 'Estudi i Pomodoro', en: 'Study & Pomodoro' },
  'Salas de Estudio': { ca: "Sales d'Estudi", en: 'Study Rooms' },
  'Estudio 3D': { ca: 'Estudi 3D', en: '3D Study' },
  'Academia': { ca: 'Acadèmia', en: 'Academy' },
  'Progreso y logros': { ca: 'Progrés i assoliments', en: 'Progress & Badges' },
  'Feed y grupos': { ca: 'Feed i grups', en: 'Feed & Groups' },
  'Clases': { ca: 'Classes', en: 'Classes' },
  'Mensajes': { ca: 'Missatges', en: 'Messages' },
  'Horario semanal': { ca: 'Horari setmanal', en: 'Weekly Schedule' },
  'Recordatorios': { ca: 'Recordatoris', en: 'Reminders' },
  'Cuenta y privacidad': { ca: 'Compte i privacitat', en: 'Account & Privacy' },
  'Ayuda y legal': { ca: 'Ajuda i legal', en: 'Help & Legal' },
  'Legal y privacidad': { ca: 'Legal i privacitat', en: 'Legal & Privacy' },
  'Soporte': { ca: 'Suport', en: 'Support' },
  'Postulaciones': { ca: 'Postulacions', en: 'Applications' },

  // Academic & Study Hub
  'Nueva asignatura': { ca: 'Nova assignatura', en: 'New subject' },
  'Nueva tarea': { ca: 'Nova tasca', en: 'New task' },
  'Nuevo examen': { ca: 'Nou examen', en: 'New exam' },
  'Nuevo apunte': { ca: 'Nou apunte', en: 'New note' },
  'Nueva calificación': { ca: 'Nova qualificació', en: 'New grade' },
  'Mis apuntes': { ca: 'Els meus apunts', en: 'My notes' },
  'Pendientes': { ca: 'Pendents', en: 'Pending' },
  'Pendiente': { ca: 'Pendent', en: 'Pending' },
  'En progreso': { ca: 'En progrés', en: 'In progress' },
  'Completada': { ca: 'Completada', en: 'Completed' },
  'Completadas': { ca: 'Completades', en: 'Completed' },
  'Prioridad': { ca: 'Prioritat', en: 'Priority' },
  'Alta': { ca: 'Alta', en: 'High' },
  'Media': { ca: 'Mitjana', en: 'Medium' },
  'Baja': { ca: 'Baixa', en: 'Low' },
  'Borrador': { ca: 'Esborrany', en: 'Draft' },
  'Repasado': { ca: 'Repassat', en: 'Reviewed' },
  'Dominado': { ca: 'Dominat', en: 'Mastered' },
  'Resumir con IA': { ca: 'Resumeix amb IA', en: 'Summarize with AI' },
  'Flashcards IA': { ca: 'Targetes IA', en: 'AI Flashcards' },
  'Idea clave / Resumen rápido': { ca: 'Idea clau / Resum ràpid', en: 'Key takeaway / Quick summary' },
  'Contenido (autoguardado en 0.7 s)': { ca: 'Contingut (autodesat en 0,7 s)', en: 'Content (autosaved in 0.7s)' },
  'Abrir archivo adjunto': { ca: 'Obre el fitxer adjunt', en: 'Open attachment' },
  'Todas las asignaturas': { ca: 'Totes les assignatures', en: 'All subjects' },

  // Study Rooms Workspace
  'Materiales, Retos y Pomodoro': { ca: 'Materials, Reptes i Pomodoro', en: 'Materials, Challenges & Pomodoro' },
  'Participantes': { ca: 'Participants', en: 'Participants' },
  'Invitar': { ca: 'Convida', en: 'Invite' },
  'Anfitrión': { ca: 'Amfitrió', en: 'Host' },
  'Moderador': { ca: 'Moderador', en: 'Moderator' },
  'Miembro': { ca: 'Membre', en: 'Member' },
  'Privada': { ca: 'Privada', en: 'Private' },
  'Pública': { ca: 'Pública', en: 'Public' },
  'Sincronizada': { ca: 'Sincronitzada', en: 'Synced' },
  'Reconectando…': { ca: 'Reconnectant…', en: 'Reconnecting…' },
  'Sin conexión': { ca: 'Sense connexió', en: 'Offline' },
  'Expulsados y vetados': { ca: 'Expulsats i vetats', en: 'Kicked & Banned' },
  'Readmitir': { ca: 'Readmet', en: 'Readmit' },
  'Permitir entrar': { ca: "Permet l'entrada", en: 'Allow access' },
  'Crear sala de estudio': { ca: "Crea sala d'estudi", en: 'Create study room' },
  'Unirse por código': { ca: 'Uneix-te per codi', en: 'Join with code' },

  // AI Workspace, Tutor & Multimodal Cards
  'Explicar paso a paso': { ca: 'Explica pas a pas', en: 'Explain step by step' },
  '¿Qué estudiamos hoy?': { ca: 'Què estudiem avui?', en: 'What are we studying today?' },
  'Pregúntame dudas de tus asignaturas, sube un PDF o foto de un ejercicio, o pídeme una explicación guiada en 6 pasos.': {
    ca: "Pregunta'm dubtes de les teves assignatures, puja un PDF o foto d'un exercici, o demana'm una explicació guiada en 6 passos.",
    en: 'Ask me questions about your subjects, upload a PDF or exercise photo, or ask for a guided 6-step explanation.',
  },
  'Explícame este tema desde cero con un ejemplo práctico': {
    ca: 'Explica’m aquest tema des de zero amb un exemple pràctic',
    en: 'Explain this topic from scratch with a practical example',
  },
  'Resuelve este ejercicio paso a paso sin saltarte nada': {
    ca: 'Resol aquest exercici pas a pas sense saltar-te res',
    en: 'Solve this problem step by step without skipping anything',
  },
  '¿Cómo preparo mejor mi próximo examen de esta semana?': {
    ca: 'Com preparo millor el meu pròxim examen d’aquesta setmana?',
    en: 'How should I best prepare for my upcoming exam this week?',
  },
  'Hazme 3 preguntas rápidas para comprobar si lo entendí': {
    ca: 'Fes-me 3 preguntes ràpides per comprovar si ho he entès',
    en: 'Ask me 3 quick questions to check my understanding',
  },
  'Conversaciones': { ca: 'Converses', en: 'Conversations' },
  'Nueva conversación': { ca: 'Nova conversa', en: 'New conversation' },
  'Cargando conversación...': { ca: 'Carregant conversa...', en: 'Loading conversation...' },
  'Resumen estructurado': { ca: 'Resum estructurat', en: 'Structured Summary' },
  'Ideas clave': { ca: 'Idees clau', en: 'Key Takeaways' },
  'Mazo de Flashcards': { ca: 'Joc de Targetes', en: 'Flashcard Deck' },
  'Pregunta · Pulsa para girar': { ca: 'Pregunta · Prem per girar', en: 'Question · Tap to flip' },
  'Respuesta': { ca: 'Resposta', en: 'Answer' },
  'Pulsa para volver a la pregunta': { ca: 'Prem per tornar a la pregunta', en: 'Tap to return to question' },
  'Pulsa para ver la respuesta': { ca: 'Prem per veure la resposta', en: 'Tap to reveal answer' },
  'Fácil': { ca: 'Fàcil', en: 'Easy' },
  'Normal': { ca: 'Normal', en: 'Normal' },
  'Difícil': { ca: 'Difícil', en: 'Hard' },
  'Test interactivo': { ca: 'Test interactiu', en: 'Interactive Quiz' },
  'Diagnóstico de nivel': { ca: 'Diagnòstic de nivell', en: 'Level Diagnostic' },
  'Correcta': { ca: 'Correcta', en: 'Correct' },
  'Revisar': { ca: 'Revisa', en: 'Review' },
  'Solución:': { ca: 'Solució:', en: 'Solution:' },
  'Corregir y evaluar': { ca: 'Corregeix i avalua', en: 'Grade & Evaluate' },
  'Corrigiendo...': { ca: 'Corregint...', en: 'Grading...' },
  'Conceptos a reforzar:': { ca: 'Conceptes a reforçar:', en: 'Concepts to review:' },
  'Sincronizar calendario': { ca: 'Sincronitza calendari', en: 'Sync calendar' },
  'Sincronizando...': { ca: 'Sincronitzant...', en: 'Syncing...' },
  'Escribe tu respuesta...': { ca: 'Escriu la teva resposta...', en: 'Type your answer...' },

  // Music & Sound Studio
  'Música': { ca: 'Música', en: 'Music' },
  'Sonando': { ca: 'Sonant', en: 'Playing' },
  'Música de estudio': { ca: "Música d'estudi", en: 'Study music' },
  'Música sonando': { ca: 'Música sonant', en: 'Music playing' },
  'Estudio Musical Pro': { ca: 'Estudi Musical Pro', en: 'Pro Study Audio Studio' },
  'Catálogo': { ca: 'Catàleg', en: 'Catalog' },
  'Mezclador': { ca: 'Mesclador', en: 'Mixer' },
  'Radio & Ambientes': { ca: 'Ràdio i Ambients', en: 'Radio & Soundscapes' },
  'Presets guardados': { ca: 'Presets desats', en: 'Saved presets' },
  'Guardar mezcla': { ca: 'Desa la mescla', en: 'Save mix' },
  'Silenciar todo': { ca: 'Silencia-ho tot', en: 'Mute all' },
  'Todas las pistas': { ca: 'Totes les pistes', en: 'All tracks' },
  'Favoritas': { ca: 'Preferides', en: 'Favorites' },
  'Cola': { ca: 'Cua', en: 'Queue' },
  'Aleatorio': { ca: 'Aleatori', en: 'Shuffle' },
  'Repetir': { ca: 'Repeteix', en: 'Repeat' },
  'Temporizador de apagado': { ca: "Temporitzador d'apagat", en: 'Sleep timer' },

  // Community & Messages
  'Mensajes en tiempo real': { ca: 'Missatges en temps real', en: 'Real-time Messages' },
  'Todavía no tienes conversaciones': { ca: 'Encara no tens converses', en: 'You have no conversations yet' },
  'Busca compañeros en Comunidad o únete a un grupo de estudio para iniciar una conversación.': {
    ca: "Cerca companys a Comunitat o uneix-te a un grup d'estudi per iniciar una conversa.",
    en: 'Find classmates in Community or join a study group to start a conversation.',
  },
  'Sin mensajes aún': { ca: 'Sense missatges encara', en: 'No messages yet' },
  'Notificaciones': { ca: 'Notificacions', en: 'Notifications' },
  'Marcar todas leídas': { ca: 'Marca totes com a llegides', en: 'Mark all as read' },
  'Marcar como leída': { ca: 'Marca com a llegida', en: 'Mark as read' },
  'Sin notificaciones': { ca: 'Sense notificacions', en: 'No notifications' },
  'Cargando notificaciones...': { ca: 'Carregant notificacions...', en: 'Loading notifications...' },
  'Aquí aparecerán solicitudes de amistad, mensajes, invitaciones y logros.': {
    ca: "Aquí apareixeran sol·licituds d'amistat, missatges, invitacions i assoliments.",
    en: 'Friend requests, messages, invites, and achievements will appear here.',
  },

  // Profile Settings & Privacy
  'Configuración de cuenta': { ca: 'Configuració del compte', en: 'Account Settings' },
  'Exportar mis datos (JSON)': { ca: 'Exporta les meves dades (JSON)', en: 'Export my data (JSON)' },
  'Preparando copia...': { ca: 'Preparant còpia...', en: 'Preparing export...' },
  'Eliminar cuenta y todos mis datos': {
    ca: 'Elimina el compte i totes les meves dades',
    en: 'Delete account and all my data',
  },
  'Privacidad y Cookies en MyStudent · Compromiso de transparencia': {
    ca: 'Privacitat i Cookies a MyStudent · Compromís de transparència',
    en: 'Privacy & Cookies on MyStudent · Transparency Commitment',
  },
  'Configurar': { ca: 'Configura', en: 'Configure' },
  'Solo necesarias': { ca: 'Només necessàries', en: 'Necessary only' },
  'Aceptar todas': { ca: 'Accepta totes', en: 'Accept all' },
  'Configuración de cookies y seguimiento': {
    ca: 'Configuració de cookies i seguiment',
    en: 'Cookie & Tracking Preferences',
  },
  'Estrictamente necesarias': { ca: 'Estrictament necessàries', en: 'Strictly necessary' },
  'Obligatorias': { ca: 'Obligatòries', en: 'Required' },
  'Preferencias de interfaz': { ca: "Preferències d'interfície", en: 'Interface preferences' },
  'Analítica y rendimiento opcional': { ca: 'Analítica i rendiment opcional', en: 'Optional analytics & performance' },
  'Rechazar opcionales': { ca: 'Rebutja opcionals', en: 'Reject optional' },
  'Guardar mis preferencias': { ca: 'Desa les meves preferències', en: 'Save preferences' },

  // Live Screen Share & Admin
  'Solicitud de soporte y administración': {
    ca: "Sol·licitud de suport i administració",
    en: 'Support & Administration Request',
  },
  'Compartir tu pantalla en vivo': { ca: 'Comparteix la teva pantalla en viu', en: 'Share your live screen' },
  'Compartir pantalla y puntero (60 FPS)': {
    ca: 'Comparteix pantalla i punter (60 FPS)',
    en: 'Share screen & pointer (60 FPS)',
  },
  'Solo vídeo de esta pestaña y tu puntero en tiempo real. Puedes detenerlo en cualquier momento.': {
    ca: "Només vídeo d'aquesta pestanya i el teu punter en temps real. Pots aturar-ho en qualsevol moment.",
    en: 'Video of this tab and your pointer in real time only. You can stop at any moment.',
  },
  'No compartir': { ca: 'No comparteixis', en: 'Do not share' },
  'Aceptar y compartir': { ca: 'Accepta i comparteix', en: 'Accept & Share' },
  'Conectando vídeo...': { ca: 'Connectant vídeo...', en: 'Connecting video...' },
  'Tu pantalla se está compartiendo en directo con': {
    ca: "La teva pantalla s'està compartint en directe amb",
    en: 'Your screen is being shared live with',
  },
  'Detener': { ca: 'Atura', en: 'Stop' },

  // Alerts & Modals
  'Aviso urgente de administración': { ca: "Avís urgent d'administració", en: 'Urgent Admin Alert' },
  'Aviso importante': { ca: 'Avís important', en: 'Important Notice' },
  'Comunicado oficial': { ca: 'Comunicat oficial', en: 'Official Announcement' },
  'Confirmar lectura': { ca: 'Confirma la lectura', en: 'Acknowledge' },
  'Abrir sección': { ca: 'Obre secció', en: 'Open section' },

  // PWA Install Guide
  'Instalar app': { ca: "Instal·la l'app", en: 'Install app' },
  'Instala MyStudent en tu dispositivo': {
    ca: 'Instal·la MyStudent al teu dispositiu',
    en: 'Install MyStudent on your device',
  },
  'En tu teléfono, tableta u ordenador como app nativa': {
    ca: 'Al teu telèfon, tauleta o ordinador com una app nativa',
    en: 'On your phone, tablet, or computer like a native app',
  },

  // Games & Party
  'Jugar': { ca: 'Juga', en: 'Play' },
  'Crear sala': { ca: 'Crea sala', en: 'Create room' },
  'Puntuación': { ca: 'Puntuació', en: 'Score' },
  'Ranking': { ca: 'Rànquing', en: 'Leaderboard' },
  'Tu turno': { ca: 'El teu torn', en: 'Your turn' },
  'Victoria': { ca: 'Victòria', en: 'Victory' },
  'Derrota': { ca: 'Derrota', en: 'Defeat' },
  'Empate': { ca: 'Empat', en: 'Draw' },

  // Admin Console
  'Resumen': { ca: 'Resum', en: 'Overview' },
  'Usuarios': { ca: 'Usuaris', en: 'Users' },
  'En vivo': { ca: 'En viu', en: 'Live' },
  'Historial de actividad': { ca: "Historial d'activitat", en: 'Activity History' },
  'Dónde ha estado y qué ha hecho · Última semana por defecto (máx. 30 días)': {
    ca: 'On ha estat i què ha fet · Última setmana per defecte (màx. 30 dies)',
    en: 'Where they have been & what they did · Past week by default (max 30 days)',
  },
  'Últimos 7 días': { ca: 'Últims 7 dies', en: 'Last 7 days' },
  'Últimos 30 días': { ca: 'Últims 30 dies', en: 'Last 30 days' },
  'Ver historial': { ca: 'Mostra historial', en: 'View history' },
  'Ver pantalla en vivo': { ca: 'Mostra pantalla en viu', en: 'View live screen' },
  'Abrir expediente': { ca: 'Obre expedient', en: 'Open dossier' },
  'Notas de Staff': { ca: 'Notes de Staff', en: 'Staff Notes' },
  'Acciones Admin': { ca: 'Accions Admin', en: 'Admin Actions' },
  'Auditoría & Mod': { ca: 'Auditoria i Mod', en: 'Audit & Mod' },
  'Actividad': { ca: 'Activitat', en: 'Activity' },

  // Landing Page complete copy
  'Plataforma 100% Gratuita': { ca: 'Plataforma 100% Gratuïta', en: '100% Free Platform' },
  'Sin anuncios': { ca: 'Sense anuncis', en: 'Ad-free' },
  'Primaria a Universidad': { ca: 'De Primària a Universitat', en: 'School to University' },
  'Tu centro integral de estudio, agenda, salas colaborativas e IA educativa.': {
    ca: 'El teu centre integral d’estudi, agenda, sales col·laboratives i IA educativa.',
    en: 'Your all-in-one study hub, planner, collaborative rooms, and AI tutor.',
  },
  'Reúne tu horario semanal, deberes, exámenes y apuntes con MyStudent Academy (flashcards y simuladores), salas de estudio virtuales con pizarra y voz, y un tutor de IA personalizado sin suscripciones ni límites artificiales.': {
    ca: 'Reuneix el teu horari setmanal, deures, exàmens i apunts amb MyStudent Academy (targetes i simuladors), sales d’estudi virtuals amb pissarra i veu, i un tutor d’IA personalitzat sense subscripcions ni límits artificials.',
    en: 'Bring together your weekly schedule, homework, exams, and notes with MyStudent Academy (flashcards & simulators), virtual study rooms with whiteboard & voice, and a personalized AI tutor with no subscriptions or paywalls.',
  },
  'Explorar herramientas': { ca: 'Explora eines', en: 'Explore tools' },
  'Sin tarjeta bancaria': { ca: 'Sense targeta bancària', en: 'No credit card needed' },
  'Aislamiento seguro RGPD': { ca: 'Aïllament segur RGPD', en: 'GDPR-isolated & secure' },
  'Espacio de trabajo sincronizado': { ca: 'Espai de treball sincronitzat', en: 'Synced study workspace' },
  'Horario semanal, apuntes, salas en vivo y tutoría en una sola pantalla.': {
    ca: 'Horari setmanal, apunts, sales en viu i tutoria en una sola pantalla.',
    en: 'Weekly schedule, notes, live rooms, and AI tutoring in a single screen.',
  },
  '01. Organización académica diaria': { ca: '01. Organització acadèmica diària', en: '01. Daily academic organization' },
  'Tu horario semanal interactivo y control de entregas reales.': {
    ca: 'El teu horari setmanal interactiu i control d’entregues reals.',
    en: 'Your interactive weekly schedule & deadline tracker.',
  },
  'Configura tus franjas de clase, aulas y profesores. Gestiona deberes por asignatura y calcula automáticamente tu media ponderada antes de los exámenes.': {
    ca: 'Configura les teves franges de classe, aules i professorat. Gestiona deures per assignatura i calcula automàticament la teva mitjana ponderada abans dels exàmens.',
    en: 'Set up class periods, classrooms, and teachers. Track homework per subject and automatically compute your weighted GPA before exams.',
  },
  'Horario de clases en vivo': { ca: 'Horari de classes en viu', en: 'Live class schedule' },
  'Haz clic en los días para ver la rotación de asignaturas, aulas y docentes.': {
    ca: 'Fes clic als dies per veure la rotació d’assignatures, aules i docents.',
    en: 'Click any day to preview the rotation of subjects, rooms, and teachers.',
  },
  'Entregas y Exámenes': { ca: 'Entregues i Exàmens', en: 'Deliverables & Exams' },
  'Media actual: 8.7 / 10': { ca: 'Mitjana actual: 8,7 / 10', en: 'Current GPA: 8.7 / 10' },
  'Problemas de cinemática (Física)': { ca: 'Problemes de cinemàtica (Física)', en: 'Kinematics problems (Physics)' },
  'Ensayo sobre el Siglo de Oro': { ca: 'Assaig sobre el Segle d’Or', en: 'Golden Age literature essay' },
  'Ejercicios de matrices y determinantes': {
    ca: 'Exercicis de matrius i determinants',
    en: 'Matrices & determinants practice',
  },
  'Pulsa cualquier tarea para probar el completado': {
    ca: 'Prem qualsevol tasca per provar de marcar-la com a feta',
    en: 'Click any task to toggle completion',
  },
  '02. MyStudent Academy para estudiantes': {
    ca: '02. MyStudent Academy per a estudiants',
    en: '02. MyStudent Academy for students',
  },
  'Aprende activamente: lecciones, flashcards 3D y simuladores.': {
    ca: 'Aprèn activament: lliçons, targetes 3D i simuladors.',
    en: 'Active learning: lessons, 3D flashcards & simulators.',
  },
  'Estructurado por asignaturas y niveles. Incluye esquemas, simuladores visuales (Pitágoras, tabla periódica, cronología), tarjetas de memoria interactivas y repaso automático de fallos.': {
    ca: 'Estructurat per assignatures i nivells. Inclou esquemes, simuladors visuals (Pitàgores, taula periòdica, cronologia), targetes de memòria interactives i repàs automàtic d’errors.',
    en: 'Structured by subject and grade level. Includes outlines, visual simulators (Pythagoras, periodic table, timelines), interactive memory flashcards, and automatic mistake review.',
  },
  'Pregunta': { ca: 'Pregunta', en: 'Question' },
  'Toca para girar': { ca: 'Toca per girar', en: 'Tap to flip' },
  'Piensa la respuesta y gira para comprobar tu razonamiento.': {
    ca: 'Pensa la resposta i gira per comprovar el teu raonament.',
    en: 'Think about your answer and flip to verify your reasoning.',
  },
  'Respuesta verificada': { ca: 'Resposta verificada', en: 'Verified answer' },
  'Girar de nuevo': { ca: 'Gira de nou', en: 'Flip again' },
  'Progreso privado': { ca: 'Progrés privat', en: 'Private progress' },
  'Volver a la pregunta': { ca: 'Torna a la pregunta', en: 'Back to question' },
  'Ver respuesta': { ca: 'Mostra la resposta', en: 'Reveal answer' },
  'Necesito repasar': { ca: 'Necessito repassar', en: 'Need review' },
  'La sé (+15 XP)': { ca: 'Me la sé (+15 XP)', en: 'Got it (+15 XP)' },
  'Automatizada': { ca: 'Automatitzada', en: 'Automated' },
  '03. MyStudent AI integrada': { ca: '03. MyStudent AI integrada', en: '03. Integrated MyStudent AI' },
  'Tutor pedagógico, resúmenes de apuntes y tests adaptativos.': {
    ca: 'Tutor pedagògic, resums d’apunts i tests adaptatius.',
    en: 'Pedagogical tutor, note summaries & adaptive quizzes.',
  },
  'Resuelve dudas con explicaciones guiadas, resume tus PDFs de clase sin compartir datos con terceros y genera tests de práctica con créditos mensuales gratuitos.': {
    ca: 'Resol dubtes amb explicacions guiades, resumeix els teus PDFs de classe sense compartir dades amb tercers i genera tests de pràctica amb crèdits mensuals gratuïts.',
    en: 'Solve doubts with guided explanations, summarize class PDFs privately without third-party sharing, and generate practice quizzes with free monthly credits.',
  },
  'Elige una pregunta para probar el tutor:': {
    ca: 'Tria una pregunta per provar el tutor:',
    en: 'Pick a question to try the AI tutor:',
  },
  'Modo Tutor vs. Modo Deberes': { ca: 'Mode Tutor vs. Mode Deures', en: 'Tutor Mode vs. Homework Mode' },
  'El modo Tutor desglosa paso a paso el problema sin dar la respuesta directa para potenciar el razonamiento propio del alumno.': {
    ca: 'El mode Tutor desglossa pas a pas el problema sense donar la resposta directa per potenciar el raonament propi de l’alumne.',
    en: 'Tutor mode breaks down the problem step by step without giving away the direct answer to strengthen student reasoning.',
  },
  'Tutor MyStudent AI': { ca: 'Tutor MyStudent AI', en: 'MyStudent AI Tutor' },
  'Modo activo: Tutor pedagógico': { ca: 'Mode actiu: Tutor pedagògic', en: 'Active mode: Guided Tutor' },
  'Tú:': { ca: 'Tu:', en: 'You:' },
  'Respuesta guiada del Tutor:': { ca: 'Resposta guiada del Tutor:', en: 'Guided Tutor Reply:' },
  'Guardar directamente en tus Apuntes de la asignatura': {
    ca: 'Desa directament als teus Apunts de l’assignatura',
    en: 'Save directly to your subject Notes',
  },
  'Probar con mis propios temas': { ca: 'Prova amb els meus propis temes', en: 'Try with my own topics' },
  '04. Study Rooms y Pomodoro sincronizado': {
    ca: '04. Study Rooms i Pomodoro sincronitzat',
    en: '04. Study Rooms & Synced Pomodoro',
  },
  'Estudia en salas virtuales con pizarra compartida y voz en directo.': {
    ca: 'Estudia en sales virtuals amb pissarra col·laborativa i veu en directe.',
    en: 'Study in virtual rooms with shared whiteboard and live voice.',
  },
  'Únete a salas públicas o privadas con tus compañeros. Incluye temporizador Pomodoro compartido, pizarra infinita colaborativa, llamada de voz WebRTC de baja latencia y chat grupal.': {
    ca: 'Uneix-te a sales públiques o privades amb els teus companys. Inclou temporitzador Pomodoro compartit, pissarra infinita col·laborativa, trucada de veu WebRTC de baixa latència i xat grupal.',
    en: 'Join public or private rooms with classmates. Includes a shared Pomodoro timer, infinite collaborative whiteboard, low-latency WebRTC voice call, and group chat.',
  },
  'Sala: "Repaso Selectividad · Química"': {
    ca: 'Sala: "Repàs Selectivitat · Química"',
    en: 'Room: "Finals Review · Chemistry"',
  },
  '4 estudiantes en vivo': { ca: '4 estudiants en viu', en: '4 students live' },
  'Fase de Concentración': { ca: 'Fase de Concentració', en: 'Focus Phase' },
  'Fase de Descanso': { ca: 'Fase de Descans', en: 'Break Phase' },
  'Temporizador sincronizado en servidor para todos los miembros de la sala.': {
    ca: 'Temporitzador sincronitzat al servidor per a tots els membres de la sala.',
    en: 'Server-synced timer for every member in the room.',
  },
  'Cambiar a Descanso': { ca: 'Canvia a Descans', en: 'Switch to Break' },
  'Cambiar a Estudio': { ca: 'Canvia a Estudi', en: 'Switch to Focus' },
  'Voz WebRTC': { ca: 'Veu WebRTC', en: 'WebRTC Voice' },
  'Chat y Archivos': { ca: 'Xat i Fitxers', en: 'Chat & Files' },
  '05. Clases, comunidad y desconexión saludable': {
    ca: '05. Classes, comunitat i desconnexió saludable',
    en: '05. Classes, community & healthy breaks',
  },
  'Comparte con tus compañeros, estudia en equipo y desconecta cuando lo necesites.': {
    ca: 'Comparteix amb els teus companys, estudia en equip i desconnecta quan ho necessitis.',
    en: 'Collaborate with classmates, study as a team, and unwind when you need a break.',
  },
  'Crea o únete a clases con códigos de invitación, organiza grupos de estudio temáticos, comparte apuntes con permisos verificados y disfruta de música ambiental o descansos lúdicos.': {
    ca: 'Crea o uneix-te a classes amb codis d’invitació, organitza grups d’estudi temàtics, comparteix apunts amb permisos verificats i gaudeix de música ambiental o descansos lúdics.',
    en: 'Create or join classes with invite codes, organize topic study groups, share notes with verified permissions, and enjoy ambient focus audio or brief breaks.',
  },
  'Clases y Grupos de trabajo': { ca: 'Classes i Grups de treball', en: 'Classes & Study Groups' },
  'Música ambiental y Voz WebRTC': { ca: 'Música ambiental i Veu WebRTC', en: 'Ambient Music & WebRTC Voice' },
  'Descanso entre bloques': { ca: 'Descans entre blocs', en: 'Break between blocks' },
  'Desconexión rápida con compañeros': { ca: 'Desconnexió ràpida amb companys', en: 'Quick breaks with classmates' },
  'Mezclador Pro': { ca: 'Mesclador Pro', en: 'Pro Mixer' },
  'Instálala en tu pantalla de inicio en segundos': {
    ca: 'Instal·la-la a la pantalla d’inici en segons',
    en: 'Install on your home screen in seconds',
  },
  'Úsala como una app nativa en PC, Android e iPhone': {
    ca: 'Fes-la servir com una app nativa a PC, Android i iPhone',
    en: 'Use it like a native app on PC, Android & iPhone',
  },
  'Sin pasar por tiendas de aplicaciones ni ocupar espacio. Elige tu dispositivo y sigue el ejemplo animado paso a paso.': {
    ca: 'Sense passar per botigues d’aplicacions ni ocupar espai. Tria el teu dispositiu i segueix l’exemple animat pas a pas.',
    en: 'No app stores or heavy downloads needed. Pick your device and follow the animated step-by-step guide.',
  },
  'Seguridad y Privacidad por diseño': { ca: 'Seguretat i Privacitat per disseny', en: 'Privacy & Security by Design' },
  'Un entorno seguro para estudiantes, sin publicidad ni venta de datos.': {
    ca: 'Un entorn segur per a estudiants, sense publicitat ni venda de dades.',
    en: 'A safe student environment, free of ads and data brokers.',
  },
  'Apuntes y tareas 100% privados': { ca: 'Apunts i tasques 100% privats', en: '100% private notes & tasks' },
  'Protección de menores (<14 años)': { ca: 'Protecció de menors (<14 anys)', en: 'Under-14 youth protection' },
  'Sin publicidad ni venta de datos': { ca: 'Sense publicitat ni venda de dades', en: 'Zero ads or data selling' },
  'Moderación y convivencia': { ca: 'Moderació i convivència', en: 'Moderation & community safety' },
  'Todo lo que necesitas saber antes de empezar': {
    ca: 'Tot el que necessites saber abans de començar',
    en: 'Everything you need to know before getting started',
  },
  'Contacto y Soporte oficial': { ca: 'Contacte i Suport oficial', en: 'Official Contact & Support' },
  '¿Tienes dudas o sugerencias para tu centro?': {
    ca: 'Tens dubtes o suggeriments per al teu centre?',
    en: 'Questions or suggestions for your school?',
  },
  'Motivo de la consulta': { ca: 'Motiu de la consulta', en: 'Inquiry topic' },
  'Correo de respuesta': { ca: 'Correu de resposta', en: 'Reply email' },
  'Mensaje': { ca: 'Missatge', en: 'Message' },
  'Enviar consulta': { ca: 'Envia consulta', en: 'Send inquiry' },
  'Crear cuenta gratis ahora': { ca: 'Crea compte gratis ara', en: 'Create free account now' },
  'Ya tengo cuenta': { ca: 'Ja tinc compte', en: 'I already have an account' },
  'Términos': { ca: 'Condicions', en: 'Terms' },
  'Privacidad': { ca: 'Privacitat', en: 'Privacy' },
  'Menores': { ca: 'Menors', en: 'Minors' },
  'Convivencia': { ca: 'Convivència', en: 'Guidelines' },
  'Contacto': { ca: 'Contacte', en: 'Contact' },

  // Dashboard, Hubs & Common Subsections
  'Abrir chat inteligente': { ca: 'Obre xat intel·ligent', en: 'Open smart chat' },
  'Preguntar a IA': { ca: 'Pregunta a la IA', en: 'Ask AI' },
  'Resumir documento': { ca: 'Resumeix document', en: 'Summarize document' },
  'Crear flashcards': { ca: 'Crea targetes', en: 'Create flashcards' },
  'Planificar semana': { ca: 'Planifica la setmana', en: 'Plan week' },
  'Asignatura': { ca: 'Assignatura', en: 'Subject' },
  'Ver todas': { ca: 'Mostra-les totes', en: 'View all' },
  'Ver salas': { ca: 'Mostra les sales', en: 'View rooms' },
  'Abrir Comunidad': { ca: 'Obre Comunitat', en: 'Open Community' },
  'Crear o explorar Study Rooms': { ca: 'Crea o explora Study Rooms', en: 'Create or explore Study Rooms' },
  'Ir a Study Rooms': { ca: 'Ves a Study Rooms', en: 'Go to Study Rooms' },
  'Planificar con MyStudent AI': { ca: 'Planifica amb MyStudent AI', en: 'Plan with MyStudent AI' },
  'Música y Efectos (SFX)': { ca: 'Música i Efectes (SFX)', en: 'Music & Sound Effects (SFX)' },
  'Académico': { ca: 'Acadèmic', en: 'Academic' },
  'Sesión y Diario': { ca: 'Sessió i Diari', en: 'Session & Journal' },
  'Progreso y 3D': { ca: 'Progrés i 3D', en: 'Progress & 3D' },
  'Amigos y Grupos': { ca: 'Amics i Grups', en: 'Friends & Groups' },
  'Soporte técnico y tickets': { ca: 'Suport tècnic i tiquets', en: 'Technical Support & Tickets' },
  'Centro Legal y Privacidad': { ca: 'Centre Legal i Privacitat', en: 'Legal & Privacy Center' },
  'Postulaciones y equipo': { ca: 'Postulacions i equip', en: 'Applications & Team' },

  // Audio Studio Pro
  'Reproducir': { ca: 'Reprodueix', en: 'Play' },
  'Ecualizador, Temporizador y Voz': { ca: 'Equalitzador, Temporitzador i Veu', en: 'Equalizer, Timer & Voice' },
  'Incluir pista actual': { ca: 'Inclou la pista actual', en: 'Include current track' },
  'Temporizador de apagado suave': { ca: "Temporitzador d'apagat suau", en: 'Gentle sleep timer' },
  'Probar': { ca: 'Prova', en: 'Test' },

  // PWA Guide Tabs & Actions
  'Ordenador (PC / Mac)': { ca: 'Ordinador (PC / Mac)', en: 'Computer (PC / Mac)' },
  'iPhone / iPad (iOS)': { ca: 'iPhone / iPad (iOS)', en: 'iPhone / iPad (iOS)' },
  'Ya instalada en este dispositivo': { ca: 'Ja instal·lada en aquest dispositiu', en: 'Already installed on this device' },
  'Instalar ahora en 1 clic': { ca: 'Instal·la ara en 1 clic', en: 'Install now in 1 click' },
  'Instalar aplicación': { ca: "Instal·la l'aplicació", en: 'Install application' },
  'Añadir a pantalla de inicio': { ca: "Afegeix a la pantalla d'inici", en: 'Add to Home Screen' },
  'Google Chrome o Microsoft Edge': { ca: 'Google Chrome o Microsoft Edge', en: 'Google Chrome or Microsoft Edge' },
  'Android con Chrome o Edge': { ca: 'Android amb Chrome o Edge', en: 'Android with Chrome or Edge' },
  'iPhone e iPad con Safari': { ca: 'iPhone i iPad amb Safari', en: 'iPhone & iPad with Safari' },

  // MyStudent AI Connect · Unified Chat, Attach Modal, Providers, Spotify, Google Workspace, Canva, YouTube, Video
  'MyStudent AI Connect': { ca: 'MyStudent AI Connect', en: 'MyStudent AI Connect' },
  'MyStudent AI Connect · Cuentas conectadas': {
    ca: 'MyStudent AI Connect · Comptes connectats',
    en: 'MyStudent AI Connect · Connected Accounts',
  },
  'MyStudent AI Connect · Integraciones y APIs': {
    ca: 'MyStudent AI Connect · Integracions i APIs',
    en: 'MyStudent AI Connect · Integrations & APIs',
  },
  'MyStudent AI Connect · Todo tu material externo en el chat': {
    ca: 'MyStudent AI Connect · Tot el teu material extern al xat',
    en: 'MyStudent AI Connect · All your external study material in chat',
  },
  'AI Connect': { ca: 'AI Connect', en: 'AI Connect' },
  'Conexiones': { ca: 'Connexions', en: 'Connections' },
  'Cuentas conectadas': { ca: 'Comptes connectats', en: 'Connected accounts' },
  'Cuentas conectadas y servicios externos': {
    ca: 'Comptes connectats i serveis externs',
    en: 'Connected accounts and external services',
  },
  'Adjuntar e importar': { ca: 'Adjuntar i importar', en: 'Attach & Import' },
  'Adjuntar e importar contenido': { ca: 'Adjuntar i importar contingut', en: 'Attach & import content' },
  'Adjuntar archivo, vídeo, YouTube, Canva, Spotify o Google Workspace': {
    ca: 'Adjunta fitxer, vídeo, YouTube, Canva, Spotify o Google Workspace',
    en: 'Attach file, video, YouTube, Canva, Spotify, or Google Workspace',
  },
  'Conecta servicios externos o importa recursos desde Drive, Docs, Classroom, Spotify y Canva': {
    ca: 'Connecta serveis externs o importa recursos des de Drive, Docs, Classroom, Spotify i Canva',
    en: 'Connect external services or import resources from Drive, Docs, Classroom, Spotify, and Canva',
  },
  'Subir archivo': { ca: 'Puja un fitxer', en: 'Upload file' },
  'Subir imagen': { ca: 'Puja una imatge', en: 'Upload image' },
  'Subir vídeo': { ca: 'Puja un vídeo', en: 'Upload video' },
  'Introducir enlace': { ca: 'Introdueix un enllaç', en: 'Enter link' },
  'Enlace web': { ca: 'Enllaç web', en: 'Web link' },
  'Enlace web educativo': { ca: 'Enllaç web educatiu', en: 'Educational web link' },
  'Importar desde YouTube': { ca: 'Importa des de YouTube', en: 'Import from YouTube' },
  'Importar desde Canva': { ca: 'Importa des de Canva', en: 'Import from Canva' },
  'Importar desde Spotify': { ca: 'Importa des de Spotify', en: 'Import from Spotify' },
  'Importar desde Google Drive': { ca: 'Importa des de Google Drive', en: 'Import from Google Drive' },
  'Importar desde Google Docs': { ca: 'Importa des de Google Docs', en: 'Import from Google Docs' },
  'Importar desde Google Classroom': { ca: 'Importa des de Google Classroom', en: 'Import from Google Classroom' },
  'Importar al chat': { ca: 'Importa al xat', en: 'Import to chat' },
  'Importar a IA': { ca: 'Importa a la IA', en: 'Import to AI' },
  'Importar Doc': { ca: 'Importa un Doc', en: 'Import Doc' },
  'Importar Google Doc': { ca: 'Importa Google Doc', en: 'Import Google Doc' },
  'Importar listas desde Spotify': { ca: 'Importa llistes des de Spotify', en: 'Import Spotify playlists' },
  'Adjuntar apunte guardado': { ca: 'Adjunta un apunt desat', en: 'Attach saved note' },
  'Adjuntar documento existente': { ca: 'Adjunta un document existent', en: 'Attach existing document' },
  'PDF, Word (.docx), texto, Markdown o CSV': {
    ca: 'PDF, Word (.docx), text, Markdown o CSV',
    en: 'PDF, Word (.docx), text, Markdown, or CSV',
  },
  'MP4, MOV o WebM para análisis asíncrono': {
    ca: 'MP4, MOV o WebM per a anàlisi asíncrona',
    en: 'MP4, MOV, or WebM for async analysis',
  },
  'Foto de ejercicio, esquema o pizarra': {
    ca: "Foto d'exercici, esquema o pissarra",
    en: 'Photo of an exercise, diagram, or whiteboard',
  },
  'Enlace de vídeo de YouTube': { ca: 'Enllaç de vídeo de YouTube', en: 'YouTube video link' },
  'Enlace de vídeo y transcripción autorizada': {
    ca: 'Enllaç de vídeo i transcripció autoritzada',
    en: 'Video link and authorized transcript',
  },
  'Analiza metadatos, transcripciones autorizadas y capítulos de estudio sin descargas.': {
    ca: 'Analitza metadades, transcripcions autoritzades i capítols d’estudi sense descàrregues.',
    en: 'Analyze metadata, authorized transcripts, and study chapters without downloading.',
  },
  'Enlace de diseño, cuenta Canva o PDF/PPTX': {
    ca: 'Enllaç de disseny, compte Canva o PDF/PPTX',
    en: 'Design link, Canva account, or PDF/PPTX',
  },
  'Artículo, documentación o página educativa': {
    ca: 'Article, documentació o pàgina educativa',
    en: 'Article, documentation, or study webpage',
  },
  'Adjunta tus listas musicales para estudiar': {
    ca: 'Adjunta les teves llistes musicals per estudiar',
    en: 'Attach your study music playlists',
  },
  'Importa PDFs, presentaciones, apuntes y documentos desde tu unidad con selector oficial.': {
    ca: "Importa PDFs, presentacions, apunts i documents des de la teva unitat amb el selector oficial.",
    en: 'Import PDFs, slides, notes, and docs from your Drive using the official picker.',
  },
  'Lectura directa de documentos Google Docs': {
    ca: 'Lectura directa de documents Google Docs',
    en: 'Direct read-only access to Google Docs',
  },
  'Lee documentos de estudio de solo lectura para resumirlos o generar flashcards y exámenes.': {
    ca: "Llegeix documents d'estudi de només lectura per resumir-los o generar targetes i exàmens.",
    en: 'Read study documents in read-only mode to summarize them or generate flashcards and exams.',
  },
  'Sincroniza tareas, materiales y apuntes de clase': {
    ca: 'Sincronitza tasques, materials i apunts de classe',
    en: 'Sync coursework, materials, and class notes',
  },
  'Sincroniza tus asignaturas, tareas próximas, materiales de clase y anuncios.': {
    ca: 'Sincronitza les teves assignatures, tasques pròximes, materials de classe i anuncis.',
    en: 'Sync your courses, upcoming assignments, class materials, and announcements.',
  },
  'Google Drive y Picker': { ca: 'Google Drive i Picker', en: 'Google Drive & Picker' },
  'Google Docs': { ca: 'Google Docs', en: 'Google Docs' },
  'Google Classroom': { ca: 'Google Classroom', en: 'Google Classroom' },
  'YouTube & Media Analysis': { ca: 'YouTube & Media Analysis', en: 'YouTube & Media Analysis' },
  'Canva Connect': { ca: 'Canva Connect', en: 'Canva Connect' },
  'Spotify Music Import': { ca: 'Spotify Music Import', en: 'Spotify Music Import' },
  'Mis listas': { ca: 'Les meves llistes', en: 'My playlists' },
  'MIS LISTAS': { ca: 'LES MEVES LLISTES', en: 'MY PLAYLISTS' },
  'Spotify Mis listas': { ca: 'Spotify · Les meves llistes', en: 'Spotify My playlists' },
  'Listas de Spotify importadas': { ca: 'Llistes de Spotify importades', en: 'Imported Spotify playlists' },
  'Ver mis playlists de Spotify': { ca: 'Mostra les meves playlists de Spotify', en: 'Browse my Spotify playlists' },
  'Importa listas propias, colaborativas o públicas a Mis listas para planificar sesiones.': {
    ca: 'Importa llistes pròpies, col·laboratives o públiques a Les meves llistes per planificar sessions.',
    en: 'Import your own, collaborative, or public playlists to My playlists to plan study sessions.',
  },
  'Pega enlace de playlist pública de Spotify...': {
    ca: 'Enganxa l’enllaç d’una llista pública de Spotify...',
    en: 'Paste a public Spotify playlist link...',
  },
  'Buscar en Mis listas o canciones...': {
    ca: 'Cerca a Les meves llistes o cançons...',
    en: 'Search My playlists or tracks...',
  },
  'Cargando Mis listas...': { ca: 'Carregant Les meves llistes...', en: 'Loading My playlists...' },
  'Abrir en Spotify': { ca: 'Obre a Spotify', en: 'Open in Spotify' },
  'Crear plan de estudio con IA': { ca: "Crea un pla d'estudi amb IA", en: 'Create AI study plan' },
  'Playlist Spotify': { ca: 'Llista de Spotify', en: 'Spotify Playlist' },
  'Ocultar canciones': { ca: 'Amaga les cançons', en: 'Hide tracks' },
  'Más canciones': { ca: 'Més cançons', en: 'More tracks' },
  'Actualizar canciones': { ca: 'Actualitza cançons', en: 'Refresh tracks' },
  'Eliminar lista': { ca: 'Elimina llista', en: 'Delete playlist' },
  'Quitar lista': { ca: 'Treu llista', en: 'Remove playlist' },
  'Lista eliminada de Mis listas.': {
    ca: 'Llista eliminada de Les meves llistes.',
    en: 'Playlist removed from My playlists.',
  },
  'Solo metadatos': { ca: 'Només metadades', en: 'Metadata only' },
  'Listo para analizar': { ca: 'A punt per analitzar', en: 'Ready to analyze' },
  'Listo por enlace y transcripción': { ca: 'A punt per enllaç i transcripció', en: 'Ready via link & transcript' },
  'Solo se han recuperado metadatos de YouTube (no hay subtítulos accesibles). La IA no inventará el contenido del vídeo hasta que pegues o subas una transcripción.': {
    ca: "Només s'han recuperat metadades de YouTube (no hi ha subtítols accessibles). La IA no s'inventarà el contingut del vídeo fins que enganxis o pugis una transcripció.",
    en: 'Only YouTube metadata could be retrieved (no accessible subtitles). AI will not invent video contents until you paste or upload a transcript.',
  },
  'Si el vídeo no tiene subtítulos públicos, pega aquí la transcripción para analizar el contenido completo...': {
    ca: 'Si el vídeo no té subtítols públics, enganxa aquí la transcripció per analitzar tot el contingut...',
    en: 'If the video has no public subtitles, paste the transcript here to analyze the full content...',
  },
  'Pega aquí la transcripción, subtítulos (.srt/.vtt) o guion autorizado del vídeo...': {
    ca: 'Enganxa aquí la transcripció, subtítols (.srt/.vtt) o guió autoritzat del vídeo...',
    en: 'Paste the transcript, subtitles (.srt/.vtt), or authorized script for the video here...',
  },
  'Pegar o subir transcripción': { ca: 'Enganxa o puja transcripció', en: 'Paste or upload transcript' },
  'Guardar transcripción': { ca: 'Desa transcripció', en: 'Save transcript' },
  'Transcripción incorporada. Ya puedes generar apuntes, resumen o test.': {
    ca: 'Transcripció incorporada. Ja pots generar apunts, resum o test.',
    en: 'Transcript added. You can now generate notes, summaries, or quizzes.',
  },
  'Seleccionar vídeo MP4 / MOV / WebM': { ca: 'Selecciona vídeo MP4 / MOV / WebM', en: 'Select MP4 / MOV / WebM video' },
  'Subiendo vídeo...': { ca: 'Pujant vídeo...', en: 'Uploading video...' },
  'Vídeo subido': { ca: 'Vídeo pujat', en: 'Video uploaded' },
  'Vídeo subido. El análisis continúa en segundo plano sin bloquear el chat.': {
    ca: "Vídeo pujat. L'anàlisi continua en segon pla sense bloquejar el xat.",
    en: 'Video uploaded. Analysis continues in the background without blocking chat.',
  },
  'Analizando vídeo en segundo plano. Puedes seguir usando la app mientras termina...': {
    ca: "Analitzant vídeo en segon pla. Pots continuar fent servir l'app mentre acaba...",
    en: 'Analyzing video in the background. You can keep using the app while it finishes...',
  },
  'El vídeo supera el límite de 30 MB.': { ca: 'El vídeo supera el límit de 30 MB.', en: 'Video exceeds the 30 MB limit.' },
  'Canva solo expuso metadatos públicos de este diseño. Conecta Canva o sube un PDF/PPTX exportado para analizar todas las diapositivas.': {
    ca: "Canva només ha exposat metadades públiques d'aquest disseny. Connecta Canva o puja un PDF/PPTX exportat per analitzar totes les diapositives.",
    en: 'Canva exposed only public metadata for this design. Connect Canva or upload an exported PDF/PPTX to analyze all slides.',
  },
  'Conecta Canva para leer diseños autorizados o importa exportaciones PDF/PPTX.': {
    ca: 'Connecta Canva per llegir dissenys autoritzats o importa exportacions PDF/PPTX.',
    en: 'Connect Canva to read authorized designs or import exported PDF/PPTX files.',
  },
  'Presentación de Canva importada para análisis completo.': {
    ca: 'Presentació de Canva importada per a anàlisi completa.',
    en: 'Canva presentation imported for full analysis.',
  },
  'Subir PDF / PPTX de Canva': { ca: 'Puja PDF / PPTX de Canva', en: 'Upload Canva PDF / PPTX' },
  'Subir PDF / PPTX exportado': { ca: 'Puja PDF / PPTX exportat', en: 'Upload exported PDF / PPTX' },
  'Canva conectado.': { ca: 'Canva connectat.', en: 'Canva connected.' },
  'Canva requiere credenciales.': { ca: 'Canva requereix credencials.', en: 'Canva requires credentials.' },
  'Conectar Google': { ca: 'Connecta Google', en: 'Connect Google' },
  'Reactivar sesión Google': { ca: 'Reactiva la sessió de Google', en: 'Refresh Google session' },
  'Renovar sesión Google': { ca: 'Renova sessió de Google', en: 'Renew Google session' },
  'Sesión caducada': { ca: 'Sessió caducada', en: 'Session expired' },
  'No conectado': { ca: 'No connectat', en: 'Not connected' },
  'Desactivado por administración': { ca: "Desactivat per l'administració", en: 'Disabled by administration' },
  'Desconectar': { ca: 'Desconnecta', en: 'Disconnect' },
  'Confirmar desconexión': { ca: 'Confirma desconnexió', en: 'Confirm disconnection' },
  'Sí, desconectar': { ca: 'Sí, desconnecta', en: 'Yes, disconnect' },
  'Esta acción revocará el acceso guardado en MyStudent para esta integración.': {
    ca: "Aquesta acció revocarà l'accés desat a MyStudent per a aquesta integració.",
    en: 'This action will revoke saved access in MyStudent for this integration.',
  },
  'Conexión revocada y desconectada.': {
    ca: 'Connexió revocada i desconnectada.',
    en: 'Connection revoked and disconnected.',
  },
  'Explorar Drive': { ca: 'Explora Drive', en: 'Browse Drive' },
  'Listar archivos': { ca: 'Llista fitxers', en: 'List files' },
  'Selector oficial Google Picker o búsqueda': {
    ca: 'Selector oficial Google Picker o cerca',
    en: 'Official Google Picker or search',
  },
  'Abrir selector oficial Google Drive': {
    ca: 'Obre el selector oficial de Google Drive',
    en: 'Open official Google Drive picker',
  },
  'Abrir selector oficial de Google Drive': {
    ca: 'Obre el selector oficial de Google Drive',
    en: 'Open official Google Drive picker',
  },
  'Buscar archivo por nombre en Drive...': {
    ca: 'Cerca un fitxer per nom a Drive...',
    en: 'Search file by name in Drive...',
  },
  'Cargar cursos': { ca: 'Carrega cursos', en: 'Load courses' },
  'Cargar cursos de Classroom': { ca: 'Carrega cursos de Classroom', en: 'Load Classroom courses' },
  'Gestionar cursos': { ca: 'Gestiona cursos', en: 'Manage courses' },
  'Sincronizar contenido': { ca: 'Sincronitza contingut', en: 'Sync content' },
  'Sin asignar': { ca: 'Sense assignar', en: 'Unassigned' },
  'Sin sincronizar aún': { ca: 'Sense sincronitzar encara', en: 'Not synced yet' },
  'Curso vinculado a tu asignatura en MyStudent.': {
    ca: 'Curs vinculat a la teva assignatura a MyStudent.',
    en: 'Course linked to your MyStudent subject.',
  },
  '+ Crear asignatura automáticamente': {
    ca: '+ Crea assignatura automàticament',
    en: '+ Auto-create subject',
  },
  'Recurso externo': { ca: 'Recurs extern', en: 'External resource' },
  'Resultado educativo': { ca: 'Resultat educatiu', en: 'Study output' },
  'Recurso educativo generado.': { ca: 'Recurs educatiu generat.', en: 'Educational resource generated.' },
  'Guardar en Apuntes': { ca: 'Desa als Apunts', en: 'Save to Notes' },
  'Guardar en Biblioteca IA': { ca: 'Desa a la Biblioteca IA', en: 'Save to AI Library' },
  'Guardado en tus Apuntes.': { ca: 'Desat als teus Apunts.', en: 'Saved to your Notes.' },
  'Guardado en tu Biblioteca IA.': { ca: 'Desat a la teva Biblioteca IA.', en: 'Saved to your AI Library.' },
  'Abrir analizador en MyStudent AI': { ca: "Obre l'analitzador a MyStudent AI", en: 'Open analyzer in MyStudent AI' },
  'Abrir origen externo': { ca: 'Obre origen extern', en: 'Open external source' },
  'Preguntar en chat': { ca: 'Pregunta al xat', en: 'Ask in chat' },
  'Eliminar recurso': { ca: 'Elimina recurs', en: 'Delete resource' },
  '¿Eliminar recurso importado?': { ca: 'Vols eliminar el recurs importat?', en: 'Delete imported resource?' },
  'Recurso importado eliminado.': { ca: 'Recurs importat eliminat.', en: 'Imported resource deleted.' },
  'Este recurso aún no tiene texto extraído suficiente para análisis completo.': {
    ca: 'Aquest recurs encara no té prou text extret per a una anàlisi completa.',
    en: 'This resource does not yet have enough extracted text for full analysis.',
  },
  'Este recurso todavía no tiene contenido completo para transformar.': {
    ca: 'Aquest recurs encara no té prou contingut complet per transformar.',
    en: 'This resource does not yet have full content to transform.',
  },
  'Analiza el contenido o recurso adjunto.': {
    ca: 'Analitza el contingut o recurs adjunt.',
    en: 'Analyze the attached content or resource.',
  },
  'Crea 8 flashcards de repaso activo sobre los conceptos fundamentales de esta asignatura.': {
    ca: "Crea 8 targetes de repàs actiu sobre els conceptes fonamentals d'aquesta assignatura.",
    en: 'Create 8 active recall flashcards on the core concepts of this subject.',
  },
  'Genera un test interactivo de 5 preguntas de nivel medio para comprobar lo que sé.': {
    ca: 'Genera un test interactiu de 5 preguntes de nivell mitjà per comprovar el que sé.',
    en: 'Generate a 5-question medium interactive quiz to check my knowledge.',
  },
  'Haz un resumen estructurado con las ideas clave y definiciones principales de este tema.': {
    ca: "Fes un resum estructurat amb les idees clau i definicions principals d'aquest tema.",
    en: 'Write a structured summary with the key ideas and main definitions of this topic.',
  },
  'Quitar apunte': { ca: "Treu l'apunt", en: 'Remove note' },
  'Quitar archivo': { ca: 'Treu el fitxer', en: 'Remove file' },
  'Quitar documento': { ca: 'Treu el document', en: 'Remove document' },
  'Comprobando integraciones conectadas...': {
    ca: 'Comprovant integracions connectades...',
    en: 'Checking connected integrations...',
  },
  'Cargando telemetría de MyStudent AI Connect...': {
    ca: 'Carregant telemetria de MyStudent AI Connect...',
    en: 'Loading MyStudent AI Connect telemetry...',
  },
  'Estado de integración actualizado globalmente.': {
    ca: "Estat d'integració actualitzat globalment.",
    en: 'Integration status updated globally.',
  },
  'URLs de callback OAuth 2.0 (Spotify & Canva)': {
    ca: 'URLs de callback OAuth 2.0 (Spotify & Canva)',
    en: 'OAuth 2.0 Callback URLs (Spotify & Canva)',
  },
  'Spotify Redirect URI': { ca: 'Spotify Redirect URI', en: 'Spotify Redirect URI' },
  'Canva Redirect URI': { ca: 'Canva Redirect URI', en: 'Canva Redirect URI' },
  'Credenciales OK': { ca: 'Credencials OK', en: 'Credentials OK' },
  'Faltan variables env': { ca: "Falten variables d'entorn", en: 'Missing env vars' },
  'Recursos externos analizados': { ca: 'Recursos externs analitzats', en: 'Analyzed external resources' },
  'Sin eventos recientes de sincronización.': {
    ca: 'Sense esdeveniments recents de sincronització.',
    en: 'No recent sync events.',
  },
  'Trabajos con error': { ca: 'Tasques amb error', en: 'Failed jobs' },
  'Configurado': { ca: 'Configurat', en: 'Configured' },
  'Pendiente de credenciales': { ca: 'Pendent de credencials', en: 'Pending credentials' },
  'Error de autorización': { ca: "Error d'autorització", en: 'Authorization error' },
  'Error de permisos': { ca: 'Error de permisos', en: 'Permission error' },
  'Deshabilitado': { ca: 'Deshabilitat', en: 'Disabled' },
  'Cifrado en reposo de tokens OAuth (AES-256-GCM)': {
    ca: 'Xifratge en repòs de tokens OAuth (AES-256-GCM)',
    en: 'OAuth tokens encryption at rest (AES-256-GCM)',
  },
  'Estado técnico, diagnóstico de errores y control por proveedor': {
    ca: "Estat tècnic, diagnòstic d'errors i control per proveïdor",
    en: 'Technical status, error diagnostics & per-provider controls',
  },
  'Guardar configuración de Google Workspace': {
    ca: 'Desa la configuració de Google Workspace',
    en: 'Save Google Workspace configuration',
  },
  'Explorar diseños': { ca: 'Explora dissenys', en: 'Browse designs' },
  'Canva Diseños': { ca: 'Canva · Dissenys', en: 'Canva Designs' },
  'Importar diseño': { ca: 'Importa disseny', en: 'Import design' },
  'Ver mis diseños de Canva': { ca: 'Mostra els meus dissenys de Canva', en: 'Browse my Canva designs' },
  'Abrir en Canva': { ca: 'Obre a Canva', en: 'Open in Canva' },
  'Diseño de Canva sin título': { ca: 'Disseny de Canva sense títol', en: 'Untitled Canva design' },

  // Audio Studio Pro & Mixer
  'Estudio Sonoro': { ca: 'Estudi Sonor', en: 'Sound Studio' },
  'Estudio de Música y Mezclador': { ca: 'Estudi de Música i Mesclador', en: 'Music & Sound Mixer Studio' },
  'Composiciones largas de 4 a 7 min, 14 paisajes sonoros combinables y tus mezclas guardadas': {
    ca: 'Composicions llargues de 4 a 7 min, 14 paisatges sonors combinables i les teves mescles desades',
    en: 'Long 4–7 min tracks, 14 mixable soundscapes, and your saved mixes',
  },
  'MyStudent Sound Lab': { ca: 'MyStudent Sound Lab', en: 'MyStudent Sound Lab' },
  'Enfoque profundo': { ca: 'Concentració profunda', en: 'Deep focus' },
  'Concentración': { ca: 'Concentració', en: 'Concentration' },
  'Clima y Agua': { ca: 'Clima i Aigua', en: 'Weather & Water' },
  'Relajación': { ca: 'Relaxació', en: 'Relaxation' },
  'Estudio continuo': { ca: 'Estudi continu', en: 'Continuous study' },
  'Orden aleatorio': { ca: 'Ordre aleatori', en: 'Shuffle order' },
  'Modo automático': { ca: 'Mode automàtic', en: 'Auto mode' },
  'Modo Solo': { ca: 'Mode Solo', en: 'Solo Mode' },
  'Escuchar solo esta capa': { ca: 'Escolta només aquesta capa', en: 'Solo this layer' },
  'Atenuar música': { ca: 'Atenua la música', en: 'Duck music' },
  'Pausar automáticamente': { ca: 'Pausa automàticament', en: 'Auto-pause' },
  'Pausa el audio al entrar y lo retoma al salir.': {
    ca: "Pausa l'àudio en entrar i el reprèn en sortir.",
    en: 'Pauses audio on join and resumes on leave.',
  },
  'Baja el volumen suavemente mientras hablas.': {
    ca: 'Baixa el volum suaument mentre parles.',
    en: 'Gently lowers volume while you speak.',
  },
  'No modifica tu volumen al activar la voz.': {
    ca: 'No modifica el volum en activar la veu.',
    en: 'Keeps your volume unchanged during voice.',
  },
  'Mantener volumen': { ca: 'Mantén el volum', en: 'Keep volume' },
  'Atenuado durante llamada': { ca: 'Atenuat durant la trucada', en: 'Ducked during voice call' },
  'Pausado por llamada de voz': { ca: 'Pausat per trucada de veu', en: 'Paused by voice call' },
  'Eliminar combinación': { ca: 'Elimina combinació', en: 'Delete combination' },
  'Sobrescribir con mezcla actual': { ca: 'Sobreescriu amb la mescla actual', en: 'Overwrite with current mix' },
  'Escribe un nombre para guardar tu combinación.': {
    ca: 'Escriu un nom per desar la teva combinació.',
    en: 'Enter a name to save your combination.',
  },
  'Nombre de esta mezcla (ej. Repaso bajo lluvia)': {
    ca: 'Nom d’aquesta mescla (p. ex. Repàs sota la pluja)',
    en: 'Name this mix (e.g. Rainy study session)',
  },
  'Buscar música o estilo...': { ca: 'Cerca música o estil...', en: 'Search music or style...' },
  'Buscar por nombre...': { ca: 'Cerca per nom...', en: 'Search by name...' },
  'Más recientes': { ca: 'Més recents', en: 'Most recent' },
  'Por nombre': { ca: 'Per nom', en: 'By name' },
  'Posición de la pista': { ca: 'Posició de la pista', en: 'Track position' },
  'Pista anterior': { ca: 'Pista anterior', en: 'Previous track' },
  'Siguiente pista': { ca: 'Pista següent', en: 'Next track' },
  'Pausar música': { ca: 'Pausa la música', en: 'Pause music' },
  'Reproducir música': { ca: 'Reprodueix música', en: 'Play music' },
  'Reproductor de música de estudio': { ca: "Reproductor de música d'estudi", en: 'Study music player' },
  'Detener audio': { ca: "Atura l'àudio", en: 'Stop audio' },
  'Detener y ocultar reproductor': { ca: 'Atura i amaga el reproductor', en: 'Stop and hide player' },
  'Alternar aleatorio': { ca: 'Commuta aleatori', en: 'Toggle shuffle' },
  'Cambiar modo de repetición': { ca: 'Canvia el mode de repetició', en: 'Switch repeat mode' },
  'Volumen SFX': { ca: 'Volum SFX', en: 'SFX Volume' },
  'Volumen de efectos de sonido': { ca: "Volum d'efectes de so", en: 'Sound effects volume' },
  'Volumen de la música': { ca: 'Volum de la música', en: 'Music volume' },
  'Volumen general de sonidos ambientales': {
    ca: 'Volum general de sons ambientals',
    en: 'Master ambient soundscape volume',
  },
  '· Con pista': { ca: '· Amb pista', en: '· With track' },
  '· Detenido': { ca: '· Aturat', en: '· Stopped' },
  'Ocultar cuadro': { ca: 'Amaga el quadre', en: 'Hide panel' },

  // Profile, AI Workspace, & Remaining Common Errors/Actions
  'Secciones de Perfil': { ca: 'Seccions del Perfil', en: 'Profile Sections' },
  'Nivel y rango': { ca: 'Nivell i rang', en: 'Level & Rank' },
  'Racha y StudyCoins': { ca: 'Ratxa i StudyCoins', en: 'Streak & StudyCoins' },
  'Plan y suscripción': { ca: 'Pla i subscripció', en: 'Plan & Subscription' },
  'Cuenta estudiante gratuita': { ca: "Compte d'estudiant gratuït", en: 'Free student account' },
  'Periodo de prueba activo': { ca: 'Període de prova actiu', en: 'Active trial period' },
  'Consultando ciclo mensual': { ca: 'Consultant cicle mensual', en: 'Checking monthly cycle' },
  'Consultas este mes': { ca: 'Consultes aquest mes', en: 'Queries this month' },
  'Créditos': { ca: 'Crèdits', en: 'Credits' },
  'Créditos MyStudent AI': { ca: 'Crèdits MyStudent AI', en: 'MyStudent AI Credits' },
  'Créditos consumidos': { ca: 'Crèdits consumits', en: 'Credits used' },
  'Sin movimientos registrados aún.': { ca: 'Sense moviments registrats encara.', en: 'No activity recorded yet.' },
  'Políticas de convivencia, privacidad, cookies, exportación de datos y normativa.': {
    ca: 'Polítiques de convivència, privadesa, cookies, exportació de dades i normativa.',
    en: 'Community guidelines, privacy, cookies, data export, and policies.',
  },
  'Abre consultas directas con el equipo y consulta el estado de tus incidencias.': {
    ca: "Obre consultes directes amb l'equip i consulta l'estat de les teves incidències.",
    en: 'Open direct inquiries with the team and track your support tickets.',
  },
  'Formación interna, solicitudes para moderación y pruebas de acceso al equipo.': {
    ca: "Formació interna, sol·licituds per a moderació i proves d'accés a l'equip.",
    en: 'Internal training, moderation applications, and team entry assessments.',
  },
  'Chats': { ca: 'Xats', en: 'Chats' },
  'Cargando chats...': { ca: 'Carregant xats...', en: 'Loading chats...' },
  'Nueva consulta': { ca: 'Nova consulta', en: 'New inquiry' },
  'Historial': { ca: 'Historial', en: 'History' },
  'Cerrar historial': { ca: "Tanca l'historial", en: 'Close history' },
  'Cerrar documentos y consumo': { ca: 'Tanca documents i consum', en: 'Close docs & usage' },
  'Tipo de ayuda': { ca: "Tipus d'ajuda", en: 'Help mode' },
  'Tutoría directa': { ca: 'Tutoria directa', en: 'Direct tutoring' },
  'Resumen claro de tema': { ca: 'Resum clar del tema', en: 'Clear topic summary' },
  'Mazo de flashcards': { ca: 'Joc de targetes', en: 'Flashcard deck' },
  'Test de práctica': { ca: 'Test de pràctica', en: 'Practice quiz' },
  'Test / Diagnóstico': { ca: 'Test / Diagnòstic', en: 'Quiz / Diagnostic' },
  'Evaluación': { ca: 'Avaluació', en: 'Evaluation' },
  'Tipo test': { ca: 'Tipus test', en: 'Multiple choice' },
  'Plan de estudio': { ca: "Pla d'estudi", en: 'Study plan' },
  'Pizarra paso a paso': { ca: 'Pissarra pas a pas', en: 'Step-by-step whiteboard' },
  'Explicación en Pizarra IA': { ca: 'Explicació a la Pissarra IA', en: 'AI Whiteboard explanation' },
  'Ver en Pizarra IA': { ca: 'Mostra a la Pissarra IA', en: 'View on AI Whiteboard' },
  'Pasar a Pizarra': { ca: 'Passa a la Pissarra', en: 'Send to Whiteboard' },
  'Ocultar Pizarra': { ca: 'Amaga Pissarra', en: 'Hide Whiteboard' },
  'Escribiendo explicación en AIPizarra...': {
    ca: 'Escrivint explicació a AIPissarra...',
    en: 'Writing explanation on AI Whiteboard...',
  },
  'Asignatura de contexto': { ca: 'Assignatura de context', en: 'Context subject' },
  'Asignatura de destino (opcional):': { ca: 'Assignatura de destí (opcional):', en: 'Target subject (optional):' },
  'Selecciona asignatura...': { ca: 'Selecciona assignatura...', en: 'Select subject...' },
  'Añadir apunte al contexto': { ca: 'Afegeix apunt al context', en: 'Add note to context' },
  'Escribe tu duda, ejercicio o tema...': {
    ca: 'Escriu el teu dubte, exercici o tema...',
    en: 'Type your question, exercise, or topic...',
  },
  'Pregunta cualquier duda, pide un esquema en la pizarra, un resumen, flashcards o un test...': {
    ca: 'Pregunta qualsevol dubte, demana un esquema a la pissarra, un resum, targetes o un test...',
    en: 'Ask any question, request a whiteboard diagram, summary, flashcards, or quiz...',
  },
  'Escribe tu ejercicio o duda y la Pizarra se abrirá en directo.': {
    ca: "Escriu el teu exercici o dubte i la Pissarra s'obrirà en directe.",
    en: 'Type your exercise or question and the Whiteboard will open live.',
  },
  'Resuelve paso a paso x^2 - 5x + 6 = 0 y representa su parábola.': {
    ca: 'Resol pas a pas x^2 - 5x + 6 = 0 i representa la seva paràbola.',
    en: 'Solve x^2 - 5x + 6 = 0 step by step and graph its parabola.',
  },
  'Foto': { ca: 'Foto', en: 'Photo' },
  'Fotografiar': { ca: 'Fotografia', en: 'Take photo' },
  'Fotografiar ejercicio': { ca: "Fotografia l'exercici", en: 'Photograph exercise' },
  'Fotografiar ejercicio o pizarra': { ca: 'Fotografia exercici o pissarra', en: 'Photograph exercise or board' },
  'Repite la fotografía para distinguir el ejercicio.': {
    ca: "Repeteix la fotografia per distingir l'exercici.",
    en: 'Retake the photo so the exercise is clearly visible.',
  },
  'Analizando contexto académico...': { ca: 'Analitzant context acadèmic...', en: 'Analyzing academic context...' },
  'Cambiando a proveedor de respaldo...': {
    ca: 'Canviant a proveïdor de suport...',
    en: 'Switching to backup provider...',
  },
  'Iniciando MyStudent AI...': { ca: 'Iniciant MyStudent AI...', en: 'Starting MyStudent AI...' },
  'Regenerar': { ca: 'Regenera', en: 'Regenerate' },
  'Renombrar conversación': { ca: 'Canvia el nom de la conversa', en: 'Rename conversation' },
  'Guardar título': { ca: 'Desa el títol', en: 'Save title' },
  'Eliminar conversación': { ca: 'Elimina la conversa', en: 'Delete conversation' },
  'Conversación eliminada.': { ca: 'Conversa eliminada.', en: 'Conversation deleted.' },
  'Documento eliminado.': { ca: 'Document eliminat.', en: 'Document deleted.' },
  'Categoría actualizada.': { ca: 'Categoria actualitzada.', en: 'Category updated.' },
  'Respuesta detenida.': { ca: 'Resposta aturada.', en: 'Response stopped.' },
  'Respuesta interrumpida.': { ca: 'Resposta interrompuda.', en: 'Response interrupted.' },
  'Se adjuntará automáticamente a tu consulta.': {
    ca: "S'adjuntarà automàticament a la teva consulta.",
    en: 'It will be attached automatically to your prompt.',
  },
  'En cola esperando turno...': { ca: 'A la cua esperant torn...', en: 'Queued and waiting...' },
  'Repaso': { ca: 'Repàs', en: 'Review' },
  'Nuevo': { ca: 'Nou', en: 'New' },
  '¿Eliminar?': { ca: 'Eliminar?', en: 'Delete?' },
  'No se pudo iniciar la autorización.': { ca: "No s'ha pogut iniciar l'autorització.", en: 'Could not start authorization.' },
  'No se completó la conexión.': { ca: "No s'ha completat la connexió.", en: 'Connection did not complete.' },
  'No se pudo conectar con Google.': { ca: "No s'ha pogut connectar amb Google.", en: 'Could not connect with Google.' },
  'No se pudo conectar Canva.': { ca: "No s'ha pogut connectar Canva.", en: 'Could not connect Canva.' },
  'No se pudo abrir Google Picker.': { ca: "No s'ha pogut obrir Google Picker.", en: 'Could not open Google Picker.' },
  'No se pudo completar Google Picker.': { ca: "No s'ha pogut completar Google Picker.", en: 'Could not complete Google Picker.' },
  'No se pudieron cargar archivos de Drive.': { ca: "No s'han pogut carregar fitxers de Drive.", en: 'Could not load Drive files.' },
  'No se pudieron listar archivos de Drive.': { ca: "No s'han pogut llistar fitxers de Drive.", en: 'Could not list Drive files.' },
  'No se pudieron cargar tus cursos de Classroom.': { ca: "No s'han pogut carregar els teus cursos de Classroom.", en: 'Could not load your Classroom courses.' },
  'No se pudo consultar el estado de conexiones.': { ca: "No s'ha pogut consultar l'estat de connexions.", en: 'Could not check connection status.' },
  'No se pudo desconectar la cuenta.': { ca: "No s'ha pogut desconnectar el compte.", en: 'Could not disconnect account.' },
  'No se pudo importar Google Doc.': { ca: "No s'ha pogut importar el Google Doc.", en: 'Could not import Google Doc.' },
  'No se pudo leer el Google Doc.': { ca: "No s'ha pogut llegir el Google Doc.", en: 'Could not read Google Doc.' },
  'No se pudo importar el archivo.': { ca: "No s'ha pogut importar el fitxer.", en: 'Could not import file.' },
  'No se pudo importar el enlace.': { ca: "No s'ha pogut importar l'enllaç.", en: 'Could not import link.' },
  'No se pudo importar la lista.': { ca: "No s'ha pogut importar la llista.", en: 'Could not import playlist.' },
  'No se pudo importar la lista de Spotify.': { ca: "No s'ha pogut importar la llista de Spotify.", en: 'Could not import Spotify playlist.' },
  'No se pudo subir el archivo.': { ca: "No s'ha pogut pujar el fitxer.", en: 'Could not upload file.' },
  'No se pudo subir el vídeo.': { ca: "No s'ha pogut pujar el vídeo.", en: 'Could not upload video.' },
  'No se pudo leer el archivo.': { ca: "No s'ha pogut llegir el fitxer.", en: 'Could not read file.' },
  'No se pudo leer el archivo exportado.': { ca: "No s'ha pogut llegir el fitxer exportat.", en: 'Could not read exported file.' },
  'No se pudo leer el vídeo.': { ca: "No s'ha pogut llegir el vídeo.", en: 'Could not read video.' },
  'No se pudo adjuntar la transcripción.': { ca: "No s'ha pogut adjuntar la transcripció.", en: 'Could not attach transcript.' },
  'No se pudo copiar la URL.': { ca: "No s'ha pogut copiar l'URL.", en: 'Could not copy URL.' },
  'No se pudo copiar al portapapeles.': { ca: "No s'ha pogut copiar al porta-retalls.", en: 'Could not copy to clipboard.' },
  'No se pudo cargar MyStudent AI.': { ca: "No s'ha pogut carregar MyStudent AI.", en: 'Could not load MyStudent AI.' },
  'No se pudo conectar con MyStudent AI.': { ca: "No s'ha pogut connectar amb MyStudent AI.", en: 'Could not connect with MyStudent AI.' },
  'No se pudo cargar el chat.': { ca: "No s'ha pogut carregar el xat.", en: 'Could not load chat.' },
  'No se pudo cargar la conversación.': { ca: "No s'ha pogut carregar la conversa.", en: 'Could not load conversation.' },
  'No se pudo eliminar la conversación.': { ca: "No s'ha pogut eliminar la conversa.", en: 'Could not delete conversation.' },
  'No se pudo renombrar la conversación.': { ca: "No s'ha pogut canviar el nom de la conversa.", en: 'Could not rename conversation.' },
  'No se pudo eliminar el documento.': { ca: "No s'ha pogut eliminar el document.", en: 'Could not delete document.' },
  'No se pudo eliminar la lista.': { ca: "No s'ha pogut eliminar la llista.", en: 'Could not delete playlist.' },
  'No se pudo actualizar la categoría.': { ca: "No s'ha pogut actualitzar la categoria.", en: 'Could not update category.' },
  'No se pudo guardar el cambio.': { ca: "No s'ha pogut desar el canvi.", en: 'Could not save change.' },
  'No se pudo completar la consulta.': { ca: "No s'ha pogut completar la consulta.", en: 'Could not complete query.' },
  'No se pudo completar la respuesta.': { ca: "No s'ha pogut completar la resposta.", en: 'Could not complete response.' },
  'No se pudo generar esta respuesta.': { ca: "No s'ha pogut generar aquesta resposta.", en: 'Could not generate this response.' },
  'Error al iniciar autorización.': { ca: "Error en iniciar l'autorització.", en: 'Error starting authorization.' },
  'Error cargando estado de integraciones.': { ca: "Error en carregar l'estat d'integracions.", en: 'Error loading integration status.' },
  'Error cargando Classroom.': { ca: 'Error en carregar Classroom.', en: 'Error loading Classroom.' },
  'Error cargando listas de Spotify.': { ca: 'Error en carregar llistes de Spotify.', en: 'Error loading Spotify playlists.' },
  'Error importando archivo.': { ca: 'Error en importar el fitxer.', en: 'Error importing file.' },
  'Error importando archivo de Canva.': { ca: 'Error en importar el fitxer de Canva.', en: 'Error importing Canva file.' },
  'Error generando recurso.': { ca: 'Error en generar el recurs.', en: 'Error generating resource.' },
  'Error guardando resultado.': { ca: 'Error en desar el resultat.', en: 'Error saving result.' },
  'Error sincronizando curso.': { ca: 'Error en sincronitzar el curs.', en: 'Error syncing course.' },
  'Error vinculando curso.': { ca: 'Error en vincular el curs.', en: 'Error linking course.' },
  'Error al eliminar.': { ca: 'Error en eliminar.', en: 'Error deleting.' },
  'Error al conectar con MyStudent AI.': { ca: 'Error en connectar amb MyStudent AI.', en: 'Error connecting to MyStudent AI.' },
  'Error al comunicarse con MyStudent AI.': { ca: 'Error en comunicar-se amb MyStudent AI.', en: 'Error communicating with MyStudent AI.' },
  'Error en la generación.': { ca: 'Error en la generació.', en: 'Generation error.' },
  'Error durante la generación.': { ca: 'Error durant la generació.', en: 'Error during generation.' },
  'Conecta Spotify primero.': { ca: 'Connecta Spotify primer.', en: 'Connect Spotify first.' },
  '+ Apunte': { ca: '+ Apunt', en: '+ Note' },
  '+ Archivo': { ca: '+ Fitxer', en: '+ File' },
  'Actualizar estado': { ca: "Actualitza l'estat", en: 'Refresh status' },
  'Resolver en Pizarra con gráfica': { ca: 'Resol a la Pissarra amb gràfica', en: 'Solve on Whiteboard with chart' },
  'Selecciona una pista': { ca: 'Selecciona una pista', en: 'Select a track' },
  'MyStudent AI': { ca: 'MyStudent AI', en: 'MyStudent AI' },
  'Google Drive': { ca: 'Google Drive', en: 'Google Drive' },
  'Google Picker': { ca: 'Google Picker', en: 'Google Picker' },

  // Complete remaining UI & Admin/Academic/Social/Moderation phrases
  'Auditando políticas RLS y registros administrativos': {
    ca: 'Auditant polítiques RLS i registres administratius',
    en: 'Auditing RLS policies and admin logs',
  },
  'Autor / Colección': { ca: 'Autor / Col·lecció', en: 'Author / Collection' },
  'Aviso (Ámbar)': { ca: 'Avís (Ambre)', en: 'Warning (Amber)' },
  'Añade tus clases individuales o utiliza la creación en varios días para armar tu semana completa en segundos.': {
    ca: 'Afegeix les teves classes individuals o utilitza la creació en diversos dies per muntar la teva setmana completa en segons.',
    en: 'Add individual classes or use multi-day creation to build your entire week in seconds.',
  },
  'Añadir tema o unidad didáctica...': {
    ca: 'Afegeix un tema o unitat didàctica...',
    en: 'Add topic or unit...',
  },
  'Aún no has enviado ninguna candidatura': {
    ca: 'Encara no has enviat cap candidatura',
    en: "You haven't submitted any applications yet",
  },
  'Aún no has sumado XP': { ca: 'Encara no has sumat XP', en: "You haven't earned XP yet" },
  'Calculando analíticas de plataforma': {
    ca: 'Calculant analítiques de la plataforma',
    en: 'Calculating platform analytics',
  },
  'Calidad gráfica': { ca: 'Qualitat gràfica', en: 'Graphics quality' },
  'Cambiar de asignatura': { ca: "Canvia d'assignatura", en: 'Switch subject' },
  'Cambiar de pizarra guardada': { ca: 'Canvia de pissarra desada', en: 'Switch saved whiteboard' },
  'Cambiar entre Enfoque y Descanso': { ca: 'Alterna entre Enfocament i Descans', en: 'Switch between Focus & Break' },
  'Cambiar estado de tarea': { ca: 'Canvia estat de la tasca', en: 'Change task status' },
  'Cambiar estado de usuario': { ca: "Canvia estat de l'usuari", en: 'Change user status' },
  'Cerrar diálogo': { ca: 'Tanca el diàleg', en: 'Close dialog' },
  'Competición mensual de XP y estudio': {
    ca: "Competició mensual d'XP i estudi",
    en: 'Monthly XP & study leaderboard',
  },
  'Comportamiento inapropiado, spam, etc.': {
    ca: 'Comportament inadequat, spam, etc.',
    en: 'Inappropriate behavior, spam, etc.',
  },
  'Comprobando estado de servicios e infraestructura': {
    ca: "Comprovant l'estat dels serveis i infraestructura",
    en: 'Checking service & infrastructure status',
  },
  'Conectando a la sala de estudio...': {
    ca: "Connectant a la sala d'estudi...",
    en: 'Connecting to study room...',
  },
  'Confirmar difusión global': { ca: 'Confirma difusió global', en: 'Confirm global broadcast' },
  'Consultando estado de copias y recuperación': {
    ca: "Consultant l'estat de còpies i recuperació",
    en: 'Checking backup & recovery status',
  },
  'Contenido claro del comunicado...': {
    ca: 'Contingut clar del comunicat...',
    en: 'Clear announcement content...',
  },
  'Crea apuntes de esta asignatura o guárdalos desde el Diario de clase para usarlos con MyStudent AI.': {
    ca: "Crea apunts d'aquesta assignatura o desa'ls des del Diari de classe per utilitzar-los amb MyStudent AI.",
    en: 'Create subject notes or save them from Class Journal to use with MyStudent AI.',
  },
  'Crea directamente una cuenta activa sin esperar registro.': {
    ca: 'Crea directament un compte actiu sense esperar registre.',
    en: 'Directly create an active account without signup.',
  },
  'Crea un grupo independiente de tus clases para chatear y preparar proyectos o exámenes en equipo.': {
    ca: 'Crea un grup independent de les teves classes per xatejar i preparar projectes o exàmens en equip.',
    en: 'Create a group outside your classes to chat and prepare projects or exams together.',
  },
  'Crear un nuevo borrador restaurando esta versión': {
    ca: 'Crea un nou esborrany restaurant aquesta versió',
    en: 'Create a new draft restoring this version',
  },
  'Cuando finalices tu primera sesión verás el reparto real de horas por materia.': {
    ca: "Quan finalitzis la primera sessió veuràs el repartiment real d'hores per matèria.",
    en: 'Once you finish your first session you will see the real breakdown by subject.',
  },
  'Cuando haya estudiantes activos registrados aparecerán aquí ordenados.': {
    ca: 'Quan hi hagi estudiants actius registrats apareixeran aquí ordenats.',
    en: 'Active registered students will appear ranked here.',
  },
  'Cuando los estudiantes envíen postulaciones reales para Moderador o Administrador aparecerán aquí para su evaluación.': {
    ca: 'Quan els estudiants enviïn sol·licituds reals per a Moderador o Administrador apareixeran aquí per avaluar-les.',
    en: 'Real student applications for Moderator or Admin will appear here for review.',
  },
  'Cuando los jugadores creen salas públicas o privadas aparecerán aquí en directo para moderación y cierre administrativo.': {
    ca: 'Quan els jugadors creïn sales públiques o privades apareixeran aquí en directe per a moderació i tancament administratiu.',
    en: 'Public and private rooms created by players will appear live here for moderation.',
  },
  'Cuando más estudiantes se registren en MyStudent aparecerán aquí para conectar.': {
    ca: 'Quan més estudiants es registrin a MyStudent apareixeran aquí per connectar-hi.',
    en: 'More registered students will appear here to connect.',
  },
  'Cuando se envíen notificaciones Push o Email aparecerá su trazabilidad real.': {
    ca: "Quan s'enviïn notificacions Push o Email apareixerà la seva traçabilitat real.",
    en: 'Push and Email delivery traces will appear here.',
  },
  'Cuando un amigo, grupo de estudio o clase comparta apuntes contigo aparecerán aquí.': {
    ca: "Quan un amic, grup d'estudi o classe comparteixi apunts amb tu apareixeran aquí.",
    en: 'Notes shared by friends, groups, or classes will appear here.',
  },
  'Cuando un estudiante reporte un comportamiento o contenido público aparecerá aquí.': {
    ca: 'Quan un estudiant denunciï un comportament o contingut públic apareixerà aquí.',
    en: 'Reports submitted by students will appear here.',
  },
  "Cuéntale a otros estudiantes qué estás preparando...": {
    ca: 'Explica a altres estudiants què estàs preparant...',
    en: "Tell other students what you're studying...",
  },
  'Cuéntanos brevemente el motivo...': {
    ca: 'Explica breument el motiu...',
    en: 'Briefly tell us the reason...',
  },
  'Cuéntanos con detalle en qué podemos ayudarte...': {
    ca: 'Explica en detall en què et podem ajudar...',
    en: 'Tell us in detail how we can help...',
  },
  'Desafía a tus amigos en minutos de estudio, tareas completadas o días activos.': {
    ca: "Desafia els teus amics en minuts d'estudi, tasques completades o dies actius.",
    en: 'Challenge your friends on study minutes, completed tasks, or active days.',
  },
  'Descripción pedagógica': { ca: 'Descripció pedagògica', en: 'Pedagogical description' },
  'Desvincular dispositivo': { ca: 'Desvincula el dispositiu', en: 'Unlink device' },
  'Detalle publicado de tu evaluación (sin exponer claves del banco privado).': {
    ca: 'Detall publicat de la teva avaluació (sense exposar claus del banc privat).',
    en: 'Published evaluation details (without exposing private answer keys).',
  },
  'Dictaminar Apelación de Sanción': {
    ca: "Dictamina Apel·lació de Sanció",
    en: 'Rule on Sanction Appeal',
  },
  'Duplicar clase en otros días': { ca: 'Duplica la classe en altres dies', en: 'Duplicate class to other days' },
  'Duplicar en otros días': { ca: 'Duplica en altres dies', en: 'Duplicate to other days' },
  'Ej. 4º ESO, 2º Bachillerato Ciencias, 1º Ingeniería...': {
    ca: 'P. ex. 4t ESO, 2n Batxillerat Ciències, 1r Enginyeria...',
    en: 'e.g. 10th Grade, 12th Grade Science, Year 1 Engineering...',
  },
  'Ej. Dominar regla de la cadena': { ca: 'P. ex. Dominar la regla de la cadena', en: 'e.g. Master the chain rule' },
  'Ej. Prof. García': { ca: 'P. ex. Prof. García', en: 'e.g. Prof. García' },
  'Ej. Tema 1: Límites y continuidad': { ca: 'P. ex. Tema 1: Límits i continuïtat', en: 'e.g. Unit 1: Limits and continuity' },
  'Ej. Traer material o prácticas de laboratorio': {
    ca: 'P. ex. Portar material o pràctiques de laboratori',
    en: 'e.g. Bring lab materials or safety goggles',
  },
  'Ej.: Nunca he viajado en tren de alta velocidad / En clase siempre llevo dos bolígrafos...': {
    ca: "P. ex.: Mai he viatjat en tren d'alta velocitat / A classe sempre porto dos bolígrafs...",
    en: 'e.g. I have never ridden a high-speed train / I always bring two pens to class...',
  },
  'Ej: Adaptación a nueva circular de la AEPD sobre tratamiento de datos de menores...': {
    ca: 'P. ex.: Adaptació a nova circular sobre tractament de dades de menors...',
    en: 'e.g. Adaptation to updated minor data processing regulations...',
  },
  'Ej: Compensación por incidencia técnica en torneo': {
    ca: 'P. ex.: Compensació per incidència tècnica al torneig',
    en: 'e.g. Compensation for tournament technical issue',
  },
  'Ej: Resuelve paso a paso x^2 - 5x + 6 = 0 con su parábola, explica la ley de Ohm o sintetiza la Revolución Francesa en esquema...': {
    ca: "P. ex.: Resol pas a pas x^2 - 5x + 6 = 0 amb la seva paràbola, explica la llei d'Ohm o sintetitza la Revolució Francesa en esquema...",
    en: "e.g. Solve x^2 - 5x + 6 = 0 step by step with its parabola, explain Ohm's law, or outline the French Revolution...",
  },
  'Ej: Spam reiterado o lenguaje inapropiado en sala': {
    ca: 'P. ex.: Spam reiterat o llenguatge inadequat a la sala',
    en: 'e.g. Repeated spam or inappropriate language in room',
  },
  'Elige cualquier tema del panel izquierdo para comenzar tu preparación.': {
    ca: 'Tria qualsevol tema del panell esquerre per començar la preparació.',
    en: 'Pick any topic on the left panel to begin studying.',
  },
  'Eliminar elemento seleccionado': { ca: 'Elimina element seleccionat', en: 'Delete selected item' },
  'Envía un problema o fotografía tu ejercicio para recibir una resolución didáctica paso a paso.': {
    ca: 'Envia un problema o fotografia el teu exercici per rebre una resolució didàctica pas a pas.',
    en: 'Send a problem or photograph your exercise for a step-by-step guided solution.',
  },
  'Escribe una pista sutil (sin decir la palabra)...': {
    ca: 'Escriu una pista subtil (sense dir la paraula)...',
    en: 'Write a subtle clue (without saying the word)...',
  },
  'Espacio de estudio MyStudent con portátil y materiales organizados': {
    ca: "Espai d'estudi MyStudent amb portàtil i materials organitzats",
    en: 'MyStudent study workspace with laptop and organized notes',
  },
  'Estudia volteando tarjetas y marca cuáles dominas para programar el repaso.': {
    ca: 'Estudia girant targetes i marca quines domines per programar el repàs.',
    en: 'Flip cards to study and mark mastered ones to schedule reviews.',
  },
  'Eventos recientes del router multi-proveedor': {
    ca: 'Esdeveniments recents del router multiproveïdor',
    en: 'Recent multi-provider router events',
  },
  'Experiencia moderando comunidades, coordinando grupos de estudio o gestionando incidencias.': {
    ca: "Experiència moderant comunitats, coordinant grups d'estudi o gestionant incidències.",
    en: 'Experience moderating communities, leading study groups, or handling support.',
  },
  'Explica con claridad qué herramientas de MyStudent utilizarías, qué límites éticos o de privacidad aplicarías y cómo justificarías la resolución...': {
    ca: 'Explica amb claredat quines eines de MyStudent faries servir, quins límits ètics o de privadesa aplicaries i com justificaries la resolució...',
    en: 'Clearly explain which MyStudent tools you would use, what privacy or ethical limits apply, and how you would justify the decision...',
  },
  'Explica detalladamente por qué consideras que la medida debe revisarse...': {
    ca: 'Explica detalladament per què consideres que cal revisar la mesura...',
    en: 'Explain in detail why you believe this sanction should be reviewed...',
  },
  'Franjas y días habituales en los que podrías atender reportes, soporte o revisiones.': {
    ca: 'Franges i dies habituals en què podries atendre informes, suport o revisions.',
    en: 'Typical days and time slots when you could handle reports or reviews.',
  },
  'Fundamenta la decisión conforme a las Normas de Convivencia y el Principio de Graduación...': {
    ca: 'Fonamenta la decisió d’acord amb les Normes de Convivència i el Principi de Graduació...',
    en: 'State your reasoning based on Community Guidelines and Proportionality...',
  },
  'Gana Study Coins completando tareas, sesiones de estudio, logros y misiones.': {
    ca: "Guanya Study Coins completant tasques, sessions d'estudi, assoliments i missions.",
    en: 'Earn Study Coins by completing tasks, study sessions, achievements, and quests.',
  },
  'Genera un nuevo resumen o selecciona uno guardado para leerlo y guardarlo en Mis apuntes.': {
    ca: 'Genera un resum nou o selecciona un de desat per llegir-lo i desar-lo als teus Apunts.',
    en: 'Generate a new summary or pick a saved one to read and save to Notes.',
  },
  'Genera un plan basado en tus exámenes, deberes y disponibilidad real.': {
    ca: 'Genera un pla basat en els teus exàmens, deures i disponibilitat real.',
    en: 'Generate a study plan based on your exams, homework, and real schedule.',
  },
  'Gestionar reporte de MyStudent Party': {
    ca: 'Gestiona informe de MyStudent Party',
    en: 'Handle MyStudent Party report',
  },
  'Gráfico de evolución de calificaciones': {
    ca: "Gràfic d'evolució de qualificacions",
    en: 'Grade progress chart',
  },
  'Guía animada para ordenador (PC/Mac), Android e iPhone / iPad': {
    ca: 'Guia animada per a ordinador (PC/Mac), Android i iPhone / iPad',
    en: 'Animated guide for Desktop (PC/Mac), Android & iPhone / iPad',
  },
  'Ilimitado': { ca: 'Il·limitat', en: 'Unlimited' },
  'Indica con claridad qué datos o tratamiento deseas modificar, limitar o suprimir...': {
    ca: 'Indica amb claredat quines dades o tractament vols modificar, limitar o suprimir...',
    en: 'Clearly state which data or processing you wish to modify, restrict, or erase...',
  },
  'Indica el fundamento de la decisión, requerimiento de documentación adicional o motivo de denegación...': {
    ca: 'Indica el fonament de la decisió, requeriment de documentació addicional o motiu de denegació...',
    en: 'Provide the basis for the decision, requested docs, or reason for refusal...',
  },
  'Inicia el cronómetro arriba y guarda tu primera sesión de estudio.': {
    ca: "Inicia el cronòmetre a dalt i desa la teva primera sessió d'estudi.",
    en: 'Start the timer above and log your first study session.',
  },
  'Iniciando MyStudent': { ca: 'Iniciant MyStudent', en: 'Starting MyStudent' },
  'Insertar gráfico': { ca: 'Insereix gràfic', en: 'Insert chart' },
  'Insertar gráfico SVG': { ca: 'Insereix gràfic SVG', en: 'Insert SVG chart' },
  'Las alertas globales, para admins o para usuarios específicos aparecerán aquí con su tasa de lectura.': {
    ca: 'Les alertes globals, per a admins o per a usuaris concrets apareixeran aquí amb la seva taxa de lectura.',
    en: 'Global, admin, and user-targeted alerts with read rates will appear here.',
  },
  'Las respuestas correctas permanecen ocultas hasta que envíes tu intento.': {
    ca: 'Les respostes correctes resten ocultes fins que enviïs el teu intent.',
    en: 'Correct answers stay hidden until you submit your attempt.',
  },
  'Las salas creadas por estudiantes aparecerán aquí para supervisión y moderación.': {
    ca: 'Les sales creades per estudiants apareixeran aquí per a supervisió i moderació.',
    en: 'Student-created rooms will appear here for supervision and moderation.',
  },
  'Ledger auditable de créditos IA': { ca: 'Registre auditable de crèdits IA', en: 'Auditable AI credit ledger' },
  'Los correos de soporte, alertas de seguridad o comunicados aparecerán aquí.': {
    ca: 'Els correus de suport, alertes de seguretat o comunicats apareixeran aquí.',
    en: 'Support emails, security alerts, and announcements will appear here.',
  },
  'Los errores internos de servidor o fallos de envío se registrarán aquí automáticamente.': {
    ca: "Els errors interns del servidor o fallades d'enviament es registraran aquí automàticament.",
    en: 'Server errors or delivery failures are logged here automatically.',
  },
  'Los exámenes completados o en curso de los candidatos aparecerán aquí con su nota automática y correcciones pendientes.': {
    ca: 'Els exàmens completats o en curs dels candidats apareixeran aquí amb la seva nota automàtica i correccions pendents.',
    en: 'Completed and in-progress candidate exams appear here with auto-grades and pending reviews.',
  },
  'MEMBER': { ca: 'MEMBRE', en: 'MEMBER' },
  'OWNER': { ca: 'PROPIETARI', en: 'OWNER' },
  'Maratón de repaso de Matemáticas': {
    ca: 'Marató de repàs de Matemàtiques',
    en: 'Math Review Marathon',
  },
  'Maratón de repaso semanal': { ca: 'Marató de repàs setmanal', en: 'Weekly review marathon' },
  'Mensaje del banner': { ca: 'Missatge del bàner', en: 'Banner message' },
  'Motivo breve (ej. spam, lenguaje inapropiado...)': {
    ca: 'Motiu breu (p. ex. spam, llenguatge inadequat...)',
    en: 'Brief reason (e.g. spam, inappropriate language...)',
  },
  'Navegación del aula': { ca: "Navegació de l'aula", en: 'Classroom navigation' },
  'Navegación principal': { ca: 'Navegació principal', en: 'Main navigation' },
  'Navegación principal móvil': { ca: 'Navegació principal mòbil', en: 'Mobile main navigation' },
  'Nombre del artículo': { ca: "Nom de l'element", en: 'Item name' },
  'Nota de licencia': { ca: 'Nota de llicència', en: 'License note' },
  'Nuevo objetivo o tarea compartida...': {
    ca: 'Nou objectiu o tasca compartida...',
    en: 'New shared goal or task...',
  },
  'Observación de corrección visible al candidato al completar': {
    ca: 'Observació de correcció visible per al candidat en completar',
    en: 'Grading feedback visible to candidate upon completion',
  },
  'Observación interna (NUNCA visible para el candidato)...': {
    ca: 'Observació interna (MAI visible per al candidat)...',
    en: 'Internal note (NEVER visible to candidate)...',
  },
  'Partes poco legibles o dudosas detectadas (revísalas antes de guardar):': {
    ca: 'Parts poc llegibles o dubtoses detectades (revisa-les abans de desar):',
    en: 'Hard-to-read or unclear parts detected (review before saving):',
  },
  'Privado: nunca visible públicamente': { ca: 'Privat: mai visible públicament', en: 'Private: never publicly visible' },
  'Prueba a limpiar la búsqueda o seleccionar otra asignatura o nivel.': {
    ca: 'Prova a netejar la cerca o seleccionar una altra assignatura o nivell.',
    en: 'Try clearing search or picking another subject or level.',
  },
  'Prueba ajustando el filtro de estado o búsqueda.': {
    ca: "Prova ajustant el filtre d'estat o cerca.",
    en: 'Try adjusting your status filter or search.',
  },
  'Puntos x,y uno por línea': { ca: 'Punts x,y un per línia', en: 'x,y points one per line' },
  'Radar de Presencia y Vídeo en Vivo': {
    ca: 'Radar de Presència i Vídeo en Viu',
    en: 'Live Presence & Video Radar',
  },
  'Reaccionar': { ca: 'Reacciona', en: 'React' },
  'Redacta el aviso que aparecerá en el modal emergente...': {
    ca: "Redacta l'avís que apareixerà al diàleg emergent...",
    en: 'Write the notice that will appear in the pop-up modal...',
  },
  'Registra lo que has trabajado hoy en clase o ajusta los filtros de búsqueda.': {
    ca: 'Registra el que has treballat avui a classe o ajusta els filtres de cerca.',
    en: 'Log what you studied in class today or adjust search filters.',
  },
  'Registra tus notas reales para visualizar la evolución de tu rendimiento.': {
    ca: "Registra les teves notes reals per visualitzar l'evolució del teu rendiment.",
    en: 'Record your actual grades to visualize your progress.',
  },
  'Registrar este modelo en el catálogo de MyStudent': {
    ca: 'Registra aquest model al catàleg de MyStudent',
    en: 'Register this model in the MyStudent catalog',
  },
  'Reiniciar circuit breaker': { ca: 'Reinicia circuit breaker', en: 'Reset circuit breaker' },
  'Repaso Selectividad Física': { ca: 'Repàs Selectivitat Física', en: 'Finals Physics Review' },
  'Reportar comportamiento o contenido': {
    ca: 'Denuncia comportament o contingut',
    en: 'Report behavior or content',
  },
  'Restablecer a Alt+Q': { ca: 'Restableix a Alt+Q', en: 'Reset to Alt+Q' },
  'Revisa el estado de todas tus preguntas antes de enviar definitivamente el intento.': {
    ca: "Revisa l'estat de totes les preguntes abans d'enviar definitivament l'intent.",
    en: 'Review the status of all questions before final submission.',
  },
  'Salas de estudio colaborativas con pizarra compartida y portátiles': {
    ca: "Sales d'estudi col·laboratives amb pissarra compartida i portàtils",
    en: 'Collaborative study rooms with shared whiteboard and laptops',
  },
  'Si conoces a fondo MyStudent y quieres ayudar a mantener una comunidad sana y segura, puedes presentar una solicitud para Moderador o Administrador.': {
    ca: 'Si coneixes a fons MyStudent i vols ajudar a mantenir una comunitat sana i segura, pots presentar una sol·licitud per a Moderador o Administrador.',
    en: 'If you know MyStudent well and want to keep the community safe and healthy, you can apply to become a Moderator or Admin.',
  },
  'Si encuentras un problema o necesitas asistencia con tu cuenta, abre una consulta con el equipo de MyStudent.': {
    ca: "Si trobes un problema o necessites assistència amb el teu compte, obre una consulta amb l'equip de MyStudent.",
    en: 'If you run into an issue or need account support, open a ticket with the MyStudent team.',
  },
  'Sin caducidad': { ca: 'Sense caducitat', en: 'No expiration' },
  'Sin ejercicio seleccionado': { ca: 'Sense exercici seleccionat', en: 'No exercise selected' },
  'Sin envíos registrados': { ca: 'Sense enviaments registrats', en: 'No deliveries recorded' },
  'Sin preguntas pendientes en esta modalidad': {
    ca: 'Sense preguntes pendents en aquesta modalitat',
    en: 'No pending questions in this mode',
  },
  'Sin tarjetas de memorización aún': {
    ca: 'Sense targetes de memorització encara',
    en: 'No memory flashcards yet',
  },
  'Tema a evaluar (ej. Derivadas, Revolución Industrial...)': {
    ca: 'Tema a avaluar (p. ex. Derivades, Revolució Industrial...)',
    en: 'Topic to test (e.g. Derivatives, Industrial Revolution...)',
  },
  'Tema concreto o contenido para convertir en tarjetas...': {
    ca: 'Tema concret o contingut per convertir en targetes...',
    en: 'Specific topic or content to turn into flashcards...',
  },
  'Todavía no has añadido deberes o no coinciden con los filtros seleccionados.': {
    ca: 'Encara no has afegit deures o no coincideixen amb els filtres seleccionats.',
    en: "You haven't added any homework yet or none match the selected filters.",
  },
  'Título del gráfico': { ca: 'Títol del gràfic', en: 'Chart title' },
  'Una vez entregado, no podrás modificar tus respuestas ni volver a enviar este intento.': {
    ca: "Un cop lliurat, no podràs modificar les respostes ni tornar a enviar aquest intent.",
    en: 'Once submitted, you cannot change answers or resubmit this attempt.',
  },
  'Volver al listado de salas': { ca: 'Torna al llistat de sales', en: 'Back to rooms list' },
  'XP acumulado total': { ca: 'XP acumulat total', en: 'Total earned XP' },
  'border (borde)': { ca: 'vora (border)', en: 'border' },
  'dpo@mystudent.es / Pendiente de designación formal': {
    ca: 'dpo@mystudent.es / Pendent de designació formal',
    en: 'dpo@mystudent.es / Pending formal appointment',
  },
  '¿Cuál era la palabra secreta?': { ca: 'Quina era la paraula secreta?', en: 'What was the secret word?' },
  '¿Por qué deseas formar parte del equipo interno de MyStudent?': {
    ca: "Per què vols formar part de l'equip intern de MyStudent?",
    en: 'Why do you want to join the internal MyStudent team?',
  },
  '¿Qué día preferís hacer la sesión de repaso?': {
    ca: 'Quin dia preferiu fer la sessió de repàs?',
    en: 'Which day do you prefer for the review session?',
  },
  '¿Qué está dibujando? Escribe tu respuesta aquí...': {
    ca: 'Què està dibuixant? Escriu la resposta aquí...',
    en: 'What are they drawing? Type your answer here...',
  },
  '↑↓ navegar · Enter abrir · Esc cerrar': {
    ca: '↑↓ navega · Enter obre · Esc tanca',
    en: '↑↓ navigate · Enter open · Esc close',
  },

  // Intelligent Academic Grading, Post-Exam Follow-Up & Evaluations
  'Sistema de evaluaciones y notas oficiales': {
    ca: "Sistema d'avaluacions i notes oficials",
    en: 'Evaluations & Official Grades System',
  },
  '1.ª Evaluación': { ca: '1a Avaluació', en: 'Term 1' },
  '2.ª Evaluación': { ca: '2a Avaluació', en: 'Term 2' },
  '3.ª Evaluación': { ca: '3a Avaluació', en: 'Term 3' },
  'Evaluación Final / Anual': { ca: 'Avaluació Final / Anual', en: 'Annual / Final Evaluation' },
  'Media calculada': { ca: 'Mitjana calculada', en: 'Calculated Average' },
  'Nota oficial del boletín': { ca: 'Nota oficial del butlletí', en: 'Official Report Card Grade' },
  'Guardar nota oficial': { ca: 'Desa nota oficial', en: 'Save official grade' },
  'Configuración de ponderaciones': { ca: 'Configuració de ponderacions', en: 'Weighting Configuration' },
  'Categorías de evaluación': { ca: "Categories d'avaluació", en: 'Grading Categories' },
  'Nueva categoría': { ca: 'Nova categoria', en: 'New category' },
  'Redondeo de notas': { ca: 'Arrodoniment de notes', en: 'Grade rounding' },
  '2 decimales': { ca: '2 decimals', en: '2 decimals' },
  '1 decimal': { ca: '1 decimal', en: '1 decimal' },
  'Entero': { ca: 'Enter', en: 'Integer' },
  'Sin redondeo': { ca: 'Sense arrodoniment', en: 'No rounding' },
  'Pendiente de nota': { ca: 'Pendent de nota', en: 'Pending grade' },
  'Evaluado': { ca: 'Avaluat', en: 'Graded' },
  'No realizado / Anulado': { ca: 'No realitzat / Anul·lat', en: 'Not held / Cancelled' },
  'Próximo': { ca: 'Proper', en: 'Upcoming' },
  '¿Qué tal ha ido tu examen?': { ca: 'Com t’ha anat l’examen?', en: 'How did your exam go?' },
  '¿Ya sabes qué nota has sacado?': { ca: 'Ja saps quina nota has tret?', en: 'Do you already know your grade?' },
  'Sí, ya tengo la nota': { ca: 'Sí, ja tinc la nota', en: 'Yes, I have the grade' },
  'Aún no me han dado la nota': { ca: 'Encara no m’han donat la nota', en: 'Not graded yet' },
  'Recordarme más tarde': { ca: "Recorda-m'ho més tard", en: 'Remind me later' },
  'El examen no se realizó': { ca: "L'examen no es va fer", en: 'The exam did not take place' },

  // Visual Calendar Picker & Weekly Timetable Editor
  'Clases de este día en tu horario': {
    ca: 'Classes d’aquest dia al teu horari',
    en: 'Classes from your timetable for this day',
  },
  'Descanso / Recreo': { ca: 'Descans / Pati', en: 'Break / Recess' },
  'Clase': { ca: 'Classe', en: 'Class' },
  'Todas las semanas': { ca: 'Totes les setmanes', en: 'Every week' },
  'Semana A': { ca: 'Setmana A', en: 'Week A' },
  'Semana B': { ca: 'Setmana B', en: 'Week B' },
  'Semanas alternas A / B': { ca: 'Setmanes alternes A / B', en: 'Alternating Weeks A / B' },
  'Copiar día': { ca: 'Copia dia', en: 'Copy day' },

  // MyStudent Dictionary & Personal Vocabulary
  'Diccionario': { ca: 'Diccionari', en: 'Dictionary' },
  'Diccionario multilingüe y Mi vocabulario': {
    ca: 'Diccionari multilingüe i El meu vocabulari',
    en: 'Multilingual Dictionary & My Vocabulary',
  },
  'Mi vocabulario': { ca: 'El meu vocabulari', en: 'My Vocabulary' },
  'Guardar en Mi vocabulario': {
    ca: 'Desa a El meu vocabulari',
    en: 'Save to My Vocabulary',
  },
  'Pronunciar': { ca: 'Pronuncia', en: 'Pronounce' },
  'Definiciones y ejemplos': { ca: 'Definicions i exemples', en: 'Definitions & examples' },
  'Sinónimos (pulsa para consultar)': {
    ca: 'Sinònims (prem per consultar)',
    en: 'Synonyms (click to look up)',
  },
  'Nueva colección': { ca: 'Nova col·lecció', en: 'New collection' },
  'Sin colección': { ca: 'Sense col·lecció', en: 'No collection' },
  'Solo favoritas': { ca: 'Només favorites', en: 'Favorites only' },
  'Modo Repaso (Flashcards)': { ca: 'Mode Repàs (Targetes)', en: 'Review Mode (Flashcards)' },
  'Repasar otra vez': { ca: 'Repassa una altra vegada', en: 'Review again' },
  '¡Lo sé! (+dominio)': { ca: 'Ho sé! (+domini)', en: 'Got it! (+mastery)' },
  'Diccionario rápido': { ca: 'Diccionari ràpid', en: 'Quick Dictionary' },

  // OAuth Connect Diagnostics
  'Verificar conexión': { ca: 'Verifica connexió', en: 'Verify connection' },
  'Reconectar': { ca: 'Torna a connectar', en: 'Reconnect' },
  'Falta configuración de integración': {
    ca: 'Falta configuració d’integració',
    en: 'Integration setup required',
  },

  // MyStudent 3.0 Dashboard Customization & Games 2.0
  'Personalizar panel': { ca: 'Personalitza el tauler', en: 'Customize dashboard' },
  'Añadir widget': { ca: 'Afegeix giny', en: 'Add widget' },
  'Plantilla': { ca: 'Plantilla', en: 'Template' },
  'Columnas': { ca: 'Columnes', en: 'Columns' },
  'Restablecer predeterminado': { ca: 'Restableix valors per defecte', en: 'Reset to default' },
  'Biblioteca de widgets': { ca: 'Biblioteca de ginys', en: 'Widget library' },
  'Personalizar': { ca: 'Personalitza', en: 'Customize' },
  'Abrir vestuario': { ca: 'Obre el vestidor', en: 'Open wardrobe' },
  'Ocultar vestuario': { ca: 'Amaga el vestidor', en: 'Hide wardrobe' },
  'Vestuario 3D y Cosméticos': { ca: 'Vestidor 3D i Cosmètics', en: '3D Wardrobe & Cosmetics' },
  'Guardar estilo': { ca: 'Desa estil', en: 'Save style' },
  'Colores base (gratis)': { ca: 'Colors base (gratuïts)', en: 'Base colors (free)' },
  'Cosméticos desbloqueables': { ca: 'Cosmètics desbloquejables', en: 'Unlockable cosmetics' },
  'Equipado': { ca: 'Equipat', en: 'Equipped' },
  'Equipar': { ca: 'Equipa', en: 'Equip' },
  'Selector de mapa (7 escenarios)': { ca: 'Selector de mapa (7 escenaris)', en: 'Map selector (7 arenas)' },
  'Mapa del escenario': { ca: "Mapa de l'escenari", en: 'Arena map' },
  'Tu perfil en Games': { ca: 'El teu perfil a Games', en: 'Your Games profile' },
  'Partidas': { ca: 'Partides', en: 'Matches' },
  'Victorias': { ca: 'Victòries', en: 'Wins' },
  'Capturas': { ca: 'Captures', en: 'Captures' },
  'Escenario de sala (modo ligero 2D)': { ca: 'Escenari de sala (mode lleuger 2D)', en: 'Room stage (lightweight 2D)' },
  'Activar 3D': { ca: 'Activa 3D', en: 'Enable 3D' },
  'Modo 2D': { ca: 'Mode 2D', en: '2D Mode' },

  // Voice Mode
  'MyStudent Voice': { ca: 'MyStudent Voice', en: 'MyStudent Voice' },
  'Voz IA': { ca: 'Veu IA', en: 'Voice AI' },
  'Voz activa': { ca: 'Veu activa', en: 'Voice active' },
  'Voz IA privada': { ca: 'Veu IA privada', en: 'Private Voice AI' },
  'Voz IA sala': { ca: 'Veu IA sala', en: 'Room Voice AI' },
  'Iniciar conversación por voz': { ca: 'Inicia conversa per veu', en: 'Start voice conversation' },
  'Micrófono activo': { ca: 'Micròfon actiu', en: 'Microphone on' },
  'Micrófono silenciado': { ca: 'Micròfon silenciat', en: 'Microphone muted' },
  'Automático (VAD)': { ca: 'Automàtic (VAD)', en: 'Auto (VAD)' },
  'Pulsar para hablar': { ca: 'Prem per parlar', en: 'Push to talk' },
  'Continuo': { ca: 'Continu', en: 'Continuous' },
  'Práctica de idioma': { ca: "Pràctica d'idioma", en: 'Language practice' },
  'Conversación': { ca: 'Conversa', en: 'Conversation' },
  'Minimizar': { ca: 'Minimitza', en: 'Minimize' },
  'Finalizar': { ca: 'Finalitza', en: 'End' },
  'Interrumpir': { ca: 'Interromp', en: 'Interrupt' },
  'Audio activo': { ca: 'Àudio actiu', en: 'Audio on' },
  'Solo texto': { ca: 'Només text', en: 'Text only' },
  'Listo para conversar': { ca: 'Llest per conversar', en: 'Ready to talk' },
  'Conectando canal seguro': { ca: 'Connectant canal segur', en: 'Connecting secure channel' },
  'Escuchando': { ca: 'Escoltant', en: 'Listening' },
  'Pensando respuesta': { ca: 'Pensant resposta', en: 'Thinking' },
  'Hablando': { ca: 'Parlant', en: 'Speaking' },
  'Interrumpido · Escuchando': { ca: 'Interromput · Escoltant', en: 'Interrupted · Listening' },
  'Error de conexión': { ca: 'Error de connexió', en: 'Connection error' },
  'Confirmación requerida antes de guardar': { ca: 'Cal confirmació abans de desar', en: 'Confirmation required before saving' },
  'Voz del tutor': { ca: 'Veu del tutor', en: 'Tutor voice' },
  'Motor de voz en tiempo real': { ca: 'Motor de veu en temps real', en: 'Realtime voice engine' },
  'Velocidad de habla': { ca: 'Velocitat de parla', en: 'Speech rate' },
  'Sensibilidad de voz (VAD)': { ca: 'Sensibilitat de veu (VAD)', en: 'Voice sensitivity (VAD)' },
};

const WORD_REPLACEMENTS: Array<[RegExp, string, string]> = [
  [/^Paso (\d+) de (\d+)$/i, 'Pas $1 de $2', 'Step $1 of $2'],
  [/^Paso (\d+)\.\s*(.+)$/i, 'Pas $1. $2', 'Step $1. $2'],
  [/^(\d+)\s+bloques?$/i, '$1 blocs', '$1 blocks'],
  [/^Pizarra interactiva · (\d+)\s+bloques?$/i, 'Pissarra interactiva · $1 blocs', 'Interactive Whiteboard · $1 blocks'],
  [/^Pizarra \((\d+)\)$/i, 'Pissarra ($1)', 'Whiteboard ($1)'],
  [/^Historial \((\d+)\)$/i, 'Historial ($1)', 'History ($1)'],
  [/^Participantes \((\d+)\/(\d+)\)$/i, 'Participants ($1/$2)', 'Participants ($1/$2)'],
  [/^(\d+)\s+elementos?$/i, '$1 elements', '$1 items'],
  [/^(\d+)\s+sin leer$/i, '$1 sense llegir', '$1 unread'],
  [/^Mezclador Pro \((\d+) activas?\)$/i, 'Mesclador Pro ($1 actives)', 'Pro Mixer ($1 active)'],
  [/^Mezclador Pro \((\d+)\)$/i, 'Mesclador Pro ($1)', 'Pro Mixer ($1)'],
  [/^(\d+)\s+canciones?$/i, '$1 cançons', '$1 tracks'],
  [/^(\d+)\s+de\s+(\d+)\s+listas?$/i, '$1 de $2 fetes', '$1 of $2 done'],
  [/^(\d+)\s+de\s+(\d+)\s+completadas?$/i, '$1 de $2 completades', '$1 of $2 completed'],
  [/^Tarjeta (\d+) de (\d+)$/i, 'Targeta $1 de $2', 'Card $1 of $2'],
  [/^Flashcard interactiva · (.+)$/i, 'Targeta interactiva · $1', 'Interactive Flashcard · $1'],
  [/^Versiones \((\d+)\)$/i, 'Versions ($1)', 'Versions ($1)'],
  [/^Plan de estudio · Progreso (\d+)%$/i, "Pla d'estudi · Progrés $1%", 'Study Plan · Progress $1%'],
  [/^Mazo de Flashcards · Tarjeta (\d+) de (\d+)$/i, 'Joc de Targetes · Targeta $1 de $2', 'Flashcard Deck · Card $1 of $2'],
  [/^Nota:\s*(\d+)%$/i, 'Nota: $1%', 'Score: $1%'],
  [/^Consejo clave:\s*(.+)$/i, 'Consell clau: $1', 'Key tip: $1'],
  [/^Comprobación:\s*(.+)$/i, 'Comprovació: $1', 'Check: $1'],
  [/^Para recordar:\s*(.+)$/i, 'Per recordar: $1', 'Remember: $1'],
  [/^Expulsados y vetados \((\d+)\)$/i, 'Expulsats i vetats ($1)', 'Kicked & Banned ($1)'],
  [/^Salieron anteriormente \((\d+)\)$/i, 'Van sortir anteriorment ($1)', 'Previously left ($1)'],
  [/^Temas:\s*(.+)$/i, 'Temes: $1', 'Topics: $1'],
  [/^Asignatura:\s*(.+)$/i, 'Assignatura: $1', 'Subject: $1'],
  [/^Ubicación:\s*(.+)$/i, 'Ubicació: $1', 'Location: $1'],
  [/^Pantalla compartida · (.+)$/i, 'Pantalla compartida · $1', 'Shared Screen · $1'],
  [/^Historial de actividad · (.+)$/i, "Historial d'activitat · $1", 'Activity History · $1'],
  [/^Ir a (.+)$/i, 'Ves a $1', 'Go to $1'],
  [/^Descargar (.+)$/i, 'Descarrega $1', 'Download $1'],
  [/^Cargando (.+)$/i, 'Carregant $1', 'Loading $1'],
  [/^No se pudo (.+)$/i, "No s'ha pogut $1", 'Could not $1'],
  [/^No se pudieron (.+)$/i, "No s'han pogut $1", 'Could not $1'],
  [/^Error al (.+)$/i, 'Error en $1', 'Error $1'],
  [/^Error cargando (.+)$/i, 'Error en carregar $1', 'Error loading $1'],
  [/^Buscar (.+)$/i, 'Cerca $1', 'Search $1'],
  [/^Nivel (\d+)$/i, 'Nivell $1', 'Level $1'],
  [/^Sala #(\w+)$/i, 'Sala #$1', 'Room #$1'],
  [/^Código:\s*(\w+)$/i, 'Codi: $1', 'Code: $1'],
  [/^hace (\d+)\s+minutos?$/i, 'fa $1 minuts', '$1 minutes ago'],
  [/^hace (\d+)\s+horas?$/i, 'fa $1 hores', '$1 hours ago'],
  [/^hace (\d+)\s+días?$/i, 'fa $1 dies', '$1 days ago'],
  [/^hace unos segundos$/i, 'fa uns segons', 'a few seconds ago'],
  [/^justo ahora$/i, 'just ara', 'just now'],
  [/^(\d+)\s+minutos?$/i, '$1 minuts', '$1 minutes'],
  [/^(\d+)\s+segundos?$/i, '$1 segons', '$1 seconds'],
  [/^(\d+)\s+horas?$/i, '$1 hores', '$1 hours'],
  [/^(\d+)\s+días?$/i, '$1 dies', '$1 days'],
  [/^(\d+)\s+usuarios?$/i, '$1 usuaris', '$1 users'],
  [/^(\d+)\s+miembros?$/i, '$1 membres', '$1 members'],
  [/^(\d+)\s+estudiantes?$/i, '$1 estudiants', '$1 students'],
  [/^(\d+)\s+preguntas?$/i, '$1 preguntes', '$1 questions'],
  [/^(\d+)\s+mensajes?$/i, '$1 missatges', '$1 messages'],
  [/^(\d+)\s+archivos?$/i, '$1 fitxers', '$1 files'],
  [/^(\d+)\s+puntos?$/i, '$1 punts', '$1 points'],
  [/^(\d+)%\s+completado$/i, '$1% completat', '$1% completed'],
  [/^(\d+)%\s+de progreso$/i, '$1% de progrés', '$1% progress'],
];

export function splitAffixes(str: string): { leading: string; core: string; trailing: string } {
  const leadMatch = str.match(/^([¿¡\(\[\{\x22\x27«“·\-*•✓⚠️🔥✨⚡🏆💡📌🚀🎯⭐🛡️📊🎧🎵▶⏸🔊🔇✕×+→←><\s]|\d+[\.\)]\s*)*/u);
  const leading = leadMatch ? leadMatch[0] : '';
  const rest = str.slice(leading.length);
  const trailMatch = rest.match(/([\s\?!,\.;:\)\]\}\x22\x27»”…%]+|\s+(?:XP|min|h|sec|KB|MB|GB|fps|FPS|ms))*$/u);
  const trailing = trailMatch ? trailMatch[0] : '';
  const core = rest.slice(0, rest.length - trailing.length);
  return { leading, core, trailing };
}

export function cleanLeadingAffix(leading: string, locale: Locale): string {
  if (locale === 'ca' || locale === 'en') {
    // Drop inverted Spanish punctuation ¿ and ¡
    return leading.replace(/[¿¡]/g, '');
  }
  return leading;
}

export function matchCase(source: string, target: string): string {
  if (!source || !target) return target;
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return target.toUpperCase();
  }
  const first = source.charAt(0);
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target.toLowerCase();
}

let isDatePatched = false;
let originalToLocaleDateString: typeof Date.prototype.toLocaleDateString | null = null;
let originalToLocaleString: typeof Date.prototype.toLocaleString | null = null;

export function patchNativeDates(locale: Locale) {
  if (typeof window === 'undefined' || typeof Date === 'undefined') return;
  if (!isDatePatched) {
    originalToLocaleDateString = Date.prototype.toLocaleDateString;
    originalToLocaleString = Date.prototype.toLocaleString;
    isDatePatched = true;
  }

  const targetLocale = locale === 'ca' ? 'ca-ES' : locale === 'en' ? 'en-US' : 'es-ES';

  Date.prototype.toLocaleDateString = function (locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
    const effective = (!locales || locales === 'es' || locales === 'es-ES') ? targetLocale : locales;
    return originalToLocaleDateString!.call(this, effective, options);
  };

  Date.prototype.toLocaleString = function (locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
    const effective = (!locales || locales === 'es' || locales === 'es-ES') ? targetLocale : locales;
    return originalToLocaleString!.call(this, effective, options);
  };
}

const originalTextMap = new WeakMap<Text, string>();
const lastTranslatedTextMap = new WeakMap<Text, string>();
const originalAttrMap = new WeakMap<Element, Record<string, string>>();
const lastTranslatedAttrMap = new WeakMap<Element, Record<string, string>>();

let currentActiveLocale: Locale = 'es';
let observerInstance: MutationObserver | null = null;
let pendingSweep = false;
let isApplying = false;

const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'] as const;

function shouldSkipElement(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    const tag = cur.tagName;
    if (
      tag === 'SCRIPT' ||
      tag === 'STYLE' ||
      tag === 'NOSCRIPT' ||
      tag === 'CODE' ||
      tag === 'PRE' ||
      tag === 'SVG' ||
      tag === 'MATH'
    ) {
      return true;
    }
    if (
      cur.classList.contains('notranslate') ||
      cur.classList.contains('katex') ||
      cur.classList.contains('katex-html') ||
      cur.classList.contains('katex-mathml') ||
      cur.getAttribute('translate') === 'no' ||
      cur.getAttribute('contenteditable') === 'true'
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

export function translateString(sourceEs: string, locale: Locale): string {
  if (locale === 'es' || !sourceEs || !sourceEs.trim()) return sourceEs;

  const { leading, core, trailing } = splitAffixes(sourceEs);
  if (!core) return sourceEs;

  const cleanLead = cleanLeadingAffix(leading, locale);

  // 1. Direct exact phrase match
  const exact = PHRASE_DICT[core];
  if (exact) {
    return `${cleanLead}${exact[locale]}${trailing}`;
  }

  // 2. Case-insensitive exact phrase match
  const coreLower = core.toLowerCase();
  for (const [k, v] of Object.entries(PHRASE_DICT)) {
    if (k.toLowerCase() === coreLower) {
      const translated = matchCase(core, v[locale]);
      return `${cleanLead}${translated}${trailing}`;
    }
  }

  // 3. Regex replacements for dynamic counts / templates
  for (const [regex, caT, enT] of WORD_REPLACEMENTS) {
    if (regex.test(core)) {
      const target = core.replace(regex, locale === 'ca' ? caT : enT);
      return `${cleanLead}${target}${trailing}`;
    }
  }

  // 4. Skip technical strings: file paths, URLs, code expressions
  if (
    core.includes('.sql') ||
    core.includes('.tsx') ||
    core.includes('.ts') ||
    core.startsWith('http') ||
    core.startsWith('api/') ||
    core.startsWith('supabase/')
  ) {
    return `${cleanLead}${core}${trailing}`;
  }

  // 5. Fallback multi-stage sentence and compound tokenizer
  let processed = core;

  // Multi-word compound idioms
  for (const [compound, pair] of COMPOUND_TERMS) {
    const escaped = compound.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    if (regex.test(processed)) {
      const targetVal = pair[locale];
      const hasExplicitProperCase = targetVal !== targetVal.toLowerCase();
      processed = processed.replace(regex, (match) =>
        hasExplicitProperCase ? targetVal : matchCase(match, targetVal)
      );
    }
  }

  // Word-by-word with grammatical inflection resolution
  processed = processed.replace(/\b[a-zA-ZáéíóúüñÁÉÍÓÚÜÑàèòïçÀÈÒÏÇ]+\b/g, (token) => {
    const res = lookupWithInflection(token, locale);
    if (res) {
      return matchCase(token, res);
    }
    return token;
  });

  // Post-processing grammar rules
  if (locale === 'ca') {
    processed = contractCatalan(processed);
  } else if (locale === 'en') {
    processed = fixEnglishGrammar(processed);
  }

  return `${cleanLead}${processed}${trailing}`;
}

function processTextNode(node: Text, locale: Locale) {
  if (shouldSkipElement(node.parentElement)) return;
  const currentVal = node.nodeValue ?? '';
  if (!currentVal.trim()) return;

  let orig = originalTextMap.get(node);
  const lastTranslated = lastTranslatedTextMap.get(node);

  // If node was never tracked OR React updated it with a fresh Spanish string/counter
  if (orig === undefined || (lastTranslated !== undefined && currentVal !== lastTranslated && currentVal !== orig)) {
    orig = currentVal;
    originalTextMap.set(node, orig);
  }

  if (locale === 'es') {
    if (node.nodeValue !== orig) {
      node.nodeValue = orig;
    }
    lastTranslatedTextMap.set(node, orig);
    return;
  }

  const next = translateString(orig, locale);
  if (node.nodeValue !== next) {
    node.nodeValue = next;
  }
  lastTranslatedTextMap.set(node, next);
}

function processElementAttrs(el: Element, locale: Locale) {
  if (shouldSkipElement(el)) return;
  let origAttrs = originalAttrMap.get(el);
  let lastAttrs = lastTranslatedAttrMap.get(el);

  const attrsToCheck = [...TRANSLATABLE_ATTRS];
  const tag = el.tagName;
  const type = el.getAttribute('type');
  if (tag === 'INPUT' && (type === 'button' || type === 'submit' || type === 'reset')) {
    attrsToCheck.push('value' as any);
  }

  for (const attr of attrsToCheck) {
    const val = el.getAttribute(attr);
    if (val === null) continue;
    if (!origAttrs) {
      origAttrs = {};
      originalAttrMap.set(el, origAttrs);
    }
    if (!lastAttrs) {
      lastAttrs = {};
      lastTranslatedAttrMap.set(el, lastAttrs);
    }

    const lastVal = lastAttrs[attr];
    let base = origAttrs[attr];
    if (base === undefined || (lastVal !== undefined && val !== lastVal && val !== base)) {
      base = val;
      origAttrs[attr] = base;
    }

    const next = locale === 'es' ? base : translateString(base, locale);
    if (val !== next) {
      el.setAttribute(attr, next);
    }
    lastAttrs[attr] = next;
  }
}

export function applyDomTranslations(locale: Locale, root: Node | null = typeof document !== 'undefined' ? document.body : null) {
  if (!root || typeof document === 'undefined') return;
  currentActiveLocale = locale;
  patchNativeDates(locale);
  isApplying = true;
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let current: Node | null = walker.currentNode;
    while (current) {
      if (current.nodeType === Node.TEXT_NODE) {
        processTextNode(current as Text, locale);
      } else if (current.nodeType === Node.ELEMENT_NODE) {
        processElementAttrs(current as Element, locale);
      }
      current = walker.nextNode();
    }
  } finally {
    isApplying = false;
  }
}

export function startDomTranslationObserver(locale: Locale) {
  currentActiveLocale = locale;
  patchNativeDates(locale);
  if (typeof document === 'undefined' || !document.body) return;

  applyDomTranslations(locale, document.body);

  if (observerInstance) {
    return;
  }

  observerInstance = new MutationObserver((mutations) => {
    if (isApplying || currentActiveLocale === 'es') return;
    let needsSweep = false;
    for (const m of mutations) {
      if (m.type === 'childList' && m.addedNodes.length > 0) {
        needsSweep = true;
        break;
      }
      if (m.type === 'characterData' || m.type === 'attributes') {
        needsSweep = true;
        break;
      }
    }
    if (!needsSweep || pendingSweep) return;
    pendingSweep = true;
    window.requestAnimationFrame(() => {
      pendingSweep = false;
      if (currentActiveLocale !== 'es') {
        applyDomTranslations(currentActiveLocale, document.body);
      }
    });
  });

  observerInstance.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['placeholder', 'title', 'aria-label', 'value'],
  });
}

export function stopDomTranslationObserver() {
  if (observerInstance) {
    observerInstance.disconnect();
    observerInstance = null;
  }
}
