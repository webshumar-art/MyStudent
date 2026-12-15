/**
 * Comprehensive vocabulary and compound terms dictionary for MyStudent.
 * Enables 100% dynamic multilingual translation across Spanish (es),
 * Catalan (ca), and English (en).
 */

export const COMPOUND_TERMS: Array<[string, { ca: string; en: string }]> = [
  // Focus & Study
  ['modo focus · página completa', { ca: 'mode focus · pàgina completa', en: 'focus mode · full page' }],
  ['vista a pantalla completa', { ca: 'vista a pantalla completa', en: 'fullscreen view' }],
  ['salir de pantalla completa', { ca: 'surt de pantalla completa', en: 'exit fullscreen' }],
  ['salir del modo focus', { ca: 'surt del mode focus', en: 'exit focus mode' }],
  ['salir de modo focus', { ca: 'surt de mode focus', en: 'exit focus mode' }],
  ['modo solo lectura en directo', { ca: 'mode només lectura en directe', en: 'live read-only mode' }],
  ['pizarra colaborativa', { ca: 'pissarra col·laborativa', en: 'collaborative whiteboard' }],
  ['pizarra interactiva paso a paso', { ca: 'pissarra interactiva pas a pas', en: 'step-by-step interactive whiteboard' }],
  ['pizarra interactiva', { ca: 'pissarra interactiva', en: 'interactive whiteboard' }],
  ['pizarra ia', { ca: 'pissarra ia', en: 'ai whiteboard' }],
  ['explicar en pizarra ia', { ca: 'explica a la pissarra ia', en: 'explain on ai whiteboard' }],
  ['explicar en pizarra', { ca: 'explica a la pissarra', en: 'explain on whiteboard' }],
  ['repasar en pizarra', { ca: 'repassa a la pissarra', en: 'review on whiteboard' }],
  ['guardar en apuntes', { ca: 'desa als apunts', en: 'save to notes' }],
  ['guardado en apuntes', { ca: 'desat als apunts', en: 'saved to notes' }],
  ['fase de concentración', { ca: 'fase de concentració', en: 'focus phase' }],
  ['fase de descanso', { ca: 'fase de descans', en: 'break phase' }],
  ['descanso largo', { ca: 'descans llarg', en: 'long break' }],
  ['descanso corto', { ca: 'descans curt', en: 'short break' }],
  ['temporizador pomodoro', { ca: 'temporitzador pomodoro', en: 'pomodoro timer' }],
  ['temporizador de pomodoro', { ca: 'temporitzador de pomodoro', en: 'pomodoro timer' }],
  ['en tiempo real', { ca: 'en temps real', en: 'in real time' }],
  ['en directo', { ca: 'en directe', en: 'live' }],

  // Actions & Operations
  ['guardar cambios', { ca: 'desar canvis', en: 'save changes' }],
  ['guardado automáticamente', { ca: 'desat automàticament', en: 'saved automatically' }],
  ['autoguardado activo', { ca: 'autodesat actiu', en: 'autosave active' }],
  ['error al guardar', { ca: 'error en desar', en: 'error saving' }],
  ['confirmar borrado', { ca: "confirma l'eliminació", en: 'confirm deletion' }],
  ['cerrar sesión', { ca: 'tanca sessió', en: 'sign out' }],
  ['iniciar sesión', { ca: 'inicia sessió', en: 'sign in' }],
  ['crear cuenta', { ca: 'crea compte', en: 'create account' }],
  ['copiar enlace', { ca: "copia l'enllaç", en: 'copy link' }],
  ['enlace copiado', { ca: 'enllaç copiat', en: 'link copied' }],
  ['pantalla compartida', { ca: 'pantalla compartida', en: 'shared screen' }],
  ['compartir pantalla', { ca: 'comparteix pantalla', en: 'share screen' }],
  ['dejar de compartir', { ca: 'deixa de compartir', en: 'stop sharing' }],
  ['solicitar pantalla', { ca: 'sol·licita pantalla', en: 'request screen' }],
  ['solicitud de compartir pantalla', { ca: 'sol·licitud de compartir pantalla', en: 'screen sharing request' }],
  ['historial de actividad', { ca: "historial d'activitat", en: 'activity history' }],
  ['última semana', { ca: 'darrera setmana', en: 'last week' }],
  ['último mes', { ca: 'darrer mes', en: 'last month' }],
  ['últimos 7 días', { ca: 'darrers 7 dies', en: 'last 7 days' }],
  ['últimos 30 días', { ca: 'darrers 30 dies', en: 'last 30 days' }],
  ['última conexión', { ca: 'darrera connexió', en: 'last connection' }],
  ['visto por última vez', { ca: 'vist per darrera vegada', en: 'last seen' }],
  ['ruta actual', { ca: 'ruta actual', en: 'current route' }],
  ['modo oscuro', { ca: 'mode fosc', en: 'dark mode' }],
  ['modo claro', { ca: 'mode clar', en: 'light mode' }],
  ['sin conexión', { ca: 'sense connexió', en: 'offline' }],
  ['en línea', { ca: 'en línia', en: 'online' }],
  ['desconectado', { ca: 'desconnectat', en: 'offline' }],
  ['esta semana', { ca: 'aquesta setmana', en: 'this week' }],
  ['este mes', { ca: 'aquest mes', en: 'this month' }],

  // Audio Studio Pro
  ['mezclador de sonidos', { ca: 'mesclador de sons', en: 'sound mixer' }],
  ['guardar combinación', { ca: 'desar combinació', en: 'save combination' }],
  ['combinación guardada', { ca: 'combinació desada', en: 'saved combination' }],
  ['mis combinaciones', { ca: 'les meves combinacions', en: 'my combinations' }],
  ['temporizador de apagado suave', { ca: "temporitzador d'apagat suau", en: 'gentle sleep timer' }],
  ['temporizador de apagado', { ca: "temporitzador d'apagat", en: 'sleep timer' }],
  ['ecualizador, temporizador y voz', { ca: 'equalitzador, temporitzador i veu', en: 'equalizer, timer & voice' }],
  ['incluir pista actual', { ca: 'inclou la pista actual', en: 'include current track' }],
  ['sonido ambiente', { ca: 'so ambient', en: 'ambient sound' }],
  ['ruido blanco', { ca: 'soroll blanc', en: 'white noise' }],
  ['ruido rosa', { ca: 'soroll rosa', en: 'pink noise' }],
  ['ruido marrón', { ca: 'soroll marró', en: 'brown noise' }],
  ['ondas alfa', { ca: 'ones alfa', en: 'alpha waves' }],
  ['ondas theta', { ca: 'ones theta', en: 'theta waves' }],
  ['ondas binaurales', { ca: 'ones binaurals', en: 'binaural beats' }],

  // PWA & Installation
  ['pantalla de inicio', { ca: "pantalla d'inici", en: 'home screen' }],
  ['añadir a pantalla de inicio', { ca: "afegeix a la pantalla d'inici", en: 'add to home screen' }],
  ['instalar aplicación', { ca: "instal·la l'aplicació", en: 'install application' }],
  ['instalar ahora en 1 clic', { ca: 'instal·la ara en 1 clic', en: 'install now in 1 click' }],
  ['ya instalada en este dispositivo', { ca: 'ja instal·lada en aquest dispositiu', en: 'already installed on this device' }],
  ['ordenador (pc / mac)', { ca: 'ordinador (pc / mac)', en: 'computer (pc / mac)' }],
  ['iphone / ipad (ios)', { ca: 'iphone / ipad (ios)', en: 'iphone / ipad (ios)' }],
  ['android con chrome o edge', { ca: 'android amb chrome o edge', en: 'android with chrome or edge' }],
  ['iphone e ipad con safari', { ca: 'iphone i ipad amb safari', en: 'iphone & ipad with safari' }],

  // Legal & Administration
  ['política de privacidad', { ca: 'política de privadesa', en: 'privacy policy' }],
  ['política de cookies', { ca: 'política de galetes', en: 'cookie policy' }],
  ['términos y condiciones', { ca: 'termes i condicions', en: 'terms and conditions' }],
  ['todos los derechos reservados', { ca: 'tots els drets reservats', en: 'all rights reserved' }],
  ['centro de control', { ca: 'centre de control', en: 'control center' }],
  ['modo mantenimiento', { ca: 'mode manteniment', en: 'maintenance mode' }],
  ['sala pública', { ca: 'sala pública', en: 'public room' }],
  ['sala privada', { ca: 'sala privada', en: 'private room' }],
  ['código de sala', { ca: 'codi de sala', en: 'room code' }],
  ['código de invitación', { ca: "codi d'invitació", en: 'invite code' }],
  ['fecha límite', { ca: 'data límit', en: 'due date' }],
  ['hora de inicio', { ca: "hora d'inici", en: 'start time' }],
  ['hora de fin', { ca: 'hora de finalització', en: 'end time' }],
  ['media ponderada', { ca: 'mitjana ponderada', en: 'weighted average' }],
  ['tiempo restante', { ca: 'temps restant', en: 'time remaining' }],
  ['tiempo transcurrido', { ca: 'temps transcorregut', en: 'time elapsed' }],
  ['mis listas', { ca: 'les meves llistes', en: 'my playlists' }],
  ['no se pudo', { ca: "no s'ha pogut", en: 'could not' }],
  ['no se pudieron', { ca: "no s'han pogut", en: 'could not' }],
  ['sin asignar', { ca: 'sense assignar', en: 'unassigned' }],
  ['plan de estudio', { ca: "pla d'estudi", en: 'study plan' }],
  ['en segundo plano', { ca: 'en segon pla', en: 'in the background' }],
  ['solo metadatos', { ca: 'només metadades', en: 'metadata only' }],
  ['solo lectura', { ca: 'només lectura', en: 'read only' }],
  ['cuentas conectadas', { ca: 'comptes connectats', en: 'connected accounts' }],
  ['mystudent ai', { ca: 'MyStudent AI', en: 'MyStudent AI' }],
  ['google drive', { ca: 'Google Drive', en: 'Google Drive' }],
  ['google docs', { ca: 'Google Docs', en: 'Google Docs' }],
  ['google classroom', { ca: 'Google Classroom', en: 'Google Classroom' }],
  ['google picker', { ca: 'Google Picker', en: 'Google Picker' }],
];

export const VOCAB_DICT: Record<string, { ca: string; en: string }> = {
  "mezclador": {
    "ca": "mesclador",
    "en": "mixer"
  },
  "categoría": {
    "ca": "categoria",
    "en": "category"
  },
  "categorías": {
    "ca": "categories",
    "en": "categories"
  },
  "categoria": {
    "ca": "categoria",
    "en": "category"
  },
  "categories": {
    "ca": "categories",
    "en": "categories"
  },
  "representante": {
    "ca": "representant",
    "en": "representative"
  },
  "representantes": {
    "ca": "representants",
    "en": "representatives"
  },
  "autorizado": {
    "ca": "autoritzat",
    "en": "authorized"
  },
  "autorizada": {
    "ca": "autoritzada",
    "en": "authorized"
  },
  "autorizados": {
    "ca": "autoritzats",
    "en": "authorized"
  },
  "autorizadas": {
    "ca": "autoritzades",
    "en": "authorized"
  },
  "autorización": {
    "ca": "autorització",
    "en": "authorization"
  },
  "aprobado": {
    "ca": "aprovat",
    "en": "approved"
  },
  "aprobada": {
    "ca": "aprovada",
    "en": "approved"
  },
  "aprobados": {
    "ca": "aprovats",
    "en": "approved"
  },
  "aprobadas": {
    "ca": "aprovades",
    "en": "approved"
  },
  "implantado": {
    "ca": "implantat",
    "en": "implemented"
  },
  "implantada": {
    "ca": "implantada",
    "en": "implemented"
  },
  "implantados": {
    "ca": "implantats",
    "en": "implemented"
  },
  "implantadas": {
    "ca": "implantades",
    "en": "implemented"
  },
  "superadministrador": {
    "ca": "superadministrador",
    "en": "superadministrator"
  },
  "superadministradora": {
    "ca": "superadministradora",
    "en": "superadministrator"
  },
  "superadministradores": {
    "ca": "superadministradors",
    "en": "superadministrators"
  },
  "inalámbrico": {
    "ca": "sense fil",
    "en": "wireless"
  },
  "inalámbrica": {
    "ca": "sense fil",
    "en": "wireless"
  },
  "inalámbricos": {
    "ca": "sense fil",
    "en": "wireless"
  },
  "inalámbricas": {
    "ca": "sense fil",
    "en": "wireless"
  },
  "azul": {
    "ca": "blau",
    "en": "blue"
  },
  "azules": {
    "ca": "blaus",
    "en": "blue"
  },
  "rojo": {
    "ca": "vermell",
    "en": "red"
  },
  "roja": {
    "ca": "vermella",
    "en": "red"
  },
  "rojos": {
    "ca": "vermells",
    "en": "red"
  },
  "rojas": {
    "ca": "vermelles",
    "en": "red"
  },
  "verde": {
    "ca": "verd",
    "en": "green"
  },
  "verdes": {
    "ca": "verds",
    "en": "green"
  },
  "amarillo": {
    "ca": "groc",
    "en": "yellow"
  },
  "amarilla": {
    "ca": "groga",
    "en": "yellow"
  },
  "blanco": {
    "ca": "blanc",
    "en": "white"
  },
  "blanca": {
    "ca": "blanca",
    "en": "white"
  },
  "negro": {
    "ca": "negre",
    "en": "black"
  },
  "negra": {
    "ca": "negra",
    "en": "black"
  },
  "gris": {
    "ca": "gris",
    "en": "gray"
  },
  "grises": {
    "ca": "grisos",
    "en": "gray"
  },
  "parcial": {
    "ca": "parcial",
    "en": "partial"
  },
  "parciales": {
    "ca": "parcials",
    "en": "partial"
  },
  "real": {
    "ca": "real",
    "en": "real"
  },
  "reales": {
    "ca": "reals",
    "en": "real"
  },
  "cobalto": {
    "ca": "cobalt",
    "en": "cobalt"
  },
  "diadema": {
    "ca": "diadema",
    "en": "headband"
  },
  "control": {
    "ca": "control",
    "en": "control"
  },
  "controles": {
    "ca": "controls",
    "en": "controls"
  },
  "técnico": {
    "ca": "tècnic",
    "en": "technical"
  },
  "técnica": {
    "ca": "tècnica",
    "en": "technical"
  },
  "técnicos": {
    "ca": "tècnics",
    "en": "technical"
  },
  "técnicas": {
    "ca": "tècniques",
    "en": "technical"
  },
  "configurable": {
    "ca": "configurable",
    "en": "configurable"
  },
  "configurables": {
    "ca": "configurables",
    "en": "configurable"
  },
  "parental": {
    "ca": "parental",
    "en": "parental"
  },
  "parentales": {
    "ca": "parentals",
    "en": "parental"
  },
  "vigente": {
    "ca": "vigent",
    "en": "current"
  },
  "vigentes": {
    "ca": "vigents",
    "en": "current"
  },
  "vegetal": {
    "ca": "vegetal",
    "en": "plant"
  },
  "vegetales": {
    "ca": "vegetals",
    "en": "plants"
  },
  "asignado": {
    "ca": "assignat",
    "en": "assigned"
  },
  "asignada": {
    "ca": "assignada",
    "en": "assigned"
  },
  "asignados": {
    "ca": "assignats",
    "en": "assigned"
  },
  "asignadas": {
    "ca": "assignades",
    "en": "assigned"
  },
  "supervisión": {
    "ca": "supervisió",
    "en": "supervision"
  },
  "exigir": {
    "ca": "exigir",
    "en": "require"
  },
  "exige": {
    "ca": "exigeix",
    "en": "requires"
  },
  "interrumpido": {
    "ca": "interromput",
    "en": "interrupted"
  },
  "interrumpida": {
    "ca": "interrompuda",
    "en": "interrupted"
  },
  "específico": {
    "ca": "específic",
    "en": "specific"
  },
  "específica": {
    "ca": "específica",
    "en": "specific"
  },
  "específicos": {
    "ca": "específics",
    "en": "specific"
  },
  "específicas": {
    "ca": "específiques",
    "en": "specific"
  },
  "campo": {
    "ca": "camp",
    "en": "field"
  },
  "campos": {
    "ca": "camps",
    "en": "fields"
  },
  "incidencia": {
    "ca": "incidència",
    "en": "issue"
  },
  "incidencias": {
    "ca": "incidències",
    "en": "issues"
  },
  "abierto": {
    "ca": "obert",
    "en": "open"
  },
  "abierta": {
    "ca": "oberta",
    "en": "open"
  },
  "abiertos": {
    "ca": "oberts",
    "en": "open"
  },
  "abiertas": {
    "ca": "obertes",
    "en": "open"
  },
  "múltiple": {
    "ca": "múltiple",
    "en": "multiple"
  },
  "múltiples": {
    "ca": "múltiples",
    "en": "multiple"
  },
  "cualquiera": {
    "ca": "qualsevol",
    "en": "any"
  },
  "cualquier": {
    "ca": "qualsevol",
    "en": "any"
  },
  "retomar": {
    "ca": "reprendre",
    "en": "resume"
  },
  "retoma": {
    "ca": "reprèn",
    "en": "resume"
  },
  "contexto": {
    "ca": "context",
    "en": "context"
  },
  "analizando": {
    "ca": "analitzant",
    "en": "analyzing"
  },
  "analiza": {
    "ca": "analitza",
    "en": "analyzes"
  },
  "analizado": {
    "ca": "analitzat",
    "en": "analyzed"
  },
  "fundamentado": {
    "ca": "fonamentat",
    "en": "reasoned"
  },
  "fundamentada": {
    "ca": "fonamentada",
    "en": "reasoned"
  },
  "resuelto": {
    "ca": "resolt",
    "en": "resolved"
  },
  "resuelta": {
    "ca": "resolta",
    "en": "resolved"
  },
  "favorablemente": {
    "ca": "favorablement",
    "en": "favorably"
  },
  "identidad": {
    "ca": "identitat",
    "en": "identity"
  },
  "verificando": {
    "ca": "verificant",
    "en": "verifying"
  },
  "verificado": {
    "ca": "verificat",
    "en": "verified"
  },
  "verificada": {
    "ca": "verificada",
    "en": "verified"
  },
  "el": {
    "ca": "el",
    "en": "the"
  },
  "la": {
    "ca": "la",
    "en": "the"
  },
  "los": {
    "ca": "els",
    "en": "the"
  },
  "las": {
    "ca": "les",
    "en": "the"
  },
  "un": {
    "ca": "un",
    "en": "a"
  },
  "una": {
    "ca": "una",
    "en": "a"
  },
  "unos": {
    "ca": "uns",
    "en": "some"
  },
  "unas": {
    "ca": "unes",
    "en": "some"
  },
  "del": {
    "ca": "del",
    "en": "of the"
  },
  "al": {
    "ca": "al",
    "en": "to the"
  },
  "yo": {
    "ca": "jo",
    "en": "I"
  },
  "tú": {
    "ca": "tu",
    "en": "you"
  },
  "él": {
    "ca": "ell",
    "en": "he"
  },
  "ella": {
    "ca": "ella",
    "en": "she"
  },
  "nosotros": {
    "ca": "nosaltres",
    "en": "we"
  },
  "vosotros": {
    "ca": "vosaltres",
    "en": "you"
  },
  "ellos": {
    "ca": "ells",
    "en": "they"
  },
  "ellas": {
    "ca": "elles",
    "en": "they"
  },
  "me": {
    "ca": "em",
    "en": "me"
  },
  "te": {
    "ca": "et",
    "en": "you"
  },
  "se": {
    "ca": "es",
    "en": "is"
  },
  "nos": {
    "ca": "ens",
    "en": "us"
  },
  "os": {
    "ca": "us",
    "en": "you"
  },
  "le": {
    "ca": "li",
    "en": "him"
  },
  "les": {
    "ca": "els",
    "en": "them"
  },
  "lo": {
    "ca": "el",
    "en": "it"
  },
  "mi": {
    "ca": "el meu",
    "en": "my"
  },
  "mis": {
    "ca": "els meus",
    "en": "my"
  },
  "tu": {
    "ca": "el teu",
    "en": "your"
  },
  "tus": {
    "ca": "els teus",
    "en": "your"
  },
  "su": {
    "ca": "el seu",
    "en": "their"
  },
  "sus": {
    "ca": "els seus",
    "en": "their"
  },
  "nuestro": {
    "ca": "el nostre",
    "en": "our"
  },
  "nuestra": {
    "ca": "la nostra",
    "en": "our"
  },
  "nuestros": {
    "ca": "els nostres",
    "en": "our"
  },
  "nuestras": {
    "ca": "les nostres",
    "en": "our"
  },
  "este": {
    "ca": "aquest",
    "en": "this"
  },
  "esta": {
    "ca": "aquesta",
    "en": "this"
  },
  "estos": {
    "ca": "aquests",
    "en": "these"
  },
  "estas": {
    "ca": "aquestes",
    "en": "these"
  },
  "ese": {
    "ca": "aquell",
    "en": "that"
  },
  "esa": {
    "ca": "aquella",
    "en": "that"
  },
  "esos": {
    "ca": "aquells",
    "en": "those"
  },
  "esas": {
    "ca": "aquelles",
    "en": "those"
  },
  "aquel": {
    "ca": "aquell",
    "en": "that"
  },
  "aquella": {
    "ca": "aquella",
    "en": "that"
  },
  "aquellos": {
    "ca": "aquells",
    "en": "those"
  },
  "aquellas": {
    "ca": "aquelles",
    "en": "those"
  },
  "esto": {
    "ca": "això",
    "en": "this"
  },
  "eso": {
    "ca": "això",
    "en": "that"
  },
  "aquello": {
    "ca": "allò",
    "en": "that"
  },
  "todo": {
    "ca": "tot",
    "en": "all"
  },
  "toda": {
    "ca": "tota",
    "en": "all"
  },
  "todos": {
    "ca": "tots",
    "en": "all"
  },
  "todas": {
    "ca": "totes",
    "en": "all"
  },
  "otro": {
    "ca": "altre",
    "en": "other"
  },
  "otra": {
    "ca": "altra",
    "en": "another"
  },
  "otros": {
    "ca": "altres",
    "en": "others"
  },
  "otras": {
    "ca": "altres",
    "en": "others"
  },
  "mismo": {
    "ca": "mateix",
    "en": "same"
  },
  "misma": {
    "ca": "mateixa",
    "en": "same"
  },
  "mismos": {
    "ca": "mateixos",
    "en": "same"
  },
  "mismas": {
    "ca": "mateixes",
    "en": "same"
  },
  "cada": {
    "ca": "cada",
    "en": "each"
  },
  "ambos": {
    "ca": "ambdós",
    "en": "both"
  },
  "ambas": {
    "ca": "ambdues",
    "en": "both"
  },
  "quien": {
    "ca": "qui",
    "en": "who"
  },
  "quién": {
    "ca": "qui",
    "en": "who"
  },
  "quienes": {
    "ca": "qui",
    "en": "who"
  },
  "quiénes": {
    "ca": "qui",
    "en": "who"
  },
  "que": {
    "ca": "que",
    "en": "that"
  },
  "qué": {
    "ca": "què",
    "en": "what"
  },
  "cual": {
    "ca": "qual",
    "en": "which"
  },
  "cuál": {
    "ca": "quin",
    "en": "which"
  },
  "cuales": {
    "ca": "quals",
    "en": "which"
  },
  "cuáles": {
    "ca": "quines",
    "en": "which"
  },
  "de": {
    "ca": "de",
    "en": "of"
  },
  "a": {
    "ca": "a",
    "en": "to"
  },
  "en": {
    "ca": "en",
    "en": "in"
  },
  "con": {
    "ca": "amb",
    "en": "with"
  },
  "sin": {
    "ca": "sense",
    "en": "without"
  },
  "por": {
    "ca": "per",
    "en": "by"
  },
  "para": {
    "ca": "per a",
    "en": "for"
  },
  "sobre": {
    "ca": "sobre",
    "en": "about"
  },
  "entre": {
    "ca": "entre",
    "en": "between"
  },
  "desde": {
    "ca": "des de",
    "en": "from"
  },
  "hasta": {
    "ca": "fins a",
    "en": "until"
  },
  "hacia": {
    "ca": "cap a",
    "en": "towards"
  },
  "contra": {
    "ca": "contra",
    "en": "against"
  },
  "durante": {
    "ca": "durant",
    "en": "during"
  },
  "mediante": {
    "ca": "mitjançant",
    "en": "through"
  },
  "según": {
    "ca": "segons",
    "en": "according to"
  },
  "bajo": {
    "ca": "sota",
    "en": "under"
  },
  "tras": {
    "ca": "després de",
    "en": "after"
  },
  "y": {
    "ca": "i",
    "en": "and"
  },
  "e": {
    "ca": "i",
    "en": "and"
  },
  "o": {
    "ca": "o",
    "en": "or"
  },
  "u": {
    "ca": "o",
    "en": "or"
  },
  "pero": {
    "ca": "però",
    "en": "but"
  },
  "sino": {
    "ca": "sinó",
    "en": "but rather"
  },
  "si": {
    "ca": "si",
    "en": "if"
  },
  "como": {
    "ca": "com",
    "en": "as"
  },
  "cómo": {
    "ca": "com",
    "en": "how"
  },
  "donde": {
    "ca": "on",
    "en": "where"
  },
  "dónde": {
    "ca": "on",
    "en": "where"
  },
  "cuando": {
    "ca": "quan",
    "en": "when"
  },
  "cuándo": {
    "ca": "quan",
    "en": "when"
  },
  "porque": {
    "ca": "perquè",
    "en": "because"
  },
  "por qué": {
    "ca": "per què",
    "en": "why"
  },
  "cuanto": {
    "ca": "quant",
    "en": "as much"
  },
  "cuánto": {
    "ca": "quant",
    "en": "how much"
  },
  "cuántos": {
    "ca": "quants",
    "en": "how many"
  },
  "cuántas": {
    "ca": "quantes",
    "en": "how many"
  },
  "no": {
    "ca": "no",
    "en": "no"
  },
  "sí": {
    "ca": "sí",
    "en": "yes"
  },
  "ya": {
    "ca": "ja",
    "en": "already"
  },
  "también": {
    "ca": "també",
    "en": "also"
  },
  "tampoco": {
    "ca": "tampoc",
    "en": "neither"
  },
  "muy": {
    "ca": "molt",
    "en": "very"
  },
  "más": {
    "ca": "més",
    "en": "more"
  },
  "menos": {
    "ca": "menys",
    "en": "less"
  },
  "mucho": {
    "ca": "molt",
    "en": "much"
  },
  "mucha": {
    "ca": "molta",
    "en": "much"
  },
  "muchos": {
    "ca": "molts",
    "en": "many"
  },
  "muchas": {
    "ca": "moltes",
    "en": "many"
  },
  "poco": {
    "ca": "poc",
    "en": "little"
  },
  "poca": {
    "ca": "poca",
    "en": "little"
  },
  "pocos": {
    "ca": "pocs",
    "en": "few"
  },
  "pocas": {
    "ca": "poques",
    "en": "few"
  },
  "bastante": {
    "ca": "bastant",
    "en": "enough"
  },
  "bastantes": {
    "ca": "bastants",
    "en": "enough"
  },
  "demasiado": {
    "ca": "massa",
    "en": "too much"
  },
  "tan": {
    "ca": "tan",
    "en": "so"
  },
  "tanto": {
    "ca": "tant",
    "en": "so much"
  },
  "solo": {
    "ca": "només",
    "en": "only"
  },
  "sólo": {
    "ca": "només",
    "en": "only"
  },
  "solamente": {
    "ca": "només",
    "en": "only"
  },
  "siempre": {
    "ca": "sempre",
    "en": "always"
  },
  "nunca": {
    "ca": "mai",
    "en": "never"
  },
  "jamás": {
    "ca": "mai",
    "en": "never"
  },
  "ahora": {
    "ca": "ara",
    "en": "now"
  },
  "después": {
    "ca": "després",
    "en": "after"
  },
  "luego": {
    "ca": "després",
    "en": "then"
  },
  "antes": {
    "ca": "abans",
    "en": "before"
  },
  "pronto": {
    "ca": "aviat",
    "en": "soon"
  },
  "tarde": {
    "ca": "tard",
    "en": "late"
  },
  "temprano": {
    "ca": "d'hora",
    "en": "early"
  },
  "todavía": {
    "ca": "encara",
    "en": "still"
  },
  "aún": {
    "ca": "encara",
    "en": "yet"
  },
  "bien": {
    "ca": "bé",
    "en": "well"
  },
  "mal": {
    "ca": "malament",
    "en": "badly"
  },
  "mejor": {
    "ca": "millor",
    "en": "better"
  },
  "peor": {
    "ca": "pitjor",
    "en": "worse"
  },
  "aquí": {
    "ca": "aquí",
    "en": "here"
  },
  "allí": {
    "ca": "allà",
    "en": "there"
  },
  "ahí": {
    "ca": "allà",
    "en": "there"
  },
  "cerca": {
    "ca": "a prop",
    "en": "near"
  },
  "lejos": {
    "ca": "lluny",
    "en": "far"
  },
  "dentro": {
    "ca": "dins",
    "en": "inside"
  },
  "fuera": {
    "ca": "fora",
    "en": "outside"
  },
  "arriba": {
    "ca": "a dalt",
    "en": "up"
  },
  "abajo": {
    "ca": "a baix",
    "en": "down"
  },
  "delante": {
    "ca": "davant",
    "en": "in front"
  },
  "detrás": {
    "ca": "darrere",
    "en": "behind"
  },
  "encima": {
    "ca": "a sobre",
    "en": "on top"
  },
  "debajo": {
    "ca": "a sota",
    "en": "under"
  },
  "junto": {
    "ca": "junt",
    "en": "together"
  },
  "juntos": {
    "ca": "junts",
    "en": "together"
  },
  "junta": {
    "ca": "junta",
    "en": "together"
  },
  "juntas": {
    "ca": "juntes",
    "en": "together"
  },
  "además": {
    "ca": "a més",
    "en": "also"
  },
  "incluso": {
    "ca": "fins i tot",
    "en": "even"
  },
  "casi": {
    "ca": "gairebé",
    "en": "almost"
  },
  "quizá": {
    "ca": "potser",
    "en": "perhaps"
  },
  "quizás": {
    "ca": "potser",
    "en": "maybe"
  },
  "estudio": {
    "ca": "estudi",
    "en": "study"
  },
  "mystudent": {
    "ca": "mystudent",
    "en": "mystudent"
  },
  "datos": {
    "ca": "dades",
    "en": "data"
  },
  "sala": {
    "ca": "sala",
    "en": "room"
  },
  "ia": {
    "ca": "ia",
    "en": "ai"
  },
  "legal": {
    "ca": "legal",
    "en": "legal"
  },
  "opcional": {
    "ca": "opcional",
    "en": "optional"
  },
  "apuntes": {
    "ca": "apunts",
    "en": "notes"
  },
  "privacidad": {
    "ca": "privadesa",
    "en": "privacy"
  },
  "examen": {
    "ca": "examen",
    "en": "exam"
  },
  "pizarra": {
    "ca": "pissarra",
    "en": "whiteboard"
  },
  "tareas": {
    "ca": "tasques",
    "en": "tasks"
  },
  "cuenta": {
    "ca": "compte",
    "en": "account"
  },
  "clases": {
    "ca": "classes",
    "en": "classes"
  },
  "clase": {
    "ca": "classe",
    "en": "class"
  },
  "grupos": {
    "ca": "grups",
    "en": "groups"
  },
  "seguridad": {
    "ca": "seguretat",
    "en": "security"
  },
  "modo": {
    "ca": "mode",
    "en": "mode"
  },
  "nivel": {
    "ca": "nivell",
    "en": "level"
  },
  "salas": {
    "ca": "sales",
    "en": "rooms"
  },
  "global": {
    "ca": "global",
    "en": "global"
  },
  "académico": {
    "ca": "acadèmic",
    "en": "academic"
  },
  "party": {
    "ca": "party",
    "en": "party"
  },
  "comunidad": {
    "ca": "comunitat",
    "en": "community"
  },
  "xp": {
    "ca": "xp",
    "en": "xp"
  },
  "crear": {
    "ca": "crear",
    "en": "create"
  },
  "nueva": {
    "ca": "nova",
    "en": "new"
  },
  "días": {
    "ca": "dies",
    "en": "days"
  },
  "general": {
    "ca": "general",
    "en": "general"
  },
  "uso": {
    "ca": "ús",
    "en": "use"
  },
  "eventos": {
    "ca": "esdeveniments",
    "en": "events"
  },
  "hay": {
    "ca": "hi ha",
    "en": "there is"
  },
  "paso": {
    "ca": "pas",
    "en": "step"
  },
  "study": {
    "ca": "study",
    "en": "study"
  },
  "exámenes": {
    "ca": "exàmens",
    "en": "exams"
  },
  "estado": {
    "ca": "estat",
    "en": "status"
  },
  "respuesta": {
    "ca": "resposta",
    "en": "answer"
  },
  "admin": {
    "ca": "admin",
    "en": "admin"
  },
  "código": {
    "ca": "codi",
    "en": "code"
  },
  "permitir": {
    "ca": "permetre",
    "en": "allow"
  },
  "resumen": {
    "ca": "resum",
    "en": "summary"
  },
  "acceso": {
    "ca": "accés",
    "en": "access"
  },
  "soporte": {
    "ca": "suport",
    "en": "support"
  },
  "edad": {
    "ca": "edat",
    "en": "age"
  },
  "registro": {
    "ca": "registre",
    "en": "registration"
  },
  "académica": {
    "ca": "acadèmica",
    "en": "academic"
  },
  "asignatura": {
    "ca": "assignatura",
    "en": "subject"
  },
  "tiempo": {
    "ca": "temps",
    "en": "time"
  },
  "capitales": {
    "ca": "capitals",
    "en": "capitals"
  },
  "3d": {
    "ca": "3d",
    "en": "3d"
  },
  "vivo": {
    "ca": "viu",
    "en": "live"
  },
  "retos": {
    "ca": "reptes",
    "en": "challenges"
  },
  "reportes": {
    "ca": "informes",
    "en": "reports"
  },
  "academy": {
    "ca": "academy",
    "en": "academy"
  },
  "menores": {
    "ca": "menors",
    "en": "minors"
  },
  "estudiante": {
    "ca": "estudiant",
    "en": "student"
  },
  "pendiente": {
    "ca": "pendent",
    "en": "pending"
  },
  "perfil": {
    "ca": "perfil",
    "en": "profile"
  },
  "apunte": {
    "ca": "apunt",
    "en": "note"
  },
  "nombre": {
    "ca": "nom",
    "en": "name"
  },
  "nuevo": {
    "ca": "nou",
    "en": "new"
  },
  "horario": {
    "ca": "horari",
    "en": "schedule"
  },
  "convivencia": {
    "ca": "convivència",
    "en": "coexistence"
  },
  "derechos": {
    "ca": "drets",
    "en": "rights"
  },
  "sesión": {
    "ca": "sessió",
    "en": "session"
  },
  "centro": {
    "ca": "centre",
    "en": "center"
  },
  "temporal": {
    "ca": "temporal",
    "en": "temporary"
  },
  "amigos": {
    "ca": "amics",
    "en": "friends"
  },
  "máx": {
    "ca": "màx.",
    "en": "max"
  },
  "tutor": {
    "ca": "tutor",
    "en": "tutor"
  },
  "voz": {
    "ca": "veu",
    "en": "voice"
  },
  "notificaciones": {
    "ca": "notificacions",
    "en": "notifications"
  },
  "modelo": {
    "ca": "model",
    "en": "model"
  },
  "coins": {
    "ca": "coins",
    "en": "coins"
  },
  "deberes": {
    "ca": "deures",
    "en": "homework"
  },
  "actividad": {
    "ca": "activitat",
    "en": "activity"
  },
  "rol": {
    "ca": "rol",
    "en": "role"
  },
  "guardar": {
    "ca": "desar",
    "en": "save"
  },
  "suave": {
    "ca": "suau",
    "en": "gentle"
  },
  "nota": {
    "ca": "nota",
    "en": "grade"
  },
  "moderator": {
    "ca": "moderator",
    "en": "moderator"
  },
  "fecha": {
    "ca": "data",
    "en": "date"
  },
  "añadir": {
    "ca": "afegir",
    "en": "add"
  },
  "abrir": {
    "ca": "obrir",
    "en": "open"
  },
  "email": {
    "ca": "email",
    "en": "email"
  },
  "b": {
    "ca": "b",
    "en": "b"
  },
  "gestión": {
    "ca": "gestió",
    "en": "management"
  },
  "completa": {
    "ca": "completa",
    "en": "full"
  },
  "moderación": {
    "ca": "moderació",
    "en": "moderation"
  },
  "past": {
    "ca": "past",
    "en": "past"
  },
  "jugadores": {
    "ca": "jugadors",
    "en": "players"
  },
  "sanciones": {
    "ca": "sancions",
    "en": "sanctions"
  },
  "asignaturas": {
    "ca": "assignatures",
    "en": "subjects"
  },
  "chat": {
    "ca": "chat",
    "en": "chat"
  },
  "sesiones": {
    "ca": "sessions",
    "en": "sessions"
  },
  "equipo": {
    "ca": "equip",
    "en": "team"
  },
  "usuario": {
    "ca": "usuari",
    "en": "user"
  },
  "supabase": {
    "ca": "supabase",
    "en": "supabase"
  },
  "política": {
    "ca": "política",
    "en": "policy"
  },
  "clave": {
    "ca": "clau",
    "en": "key"
  },
  "diario": {
    "ca": "diari",
    "en": "daily"
  },
  "módulo": {
    "ca": "mòdul",
    "en": "module"
  },
  "contenido": {
    "ca": "contingut",
    "en": "content"
  },
  "social": {
    "ca": "social",
    "en": "social"
  },
  "ver": {
    "ca": "veure",
    "en": "see"
  },
  "bloqueo": {
    "ca": "bloqueig",
    "en": "block"
  },
  "pendientes": {
    "ca": "pendents",
    "en": "pending"
  },
  "grupo": {
    "ca": "grup",
    "en": "group"
  },
  "tema": {
    "ca": "tema",
    "en": "topic"
  },
  "mes": {
    "ca": "mes",
    "en": "month"
  },
  "progreso": {
    "ca": "progrés",
    "en": "progress"
  },
  "simple": {
    "ca": "simple",
    "en": "simple"
  },
  "comunidades": {
    "ca": "comunitats",
    "en": "communities"
  },
  "partidas": {
    "ca": "partides",
    "en": "games"
  },
  "avisos": {
    "ca": "avisos",
    "en": "notices"
  },
  "usuarios": {
    "ca": "usuaris",
    "en": "users"
  },
  "registrados": {
    "ca": "registrats",
    "en": "registred"
  },
  "push": {
    "ca": "push",
    "en": "push"
  },
  "invitaciones": {
    "ca": "invitacions",
    "en": "invitations"
  },
  "protección": {
    "ca": "protecció",
    "en": "protection"
  },
  "lectura": {
    "ca": "lectura",
    "en": "reading"
  },
  "ai": {
    "ca": "ai",
    "en": "ai"
  },
  "créditos": {
    "ca": "crèdits",
    "en": "credits"
  },
  "onboarding": {
    "ca": "onboarding",
    "en": "onboarding"
  },
  "lluvia": {
    "ca": "pluja",
    "en": "rain"
  },
  "anfitrión": {
    "ca": "amfitrió",
    "en": "host"
  },
  "privada": {
    "ca": "privada",
    "en": "private"
  },
  "calendario": {
    "ca": "calendari",
    "en": "calendar"
  },
  "semanal": {
    "ca": "setmanal",
    "en": "weekly"
  },
  "rooms": {
    "ca": "rooms",
    "en": "rooms"
  },
  "educativo": {
    "ca": "educatiu",
    "en": "educative"
  },
  "selección": {
    "ca": "selecció",
    "en": "selection"
  },
  "personal": {
    "ca": "personal",
    "en": "personal"
  },
  "notas": {
    "ca": "notes",
    "en": "grades"
  },
  "test": {
    "ca": "test",
    "en": "test"
  },
  "revisión": {
    "ca": "revisió",
    "en": "review"
  },
  "enlace": {
    "ca": "enllaç",
    "en": "link"
  },
  "oficial": {
    "ca": "oficial",
    "en": "official"
  },
  "inicio": {
    "ca": "inici",
    "en": "home"
  },
  "c": {
    "ca": "c",
    "en": "c"
  },
  "eliminar": {
    "ca": "eliminar",
    "en": "delete"
  },
  "cargando": {
    "ca": "carregant",
    "en": "loading"
  },
  "media": {
    "ca": "mitjana",
    "en": "medium"
  },
  "pistas": {
    "ca": "pistes",
    "en": "tracks"
  },
  "juego": {
    "ca": "joc",
    "en": "game"
  },
  "auditoría": {
    "ca": "auditoria",
    "en": "audit"
  },
  "verbos": {
    "ca": "verbs",
    "en": "verbs"
  },
  "actual": {
    "ca": "actual",
    "en": "actual"
  },
  "roles": {
    "ca": "rols",
    "en": "roles"
  },
  "staff": {
    "ca": "staff",
    "en": "staff"
  },
  "activa": {
    "ca": "activa",
    "en": "active"
  },
  "activas": {
    "ca": "actives",
    "en": "active"
  },
  "correo": {
    "ca": "correu",
    "en": "email"
  },
  "cookies": {
    "ca": "galetes",
    "en": "cookies"
  },
  "tabla": {
    "ca": "taula",
    "en": "table"
  },
  "menor": {
    "ca": "menor",
    "en": "minor"
  },
  "verificación": {
    "ca": "verificació",
    "en": "verification"
  },
  "publicaciones": {
    "ca": "publicacions",
    "en": "publications"
  },
  "configuración": {
    "ca": "configuració",
    "en": "settings"
  },
  "piano": {
    "ca": "piano",
    "en": "piano"
  },
  "recordatorios": {
    "ca": "recordatoris",
    "en": "reminders"
  },
  "present": {
    "ca": "present",
    "en": "present"
  },
  "principal": {
    "ca": "principal",
    "en": "main"
  },
  "enlaces": {
    "ca": "enllaços",
    "en": "links"
  },
  "lobby": {
    "ca": "lobby",
    "en": "lobby"
  },
  "ni": {
    "ca": "ni",
    "en": "ni"
  },
  "prioridad": {
    "ca": "prioritat",
    "en": "priority"
  },
  "temporizador": {
    "ca": "temporitzador",
    "en": "timer"
  },
  "tratamiento": {
    "ca": "tractament",
    "en": "processing"
  },
  "sanción": {
    "ca": "sanció",
    "en": "sanction"
  },
  "sistema": {
    "ca": "sistema",
    "en": "system"
  },
  "tienda": {
    "ca": "botiga",
    "en": "shop"
  },
  "ondas": {
    "ca": "ones",
    "en": "waves"
  },
  "minutos": {
    "ca": "minuts",
    "en": "minutes"
  },
  "suspensión": {
    "ca": "suspensió",
    "en": "suspension"
  },
  "título": {
    "ca": "títol",
    "en": "title"
  },
  "privado": {
    "ca": "privat",
    "en": "private"
  },
  "vs": {
    "ca": "vs",
    "en": "vs"
  },
  "horas": {
    "ca": "hores",
    "en": "hours"
  },
  "puntos": {
    "ca": "punts",
    "en": "points"
  },
  "audio": {
    "ca": "àudio",
    "en": "audio"
  },
  "mín": {
    "ca": "mín.",
    "en": "min"
  },
  "rondas": {
    "ca": "rondes",
    "en": "rounds"
  },
  "evaluación": {
    "ca": "evaluació",
    "en": "evaluation"
  },
  "compartir": {
    "ca": "compartir",
    "en": "share"
  },
  "reto": {
    "ca": "repte",
    "en": "challenge"
  },
  "invitación": {
    "ca": "invitació",
    "en": "invitation"
  },
  "día": {
    "ca": "dia",
    "en": "day"
  },
  "flashcards": {
    "ca": "flashcards",
    "en": "flashcards"
  },
  "preguntas": {
    "ca": "preguntes",
    "en": "questions"
  },
  "duración": {
    "ca": "duració",
    "en": "duration"
  },
  "seg": {
    "ca": "seg",
    "en": "sec"
  },
  "mantenimiento": {
    "ca": "manteniment",
    "en": "maintenance"
  },
  "proveedor": {
    "ca": "proveïdor",
    "en": "provider"
  },
  "gamificación": {
    "ca": "gamificació",
    "en": "gamification"
  },
  "espacio": {
    "ca": "espai",
    "en": "space"
  },
  "plataforma": {
    "ca": "plataforma",
    "en": "platform"
  },
  "analíticas": {
    "ca": "analítiques",
    "en": "analytics"
  },
  "base": {
    "ca": "base",
    "en": "base"
  },
  "autónomas": {
    "ca": "autònomes",
    "en": "autonomous"
  },
  "web": {
    "ca": "web",
    "en": "web"
  },
  "css": {
    "ca": "css",
    "en": "css"
  },
  "está": {
    "ca": "està",
    "en": "is"
  },
  "elegir": {
    "ca": "triar",
    "en": "choose"
  },
  "inglés": {
    "ca": "anglès",
    "en": "english"
  },
  "fi": {
    "ca": "fi",
    "en": "fi"
  },
  "fórmula": {
    "ca": "fórmula",
    "en": "formula"
  },
  "ecuaciones": {
    "ca": "ecuacions",
    "en": "ecuations"
  },
  "minijuegos": {
    "ca": "minijocs",
    "en": "minigames"
  },
  "misiones": {
    "ca": "missions",
    "en": "missions"
  },
  "logros": {
    "ca": "assoliments",
    "en": "achievements"
  },
  "temporadas": {
    "ca": "temporades",
    "en": "seasons"
  },
  "mensajes": {
    "ca": "missatges",
    "en": "messages"
  },
  "activo": {
    "ca": "actiu",
    "en": "active"
  },
  "sql": {
    "ca": "sql",
    "en": "sql"
  },
  "repaso": {
    "ca": "repàs",
    "en": "review"
  },
  "solicitud": {
    "ca": "sol·licitud",
    "en": "request"
  },
  "límite": {
    "ca": "límit",
    "en": "limit"
  },
  "arco": {
    "ca": "arco",
    "en": "arco"
  },
  "ruido": {
    "ca": "ruit",
    "en": "rued"
  },
  "regla": {
    "ca": "regla",
    "en": "regla"
  },
  "partida": {
    "ca": "partida",
    "en": "match"
  },
  "explicación": {
    "ca": "explicació",
    "en": "explication"
  },
  "impostor": {
    "ca": "impostor",
    "en": "impostor"
  },
  "tarea": {
    "ca": "tasca",
    "en": "task"
  },
  "alta": {
    "ca": "alta",
    "en": "high"
  },
  "registradas": {
    "ca": "registrades",
    "en": "registered"
  },
  "participantes": {
    "ca": "participants",
    "en": "participants"
  },
  "s": {
    "ca": "s",
    "en": "s"
  },
  "música": {
    "ca": "música",
    "en": "music"
  },
  "aviso": {
    "ca": "avís",
    "en": "notice"
  },
  "generar": {
    "ca": "generar",
    "en": "generate"
  },
  "instalar": {
    "ca": "instal·lar",
    "en": "install"
  },
  "evento": {
    "ca": "esdeveniment",
    "en": "event"
  },
  "jugador": {
    "ca": "jugador",
    "en": "player"
  },
  "estilo": {
    "ca": "estil",
    "en": "style"
  },
  "total": {
    "ca": "total",
    "en": "total"
  },
  "pregunta": {
    "ca": "pregunta",
    "en": "question"
  },
  "bloquear": {
    "ca": "bloquejar",
    "en": "block"
  },
  "automáticamente": {
    "ca": "automàticament",
    "en": "automatically"
  },
  "herramientas": {
    "ca": "eines",
    "en": "tools"
  },
  "académicas": {
    "ca": "acadèmiques",
    "en": "academic"
  },
  "tres": {
    "ca": "tres",
    "en": "three"
  },
  "irregulares": {
    "ca": "irregulars",
    "en": "irregular"
  },
  "directa": {
    "ca": "directa",
    "en": "direct"
  },
  "conexión": {
    "ca": "connexió",
    "en": "connection"
  },
  "pantalla": {
    "ca": "pantalla",
    "en": "screen"
  },
  "contacto": {
    "ca": "contacte",
    "en": "contact"
  },
  "consultas": {
    "ca": "consultes",
    "en": "inquiries"
  },
  "periódica": {
    "ca": "periòdica",
    "en": "periodic"
  },
  "visibilidad": {
    "ca": "visibilitat",
    "en": "visibility"
  },
  "solicitudes": {
    "ca": "sol·licituds",
    "en": "requests"
  },
  "interna": {
    "ca": "interna",
    "en": "internal"
  },
  "proporcionalidad": {
    "ca": "proporcionalitat",
    "en": "proporcionality"
  },
  "acciones": {
    "ca": "accions",
    "en": "actions"
  },
  "permisos": {
    "ca": "permisos",
    "en": "permissions"
  },
  "moderador": {
    "ca": "moderador",
    "en": "moderator"
  },
  "límites": {
    "ca": "límits",
    "en": "limits"
  },
  "archivos": {
    "ca": "fitxers",
    "en": "files"
  },
  "pasos": {
    "ca": "passos",
    "en": "steps"
  },
  "alfa": {
    "ca": "alfa",
    "en": "alfa"
  },
  "10hz": {
    "ca": "10hz",
    "en": "10hz"
  },
  "gamma": {
    "ca": "gamma",
    "en": "gamma"
  },
  "40hz": {
    "ca": "40hz",
    "en": "40hz"
  },
  "inmutable": {
    "ca": "immutable",
    "en": "immutable"
  },
  "biblioteca": {
    "ca": "biblioteca",
    "en": "library"
  },
  "cumplimiento": {
    "ca": "compliment",
    "en": "compliance"
  },
  "rgpd": {
    "ca": "rgpd",
    "en": "gdpr"
  },
  "registros": {
    "ca": "registres",
    "en": "records"
  },
  "respeto": {
    "ca": "respecte",
    "en": "respect"
  },
  "orden": {
    "ca": "ordre",
    "en": "order"
  },
  "mostrar": {
    "ca": "mostrar",
    "en": "show"
  },
  "normas": {
    "ca": "normes",
    "en": "rules"
  },
  "hoy": {
    "ca": "avui",
    "en": "today"
  },
  "box": {
    "ca": "box",
    "en": "box"
  },
  "matriz": {
    "ca": "matriu",
    "en": "matrix"
  },
  "primera": {
    "ca": "primera",
    "en": "first"
  },
  "estudiantes": {
    "ca": "estudiants",
    "en": "students"
  },
  "recuperación": {
    "ca": "recuperació",
    "en": "recuperation"
  },
  "siguiente": {
    "ca": "següent",
    "en": "next"
  },
  "completado": {
    "ca": "completat",
    "en": "completed"
  },
  "activos": {
    "ca": "actius",
    "en": "active"
  },
  "activar": {
    "ca": "activar",
    "en": "enable"
  },
  "curso": {
    "ca": "curs",
    "en": "course"
  },
  "operaciones": {
    "ca": "operacions",
    "en": "operations"
  },
  "borrador": {
    "ca": "esborrany",
    "en": "draft"
  },
  "tipo": {
    "ca": "tipus",
    "en": "type"
  },
  "semana": {
    "ca": "setmana",
    "en": "week"
  },
  "resumir": {
    "ca": "resumir",
    "en": "summarize"
  },
  "temario": {
    "ca": "temari",
    "en": "syllabus"
  },
  "materiales": {
    "ca": "materials",
    "en": "materials"
  },
  "revisar": {
    "ca": "revisar",
    "en": "review"
  },
  "repasar": {
    "ca": "repassar",
    "en": "review"
  },
  "registrar": {
    "ca": "registrar",
    "en": "record"
  },
  "alertas": {
    "ca": "alertes",
    "en": "alerts"
  },
  "corregir": {
    "ca": "corregir",
    "en": "grade"
  },
  "selecciona": {
    "ca": "selecciona",
    "en": "select"
  },
  "iniciar": {
    "ca": "iniciar",
    "en": "start"
  },
  "pomodoro": {
    "ca": "pomodoro",
    "en": "pomodoro"
  },
  "es": {
    "ca": "és",
    "en": "is"
  },
  "enfoque": {
    "ca": "enfocament",
    "en": "focus"
  },
  "área": {
    "ca": "àrea",
    "en": "area"
  },
  "puesto": {
    "ca": "lloc",
    "en": "position"
  },
  "creadas": {
    "ca": "creades",
    "en": "created"
  },
  "app": {
    "ca": "app",
    "en": "app"
  },
  "objetivo": {
    "ca": "objetiu",
    "en": "objetive"
  },
  "racha": {
    "ca": "ratxa",
    "en": "streak"
  },
  "resolución": {
    "ca": "resolució",
    "en": "resolution"
  },
  "correcta": {
    "ca": "correcta",
    "en": "correct"
  },
  "opción": {
    "ca": "opció",
    "en": "option"
  },
  "documento": {
    "ca": "document",
    "en": "document"
  },
  "plan": {
    "ca": "plan",
    "en": "plan"
  },
  "focus": {
    "ca": "focus",
    "en": "focus"
  },
  "mod": {
    "ca": "mod",
    "en": "mod"
  },
  "advertencia": {
    "ca": "advertència",
    "en": "warning"
  },
  "error": {
    "ca": "error",
    "en": "error"
  },
  "ir": {
    "ca": "anar",
    "en": "go"
  },
  "enviar": {
    "ca": "enviar",
    "en": "send"
  },
  "hora": {
    "ca": "hora",
    "en": "hour"
  },
  "resultado": {
    "ca": "resultat",
    "en": "result"
  },
  "secreto": {
    "ca": "secret",
    "en": "secret"
  },
  "símbolos": {
    "ca": "símbols",
    "en": "symbols"
  },
  "secreta": {
    "ca": "secreta",
    "en": "secret"
  },
  "intentos": {
    "ca": "intents",
    "en": "attempts"
  },
  "ha": {
    "ca": "ha",
    "en": "has"
  },
  "energía": {
    "ca": "energia",
    "en": "energy"
  },
  "ecuación": {
    "ca": "equació",
    "en": "equation"
  },
  "ruta": {
    "ca": "ruta",
    "en": "path"
  },
  "contemporánea": {
    "ca": "contemporània",
    "en": "contemporary"
  },
  "historial": {
    "ca": "historial",
    "en": "history"
  },
  "new": {
    "ca": "new",
    "en": "new"
  },
  "date": {
    "ca": "date",
    "en": "date"
  },
  "servidor": {
    "ca": "servidor",
    "en": "server"
  },
  "políticas": {
    "ca": "polítiques",
    "en": "policies"
  },
  "exportación": {
    "ca": "exportació",
    "en": "exportation"
  },
  "consulta": {
    "ca": "consulta",
    "en": "inquiry"
  },
  "historia": {
    "ca": "història",
    "en": "history"
  },
  "leyes": {
    "ca": "lleis",
    "en": "laws"
  },
  "modelos": {
    "ca": "models",
    "en": "models"
  },
  "html": {
    "ca": "html",
    "en": "html"
  },
  "respuestas": {
    "ca": "respostes",
    "en": "answers"
  },
  "compañeros": {
    "ca": "companys",
    "en": "classmates"
  },
  "cambios": {
    "ca": "canvis",
    "en": "changes"
  },
  "superadmin": {
    "ca": "superadmin",
    "en": "superadmin"
  },
  "clásica": {
    "ca": "clàssica",
    "en": "classic"
  },
  "manual": {
    "ca": "manual",
    "en": "manual"
  },
  "información": {
    "ca": "informació",
    "en": "information"
  },
  "incidentes": {
    "ca": "incidents",
    "en": "incidents"
  },
  "mundo": {
    "ca": "món",
    "en": "world"
  },
  "retención": {
    "ca": "retenció",
    "en": "retention"
  },
  "perfect": {
    "ca": "perfect",
    "en": "perfect"
  },
  "ticket": {
    "ca": "ticket",
    "en": "ticket"
  },
  "prohibición": {
    "ca": "prohibició",
    "en": "prohibition"
  },
  "mensaje": {
    "ca": "missatge",
    "en": "message"
  },
  "cafetería": {
    "ca": "cafeteria",
    "en": "cafe"
  },
  "completadas": {
    "ca": "completades",
    "en": "completed"
  },
  "solución": {
    "ca": "solució",
    "en": "solution"
  },
  "edición": {
    "ca": "edició",
    "en": "edition"
  },
  "mensajería": {
    "ca": "missatgeria",
    "en": "messaging"
  },
  "académicos": {
    "ca": "acadèmics",
    "en": "academic"
  },
  "colaboración": {
    "ca": "colaboració",
    "en": "colaboration"
  },
  "privados": {
    "ca": "privats",
    "en": "private"
  },
  "eliminación": {
    "ca": "eliminació",
    "en": "elimination"
  },
  "marrón": {
    "ca": "marró",
    "en": "brown"
  },
  "proveedores": {
    "ca": "proveïdors",
    "en": "providers"
  },
  "ubicación": {
    "ca": "ubicació",
    "en": "ubication"
  },
  "primer": {
    "ca": "primer",
    "en": "first"
  },
  "propiedad": {
    "ca": "propietat",
    "en": "property"
  },
  "porcentajes": {
    "ca": "percentatges",
    "en": "percentages"
  },
  "industrial": {
    "ca": "industrial",
    "en": "industrial"
  },
  "línea": {
    "ca": "línia",
    "en": "line"
  },
  "esperando": {
    "ca": "esperant",
    "en": "waiting"
  },
  "arquitectura": {
    "ca": "arquitectura",
    "en": "architecture"
  },
  "reloj": {
    "ca": "rellotge",
    "en": "clock"
  },
  "niveles": {
    "ca": "nivells",
    "en": "levels"
  },
  "bloqueos": {
    "ca": "bloquejos",
    "en": "blocks"
  },
  "esenciales": {
    "ca": "essencials",
    "en": "essential"
  },
  "bosque": {
    "ca": "bosc",
    "en": "forest"
  },
  "derecho": {
    "ca": "dret",
    "en": "right"
  },
  "humana": {
    "ca": "humana",
    "en": "human"
  },
  "multijugador": {
    "ca": "multijugador",
    "en": "multiplayer"
  },
  "automática": {
    "ca": "automàtica",
    "en": "automatic"
  },
  "titular": {
    "ca": "titular",
    "en": "head"
  },
  "pública": {
    "ca": "pública",
    "en": "public"
  },
  "lt": {
    "ca": "lt",
    "en": "lt"
  },
  "años": {
    "ca": "anys",
    "en": "years"
  },
  "promise": {
    "ca": "promise",
    "en": "promise"
  },
  "string": {
    "ca": "string",
    "en": "string"
  },
  "usd": {
    "ca": "usd",
    "en": "usd"
  },
  "nadie": {
    "ca": "ningú",
    "en": "nobody"
  },
  "filtro": {
    "ca": "filtre",
    "en": "filter"
  },
  "público": {
    "ca": "públic",
    "en": "public"
  },
  "ciclo": {
    "ca": "cicle",
    "en": "cycle"
  },
  "flujo": {
    "ca": "flux",
    "en": "flow"
  },
  "públicas": {
    "ca": "públiques",
    "en": "public"
  },
  "máxima": {
    "ca": "màxima",
    "en": "maximum"
  },
  "grupal": {
    "ca": "grupal",
    "en": "group"
  },
  "supresión": {
    "ca": "supressió",
    "en": "deletion"
  },
  "concentración": {
    "ca": "concentració",
    "en": "focus"
  },
  "canal": {
    "ca": "canal",
    "en": "channel"
  },
  "calificación": {
    "ca": "calificació",
    "en": "calification"
  },
  "ayuda": {
    "ca": "ajuda",
    "en": "help"
  },
  "apelación": {
    "ca": "apelació",
    "en": "apelation"
  },
  "cerrar": {
    "ca": "tancar",
    "en": "close"
  },
  "cierre": {
    "ca": "tanqui",
    "en": "close"
  },
  "matchmaking": {
    "ca": "matchmaking",
    "en": "matchmaking"
  },
  "d": {
    "ca": "d",
    "en": "d"
  },
  "rápidas": {
    "ca": "ràpides",
    "en": "quick"
  },
  "aprendizaje": {
    "ca": "aprenentatge",
    "en": "learning"
  },
  "hide": {
    "ca": "hide",
    "en": "hide"
  },
  "seek": {
    "ca": "seek",
    "en": "seek"
  },
  "createdat": {
    "ca": "createdat",
    "en": "createdat"
  },
  "aceptar": {
    "ca": "acceptar",
    "en": "accept"
  },
  "presencia": {
    "ca": "presència",
    "en": "presence"
  },
  "retirada": {
    "ca": "retirada",
    "en": "withdrawal"
  },
  "opciones": {
    "ca": "opcions",
    "en": "options"
  },
  "puntuación": {
    "ca": "puntuació",
    "en": "puntuation"
  },
  "libre": {
    "ca": "lliure",
    "en": "free"
  },
  "active": {
    "ca": "active",
    "en": "active"
  },
  "máximo": {
    "ca": "màxim",
    "en": "maximum"
  },
  "silencio": {
    "ca": "silenci",
    "en": "silence"
  },
  "motivo": {
    "ca": "motiu",
    "en": "motive"
  },
  "pista": {
    "ca": "pista",
    "en": "track"
  },
  "url": {
    "ca": "url",
    "en": "url"
  },
  "totales": {
    "ca": "totals",
    "en": "total"
  },
  "color": {
    "ca": "color",
    "en": "color"
  },
  "listo": {
    "ca": "a punt",
    "en": "ready"
  },
  "in": {
    "ca": "in",
    "en": "in"
  },
  "secciones": {
    "ca": "seccions",
    "en": "sections"
  },
  "editar": {
    "ca": "editar",
    "en": "edit"
  },
  "actualizar": {
    "ca": "actualitzar",
    "en": "refresh"
  },
  "dificultad": {
    "ca": "dificultat",
    "en": "difficulty"
  },
  "copiar": {
    "ca": "copiar",
    "en": "copy"
  },
  "x": {
    "ca": "x",
    "en": "x"
  },
  "químicos": {
    "ca": "químics",
    "en": "chemical"
  },
  "número": {
    "ca": "número",
    "en": "number"
  },
  "atómico": {
    "ca": "atòmic",
    "en": "atomic"
  },
  "palabra": {
    "ca": "paraula",
    "en": "word"
  },
  "progresivas": {
    "ca": "progressives",
    "en": "progressive"
  },
  "administradores": {
    "ca": "administradors",
    "en": "administrators"
  },
  "forma": {
    "ca": "forma",
    "en": "form"
  },
  "desactivado": {
    "ca": "desactivat",
    "en": "disabled"
  },
  "áreas": {
    "ca": "àrees",
    "en": "areas"
  },
  "bandera": {
    "ca": "bandera",
    "en": "flag"
  },
  "continente": {
    "ca": "continent",
    "en": "continent"
  },
  "idioma": {
    "ca": "idioma",
    "en": "language"
  },
  "presupuesto": {
    "ca": "pressupost",
    "en": "budget"
  },
  "herramienta": {
    "ca": "eina",
    "en": "tool"
  },
  "clic": {
    "ca": "clic",
    "en": "click"
  },
  "participle": {
    "ca": "participle",
    "en": "participle"
  },
  "movimiento": {
    "ca": "moviment",
    "en": "motion"
  },
  "conservación": {
    "ca": "conservació",
    "en": "conservation"
  },
  "conflictos": {
    "ca": "conflictes",
    "en": "conflicts"
  },
  "mundiales": {
    "ca": "mundials",
    "en": "world"
  },
  "orgánulos": {
    "ca": "orgànuls",
    "en": "organelles"
  },
  "fotosíntesis": {
    "ca": "fotosíntesi",
    "en": "photosynthesis"
  },
  "estructura": {
    "ca": "estructura",
    "en": "structure"
  },
  "flexbox": {
    "ca": "flexbox",
    "en": "flexbox"
  },
  "proporcionales": {
    "ca": "proporcionals",
    "en": "proportional"
  },
  "variables": {
    "ca": "variables",
    "en": "variables"
  },
  "tipos": {
    "ca": "tipus",
    "en": "types"
  },
  "funciones": {
    "ca": "funcions",
    "en": "funtions"
  },
  "paréntesis": {
    "ca": "parèntesi",
    "en": "parentheses"
  },
  "términos": {
    "ca": "termes",
    "en": "terms"
  },
  "último": {
    "ca": "darrer",
    "en": "last"
  },
  "última": {
    "ca": "darrera",
    "en": "last"
  },
  "calibración": {
    "ca": "calibració",
    "en": "calibration"
  },
  "discriminante": {
    "ca": "discriminant",
    "en": "discriminant"
  },
  "crea": {
    "ca": "crea",
    "en": "create"
  },
  "módulos": {
    "ca": "mòduls",
    "en": "modules"
  },
  "r": {
    "ca": "r",
    "en": "r"
  },
  "salud": {
    "ca": "salut",
    "en": "health"
  },
  "fechas": {
    "ca": "dates",
    "en": "dates"
  },
  "entrega": {
    "ca": "lliurament",
    "en": "submission"
  },
  "tickets": {
    "ca": "tickets",
    "en": "tickets"
  },
  "universal": {
    "ca": "universal",
    "en": "universal"
  },
  "biología": {
    "ca": "biologia",
    "en": "biology"
  },
  "lecciones": {
    "ca": "lliçons",
    "en": "lessons"
  },
  "amistad": {
    "ca": "amistat",
    "en": "friendship"
  },
  "formación": {
    "ca": "formació",
    "en": "formation"
  },
  "procedimiento": {
    "ca": "procediment",
    "en": "procedure"
  },
  "integridad": {
    "ca": "integritat",
    "en": "integrity"
  },
  "geometría": {
    "ca": "geometria",
    "en": "geometry"
  },
  "legales": {
    "ca": "legals",
    "en": "legal"
  },
  "comentarios": {
    "ca": "comentaris",
    "en": "comments"
  },
  "oculta": {
    "ca": "oculta",
    "en": "hidden"
  },
  "candidaturas": {
    "ca": "candidatures",
    "en": "applications"
  },
  "migrations": {
    "ca": "migrations",
    "en": "migrations"
  },
  "antigüedad": {
    "ca": "antiguitat",
    "en": "seniority"
  },
  "moderna": {
    "ca": "moderna",
    "en": "modern"
  },
  "memorizar": {
    "ca": "memoritzar",
    "en": "memorize"
  },
  "amistades": {
    "ca": "amistats",
    "en": "friendships"
  },
  "ante": {
    "ca": "ante",
    "en": "ante"
  },
  "países": {
    "ca": "països",
    "en": "countries"
  },
  "recruitment": {
    "ca": "recruitment",
    "en": "recruitment"
  },
  "práctico": {
    "ca": "pràctic",
    "en": "practical"
  },
  "análisis": {
    "ca": "anàlisi",
    "en": "analysis"
  },
  "personales": {
    "ca": "personals",
    "en": "personal"
  },
  "defecto": {
    "ca": "defecte",
    "en": "default"
  },
  "fallback": {
    "ca": "fallback",
    "en": "fallback"
  },
  "gobierno": {
    "ca": "govern",
    "en": "government"
  },
  "versionado": {
    "ca": "versionat",
    "en": "versioned"
  },
  "interés": {
    "ca": "interès",
    "en": "interest"
  },
  "tests": {
    "ca": "tests",
    "en": "tests"
  },
  "gasto": {
    "ca": "despesa",
    "en": "spend"
  },
  "mensual": {
    "ca": "mensual",
    "en": "monthly"
  },
  "economía": {
    "ca": "economia",
    "en": "economy"
  },
  "adicional": {
    "ca": "addicional",
    "en": "additional"
  },
  "encargados": {
    "ca": "encargats",
    "en": "encarged"
  },
  "migración": {
    "ca": "migració",
    "en": "migration"
  },
  "grado": {
    "ca": "grat",
    "en": "gred"
  },
  "revocar": {
    "ca": "revocar",
    "en": "revoke"
  },
  "pulsa": {
    "ca": "prem",
    "en": "press"
  },
  "student": {
    "ca": "student",
    "en": "student"
  },
  "inteligentes": {
    "ca": "intel·ligents",
    "en": "smart"
  },
  "especial": {
    "ca": "especial",
    "en": "special"
  },
  "revolución": {
    "ca": "revolució",
    "en": "revolution"
  },
  "diseño": {
    "ca": "disseny",
    "en": "design"
  },
  "santuario": {
    "ca": "santuari",
    "en": "sanctuary"
  },
  "avatar": {
    "ca": "avatar",
    "en": "avatar"
  },
  "graduadas": {
    "ca": "graduades",
    "en": "graduated"
  },
  "responsable": {
    "ca": "responsable",
    "en": "responsible"
  },
  "aplicación": {
    "ca": "aplicació",
    "en": "application"
  },
  "paleta": {
    "ca": "paleta",
    "en": "palette"
  },
  "tarjeta": {
    "ca": "targeta",
    "en": "card"
  },
  "profundo": {
    "ca": "profund",
    "en": "deep"
  },
  "práctica": {
    "ca": "pràctica",
    "en": "practice"
  },
  "guiada": {
    "ca": "guiada",
    "en": "guided"
  },
  "tutores": {
    "ca": "tutors",
    "en": "tutors"
  },
  "célula": {
    "ca": "cèl·lula",
    "en": "cell"
  },
  "básica": {
    "ca": "bàsica",
    "en": "basic"
  },
  "registrada": {
    "ca": "registrada",
    "en": "registered"
  },
  "lista": {
    "ca": "llista",
    "en": "list"
  },
  "escolar": {
    "ca": "escolar",
    "en": "school"
  },
  "apelaciones": {
    "ca": "apelacions",
    "en": "apelations"
  },
  "teorema": {
    "ca": "teorema",
    "en": "theorem"
  },
  "pitágoras": {
    "ca": "pitàgores",
    "en": "pythagoras"
  },
  "newton": {
    "ca": "newton",
    "en": "newton"
  },
  "model": {
    "ca": "model",
    "en": "model"
  },
  "mantener": {
    "ca": "mantenir",
    "en": "maintain"
  },
  "riesgo": {
    "ca": "risc",
    "en": "risk"
  },
  "administración": {
    "ca": "administració",
    "en": "administration"
  },
  "integral": {
    "ca": "integral",
    "en": "integral"
  },
  "serena": {
    "ca": "serena",
    "en": "calm"
  },
  "bloque": {
    "ca": "bloc",
    "en": "block"
  },
  "guardados": {
    "ca": "desats",
    "en": "saved"
  },
  "correos": {
    "ca": "correus",
    "en": "emails"
  },
  "probar": {
    "ca": "provar",
    "en": "test"
  },
  "ejercicio": {
    "ca": "exercici",
    "en": "exercise"
  },
  "espectador": {
    "ca": "espectador",
    "en": "viewer"
  },
  "separación": {
    "ca": "separació",
    "en": "separation"
  },
  "encuesta": {
    "ca": "enquesta",
    "en": "poll"
  },
  "agenda": {
    "ca": "agenda",
    "en": "planner"
  },
  "baja": {
    "ca": "baixa",
    "en": "low"
  },
  "profesor": {
    "ca": "professor",
    "en": "teacher"
  },
  "moderadores": {
    "ca": "moderadors",
    "en": "moderators"
  },
  "recientes": {
    "ca": "recents",
    "en": "recent"
  },
  "dos": {
    "ca": "dos",
    "en": "two"
  },
  "requisitos": {
    "ca": "requisits",
    "en": "requirements"
  },
  "adicionales": {
    "ca": "addicionals",
    "en": "additional"
  },
  "colas": {
    "ca": "cues",
    "en": "queues"
  },
  "dayofweek": {
    "ca": "dayofweek",
    "en": "dayofweek"
  },
  "starttime": {
    "ca": "starttime",
    "en": "starttime"
  },
  "domicilio": {
    "ca": "domicili",
    "en": "address"
  },
  "configurar": {
    "ca": "configurar",
    "en": "configure"
  },
  "nocturno": {
    "ca": "nocturn",
    "en": "night"
  },
  "preparación": {
    "ca": "preparació",
    "en": "preparation"
  },
  "electrónico": {
    "ca": "electrònic",
    "en": "electronic"
  },
  "descarga": {
    "ca": "descarrega",
    "en": "download"
  },
  "adjuntos": {
    "ca": "adjunts",
    "en": "attachments"
  },
  "automático": {
    "ca": "automàtic",
    "en": "automatic"
  },
  "candidatura": {
    "ca": "candidatura",
    "en": "application"
  },
  "analógico": {
    "ca": "analògic",
    "en": "analog"
  },
  "recompensas": {
    "ca": "recompenses",
    "en": "rewards"
  },
  "usar": {
    "ca": "utilitzar",
    "en": "use"
  },
  "vídeo": {
    "ca": "vídeo",
    "en": "video"
  },
  "nuevos": {
    "ca": "nous",
    "en": "new"
  },
  "completada": {
    "ca": "completada",
    "en": "completed"
  },
  "claro": {
    "ca": "clar",
    "en": "clear"
  },
  "actualización": {
    "ca": "actualizació",
    "en": "actualization"
  },
  "dispositivo": {
    "ca": "dispositiu",
    "en": "device"
  },
  "marcar": {
    "ca": "marcar",
    "en": "mark"
  },
  "id": {
    "ca": "id",
    "en": "id"
  },
  "z": {
    "ca": "z",
    "en": "z"
  },
  "contraseña": {
    "ca": "contrasenya",
    "en": "password"
  },
  "votación": {
    "ca": "votació",
    "en": "votation"
  },
  "mínimo": {
    "ca": "mínim",
    "en": "minimum"
  },
  "ledger": {
    "ca": "ledger",
    "en": "ledger"
  },
  "correctas": {
    "ca": "correctes",
    "en": "correct"
  },
  "webrtc": {
    "ca": "webrtc",
    "en": "webrtc"
  },
  "restricción": {
    "ca": "restricció",
    "en": "restriction"
  },
  "colaborativos": {
    "ca": "colaboratius",
    "en": "colaboratives"
  },
  "temas": {
    "ca": "temes",
    "en": "topics"
  },
  "agregadas": {
    "ca": "agregadas",
    "en": "agregadas"
  },
  "permanente": {
    "ca": "permanent",
    "en": "permanent"
  },
  "texto": {
    "ca": "text",
    "en": "text"
  },
  "visible": {
    "ca": "visible",
    "en": "visible"
  },
  "ley": {
    "ca": "llei",
    "en": "law"
  },
  "acción": {
    "ca": "acció",
    "en": "action"
  },
  "geografía": {
    "ca": "geografia",
    "en": "geography"
  },
  "descripción": {
    "ca": "descripció",
    "en": "description"
  },
  "foto": {
    "ca": "foto",
    "en": "photo"
  },
  "incorrectas": {
    "ca": "incorrectes",
    "en": "incorrect"
  },
  "review": {
    "ca": "review",
    "en": "review"
  },
  "postulaciones": {
    "ca": "postulacions",
    "en": "applications"
  },
  "preguntar": {
    "ca": "preguntar",
    "en": "ask"
  },
  "ronda": {
    "ca": "ronda",
    "en": "round"
  },
  "falso": {
    "ca": "fals",
    "en": "false"
  },
  "reporte": {
    "ca": "informe",
    "en": "report"
  },
  "diaria": {
    "ca": "diària",
    "en": "daily"
  },
  "pausar": {
    "ca": "pausar",
    "en": "pause"
  },
  "logro": {
    "ca": "assoliment",
    "en": "achievement"
  },
  "espectadores": {
    "ca": "espectadors",
    "en": "viewers"
  },
  "completar": {
    "ca": "completar",
    "en": "complete"
  },
  "volver": {
    "ca": "tornar",
    "en": "return"
  },
  "salir": {
    "ca": "sortir",
    "en": "leave"
  },
  "latencia": {
    "ca": "latència",
    "en": "latence"
  },
  "final": {
    "ca": "final",
    "en": "final"
  },
  "cateto": {
    "ca": "catet",
    "en": "cathetus"
  },
  "adivina": {
    "ca": "endevina",
    "en": "guess"
  },
  "circuit": {
    "ca": "circuit",
    "en": "circuit"
  },
  "open": {
    "ca": "open",
    "en": "open"
  },
  "bonus": {
    "ca": "bonus",
    "en": "bonus"
  },
  "buscar": {
    "ca": "cercar",
    "en": "search"
  },
  "básico": {
    "ca": "bàsic",
    "en": "basic"
  },
  "guess": {
    "ca": "guess",
    "en": "guess"
  },
  "patrón": {
    "ca": "patró",
    "en": "pattern"
  },
  "despejar": {
    "ca": "aïllar",
    "en": "isolate"
  },
  "incógnita": {
    "ca": "incògnita",
    "en": "variable"
  },
  "igualdad": {
    "ca": "igualtat",
    "en": "equality"
  },
  "situaciones": {
    "ca": "situacions",
    "en": "situations"
  },
  "metales": {
    "ca": "metalls",
    "en": "metals"
  },
  "dibuja": {
    "ca": "dibuixa",
    "en": "draw"
  },
  "mientras": {
    "ca": "mentre",
    "en": "while"
  },
  "oculto": {
    "ca": "ocult",
    "en": "hidden"
  },
  "usando": {
    "ca": "utilitzant",
    "en": "using"
  },
  "nacionalidad": {
    "ca": "nacionalitat",
    "en": "nationality"
  },
  "posición": {
    "ca": "posició",
    "en": "position"
  },
  "clubes": {
    "ca": "clubs",
    "en": "clubs"
  },
  "resultados": {
    "ca": "resultats",
    "en": "results"
  },
  "calcula": {
    "ca": "calcula",
    "en": "calculate"
  },
  "perímetros": {
    "ca": "perímetres",
    "en": "perimeters"
  },
  "triángulos": {
    "ca": "triangles",
    "en": "triangles"
  },
  "rectángulos": {
    "ca": "rectangles",
    "en": "rectangles"
  },
  "descubre": {
    "ca": "descobreix",
    "en": "discover"
  },
  "país": {
    "ca": "país",
    "en": "country"
  },
  "capital": {
    "ca": "capital",
    "en": "capital"
  },
  "peticiones": {
    "ca": "peticions",
    "en": "requests"
  },
  "estándar": {
    "ca": "estàndard",
    "en": "standard"
  },
  "mover": {
    "ca": "moure",
    "en": "move"
  },
  "q": {
    "ca": "q",
    "en": "q"
  },
  "capturar": {
    "ca": "capturar",
    "en": "capture"
  },
  "globales": {
    "ca": "globals",
    "en": "global"
  },
  "avanzada": {
    "ca": "avançada",
    "en": "advanced"
  },
  "domina": {
    "ca": "domina",
    "en": "master"
  },
  "comprende": {
    "ca": "comprèn",
    "en": "understand"
  },
  "fuerza": {
    "ca": "força",
    "en": "force"
  },
  "neta": {
    "ca": "neta",
    "en": "net"
  },
  "europea": {
    "ca": "europea",
    "en": "european"
  },
  "principales": {
    "ca": "principals",
    "en": "main"
  },
  "caja": {
    "ca": "caixa",
    "en": "box"
  },
  "grid": {
    "ca": "grid",
    "en": "grid"
  },
  "magnitudes": {
    "ca": "magnituds",
    "en": "quantities"
  },
  "const": {
    "ca": "const",
    "en": "const"
  },
  "let": {
    "ca": "let",
    "en": "let"
  },
  "condicionales": {
    "ca": "condicionals",
    "en": "conditionals"
  },
  "bucles": {
    "ca": "bucles",
    "en": "loops"
  },
  "arrays": {
    "ca": "arrays",
    "en": "arrays"
  },
  "coeficiente": {
    "ca": "coeficient",
    "en": "coefficient"
  },
  "conectado": {
    "ca": "connectat",
    "en": "connected"
  },
  "silenciosa": {
    "ca": "silenciosa",
    "en": "silent"
  },
  "controla": {
    "ca": "controla",
    "en": "controls"
  },
  "expulsa": {
    "ca": "expulsa",
    "en": "kick"
  },
  "cierra": {
    "ca": "tanca",
    "en": "close"
  },
  "marcadores": {
    "ca": "marcadors",
    "en": "bookmarks"
  },
  "temporales": {
    "ca": "temporals",
    "en": "temporary"
  },
  "sido": {
    "ca": "estat",
    "en": "been"
  },
  "gestiona": {
    "ca": "gestiona",
    "en": "manages"
  },
  "monedas": {
    "ca": "monedes",
    "en": "coins"
  },
  "individual": {
    "ca": "individual",
    "en": "individual"
  },
  "disponibilidad": {
    "ca": "disponibilitat",
    "en": "disponibility"
  },
  "reproductor": {
    "ca": "reproductor",
    "en": "player"
  },
  "cronología": {
    "ca": "cronologia",
    "en": "timeline"
  },
  "2d": {
    "ca": "2d",
    "en": "2d"
  },
  "edita": {
    "ca": "edita",
    "en": "edit"
  },
  "modera": {
    "ca": "modera",
    "en": "moderates"
  },
  "banner": {
    "ca": "banner",
    "en": "banner"
  },
  "suscripciones": {
    "ca": "suscripcions",
    "en": "suscriptions"
  },
  "expiresat": {
    "ca": "expiresat",
    "en": "expiresat"
  },
  "gettime": {
    "ca": "gettime",
    "en": "gettime"
  },
  "próximos": {
    "ca": "pròxims",
    "en": "upcoming"
  },
  "normativa": {
    "ca": "normativa",
    "en": "regulations"
  },
  "asigna": {
    "ca": "assigna",
    "en": "assigns"
  },
  "grandes": {
    "ca": "grans",
    "en": "large"
  },
  "química": {
    "ca": "química",
    "en": "chemistry"
  },
  "física": {
    "ca": "física",
    "en": "physics"
  },
  "tiempos": {
    "ca": "temps",
    "en": "times"
  },
  "verbales": {
    "ca": "verbals",
    "en": "verbal"
  },
  "cursos": {
    "ca": "cursos",
    "en": "courses"
  },
  "recursos": {
    "ca": "recursos",
    "en": "resources"
  },
  "colaborativas": {
    "ca": "col·laboratives",
    "en": "collaborative"
  },
  "pruebas": {
    "ca": "proves",
    "en": "tests"
  },
  "instantáneas": {
    "ca": "instantànies",
    "en": "snapshots"
  },
  "desarrollo": {
    "ca": "desenvolupament",
    "en": "development"
  },
  "lógica": {
    "ca": "lògica",
    "en": "logic"
  },
  "programación": {
    "ca": "programació",
    "en": "programation"
  },
  "fundamentos": {
    "ca": "fonaments",
    "en": "fundamentals"
  },
  "álgebra": {
    "ca": "àlgebra",
    "en": "algebra"
  },
  "visual": {
    "ca": "visual",
    "en": "visual"
  },
  "errores": {
    "ca": "errors",
    "en": "errors"
  },
  "críticas": {
    "ca": "crítiques",
    "en": "critical"
  },
  "reacciones": {
    "ca": "reaccions",
    "en": "reactions"
  },
  "health": {
    "ca": "health",
    "en": "health"
  },
  "bloques": {
    "ca": "blocs",
    "en": "blocks"
  },
  "distracciones": {
    "ca": "distraccions",
    "en": "distractions"
  },
  "estudiar": {
    "ca": "estudiar",
    "en": "study"
  },
  "fieltro": {
    "ca": "feltre",
    "en": "felt"
  },
  "cuerdas": {
    "ca": "cordes",
    "en": "strings"
  },
  "relieve": {
    "ca": "relleu",
    "en": "relief"
  },
  "autonómicas": {
    "ca": "autonòmiques",
    "en": "regional"
  },
  "recibido": {
    "ca": "recibit",
    "en": "recibed"
  },
  "concurrencia": {
    "ca": "concurrència",
    "en": "concurrence"
  },
  "panel": {
    "ca": "panell",
    "en": "panel"
  },
  "tranquilo": {
    "ca": "tranquil",
    "en": "calm"
  },
  "colchón": {
    "ca": "matalàs",
    "en": "pad"
  },
  "metas": {
    "ca": "metes",
    "en": "goals"
  },
  "soluciones": {
    "ca": "solucions",
    "en": "solutions"
  },
  "infinitivo": {
    "ca": "infinitiu",
    "en": "infinitive"
  },
  "pulso": {
    "ca": "pols",
    "en": "pulse"
  },
  "resolver": {
    "ca": "resoldre",
    "en": "solve"
  },
  "operación": {
    "ca": "operació",
    "en": "operation"
  },
  "vuelve": {
    "ca": "torna",
    "en": "returns"
  },
  "conectar": {
    "ca": "connectar",
    "en": "connect"
  },
  "personas": {
    "ca": "persones",
    "en": "people"
  },
  "compartición": {
    "ca": "compartició",
    "en": "compartition"
  },
  "escalado": {
    "ca": "escalat",
    "en": "escaled"
  },
  "profesional": {
    "ca": "professional",
    "en": "professional"
  },
  "utilizamos": {
    "ca": "utilitzem",
    "en": "we use"
  },
  "publicidad": {
    "ca": "publicitat",
    "en": "publicity"
  },
  "calificaciones": {
    "ca": "calificacions",
    "en": "califications"
  },
  "rosa": {
    "ca": "rosa",
    "en": "pink"
  },
  "acordes": {
    "ca": "acords",
    "en": "chords"
  },
  "multi": {
    "ca": "multi",
    "en": "multi"
  },
  "versión": {
    "ca": "versió",
    "en": "version"
  },
  "persistente": {
    "ca": "persistent",
    "en": "persistent"
  },
  "encuestas": {
    "ca": "enquestes",
    "en": "polls"
  },
  "confidencialidad": {
    "ca": "confidencialitat",
    "en": "confidenciality"
  },
  "convocatoria": {
    "ca": "convocatòria",
    "en": "call"
  },
  "segundo": {
    "ca": "segon",
    "en": "second"
  },
  "rankings": {
    "ca": "rankings",
    "en": "rankings"
  },
  "lopdgdd": {
    "ca": "lopdgdd",
    "en": "lopdgdd"
  },
  "approved": {
    "ca": "approved",
    "en": "approved"
  },
  "estimada": {
    "ca": "estimada",
    "en": "upheld"
  },
  "restaurar": {
    "ca": "restaurar",
    "en": "restore"
  },
  "conservados": {
    "ca": "conservats",
    "en": "conserved"
  },
  "intelectual": {
    "ca": "intel·lectual",
    "en": "intellectual"
  },
  "autor": {
    "ca": "autor",
    "en": "author"
  },
  "inversa": {
    "ca": "inversa",
    "en": "inverse"
  },
  "estás": {
    "ca": "estàs",
    "en": "you are"
  },
  "transparencia": {
    "ca": "transparència",
    "en": "transparence"
  },
  "guerras": {
    "ca": "guerres",
    "en": "wars"
  },
  "semántica": {
    "ca": "semàntica",
    "en": "semantic"
  },
  "adaptable": {
    "ca": "adaptable",
    "en": "adaptable"
  },
  "transferencias": {
    "ca": "transferències",
    "en": "transferences"
  },
  "ligera": {
    "ca": "lleugera",
    "en": "light"
  },
  "exterior": {
    "ca": "exterior",
    "en": "external"
  },
  "organización": {
    "ca": "organizació",
    "en": "organization"
  },
  "gratuita": {
    "ca": "gratuïta",
    "en": "free"
  },
  "cosmética": {
    "ca": "cosmètica",
    "en": "cosmetic"
  },
  "elementos": {
    "ca": "elements",
    "en": "items"
  },
  "rachas": {
    "ca": "ratxes",
    "en": "streaks"
  },
  "basadas": {
    "ca": "basades",
    "en": "based"
  },
  "borde": {
    "ca": "vora",
    "en": "border"
  },
  "definitiva": {
    "ca": "definitiva",
    "en": "final"
  },
  "américa": {
    "ca": "amèrica",
    "en": "americas"
  },
  "asia": {
    "ca": "àsia",
    "en": "asia"
  },
  "agua": {
    "ca": "aigua",
    "en": "water"
  },
  "montaña": {
    "ca": "muntanya",
    "en": "mountain"
  },
  "ejecutar": {
    "ca": "executar",
    "en": "run"
  },
  "preparado": {
    "ca": "preparat",
    "en": "prepared"
  },
  "bases": {
    "ca": "bases",
    "en": "rules"
  },
  "jurídicas": {
    "ca": "jurídiques",
    "en": "legal"
  },
  "escala": {
    "ca": "escala",
    "en": "scale"
  },
  "graduada": {
    "ca": "graduada",
    "en": "graduated"
  },
  "rejected": {
    "ca": "rejected",
    "en": "rejected"
  },
  "graves": {
    "ca": "greus",
    "en": "severe"
  },
  "cms": {
    "ca": "cms",
    "en": "cms"
  },
  "generado": {
    "ca": "generat",
    "en": "genered"
  },
  "alcance": {
    "ca": "abast",
    "en": "scope"
  },
  "planas": {
    "ca": "planes",
    "en": "flat"
  },
  "renovación": {
    "ca": "renovació",
    "en": "renovation"
  },
  "decoración": {
    "ca": "decoració",
    "en": "decoration"
  },
  "razón": {
    "ca": "raó",
    "en": "reason"
  },
  "distintivo": {
    "ca": "distintiu",
    "en": "distintive"
  },
  "analítica": {
    "ca": "analítica",
    "en": "analytics"
  },
  "pii": {
    "ca": "pii",
    "en": "pii"
  },
  "ningún": {
    "ca": "cap",
    "en": "no"
  },
  "documentos": {
    "ca": "documents",
    "en": "documents"
  },
  "void": {
    "ca": "void",
    "en": "void"
  },
  "lienzo": {
    "ca": "llenç",
    "en": "canvas"
  },
  "sincronizar": {
    "ca": "sincronitzar",
    "en": "sync"
  },
  "balanza": {
    "ca": "balança",
    "en": "scale"
  },
  "globalmente": {
    "ca": "globalment",
    "en": "globally"
  },
  "superior": {
    "ca": "superior",
    "en": "upper"
  },
  "corto": {
    "ca": "curt",
    "en": "short"
  },
  "registra": {
    "ca": "registra",
    "en": "record"
  },
  "capacidades": {
    "ca": "capacitats",
    "en": "capacities"
  },
  "solapamiento": {
    "ca": "solapament",
    "en": "overlap"
  },
  "ámbito": {
    "ca": "àmbit",
    "en": "scope"
  },
  "colaborativo": {
    "ca": "col·laboratiu",
    "en": "collaborative"
  },
  "anónima": {
    "ca": "anònima",
    "en": "anonymous"
  },
  "consentimiento": {
    "ca": "consentiment",
    "en": "consent"
  },
  "crecimiento": {
    "ca": "creixement",
    "en": "growth"
  },
  "puede": {
    "ca": "pot",
    "en": "can"
  },
  "periodo": {
    "ca": "període",
    "en": "period"
  },
  "bloqueada": {
    "ca": "bloquejada",
    "en": "blocked"
  },
  "vida": {
    "ca": "vida",
    "en": "life"
  },
  "representa": {
    "ca": "representa",
    "en": "plots"
  },
  "tormenta": {
    "ca": "tempesta",
    "en": "storm"
  },
  "lejana": {
    "ca": "llunyana",
    "en": "distant"
  },
  "router": {
    "ca": "router",
    "en": "router"
  },
  "draft": {
    "ca": "draft",
    "en": "draft"
  },
  "recibidas": {
    "ca": "rebudes",
    "en": "received"
  },
  "ubicaciones": {
    "ca": "ubicacions",
    "en": "ubications"
  },
  "espacios": {
    "ca": "espais",
    "en": "spaces"
  },
  "luminoso": {
    "ca": "luminós",
    "en": "luminous"
  },
  "resúmenes": {
    "ca": "resums",
    "en": "summaries"
  },
  "criterios": {
    "ca": "criteris",
    "en": "criteria"
  },
  "visibles": {
    "ca": "visibles",
    "en": "visible"
  },
  "generando": {
    "ca": "generant",
    "en": "generating"
  },
  "definiciones": {
    "ca": "definicions",
    "en": "definitions"
  },
  "fórmulas": {
    "ca": "fórmules",
    "en": "formulas"
  },
  "tienes": {
    "ca": "tens",
    "en": "you have"
  },
  "creados": {
    "ca": "creats",
    "en": "created"
  },
  "españa": {
    "ca": "espanya",
    "en": "spain"
  },
  "edades": {
    "ca": "edats",
    "en": "ages"
  },
  "únete": {
    "ca": "uneix-te",
    "en": "join"
  },
  "cálida": {
    "ca": "càlida",
    "en": "warm"
  },
  "ámbar": {
    "ca": "ambre",
    "en": "amber"
  },
  "cuidado": {
    "ca": "cuidat",
    "en": "cuided"
  },
  "dorado": {
    "ca": "dorat",
    "en": "dored"
  },
  "materia": {
    "ca": "matèria",
    "en": "subject"
  },
  "chimenea": {
    "ca": "xemeneia",
    "en": "fireplace"
  },
  "redacta": {
    "ca": "redacta",
    "en": "write"
  },
  "continuar": {
    "ca": "continuar",
    "en": "continue"
  },
  "marco": {
    "ca": "marc",
    "en": "frame"
  },
  "violeta": {
    "ca": "violeta",
    "en": "violet"
  },
  "checklist": {
    "ca": "checklist",
    "en": "checklist"
  },
  "ollama": {
    "ca": "ollama",
    "en": "ollama"
  },
  "rúbrica": {
    "ca": "rúbrica",
    "en": "rubric"
  },
  "elige": {
    "ca": "tria",
    "en": "choose"
  },
  "informativo": {
    "ca": "informatiu",
    "en": "informative"
  },
  "sugerencias": {
    "ca": "sugerències",
    "en": "sugerences"
  },
  "alcances": {
    "ca": "abasts",
    "en": "scopes"
  },
  "condiciones": {
    "ca": "condicions",
    "en": "conditions"
  },
  "esquema": {
    "ca": "esquema",
    "en": "outline"
  },
  "javascript": {
    "ca": "javascript",
    "en": "javascript"
  },
  "listos": {
    "ca": "a punt",
    "en": "ready"
  },
  "alerta": {
    "ca": "alerta",
    "en": "alert"
  },
  "mapa": {
    "ca": "mapa",
    "en": "map"
  },
  "mental": {
    "ca": "mental",
    "en": "mind"
  },
  "preparar": {
    "ca": "preparar",
    "en": "prepare"
  },
  "detectado": {
    "ca": "detectat",
    "en": "detected"
  },
  "seguimiento": {
    "ca": "seguiment",
    "en": "tracking"
  },
  "synth": {
    "ca": "synth",
    "en": "synth"
  },
  "infracción": {
    "ca": "infracció",
    "en": "infraction"
  },
  "leve": {
    "ca": "lleu",
    "en": "mild"
  },
  "crítica": {
    "ca": "crítica",
    "en": "critical"
  },
  "siglos": {
    "ca": "segles",
    "en": "centuries"
  },
  "xix": {
    "ca": "xix",
    "en": "xix"
  },
  "xx": {
    "ca": "xx",
    "en": "xx"
  },
  "minimalista": {
    "ca": "minimalista",
    "en": "minimalist"
  },
  "término": {
    "ca": "terme",
    "en": "term"
  },
  "filtrar": {
    "ca": "filtrar",
    "en": "filter"
  },
  "completed": {
    "ca": "completed",
    "en": "completed"
  },
  "importante": {
    "ca": "important",
    "en": "important"
  },
  "planificación": {
    "ca": "planificació",
    "en": "planification"
  },
  "rechazar": {
    "ca": "rebutjar",
    "en": "decline"
  },
  "radar": {
    "ca": "radar",
    "en": "radar"
  },
  "ingresos": {
    "ca": "ingressos",
    "en": "revenue"
  },
  "desbloqueado": {
    "ca": "desbloqueat",
    "en": "desbloqueed"
  },
  "instalada": {
    "ca": "instal·lada",
    "en": "installed"
  },
  "emergentes": {
    "ca": "emergents",
    "en": "pop-up"
  },
  "inteligente": {
    "ca": "intel·ligent",
    "en": "smart"
  },
  "corta": {
    "ca": "curta",
    "en": "short"
  },
  "guarda": {
    "ca": "desa",
    "en": "save"
  },
  "ocultas": {
    "ca": "ocultes",
    "en": "hidden"
  },
  "reacción": {
    "ca": "reacció",
    "en": "reaction"
  },
  "invitar": {
    "ca": "convidar",
    "en": "invite"
  },
  "decisión": {
    "ca": "decisió",
    "en": "decision"
  },
  "motivada": {
    "ca": "motivada",
    "en": "reasoned"
  },
  "suscripción": {
    "ca": "suscripció",
    "en": "suscription"
  },
  "ambient": {
    "ca": "ambient",
    "en": "ambient"
  },
  "polar": {
    "ca": "polar",
    "en": "polar"
  },
  "arroyo": {
    "ca": "rierol",
    "en": "stream"
  },
  "recordar": {
    "ca": "recordar",
    "en": "remember"
  },
  "auditable": {
    "ca": "auditable",
    "en": "auditable"
  },
  "trámite": {
    "ca": "tràmit",
    "en": "process"
  },
  "candidato": {
    "ca": "candidat",
    "en": "candidate"
  },
  "gráfica": {
    "ca": "gràfica",
    "en": "chart"
  },
  "excepcional": {
    "ca": "excepcional",
    "en": "exceptional"
  },
  "google": {
    "ca": "google",
    "en": "google"
  },
  "chrome": {
    "ca": "chrome",
    "en": "chrome"
  },
  "edge": {
    "ca": "edge",
    "en": "edge"
  },
  "resueltos": {
    "ca": "resolts",
    "en": "resolved"
  },
  "seleccionar": {
    "ca": "seleccionar",
    "en": "select"
  },
  "habilitada": {
    "ca": "habilitada",
    "en": "enabled"
  },
  "capas": {
    "ca": "capes",
    "en": "layers"
  },
  "ficha": {
    "ca": "fitxa",
    "en": "card"
  },
  "aleatorio": {
    "ca": "aleatori",
    "en": "random"
  },
  "intento": {
    "ca": "intent",
    "en": "attempt"
  },
  "png": {
    "ca": "png",
    "en": "png"
  },
  "jpg": {
    "ca": "jpg",
    "en": "jpg"
  },
  "webp": {
    "ca": "webp",
    "en": "webp"
  },
  "mb": {
    "ca": "mb",
    "en": "mb"
  },
  "publicado": {
    "ca": "publicat",
    "en": "publiced"
  },
  "pestaña": {
    "ca": "pestanya",
    "en": "tab"
  },
  "constitución": {
    "ca": "constitució",
    "en": "constitution"
  },
  "explorar": {
    "ca": "explorar",
    "en": "explore"
  },
  "dashboard": {
    "ca": "dashboard",
    "en": "dashboard"
  },
  "semántico": {
    "ca": "semàntic",
    "en": "semantic"
  },
  "moderno": {
    "ca": "modern",
    "en": "modern"
  },
  "aprobar": {
    "ca": "aprovar",
    "en": "approve"
  },
  "suspender": {
    "ca": "suspendre",
    "en": "suspend"
  },
  "inicial": {
    "ca": "inicial",
    "en": "initial"
  },
  "planificar": {
    "ca": "planificar",
    "en": "plan"
  },
  "published": {
    "ca": "published",
    "en": "published"
  },
  "presentación": {
    "ca": "presentació",
    "en": "presentation"
  },
  "brisa": {
    "ca": "brisa",
    "en": "breeze"
  },
  "personalizado": {
    "ca": "personalizat",
    "en": "personalized"
  },
  "cámara": {
    "ca": "càmera",
    "en": "camera"
  },
  "under": {
    "ca": "under",
    "en": "under"
  },
  "android": {
    "ca": "android",
    "en": "android"
  },
  "ventana": {
    "ca": "finestra",
    "en": "window"
  },
  "tope": {
    "ca": "topall",
    "en": "cap"
  },
  "versiones": {
    "ca": "versions",
    "en": "versions"
  },
  "habilitado": {
    "ca": "habilitat",
    "en": "habilited"
  },
  "modal": {
    "ca": "modal",
    "en": "modal"
  },
  "bandeja": {
    "ca": "safata",
    "en": "inbox"
  },
  "entregar": {
    "ca": "lliurar",
    "en": "submit"
  },
  "miembros": {
    "ca": "membres",
    "en": "members"
  },
  "iphone": {
    "ca": "iphone",
    "en": "iphone"
  },
  "ipad": {
    "ca": "ipad",
    "en": "ipad"
  },
  "safari": {
    "ca": "safari",
    "en": "safari"
  },
  "creando": {
    "ca": "creant",
    "en": "creating"
  },
  "realista": {
    "ca": "realista",
    "en": "realistic"
  },
  "comprobación": {
    "ca": "comprovació",
    "en": "check"
  },
  "raíz": {
    "ca": "arrel",
    "en": "root"
  },
  "startmin": {
    "ca": "startmin",
    "en": "startmin"
  },
  "nowminutes": {
    "ca": "nowminutes",
    "en": "nowminutes"
  },
  "multiplicador": {
    "ca": "multiplicador",
    "en": "multiplier"
  },
  "medio": {
    "ca": "mitjà",
    "en": "medium"
  },
  "preparando": {
    "ca": "preparant",
    "en": "preparing"
  },
  "seguro": {
    "ca": "segur",
    "en": "safe"
  },
  "classroom": {
    "ca": "classroom",
    "en": "classroom"
  },
  "completados": {
    "ca": "completats",
    "en": "completed"
  },
  "banco": {
    "ca": "banc",
    "en": "bank"
  },
  "calcular": {
    "ca": "calcular",
    "en": "calculate"
  },
  "intermedias": {
    "ca": "intermèdies",
    "en": "intermediate"
  },
  "radius": {
    "ca": "radius",
    "en": "radius"
  },
  "explicar": {
    "ca": "explicar",
    "en": "explain"
  },
  "backups": {
    "ca": "backups",
    "en": "backups"
  },
  "directo": {
    "ca": "directe",
    "en": "live"
  },
  "completo": {
    "ca": "complet",
    "en": "full"
  },
  "hábitos": {
    "ca": "hàbits",
    "en": "habits"
  },
  "primaria": {
    "ca": "primària",
    "en": "primary"
  },
  "universidad": {
    "ca": "universitat",
    "en": "university"
  },
  "sfx": {
    "ca": "sfx",
    "en": "sfx"
  },
  "recordatorio": {
    "ca": "recordatori",
    "en": "reminder"
  },
  "pending": {
    "ca": "pending",
    "en": "pending"
  },
  "equilibrado": {
    "ca": "equilibrat",
    "en": "equilibred"
  },
  "administrador": {
    "ca": "administrador",
    "en": "administrator"
  },
  "prioridades": {
    "ca": "prioritats",
    "en": "priorities"
  },
  "30d": {
    "ca": "30d",
    "en": "30d"
  },
  "interactiva": {
    "ca": "interactiva",
    "en": "interactive"
  },
  "conceptos": {
    "ca": "conceptes",
    "en": "concepts"
  },
  "neuro": {
    "ca": "neuro",
    "en": "neuro"
  },
  "binaural": {
    "ca": "binaural",
    "en": "binaural"
  },
  "victorias": {
    "ca": "victòries",
    "en": "wins"
  },
  "finalizar": {
    "ca": "finalitzar",
    "en": "finish"
  },
  "varios": {
    "ca": "diversos",
    "en": "multiple"
  },
  "asignar": {
    "ca": "assignar",
    "en": "assign"
  },
  "colaborativa": {
    "ca": "col·laborativa",
    "en": "collaborative"
  },
  "motivación": {
    "ca": "motivació",
    "en": "motivation"
  },
  "hipotenusa": {
    "ca": "hipotenusa",
    "en": "hypotenuse"
  },
  "productividad": {
    "ca": "productivitat",
    "en": "productivity"
  },
  "ios": {
    "ca": "ios",
    "en": "ios"
  },
  "out": {
    "ca": "out",
    "en": "out"
  },
  "índice": {
    "ca": "índex",
    "en": "index"
  },
  "minijuego": {
    "ca": "minijoc",
    "en": "minigame"
  },
  "fotografiar": {
    "ca": "fotografiar",
    "en": "photograph"
  },
  "unión": {
    "ca": "unió",
    "en": "union"
  },
  "nocturna": {
    "ca": "nocturna",
    "en": "night"
  },
  "cálido": {
    "ca": "cálit",
    "en": "cáled"
  },
  "estimado": {
    "ca": "estimat",
    "en": "estimed"
  },
  "7d": {
    "ca": "7d",
    "en": "7d"
  },
  "mvp": {
    "ca": "mvp",
    "en": "mvp"
  },
  "mazo": {
    "ca": "joc",
    "en": "deck"
  },
  "limpiar": {
    "ca": "netejar",
    "en": "clear"
  },
  "previa": {
    "ca": "prèvia",
    "en": "preview"
  },
  "estados": {
    "ca": "estats",
    "en": "statuses"
  },
  "nif": {
    "ca": "nif",
    "en": "nif"
  },
  "cif": {
    "ca": "cif",
    "en": "cif"
  },
  "urgente": {
    "ca": "urgent",
    "en": "urgent"
  },
  "verdadero": {
    "ca": "veritable",
    "en": "true"
  },
  "chats": {
    "ca": "chats",
    "en": "chats"
  },
  "reintentar": {
    "ca": "tornar-ho a provar",
    "en": "retry"
  },
  "unirse": {
    "ca": "unir-se",
    "en": "join"
  },
  "reanudar": {
    "ca": "reprendre",
    "en": "resume"
  },
  "misión": {
    "ca": "missió",
    "en": "mission"
  },
  "volumen": {
    "ca": "volum",
    "en": "volume"
  },
  "intermedio": {
    "ca": "intermedi",
    "en": "intermediate"
  },
  "expediente": {
    "ca": "expedient",
    "en": "record"
  },
  "verdad": {
    "ca": "veritat",
    "en": "truth"
  },
  "mentira": {
    "ca": "mentida",
    "en": "lie"
  },
  "fiscal": {
    "ca": "fiscal",
    "en": "fiscal"
  },
  "temporada": {
    "ca": "temporada",
    "en": "season"
  },
  "mult": {
    "ca": "mult",
    "en": "mult"
  },
  "readmitir": {
    "ca": "readmetre",
    "en": "readmit"
  },
  "girar": {
    "ca": "girar",
    "en": "flip"
  },
  "paused": {
    "ca": "paused",
    "en": "paused"
  },
  "avanzado": {
    "ca": "avançat",
    "en": "advanced"
  },
  "destino": {
    "ca": "destí",
    "en": "destination"
  },
  "min": {
    "ca": "min",
    "en": "min"
  },
  "mosaico": {
    "ca": "mosaic",
    "en": "grid"
  },
  "info": {
    "ca": "info",
    "en": "info"
  },
  "mvps": {
    "ca": "mvps",
    "en": "mvps"
  },
  "últimas": {
    "ca": "darreres",
    "en": "last"
  },
  "obligatoria": {
    "ca": "obligatòria",
    "en": "required"
  },
  "breve": {
    "ca": "breu",
    "en": "brief"
  },
  "rango": {
    "ca": "rang",
    "en": "rank"
  },
  "vista": {
    "ca": "vista",
    "en": "view"
  },
  "idiomas": {
    "ca": "idiomes",
    "en": "languages"
  },
  "k": {
    "ca": "k",
    "en": "k"
  },
  "fps": {
    "ca": "fps",
    "en": "fps"
  },
  "h": {
    "ca": "h",
    "en": "h"
  },
  "español": {
    "ca": "espanyol",
    "en": "spanish"
  },
  "catalán": {
    "ca": "català",
    "en": "catalan"
  },
  "amigo": {
    "ca": "amic",
    "en": "friend"
  },
  "aforo": {
    "ca": "aforament",
    "en": "capacity"
  },
  "empezar": {
    "ca": "començar",
    "en": "begin"
  },
  "match": {
    "ca": "match",
    "en": "match"
  },
  "game": {
    "ca": "game",
    "en": "game"
  },
  "archivo": {
    "ca": "fitxer",
    "en": "file"
  },
  "leyenda": {
    "ca": "llegenda",
    "en": "legend"
  },
  "now": {
    "ca": "now",
    "en": "now"
  },
  "aprende": {
    "ca": "aprèn",
    "en": "learn"
  },
  "manteniendo": {
    "ca": "mantenint",
    "en": "maintaining"
  },
  "equilibrio": {
    "ca": "equilibri",
    "en": "balance"
  },
  "comprueba": {
    "ca": "comprova",
    "en": "check"
  },
  "vota": {
    "ca": "vota",
    "en": "vote"
  },
  "compañero": {
    "ca": "company",
    "en": "classmate"
  },
  "encaja": {
    "ca": "encaixa",
    "en": "fits"
  },
  "divertidas": {
    "ca": "divertides",
    "en": "fun"
  },
  "sanas": {
    "ca": "sanes",
    "en": "healthy"
  },
  "cotidianas": {
    "ca": "quotidianes",
    "en": "everyday"
  },
  "explora": {
    "ca": "explora",
    "en": "explore"
  },
  "periodos": {
    "ca": "períodes",
    "en": "periods"
  },
  "propiedades": {
    "ca": "propietats",
    "en": "properties"
  },
  "gases": {
    "ca": "gasos",
    "en": "gases"
  },
  "nobles": {
    "ca": "nobles",
    "en": "noble"
  },
  "resto": {
    "ca": "resta",
    "en": "rest"
  },
  "intenta": {
    "ca": "intenta",
    "en": "tries"
  },
  "adivinarla": {
    "ca": "endevinar-la",
    "en": "guess it"
  },
  "acabe": {
    "ca": "acabi",
    "en": "ends"
  },
  "identifica": {
    "ca": "identifica",
    "en": "identify"
  },
  "futbolista": {
    "ca": "futbolista",
    "en": "footballer"
  },
  "ligas": {
    "ca": "lligues",
    "en": "leagues"
  },
  "integraciones": {
    "ca": "integracions",
    "en": "integrations"
  },
  "parte": {
    "ca": "part",
    "en": "part"
  },
  "históricos": {
    "ca": "històrics",
    "en": "historical"
  },
  "conservar": {
    "ca": "conservar",
    "en": "preserve"
  },
  "hipotenusas": {
    "ca": "hipotenuses",
    "en": "hypotenuses"
  },
  "catetos": {
    "ca": "catets",
    "en": "catheti"
  },
  "círculos": {
    "ca": "cercles",
    "en": "circles"
  },
  "diagramas": {
    "ca": "diagrames",
    "en": "diagrams"
  },
  "visuales": {
    "ca": "visuals",
    "en": "visual"
  },
  "partir": {
    "ca": "partir",
    "en": "split"
  },
  "geográficas": {
    "ca": "geogràfiques",
    "en": "geographic"
  },
  "nuevas": {
    "ca": "noves",
    "en": "new"
  },
  "supera": {
    "ca": "supera",
    "en": "exceeds"
  },
  "wasd": {
    "ca": "wasd",
    "en": "wasd"
  },
  "saltar": {
    "ca": "saltar",
    "en": "jump"
  },
  "shift": {
    "ca": "shift",
    "en": "shift"
  },
  "correr": {
    "ca": "córrer",
    "en": "run"
  },
  "transformarse": {
    "ca": "transformar-se",
    "en": "transform"
  },
  "habilidad": {
    "ca": "habilitat",
    "en": "hability"
  },
  "buscador": {
    "ca": "cercador",
    "en": "seeker"
  },
  "operativa": {
    "ca": "operativa",
    "en": "operational"
  },
  "formas": {
    "ca": "formes",
    "en": "forms"
  },
  "frecuentes": {
    "ca": "freqüents",
    "en": "frequent"
  },
  "repasa": {
    "ca": "repassa",
    "en": "review"
  },
  "ciudades": {
    "ca": "ciutats",
    "en": "cities"
  },
  "sedes": {
    "ca": "seus",
    "en": "headquarters"
  },
  "institucionales": {
    "ca": "institucionals",
    "en": "institutional"
  },
  "rectilíneo": {
    "ca": "rectilini",
    "en": "rectilinear"
  },
  "uniforme": {
    "ca": "uniforme",
    "en": "uniform"
  },
  "f": {
    "ca": "f",
    "en": "f"
  },
  "m": {
    "ca": "m",
    "en": "m"
  },
  "transformaciones": {
    "ca": "transformacions",
    "en": "transformations"
  },
  "tecnológicas": {
    "ca": "tecnològiques",
    "en": "technological"
  },
  "construcción": {
    "ca": "construcció",
    "en": "construction"
  },
  "democrática": {
    "ca": "democràtica",
    "en": "democratic"
  },
  "distingue": {
    "ca": "distingeix",
    "en": "distinguish"
  },
  "células": {
    "ca": "cèl·lules",
    "en": "cells"
  },
  "procariotas": {
    "ca": "procariotes",
    "en": "prokaryotes"
  },
  "eucariotas": {
    "ca": "eucariotes",
    "en": "eukaryotes"
  },
  "páginas": {
    "ca": "pàgines",
    "en": "pages"
  },
  "accesibles": {
    "ca": "accessibles",
    "en": "accessible"
  },
  "etiquetas": {
    "ca": "etiquetes",
    "en": "tags"
  },
  "semánticas": {
    "ca": "semàntiques",
    "en": "semantic"
  },
  "descuentos": {
    "ca": "descomptes",
    "en": "discounts"
  },
  "aumentos": {
    "ca": "augments",
    "en": "increases"
  },
  "porcentuales": {
    "ca": "percentuals",
    "en": "percentage"
  },
  "inversamente": {
    "ca": "inversament",
    "en": "inversaly"
  },
  "primero": {
    "ca": "primer",
    "en": "first"
  },
  "agrupar": {
    "ca": "agrupar",
    "en": "group"
  },
  "semejantes": {
    "ca": "semblants",
    "en": "similar"
  },
  "conflictivos": {
    "ca": "conflictius",
    "en": "troublemakers"
  },
  "instante": {
    "ca": "instant",
    "en": "instant"
  },
  "verbal": {
    "ca": "verbal",
    "en": "verbal"
  },
  "confirmo": {
    "ca": "confirmo",
    "en": "I confirm"
  },
  "tarifas": {
    "ca": "tarifes",
    "en": "rates"
  },
  "factores": {
    "ca": "factors",
    "en": "factors"
  },
  "han": {
    "ca": "han",
    "en": "have"
  },
  "verificados": {
    "ca": "verificats",
    "en": "verificed"
  },
  "cuentas": {
    "ca": "comptes",
    "en": "accounts"
  },
  "contraseñas": {
    "ca": "contrasenyes",
    "en": "passwords"
  },
  "expulsiones": {
    "ca": "expulsions",
    "en": "kicks"
  },
  "administra": {
    "ca": "administra",
    "en": "manages"
  },
  "emisoras": {
    "ca": "emissores",
    "en": "stations"
  },
  "ambientales": {
    "ca": "ambientals",
    "en": "ambient"
  },
  "envía": {
    "ca": "envia",
    "en": "send"
  },
  "modales": {
    "ca": "modales",
    "en": "modales"
  },
  "concretos": {
    "ca": "concrets",
    "en": "specific"
  },
  "confirmación": {
    "ca": "confirmació",
    "en": "confirmation"
  },
  "cuadráticas": {
    "ca": "quadràtiques",
    "en": "quadratic"
  },
  "incompletas": {
    "ca": "incompletes",
    "en": "incomplete"
  },
  "invención": {
    "ca": "invenció",
    "en": "invention"
  },
  "escritura": {
    "ca": "escriptura",
    "en": "writing"
  },
  "configura": {
    "ca": "configura",
    "en": "configure"
  },
  "telemetría": {
    "ca": "telemetria",
    "en": "telemetry"
  },
  "quick": {
    "ca": "quick",
    "en": "quick"
  },
  "switch": {
    "ca": "switch",
    "en": "switch"
  },
  "tiene": {
    "ca": "té",
    "en": "has"
  },
  "borrar": {
    "ca": "esborrar",
    "en": "delete"
  },
  "artículos": {
    "ca": "articles",
    "en": "articles"
  },
  "diarias": {
    "ca": "diàries",
    "en": "daily"
  },
  "semanales": {
    "ca": "setmanals",
    "en": "weekly"
  },
  "inspecciona": {
    "ca": "inspecciona",
    "en": "inspect"
  },
  "desactiva": {
    "ca": "desactiva",
    "en": "disable"
  },
  "marca": {
    "ca": "marca",
    "en": "marca"
  },
  "supervisa": {
    "ca": "supervisa",
    "en": "monitor"
  },
  "readmite": {
    "ca": "readmet",
    "en": "readmits"
  },
  "expulsados": {
    "ca": "expulsats",
    "en": "kicked"
  },
  "difusiones": {
    "ca": "difusions",
    "en": "broadcasts"
  },
  "multicanal": {
    "ca": "multicanal",
    "en": "multichannel"
  },
  "reintentos": {
    "ca": "reintents",
    "en": "retries"
  },
  "smtp": {
    "ca": "smtp",
    "en": "smtp"
  },
  "resend": {
    "ca": "resend",
    "en": "resend"
  },
  "storagemode": {
    "ca": "storagemode",
    "en": "storagemode"
  },
  "temporary": {
    "ca": "temporary",
    "en": "temporary"
  },
  "websockets": {
    "ca": "websockets",
    "en": "websockets"
  },
  "atiende": {
    "ca": "atén",
    "en": "handles"
  },
  "internos": {
    "ca": "interns",
    "en": "internal"
  },
  "responde": {
    "ca": "respon",
    "en": "answer"
  },
  "responsables": {
    "ca": "responsables",
    "en": "in charge"
  },
  "abre": {
    "ca": "obre",
    "en": "open"
  },
  "directas": {
    "ca": "directes",
    "en": "direct"
  },
  "etapas": {
    "ca": "etapes",
    "en": "stages"
  },
  "procesos": {
    "ca": "processos",
    "en": "processes"
  },
  "contemporáneos": {
    "ca": "contemporanis",
    "en": "contemporary"
  },
  "celular": {
    "ca": "cel·lular",
    "en": "cellular"
  },
  "fundamentales": {
    "ca": "fundamentales",
    "en": "fundamentales"
  },
  "gramática": {
    "ca": "gramàtica",
    "en": "grammar"
  },
  "inglesa": {
    "ca": "anglesa",
    "en": "english"
  },
  "esencial": {
    "ca": "essencial",
    "en": "essential"
  },
  "didácticos": {
    "ca": "didàctics",
    "en": "educational"
  },
  "academia": {
    "ca": "acadèmia",
    "en": "academy"
  },
  "prompts": {
    "ca": "prompts",
    "en": "prompts"
  },
  "cuotas": {
    "ca": "quotes",
    "en": "quotas"
  },
  "asistente": {
    "ca": "assistent",
    "en": "assistant"
  },
  "relevante": {
    "ca": "relevante",
    "en": "relevante"
  },
  "indica": {
    "ca": "indica",
    "en": "specify"
  },
  "respaldo": {
    "ca": "respatller",
    "en": "fallback"
  },
  "digitales": {
    "ca": "digitales",
    "en": "digitales"
  },
  "cálculo": {
    "ca": "càlcul",
    "en": "calculus"
  },
  "aplicado": {
    "ca": "aplicat",
    "en": "apliced"
  },
  "administrativas": {
    "ca": "administratives",
    "en": "administrative"
  },
  "histórico": {
    "ca": "històric",
    "en": "historical"
  },
  "inspecciones": {
    "ca": "inspeccions",
    "en": "inspections"
  },
  "textos": {
    "ca": "textos",
    "en": "texts"
  },
  "consentimientos": {
    "ca": "consents",
    "en": "consents"
  },
  "exportaciones": {
    "ca": "exportacions",
    "en": "exportations"
  },
  "comunicaciones": {
    "ca": "comunicacions",
    "en": "comunications"
  },
  "resuelve": {
    "ca": "resol",
    "en": "solve"
  },
  "fija": {
    "ca": "fija",
    "en": "fija"
  },
  "revisa": {
    "ca": "revisa",
    "en": "review"
  },
  "rbac": {
    "ca": "rbac",
    "en": "rbac"
  },
  "privilegios": {
    "ca": "privilegis",
    "en": "privileges"
  },
  "partes": {
    "ca": "parts",
    "en": "parts"
  },
  "legibles": {
    "ca": "llegibles",
    "en": "readable"
  },
  "dudosas": {
    "ca": "dudoses",
    "en": "dudous"
  },
  "detectadas": {
    "ca": "detectades",
    "en": "detected"
  },
  "revísalas": {
    "ca": "revísalas",
    "en": "revísalas"
  },
  "evalúa": {
    "ca": "avalua",
    "en": "evaluate"
  },
  "gateway": {
    "ca": "gateway",
    "en": "gateway"
  },
  "queue": {
    "ca": "queue",
    "en": "queue"
  },
  "academic": {
    "ca": "academic",
    "en": "academic"
  },
  "revoluciones": {
    "ca": "revolucions",
    "en": "revolutions"
  },
  "largos": {
    "ca": "llargs",
    "en": "long"
  },
  "fondo": {
    "ca": "fons",
    "en": "background"
  },
  "minimalismo": {
    "ca": "minimalisme",
    "en": "minimalism"
  },
  "cálidas": {
    "ca": "càlides",
    "en": "warm"
  },
  "sereno": {
    "ca": "serè",
    "en": "calm"
  },
  "update": {
    "ca": "update",
    "en": "update"
  },
  "compartidos": {
    "ca": "compartits",
    "en": "comparted"
  },
  "ríos": {
    "ca": "rius",
    "en": "rivers"
  },
  "estructuras": {
    "ca": "estructures",
    "en": "structures"
  },
  "métricas": {
    "ca": "mètriques",
    "en": "metrics"
  },
  "profundas": {
    "ca": "profundes",
    "en": "deep"
  },
  "dirección": {
    "ca": "direcció",
    "en": "direction"
  },
  "viva": {
    "ca": "viva",
    "en": "live"
  },
  "peninsular": {
    "ca": "peninsular",
    "en": "peninsular"
  },
  "continuous": {
    "ca": "continuous",
    "en": "continuous"
  },
  "metodología": {
    "ca": "metodologia",
    "en": "methodology"
  },
  "difundir": {
    "ca": "difondre",
    "en": "broadcast"
  },
  "terceros": {
    "ca": "tercers",
    "en": "third parties"
  },
  "doxing": {
    "ca": "doxing",
    "en": "doxing"
  },
  "revisará": {
    "ca": "revisará",
    "en": "revisará"
  },
  "minimización": {
    "ca": "minimizació",
    "en": "minimization"
  },
  "beats": {
    "ca": "polsacions",
    "en": "beats"
  },
  "acolchados": {
    "ca": "acolchats",
    "en": "acolched"
  },
  "frecuencias": {
    "ca": "frecuències",
    "en": "frecuences"
  },
  "armónico": {
    "ca": "harmònic",
    "en": "harmonic"
  },
  "deja": {
    "ca": "deixa",
    "en": "leave"
  },
  "vacío": {
    "ca": "buit",
    "en": "empty"
  },
  "quieres": {
    "ca": "vols",
    "en": "you want"
  },
  "spam": {
    "ca": "spam",
    "en": "spam"
  },
  "estafas": {
    "ca": "estafes",
    "en": "scams"
  },
  "phishing": {
    "ca": "phishing",
    "en": "phishing"
  },
  "maliciosos": {
    "ca": "maliciosos",
    "en": "malicious"
  },
  "doble": {
    "ca": "doble",
    "en": "double"
  },
  "imparcialidad": {
    "ca": "imparcialitat",
    "en": "imparciality"
  },
  "constante": {
    "ca": "constant",
    "en": "constant"
  },
  "progresivo": {
    "ca": "progressiu",
    "en": "progressive"
  },
  "problemas": {
    "ca": "problemes",
    "en": "problems"
  },
  "inicia": {
    "ca": "inicia",
    "en": "start"
  },
  "intentar": {
    "ca": "intentar",
    "en": "try"
  },
  "iniciará": {
    "ca": "iniciarà",
    "en": "will start"
  },
  "estén": {
    "ca": "estiguin",
    "en": "are"
  },
  "listas": {
    "ca": "llistes",
    "en": "lists"
  },
  "seguros": {
    "ca": "segurs",
    "en": "safe"
  },
  "comportamental": {
    "ca": "comportamental",
    "en": "comportamental"
  },
  "rastreo": {
    "ca": "rastreig",
    "en": "tracking"
  },
  "comercial": {
    "ca": "comercial",
    "en": "comercial"
  },
  "cálidos": {
    "ca": "cálits",
    "en": "cáled"
  },
  "noche": {
    "ca": "nit",
    "en": "night"
  },
  "cloud": {
    "ca": "cloud",
    "en": "cloud"
  },
  "compliance": {
    "ca": "compliance",
    "en": "compliance"
  },
  "requerida": {
    "ca": "requerida",
    "en": "requerida"
  },
  "acuerdo": {
    "ca": "acord",
    "en": "agreement"
  },
  "recopila": {
    "ca": "recopila",
    "en": "collects"
  },
  "perfiles": {
    "ca": "perfils",
    "en": "profiles"
  },
  "publicitarios": {
    "ca": "publicitaris",
    "en": "advertising"
  },
  "atmósfera": {
    "ca": "atmosfera",
    "en": "atmosphere"
  },
  "bajar": {
    "ca": "baixar",
    "en": "lower"
  },
  "pulsaciones": {
    "ca": "pulsacions",
    "en": "pulsations"
  },
  "v2": {
    "ca": "v2",
    "en": "v2"
  },
  "infraestructura": {
    "ca": "infraestructura",
    "en": "infrastructure"
  },
  "postgresql": {
    "ca": "postgresql",
    "en": "postgresql"
  },
  "despejes": {
    "ca": "aïllaments",
    "en": "rearranging"
  },
  "sistemas": {
    "ca": "sistemes",
    "en": "systems"
  },
  "emblema": {
    "ca": "emblema",
    "en": "badge"
  },
  "clásico": {
    "ca": "clàssic",
    "en": "classic"
  },
  "delegado": {
    "ca": "delegat",
    "en": "deleged"
  },
  "restored": {
    "ca": "restored",
    "en": "restored"
  },
  "obligación": {
    "ca": "obligació",
    "en": "obligation"
  },
  "ausencia": {
    "ca": "ausència",
    "en": "ausence"
  },
  "algoritmos": {
    "ca": "algoritmes",
    "en": "algorithms"
  },
  "opacos": {
    "ca": "opacs",
    "en": "opaque"
  },
  "perfilado": {
    "ca": "perfilat",
    "en": "perfiled"
  },
  "publicitario": {
    "ca": "publicitari",
    "en": "advertising"
  },
  "variaciones": {
    "ca": "variacions",
    "en": "variations"
  },
  "transformación": {
    "ca": "transformació",
    "en": "transformation"
  },
  "internacional": {
    "ca": "internacional",
    "en": "international"
  },
  "invisible": {
    "ca": "invisible",
    "en": "invisible"
  },
  "diferenciación": {
    "ca": "diferenciació",
    "en": "diferenciation"
  },
  "declaración": {
    "ca": "declaració",
    "en": "declaration"
  },
  "accesibilidad": {
    "ca": "accesibilitat",
    "en": "accesibility"
  },
  "algorítmica": {
    "ca": "algorítmica",
    "en": "algorithmic"
  },
  "violento": {
    "ca": "violent",
    "en": "violent"
  },
  "sexual": {
    "ca": "sexual",
    "en": "sexual"
  },
  "peligroso": {
    "ca": "peligrós",
    "en": "peligrous"
  },
  "prehistoria": {
    "ca": "prehistòria",
    "en": "prehistory"
  },
  "patrones": {
    "ca": "patrons",
    "en": "patterns"
  },
  "sonido": {
    "ca": "so",
    "en": "sound"
  },
  "servidores": {
    "ca": "servidors",
    "en": "servers"
  },
  "internacionales": {
    "ca": "internacionals",
    "en": "international"
  },
  "murmullo": {
    "ca": "murmuri",
    "en": "murmur"
  },
  "snapshot": {
    "ca": "snapshot",
    "en": "snapshot"
  },
  "autoritativo": {
    "ca": "autoritatiu",
    "en": "autoritative"
  },
  "pausa": {
    "ca": "pausa",
    "en": "pause"
  },
  "interacción": {
    "ca": "interacció",
    "en": "interaction"
  },
  "reincidencia": {
    "ca": "reincidència",
    "en": "reincidence"
  },
  "propósito": {
    "ca": "propòsit",
    "en": "purpose"
  },
  "activación": {
    "ca": "activació",
    "en": "activation"
  },
  "adecuado": {
    "ca": "adecuat",
    "en": "adecued"
  },
  "peinado": {
    "ca": "peinat",
    "en": "peined"
  },
  "voluminoso": {
    "ca": "voluminós",
    "en": "voluminous"
  },
  "cartoon": {
    "ca": "cartoon",
    "en": "cartoon"
  },
  "cristal": {
    "ca": "vidre",
    "en": "glass"
  },
  "aislante": {
    "ca": "aislante",
    "en": "aislante"
  },
  "equilibrada": {
    "ca": "equilibrada",
    "en": "balanced"
  },
  "desbloqueo": {
    "ca": "desbloqueig",
    "en": "unlock"
  },
  "agregado": {
    "ca": "agregat",
    "en": "agreged"
  },
  "borrado": {
    "ca": "esborrat",
    "en": "deleted"
  },
  "violan": {
    "ca": "violen",
    "en": "violate"
  },
  "rangos": {
    "ca": "rangs",
    "en": "ranks"
  },
  "infantil": {
    "ca": "infantil",
    "en": "child"
  },
  "eléctrico": {
    "ca": "elèctric",
    "en": "electric"
  },
  "brillante": {
    "ca": "brillant",
    "en": "bright"
  },
  "alrededor": {
    "ca": "al voltant",
    "en": "around"
  },
  "acentos": {
    "ca": "accents",
    "en": "accents"
  },
  "rate": {
    "ca": "rate",
    "en": "rate"
  },
  "limiting": {
    "ca": "limiting",
    "en": "limiting"
  },
  "estricto": {
    "ca": "estricte",
    "en": "strict"
  },
  "endpoints": {
    "ca": "endpoints",
    "en": "endpoints"
  },
  "públicos": {
    "ca": "públics",
    "en": "public"
  },
  "sociales": {
    "ca": "socials",
    "en": "social"
  },
  "publicar": {
    "ca": "publicar",
    "en": "publish"
  },
  "europa": {
    "ca": "europa",
    "en": "europe"
  },
  "áfrica": {
    "ca": "àfrica",
    "en": "africa"
  },
  "oceanía": {
    "ca": "oceania",
    "en": "oceania"
  },
  "genética": {
    "ca": "genètica",
    "en": "genetics"
  },
  "montura": {
    "ca": "muntura",
    "en": "frame"
  },
  "transparente": {
    "ca": "transparent",
    "en": "transparent"
  },
  "inspiración": {
    "ca": "inspiració",
    "en": "inspiration"
  },
  "aire": {
    "ca": "aire",
    "en": "air"
  },
  "fresco": {
    "ca": "fresc",
    "en": "fresh"
  },
  "corriente": {
    "ca": "corrent",
    "en": "current"
  },
  "jurídicos": {
    "ca": "jurídics",
    "en": "legal"
  },
  "reduced": {
    "ca": "reduced",
    "en": "reduced"
  },
  "rebajar": {
    "ca": "rebaixar",
    "en": "reduce"
  },
  "pausada": {
    "ca": "pausada",
    "en": "paused"
  },
  "directamente": {
    "ca": "directament",
    "en": "directaly"
  },
  "motivos": {
    "ca": "motius",
    "en": "motives"
  },
  "consideras": {
    "ca": "consideres",
    "en": "you consider"
  },
  "digital": {
    "ca": "digital",
    "en": "digital"
  },
  "volúmenes": {
    "ca": "volums",
    "en": "volumes"
  },
  "actualizada": {
    "ca": "actualitzada",
    "en": "updated"
  },
  "plazos": {
    "ca": "terminis",
    "en": "deadlines"
  },
  "exactos": {
    "ca": "exactes",
    "en": "exact"
  },
  "dato": {
    "ca": "dada",
    "en": "data"
  },
  "triaje": {
    "ca": "triatge",
    "en": "triage"
  },
  "administrativos": {
    "ca": "administratius",
    "en": "administratives"
  },
  "maintained": {
    "ca": "maintained",
    "en": "maintained"
  },
  "desestimada": {
    "ca": "desestimada",
    "en": "dismissed"
  },
  "árbitro": {
    "ca": "àrbitre",
    "en": "referee"
  },
  "casos": {
    "ca": "casos",
    "en": "cases"
  },
  "fraude": {
    "ca": "frau",
    "en": "fraud"
  },
  "crítico": {
    "ca": "crític",
    "en": "critical"
  },
  "celulares": {
    "ca": "cel·lulars",
    "en": "cellular"
  },
  "metabolismo": {
    "ca": "metabolisme",
    "en": "metabolism"
  },
  "energético": {
    "ca": "energètic",
    "en": "energy"
  },
  "cronometrada": {
    "ca": "cronometrada",
    "en": "timed"
  },
  "robó": {
    "ca": "va robar",
    "en": "stole"
  },
  "victoria": {
    "ca": "victòria",
    "en": "win"
  },
  "adivinando": {
    "ca": "endevinant",
    "en": "guessing"
  },
  "estrictos": {
    "ca": "estrictes",
    "en": "strict"
  },
  "interacciones": {
    "ca": "interaccions",
    "en": "interactions"
  },
  "figuras": {
    "ca": "figures",
    "en": "figures"
  },
  "meses": {
    "ca": "mesos",
    "en": "months"
  },
  "interactivo": {
    "ca": "interactiu",
    "en": "interactive"
  },
  "habilita": {
    "ca": "habilita",
    "en": "enable"
  },
  "art": {
    "ca": "art",
    "en": "art"
  },
  "terminar": {
    "ca": "acabar",
    "en": "finish"
  },
  "apelar": {
    "ca": "apel·lar",
    "en": "appeal"
  },
  "malentendido": {
    "ca": "malentendit",
    "en": "malentended"
  },
  "contextual": {
    "ca": "contextual",
    "en": "contextual"
  },
  "lados": {
    "ca": "lats",
    "en": "led"
  },
  "mantienen": {
    "ca": "mantenen",
    "en": "maintain"
  },
  "agregada": {
    "ca": "agregada",
    "en": "agregada"
  },
  "premios": {
    "ca": "premis",
    "en": "rewards"
  },
  "expulsado": {
    "ca": "expulsat",
    "en": "kicked"
  },
  "vetado": {
    "ca": "vetat",
    "en": "banned"
  },
  "permanentes": {
    "ca": "permanents",
    "en": "permanent"
  },
  "catch": {
    "ca": "catch",
    "en": "catch"
  },
  "function": {
    "ca": "function",
    "en": "function"
  },
  "request": {
    "ca": "request",
    "en": "request"
  },
  "as": {
    "ca": "as",
    "en": "as"
  },
  "arrastra": {
    "ca": "arrossega",
    "en": "drag"
  },
  "compra": {
    "ca": "compra",
    "en": "purchase"
  },
  "ampliar": {
    "ca": "ampliar",
    "en": "expand"
  },
  "honesto": {
    "ca": "honest",
    "en": "honest"
  },
  "método": {
    "ca": "mètode",
    "en": "method"
  },
  "transposición": {
    "ca": "transposició",
    "en": "transposition"
  },
  "aura": {
    "ca": "aura",
    "en": "aura"
  },
  "enfocada": {
    "ca": "enfocada",
    "en": "focused"
  },
  "constantes": {
    "ca": "constants",
    "en": "constants"
  },
  "corona": {
    "ca": "corona",
    "en": "crown"
  },
  "dorada": {
    "ca": "daurada",
    "en": "gold"
  },
  "campeones": {
    "ca": "campions",
    "en": "champions"
  },
  "precios": {
    "ca": "preus",
    "en": "prices"
  },
  "dinámicos": {
    "ca": "dinàmics",
    "en": "dynamic"
  },
  "coste": {
    "ca": "cost",
    "en": "cost"
  },
  "transaccionales": {
    "ca": "transaccionals",
    "en": "transactional"
  },
  "habilitados": {
    "ca": "habilitats",
    "en": "habilited"
  },
  "determinada": {
    "ca": "determinada",
    "en": "specific"
  },
  "genera": {
    "ca": "genera",
    "en": "generate"
  },
  "compartirlo": {
    "ca": "compartir-ho",
    "en": "share it"
  },
  "cinemática": {
    "ca": "cinemàtica",
    "en": "kinematics"
  },
  "mecánica": {
    "ca": "mecànica",
    "en": "mechanics"
  },
  "descriptivo": {
    "ca": "descriptiu",
    "en": "descriptive"
  },
  "planifica": {
    "ca": "planifica",
    "en": "plan"
  },
  "natural": {
    "ca": "natural",
    "en": "natural"
  },
  "costes": {
    "ca": "costs",
    "en": "costs"
  },
  "1m": {
    "ca": "1m",
    "en": "1m"
  },
  "lote": {
    "ca": "lot",
    "en": "batch"
  },
  "instálala": {
    "ca": "instálala",
    "en": "instálala"
  },
  "segundos": {
    "ca": "segons",
    "en": "seconds"
  },
  "entrantes": {
    "ca": "entrants",
    "en": "incoming"
  },
  "unirme": {
    "ca": "unir-me",
    "en": "join"
  },
  "permite": {
    "ca": "permet",
    "en": "allow"
  },
  "hayas": {
    "ca": "hagis",
    "en": "you have"
  },
  "gestionado": {
    "ca": "gestionat",
    "en": "gestioned"
  },
  "anteriormente": {
    "ca": "anteriorment",
    "en": "anteriorly"
  },
  "modos": {
    "ca": "modes",
    "en": "modes"
  },
  "retirar": {
    "ca": "retirar",
    "en": "withdraw"
  },
  "invadir": {
    "ca": "envair",
    "en": "invade"
  },
  "finalidades": {
    "ca": "finalitats",
    "en": "finalities"
  },
  "confusiones": {
    "ca": "confusions",
    "en": "confusion"
  },
  "acumula": {
    "ca": "acumula",
    "en": "earns"
  },
  "unificada": {
    "ca": "unificada",
    "en": "unified"
  },
  "coincidan": {
    "ca": "coincideixin",
    "en": "match"
  },
  "momento": {
    "ca": "moment",
    "en": "moment"
  },
  "devolver": {
    "ca": "retornar",
    "en": "return"
  },
  "gracia": {
    "ca": "gràcia",
    "en": "grace"
  },
  "permanece": {
    "ca": "roman",
    "en": "stays"
  },
  "logró": {
    "ca": "va aconseguir",
    "en": "managed"
  },
  "escapar": {
    "ca": "escapar",
    "en": "escape"
  },
  "ser": {
    "ca": "ser",
    "en": "be"
  },
  "descubierto": {
    "ca": "descobert",
    "en": "discovered"
  },
  "omitiendo": {
    "ca": "ometent",
    "en": "skipping"
  },
  "detectas": {
    "ca": "detectes",
    "en": "you spot"
  },
  "suplantando": {
    "ca": "suplantant",
    "en": "impersonating"
  },
  "ético": {
    "ca": "ètic",
    "en": "ethical"
  },
  "dominante": {
    "ca": "dominant",
    "en": "dominant"
  },
  "único": {
    "ca": "únic",
    "en": "unique"
  },
  "puras": {
    "ca": "pures",
    "en": "pure"
  },
  "levenshteindistance": {
    "ca": "levenshteindistance",
    "en": "levenshteindistance"
  },
  "normguess": {
    "ca": "normguess",
    "en": "normguess"
  },
  "normcand": {
    "ca": "normcand",
    "en": "normcand"
  },
  "leña": {
    "ca": "llenya",
    "en": "firewood"
  },
  "crepitando": {
    "ca": "crepitant",
    "en": "crackling"
  },
  "relajante": {
    "ca": "relaxant",
    "en": "relaxing"
  },
  "laboratorios": {
    "ca": "laboratoris",
    "en": "labs"
  },
  "pasa": {
    "ca": "passa",
    "en": "passes"
  },
  "punto": {
    "ca": "punt",
    "en": "point"
  },
  "valores": {
    "ca": "valors",
    "en": "values"
  },
  "practicar": {
    "ca": "practicar",
    "en": "practice"
  },
  "ejercicios": {
    "ca": "exercicis",
    "en": "exercises"
  },
  "discreción": {
    "ca": "discreció",
    "en": "discretion"
  },
  "conducta": {
    "ca": "conducta",
    "en": "conduct"
  },
  "largo": {
    "ca": "llarg",
    "en": "long"
  },
  "prisma": {
    "ca": "prisma",
    "en": "prisma"
  },
  "decorativo": {
    "ca": "decoratiu",
    "en": "decorative"
  },
  "gorro": {
    "ca": "gorra",
    "en": "beanie"
  },
  "ocio": {
    "ca": "oci",
    "en": "leisure"
  },
  "hielo": {
    "ca": "gel",
    "en": "ice"
  },
  "chaqueta": {
    "ca": "jaqueta",
    "en": "jacket"
  },
  "universitaria": {
    "ca": "universitària",
    "en": "university"
  },
  "tonos": {
    "ca": "tons",
    "en": "tones"
  },
  "unificado": {
    "ca": "unificat",
    "en": "unificed"
  },
  "habilitadas": {
    "ca": "habilitades",
    "en": "enabled"
  },
  "adjuntará": {
    "ca": "s'adjuntarà",
    "en": "will be attached"
  },
  "cancelación": {
    "ca": "cancelació",
    "en": "cancelation"
  },
  "olvido": {
    "ca": "olvit",
    "en": "olved"
  },
  "autorreferidos": {
    "ca": "autorreferits",
    "en": "autorrefered"
  },
  "garantizada": {
    "ca": "garantida",
    "en": "guaranteed"
  },
  "jerarquía": {
    "ca": "jerarquia",
    "en": "hierarchy"
  },
  "responsabilidades": {
    "ca": "responsabilitats",
    "en": "responsabilities"
  },
  "personalizar": {
    "ca": "personalitzar",
    "en": "customize"
  },
  "suplantación": {
    "ca": "suplantació",
    "en": "suplantation"
  },
  "coral": {
    "ca": "coral",
    "en": "coral"
  },
  "atuendo": {
    "ca": "vestimenta",
    "en": "outfit"
  },
  "elegante": {
    "ca": "elegant",
    "en": "elegant"
  },
  "destacar": {
    "ca": "destacar",
    "en": "highlight"
  },
  "lado": {
    "ca": "lat",
    "en": "led"
  },
  "estrellita": {
    "ca": "estrelleta",
    "en": "little star"
  },
  "trabajos": {
    "ca": "feines",
    "en": "works"
  },
  "persistentes": {
    "ca": "persistents",
    "en": "persistent"
  },
  "saldos": {
    "ca": "saldos",
    "en": "balances"
  },
  "identity": {
    "ca": "identity",
    "en": "identity"
  },
  "verifying": {
    "ca": "verifying",
    "en": "verifying"
  },
  "advertencias": {
    "ca": "advertències",
    "en": "warnings"
  },
  "barra": {
    "ca": "barra",
    "en": "bar"
  },
  "discreta": {
    "ca": "discreta",
    "en": "subtle"
  },
  "retorno": {
    "ca": "retorn",
    "en": "return"
  },
  "familias": {
    "ca": "famílies",
    "en": "families"
  },
  "docentes": {
    "ca": "docents",
    "en": "teachers"
  },
  "confirmar": {
    "ca": "confirmar",
    "en": "confirm"
  },
  "signo": {
    "ca": "signe",
    "en": "sign"
  },
  "encadenados": {
    "ca": "encadenats",
    "en": "encadened"
  },
  "organizados": {
    "ca": "organizats",
    "en": "organized"
  },
  "excelencia": {
    "ca": "excelència",
    "en": "excelence"
  },
  "profesorado": {
    "ca": "profesorat",
    "en": "profesored"
  },
  "recurso": {
    "ca": "recurs",
    "en": "resource"
  },
  "subir": {
    "ca": "pujar",
    "en": "upload"
  },
  "directos": {
    "ca": "directes",
    "en": "direct"
  },
  "dudas": {
    "ca": "dubtes",
    "en": "questions"
  },
  "biografía": {
    "ca": "biografia",
    "en": "bio"
  },
  "razonada": {
    "ca": "raonada",
    "en": "reasoned"
  },
  "copias": {
    "ca": "còpies",
    "en": "backups"
  },
  "guardadas": {
    "ca": "desades",
    "en": "saved"
  },
  "revocadas": {
    "ca": "revocades",
    "en": "revoked"
  },
  "éxito": {
    "ca": "èxit",
    "en": "success"
  },
  "ordenada": {
    "ca": "ordenada",
    "en": "sorted"
  },
  "recargar": {
    "ca": "recarregar",
    "en": "reload"
  },
  "alto": {
    "ca": "alt",
    "en": "high"
  },
  "prestigio": {
    "ca": "prestigi",
    "en": "prestige"
  },
  "medalla": {
    "ca": "medalla",
    "en": "medal"
  },
  "disciplina": {
    "ca": "disciplina",
    "en": "discipline"
  },
  "local": {
    "ca": "local",
    "en": "local"
  },
  "remoto": {
    "ca": "remot",
    "en": "remote"
  },
  "escenario": {
    "ca": "escenari",
    "en": "scenario"
  },
  "corrección": {
    "ca": "correcció",
    "en": "correction"
  },
  "encontrarla": {
    "ca": "trobar-la",
    "en": "find it"
  },
  "disponible": {
    "ca": "disponible",
    "en": "available"
  },
  "introduce": {
    "ca": "introdueix",
    "en": "enter"
  },
  "compartieron": {
    "ca": "van compartir",
    "en": "shared"
  },
  "próxima": {
    "ca": "pròxima",
    "en": "upcoming"
  },
  "añadidos": {
    "ca": "añadits",
    "en": "añaded"
  },
  "colectivas": {
    "ca": "col·lectives",
    "en": "collective"
  },
  "estacionales": {
    "ca": "estacionals",
    "en": "seasonal"
  },
  "conflicto": {
    "ca": "conflicte",
    "en": "conflict"
  },
  "propia": {
    "ca": "pròpia",
    "en": "own"
  },
  "contenidos": {
    "ca": "contenits",
    "en": "contened"
  },
  "tolerancia": {
    "ca": "tolerància",
    "en": "tolerance"
  },
  "cero": {
    "ca": "zero",
    "en": "zero"
  },
  "acoso": {
    "ca": "acós",
    "en": "acous"
  },
  "ciberacoso": {
    "ca": "ciberacós",
    "en": "ciberacous"
  },
  "inversas": {
    "ca": "inverses",
    "en": "inverse"
  },
  "antigua": {
    "ca": "antiga",
    "en": "old"
  },
  "ágil": {
    "ca": "àgil",
    "en": "agile"
  },
  "ideal": {
    "ca": "ideal",
    "en": "ideal"
  },
  "brillo": {
    "ca": "brillantor",
    "en": "glow"
  },
  "cielo": {
    "ca": "cel",
    "en": "sky"
  },
  "translúcido": {
    "ca": "translúcit",
    "en": "translúced"
  },
  "caché": {
    "ca": "memòria cau",
    "en": "cache"
  },
  "rectificación": {
    "ca": "rectificació",
    "en": "rectification"
  },
  "erróneos": {
    "ca": "erronis",
    "en": "inaccurate"
  },
  "ganar": {
    "ca": "guanyar",
    "en": "win"
  },
  "están": {
    "ca": "estan",
    "en": "are"
  },
  "tramos": {
    "ca": "trams",
    "en": "tiers"
  },
  "salvaguardas": {
    "ca": "salvaguardes",
    "en": "safeguards"
  },
  "aplicadas": {
    "ca": "aplicades",
    "en": "applied"
  },
  "migraciones": {
    "ca": "migracions",
    "en": "migrations"
  },
  "gestionarlo": {
    "ca": "gestionar-ho",
    "en": "manage it"
  },
  "falta": {
    "ca": "falta",
    "en": "missing"
  },
  "proyecto": {
    "ca": "projecte",
    "en": "project"
  },
  "has": {
    "ca": "has",
    "en": "have"
  },
  "iniciado": {
    "ca": "iniciat",
    "en": "started"
  },
  "comunicación": {
    "ca": "comunicació",
    "en": "comunication"
  },
  "fronteras": {
    "ca": "fronteres",
    "en": "borders"
  },
  "operativas": {
    "ca": "operatives",
    "en": "operational"
  },
  "identificativos": {
    "ca": "identificatius",
    "en": "identificatives"
  },
  "prestador": {
    "ca": "prestador",
    "en": "provider"
  },
  "caer": {
    "ca": "caure",
    "en": "fall"
  },
  "trampas": {
    "ca": "trampes",
    "en": "traps"
  },
  "clásicas": {
    "ca": "clàssiques",
    "en": "classic"
  },
  "incompatible": {
    "ca": "incompatible",
    "en": "incompatible"
  },
  "navegar": {
    "ca": "navegar",
    "en": "navigate"
  },
  "enter": {
    "ca": "enter",
    "en": "enter"
  },
  "esc": {
    "ca": "esc",
    "en": "esc"
  },
  "rítmico": {
    "ca": "rítmic",
    "en": "rhythmic"
  },
  "sutil": {
    "ca": "sutil",
    "en": "subtle"
  },
  "idea": {
    "ca": "idea",
    "en": "idea"
  },
  "completamente": {
    "ca": "completament",
    "en": "completaly"
  },
  "cargar": {
    "ca": "carregar",
    "en": "load"
  },
  "personalizada": {
    "ca": "personalitzada",
    "en": "personalized"
  },
  "escribir": {
    "ca": "escriure",
    "en": "write"
  },
  "aceptable": {
    "ca": "acceptable",
    "en": "acceptable"
  },
  "conductas": {
    "ca": "conductes",
    "en": "behaviors"
  },
  "prohibidas": {
    "ca": "prohibides",
    "en": "prohibited"
  },
  "expresión": {
    "ca": "expressió",
    "en": "expression"
  },
  "confiada": {
    "ca": "confiada",
    "en": "confident"
  },
  "connection": {
    "ca": "connection",
    "en": "connection"
  },
  "unauthenticated": {
    "ca": "unauthenticated",
    "en": "unauthenticated"
  },
  "consultar": {
    "ca": "consultar",
    "en": "view"
  },
  "usuarias": {
    "ca": "usuàries",
    "en": "users"
  },
  "principios": {
    "ca": "principis",
    "en": "principles"
  },
  "actuación": {
    "ca": "actuació",
    "en": "actuation"
  },
  "mutuo": {
    "ca": "mutu",
    "en": "mutual"
  },
  "discriminación": {
    "ca": "discriminació",
    "en": "discrimination"
  },
  "incompleta": {
    "ca": "incompleta",
    "en": "incomplete"
  },
  "independiente": {
    "ca": "independent",
    "en": "independent"
  },
  "presente": {
    "ca": "present",
    "en": "present"
  },
  "velocidad": {
    "ca": "velocitat",
    "en": "velocity"
  },
  "filter": {
    "ca": "filter",
    "en": "filter"
  },
  "prevstart": {
    "ca": "prevstart",
    "en": "prevstart"
  },
  "silenciar": {
    "ca": "silenciar",
    "en": "mute"
  },
  "micrófono": {
    "ca": "micròfon",
    "en": "microphone"
  },
  "tripulación": {
    "ca": "tripulació",
    "en": "crew"
  },
  "atrapó": {
    "ca": "va atrapar",
    "en": "caught"
  },
  "introducción": {
    "ca": "introducció",
    "en": "introduction"
  },
  "obligaciones": {
    "ca": "obligacions",
    "en": "obligations"
  },
  "compatible": {
    "ca": "compatible",
    "en": "compatible"
  },
  "evaluarte": {
    "ca": "avaluar-te",
    "en": "test yourself"
  },
  "candado": {
    "ca": "candat",
    "en": "canded"
  },
  "visor": {
    "ca": "visor",
    "en": "viewer"
  },
  "prueba": {
    "ca": "prova",
    "en": "test"
  },
  "protocolo": {
    "ca": "protocol",
    "en": "protocol"
  },
  "cuadrática": {
    "ca": "quadràtica",
    "en": "quadratic"
  },
  "raíces": {
    "ca": "arrels",
    "en": "roots"
  },
  "material": {
    "ca": "material",
    "en": "material"
  },
  "startms": {
    "ca": "startms",
    "en": "startms"
  },
  "hecho": {
    "ca": "fet",
    "en": "done"
  },
  "invento": {
    "ca": "invent",
    "en": "invention"
  },
  "convincente": {
    "ca": "convincent",
    "en": "convincing"
  },
  "session": {
    "ca": "session",
    "en": "session"
  },
  "pooler": {
    "ca": "pooler",
    "en": "pooler"
  },
  "postgres": {
    "ca": "postgres",
    "en": "postgres"
  },
  "rechazado": {
    "ca": "rebutjat",
    "en": "declined"
  },
  "referencia": {
    "ca": "referència",
    "en": "reference"
  },
  "previo": {
    "ca": "previ",
    "en": "prior"
  },
  "suscrito": {
    "ca": "subscrit",
    "en": "subscribed"
  },
  "evaluada": {
    "ca": "avaluada",
    "en": "evaluated"
  },
  "existing": {
    "ca": "existing",
    "en": "existing"
  },
  "lanzar": {
    "ca": "llançar",
    "en": "launch"
  },
  "honestidad": {
    "ca": "honestitat",
    "en": "honestity"
  },
  "interpretar": {
    "ca": "interpretar",
    "en": "interpret"
  },
  "carbono": {
    "ca": "carboni",
    "en": "carbon"
  },
  "deducción": {
    "ca": "deducció",
    "en": "deduction"
  },
  "subtareas": {
    "ca": "subtasques",
    "en": "subtasks"
  },
  "zona": {
    "ca": "zona",
    "en": "zone"
  },
  "peligro": {
    "ca": "perill",
    "en": "danger"
  },
  "movimientos": {
    "ca": "moviments",
    "en": "activity"
  },
  "venta": {
    "ca": "venda",
    "en": "sale"
  },
  "publicación": {
    "ca": "publicació",
    "en": "publication"
  },
  "apoyo": {
    "ca": "suport",
    "en": "support"
  },
  "deber": {
    "ca": "deure",
    "en": "duty"
  },
  "suelen": {
    "ca": "solen",
    "en": "tend to"
  },
  "confundirse": {
    "ca": "confondre's",
    "en": "be confused"
  },
  "start": {
    "ca": "start",
    "en": "start"
  },
  "pago": {
    "ca": "pagament",
    "en": "payment"
  },
  "ecualizador": {
    "ca": "equalitzador",
    "en": "equalizer"
  },
  "debes": {
    "ca": "has de",
    "en": "you must"
  },
  "processing": {
    "ca": "processing",
    "en": "processing"
  },
  "instrucciones": {
    "ca": "instruccions",
    "en": "instructions"
  },
  "causas": {
    "ca": "causes",
    "en": "causes"
  },
  "guerra": {
    "ca": "guerra",
    "en": "war"
  },
  "mundial": {
    "ca": "mundial",
    "en": "world"
  },
  "registrado": {
    "ca": "registrat",
    "en": "registred"
  },
  "smart": {
    "ca": "smart",
    "en": "smart"
  },
  "códigos": {
    "ca": "codis",
    "en": "codes"
  },
  "pagos": {
    "ca": "pagaments",
    "en": "payments"
  },
  "principio": {
    "ca": "principi",
    "en": "principle"
  },
  "tratados": {
    "ca": "tratats",
    "en": "trated"
  },
  "microsoft": {
    "ca": "microsoft",
    "en": "microsoft"
  },
  "theta": {
    "ca": "theta",
    "en": "theta"
  },
  "6hz": {
    "ca": "6hz",
    "en": "6hz"
  },
  "ejemplos": {
    "ca": "exemples",
    "en": "examples"
  },
  "programada": {
    "ca": "programada",
    "en": "scheduled"
  },
  "funcionales": {
    "ca": "funcionals",
    "en": "functional"
  },
  "exposición": {
    "ca": "exposició",
    "en": "exposition"
  },
  "modificaciones": {
    "ca": "modificacions",
    "en": "modifications"
  },
  "apagado": {
    "ca": "apagat",
    "en": "apaged"
  },
  "games": {
    "ca": "games",
    "en": "games"
  },
  "adjunto": {
    "ca": "adjunt",
    "en": "attachment"
  },
  "descubrir": {
    "ca": "descobrir",
    "en": "discover"
  },
  "api": {
    "ca": "api",
    "en": "api"
  },
  "tags": {
    "ca": "tags",
    "en": "tags"
  },
  "muro": {
    "ca": "mur",
    "en": "wall"
  },
  "organiza": {
    "ca": "organitza",
    "en": "organizes"
  },
  "comparte": {
    "ca": "comparteix",
    "en": "share"
  },
  "grupales": {
    "ca": "grupals",
    "en": "group"
  },
  "motor": {
    "ca": "motor",
    "en": "engine"
  },
  "idempotente": {
    "ca": "idempotent",
    "en": "idempotent"
  },
  "pilares": {
    "ca": "pilars",
    "en": "pillars"
  },
  "segura": {
    "ca": "segura",
    "en": "safe"
  },
  "zero": {
    "ca": "zero",
    "en": "zero"
  },
  "objeto": {
    "ca": "objecte",
    "en": "object"
  },
  "carácter": {
    "ca": "caràcter",
    "en": "character"
  },
  "gratuito": {
    "ca": "gratuït",
    "en": "free"
  },
  "identificación": {
    "ca": "identificació",
    "en": "identification"
  },
  "tecnologías": {
    "ca": "tecnologies",
    "en": "technologies"
  },
  "descuento": {
    "ca": "descompte",
    "en": "discount"
  },
  "española": {
    "ca": "espanyola",
    "en": "spanish"
  },
  "cloroplastos": {
    "ca": "cloroplasts",
    "en": "chloroplasts"
  },
  "centrar": {
    "ca": "centrar",
    "en": "center"
  },
  "halo": {
    "ca": "halo",
    "en": "halo"
  },
  "campeón": {
    "ca": "campió",
    "en": "champion"
  },
  "entregado": {
    "ca": "entregat",
    "en": "entreged"
  },
  "entregados": {
    "ca": "entregats",
    "en": "entreged"
  },
  "pensarlo": {
    "ca": "pensar-ho",
    "en": "thinking about it"
  },
  "propios": {
    "ca": "propis",
    "en": "own"
  },
  "analogía": {
    "ca": "analogia",
    "en": "analogy"
  },
  "derivadas": {
    "ca": "derivades",
    "en": "derivatives"
  },
  "entrada": {
    "ca": "entrada",
    "en": "entry"
  },
  "inmediato": {
    "ca": "immediat",
    "en": "immediate"
  },
  "variable": {
    "ca": "variable",
    "en": "variable"
  },
  "cortes": {
    "ca": "talls",
    "en": "cuts"
  },
  "eje": {
    "ca": "eix",
    "en": "axis"
  },
  "fútbol": {
    "ca": "futbol",
    "en": "football"
  },
  "descargar": {
    "ca": "descarregar",
    "en": "download"
  },
  "desbloquear": {
    "ca": "desbloquejar",
    "en": "unblock"
  },
  "auto": {
    "ca": "auto",
    "en": "auto"
  },
  "necesitas": {
    "ca": "necessites",
    "en": "you need"
  },
  "sugerencia": {
    "ca": "sugerència",
    "en": "sugerence"
  },
  "función": {
    "ca": "funció",
    "en": "funtion"
  },
  "madre": {
    "ca": "mare",
    "en": "mother"
  },
  "padre": {
    "ca": "pare",
    "en": "father"
  },
  "etiqueta": {
    "ca": "etiqueta",
    "en": "tag"
  },
  "n2": {
    "ca": "n2",
    "en": "n2"
  },
  "auditado": {
    "ca": "auditat",
    "en": "audited"
  },
  "uniprovinciales": {
    "ca": "uniprovincials",
    "en": "single-province"
  },
  "vinilo": {
    "ca": "vinil",
    "en": "vinyl"
  },
  "nocturnos": {
    "ca": "nocturns",
    "en": "night"
  },
  "mente": {
    "ca": "ment",
    "en": "ly"
  },
  "anti": {
    "ca": "anti",
    "en": "anti"
  },
  "estrés": {
    "ca": "estrès",
    "en": "stress"
  },
  "índigo": {
    "ca": "indi",
    "en": "indigo"
  },
  "recuperar": {
    "ca": "recuperar",
    "en": "recover"
  },
  "bloqueadas": {
    "ca": "bloquejades",
    "en": "blocked"
  },
  "enviados": {
    "ca": "enviats",
    "en": "envied"
  },
  "almacenamiento": {
    "ca": "emmagatzematge",
    "en": "storage"
  },
  "mercantil": {
    "ca": "mercantil",
    "en": "commercial"
  },
  "folio": {
    "ca": "foli",
    "en": "sheet"
  },
  "alojamiento": {
    "ca": "allotjament",
    "en": "hosting"
  },
  "espera": {
    "ca": "espera",
    "en": "waiting"
  },
  "rechazo": {
    "ca": "rebuig",
    "en": "rejection"
  },
  "restricciones": {
    "ca": "restriccions",
    "en": "restrictions"
  },
  "móvil": {
    "ca": "mòbil",
    "en": "mobile"
  },
  "data": {
    "ca": "data",
    "en": "data"
  },
  "onboardingstep": {
    "ca": "onboardingstep",
    "en": "onboardingstep"
  },
  "limitación": {
    "ca": "limitació",
    "en": "limitation"
  },
  "jugar": {
    "ca": "jugar",
    "en": "play"
  },
  "revancha": {
    "ca": "revenja",
    "en": "rematch"
  },
  "conocimientos": {
    "ca": "coneixements",
    "en": "knowledge"
  },
  "stime": {
    "ca": "stime",
    "en": "stime"
  },
  "actualizado": {
    "ca": "actualitzat",
    "en": "updated"
  },
  "4ac": {
    "ca": "4ac",
    "en": "4ac"
  },
  "do": {
    "ca": "do",
    "en": "do"
  },
  "margin": {
    "ca": "margin",
    "en": "margin"
  },
  "visualizador": {
    "ca": "visualitzador",
    "en": "viewer"
  },
  "laboratorio": {
    "ca": "laboratori",
    "en": "lab"
  },
  "comparar": {
    "ca": "comparar",
    "en": "compare"
  },
  "diff": {
    "ca": "diff",
    "en": "diff"
  },
  "estadísticas": {
    "ca": "estadístiques",
    "en": "statistics"
  },
  "permanentemente": {
    "ca": "permanentement",
    "en": "permanentely"
  },
  "adquisición": {
    "ca": "adquisició",
    "en": "adquisition"
  },
  "aceptados": {
    "ca": "aceptats",
    "en": "acepted"
  },
  "reclamación": {
    "ca": "reclamació",
    "en": "reclamation"
  },
  "sección": {
    "ca": "secció",
    "en": "section"
  },
  "compartido": {
    "ca": "compartit",
    "en": "shared"
  },
  "contigo": {
    "ca": "amb tu",
    "en": "with you"
  },
  "trigonometría": {
    "ca": "trigonometria",
    "en": "trigonometry"
  },
  "evidentes": {
    "ca": "evidents",
    "en": "obvious"
  },
  "bal": {
    "ca": "bal",
    "en": "bal"
  },
  "creditsremaining": {
    "ca": "creditsremaining",
    "en": "creditsremaining"
  },
  "memoria": {
    "ca": "memòria",
    "en": "memory"
  },
  "aula": {
    "ca": "aula",
    "en": "classroom"
  },
  "habitual": {
    "ca": "habitual",
    "en": "regular"
  },
  "auth": {
    "ca": "auth",
    "en": "auth"
  },
  "realtime": {
    "ca": "realtime",
    "en": "realtime"
  },
  "cooldown": {
    "ca": "cooldown",
    "en": "cooldown"
  },
  "enunciado": {
    "ca": "enunciat",
    "en": "enuncied"
  },
  "suspendida": {
    "ca": "suspesa",
    "en": "suspended"
  },
  "temporalmente": {
    "ca": "temporalment",
    "en": "temporally"
  },
  "conversación": {
    "ca": "conversació",
    "en": "conversation"
  },
  "recomendado": {
    "ca": "recomendat",
    "en": "recomended"
  },
  "recalcular": {
    "ca": "recalcular",
    "en": "recalculate"
  },
  "oposición": {
    "ca": "oposició",
    "en": "oposition"
  },
  "distinto": {
    "ca": "diferent",
    "en": "different"
  },
  "coordinado": {
    "ca": "coordinat",
    "en": "coordined"
  },
  "auditada": {
    "ca": "auditada",
    "en": "audited"
  },
  "for": {
    "ca": "for",
    "en": "for"
  },
  "publication": {
    "ca": "publication",
    "en": "publication"
  },
  "mecanismos": {
    "ca": "mecanismes",
    "en": "mechanisms"
  },
  "prohibidos": {
    "ca": "prohibits",
    "en": "prohibed"
  },
  "tecnología": {
    "ca": "tecnologia",
    "en": "technology"
  },
  "informática": {
    "ca": "informàtica",
    "en": "computer science"
  },
  "círculo": {
    "ca": "cercle",
    "en": "circle"
  },
  "circunferencia": {
    "ca": "circunferència",
    "en": "circunference"
  },
  "definición": {
    "ca": "definició",
    "en": "definition"
  },
  "porcentaje": {
    "ca": "percentatge",
    "en": "percentage"
  },
  "territorial": {
    "ca": "territorial",
    "en": "territorial"
  },
  "latina": {
    "ca": "llatina",
    "en": "latin"
  },
  "columnas": {
    "ca": "columnes",
    "en": "columns"
  },
  "medianoche": {
    "ca": "mitjanit",
    "en": "midnight"
  },
  "campus": {
    "ca": "campus",
    "en": "campus"
  },
  "adagio": {
    "ca": "adagio",
    "en": "adagio"
  },
  "dinámico": {
    "ca": "dinàmic",
    "en": "dynamic"
  },
  "token": {
    "ca": "token",
    "en": "token"
  },
  "guardado": {
    "ca": "desat",
    "en": "saved"
  },
  "entregas": {
    "ca": "lliuraments",
    "en": "submissions"
  },
  "declarante": {
    "ca": "declarant",
    "en": "filer"
  },
  "alegato": {
    "ca": "al·legat",
    "en": "statement"
  },
  "sede": {
    "ca": "seu",
    "en": "office"
  },
  "aislamiento": {
    "ca": "aïllament",
    "en": "isolation"
  },
  "contactos": {
    "ca": "contactes",
    "en": "contacts"
  },
  "recomendación": {
    "ca": "recomendació",
    "en": "recomendation"
  },
  "onboardings": {
    "ca": "onboardings",
    "en": "onboardings"
  },
  "válida": {
    "ca": "vàlida",
    "en": "valid"
  },
  "prohibido": {
    "ca": "prohibit",
    "en": "forbidden"
  },
  "evidencia": {
    "ca": "evidència",
    "en": "evidence"
  },
  "delito": {
    "ca": "delicte",
    "en": "offense"
  },
  "disponibles": {
    "ca": "disponibles",
    "en": "available"
  },
  "procariota": {
    "ca": "procariota",
    "en": "prokaryote"
  },
  "eucariota": {
    "ca": "eucariota",
    "en": "eukaryote"
  },
  "estricta": {
    "ca": "estricta",
    "en": "strict"
  },
  "métodos": {
    "ca": "mètodes",
    "en": "methods"
  },
  "calma": {
    "ca": "calma",
    "en": "calm"
  },
  "café": {
    "ca": "cafè",
    "en": "coffee"
  },
  "minx": {
    "ca": "minx",
    "en": "minx"
  },
  "minz": {
    "ca": "minz",
    "en": "minz"
  },
  "finalización": {
    "ca": "finalizació",
    "en": "finalization"
  },
  "dificultades": {
    "ca": "dificultats",
    "en": "difficulties"
  },
  "inmediatamente": {
    "ca": "inmediatament",
    "en": "inmediataly"
  },
  "aceptadas": {
    "ca": "acceptades",
    "en": "accepted"
  },
  "rechazadas": {
    "ca": "rebutjades",
    "en": "rejected"
  },
  "agregados": {
    "ca": "agregats",
    "en": "agreged"
  },
  "expedientes": {
    "ca": "expedients",
    "en": "records"
  },
  "escribiendo": {
    "ca": "escrivint",
    "en": "writing"
  },
  "bienvenida": {
    "ca": "benvinguda",
    "en": "welcome"
  },
  "efectos": {
    "ca": "efectes",
    "en": "effects"
  },
  "horaria": {
    "ca": "horària",
    "en": "time"
  },
  "permiso": {
    "ca": "permís",
    "en": "permission"
  },
  "explícito": {
    "ca": "explícit",
    "en": "explicit"
  },
  "medida": {
    "ca": "mesura",
    "en": "action"
  },
  "proporcional": {
    "ca": "proporcional",
    "en": "proportional"
  },
  "distributiva": {
    "ca": "distributiva",
    "en": "distributive"
  },
  "representación": {
    "ca": "representació",
    "en": "representation"
  },
  "comentario": {
    "ca": "comentari",
    "en": "comment"
  },
  "docs": {
    "ca": "docs",
    "en": "docs"
  },
  "check": {
    "ca": "check",
    "en": "check"
  },
  "dpo": {
    "ca": "dpo",
    "en": "dpo"
  },
  "iniciadas": {
    "ca": "iniciades",
    "en": "started"
  },
  "aplicar": {
    "ca": "aplicar",
    "en": "apply"
  },
  "entrevista": {
    "ca": "entrevista",
    "en": "interview"
  },
  "solicitada": {
    "ca": "sol·licitada",
    "en": "requested"
  },
  "iniciales": {
    "ca": "inicials",
    "en": "initial"
  },
  "aipizarra": {
    "ca": "aipizarra",
    "en": "aipizarra"
  },
  "reforzar": {
    "ca": "reforçar",
    "en": "reinforce"
  },
  "portabilidad": {
    "ca": "portabilitat",
    "en": "portability"
  },
  "estrictamente": {
    "ca": "estrictament",
    "en": "estrictaly"
  },
  "lugar": {
    "ca": "lloc",
    "en": "place"
  },
  "abusar": {
    "ca": "abusar",
    "en": "abuse"
  },
  "cádiz": {
    "ca": "cadis",
    "en": "cádiz"
  },
  "probable": {
    "ca": "probable",
    "en": "likely"
  },
  "incluir": {
    "ca": "incloure",
    "en": "include"
  },
  "ordenador": {
    "ca": "ordinador",
    "en": "computer"
  },
  "pc": {
    "ca": "pc",
    "en": "pc"
  },
  "mac": {
    "ca": "mac",
    "en": "mac"
  },
  "evaluaciones": {
    "ca": "evaluacions",
    "en": "evaluations"
  },
  "identificativo": {
    "ca": "identificatiu",
    "en": "identificative"
  },
  "explorador": {
    "ca": "explorador",
    "en": "browser"
  },
  "organizar": {
    "ca": "organitzar",
    "en": "organize"
  },
  "autoridad": {
    "ca": "autoritat",
    "en": "autority"
  },
  "obtener": {
    "ca": "obtenir",
    "en": "get"
  },
  "estructurado": {
    "ca": "estructurat",
    "en": "estructured"
  },
  "clasificación": {
    "ca": "clasificació",
    "en": "clasification"
  },
  "bancaria": {
    "ca": "bancària",
    "en": "bank"
  },
  "admitir": {
    "ca": "admetre",
    "en": "admit"
  },
  "incluidos": {
    "ca": "incluits",
    "en": "inclued"
  },
  "aleatoria": {
    "ca": "aleatòria",
    "en": "random"
  },
  "rápido": {
    "ca": "ràpid",
    "en": "fast"
  },
  "atribuidos": {
    "ca": "atribuits",
    "en": "atribued"
  },
  "enviadas": {
    "ca": "enviades",
    "en": "sent"
  },
  "detalles": {
    "ca": "detalls",
    "en": "details"
  },
  "subida": {
    "ca": "pujada",
    "en": "upload"
  },
  "cancelada": {
    "ca": "cancel·lada",
    "en": "cancelled"
  },
  "integrado": {
    "ca": "integrat",
    "en": "integred"
  },
  "seguras": {
    "ca": "segures",
    "en": "safe"
  },
  "gravedad": {
    "ca": "gravetat",
    "en": "severity"
  },
  "hallar": {
    "ca": "trobar",
    "en": "find"
  },
  "utilizada": {
    "ca": "utilitzada",
    "en": "used"
  },
  "trayectoria": {
    "ca": "trajectòria",
    "en": "trajectory"
  },
  "lugares": {
    "ca": "llocs",
    "en": "places"
  },
  "emblemáticos": {
    "ca": "emblemàtics",
    "en": "iconic"
  },
  "llamada": {
    "ca": "trucada",
    "en": "call"
  },
  "tokens": {
    "ca": "tokens",
    "en": "tokens"
  },
  "identificador": {
    "ca": "identificador",
    "en": "identifier"
  },
  "simulador": {
    "ca": "simulador",
    "en": "simulator"
  },
  "visibilidades": {
    "ca": "visibilitats",
    "en": "visibilities"
  },
  "modificación": {
    "ca": "modificació",
    "en": "modification"
  },
  "dau": {
    "ca": "dau",
    "en": "dau"
  },
  "mau": {
    "ca": "mau",
    "en": "mau"
  },
  "consumidos": {
    "ca": "consumits",
    "en": "consumed"
  },
  "xhr": {
    "ca": "xhr",
    "en": "xhr"
  },
  "status": {
    "ca": "status",
    "en": "status"
  },
  "fotografía": {
    "ca": "fotografia",
    "en": "photograph"
  },
  "mods": {
    "ca": "mods",
    "en": "mods"
  },
  "notificación": {
    "ca": "notificació",
    "en": "notification"
  },
  "controlado": {
    "ca": "controlat",
    "en": "controled"
  },
  "inclusión": {
    "ca": "inclusió",
    "en": "inclusion"
  },
  "variación": {
    "ca": "variació",
    "en": "variation"
  },
  "reembolso": {
    "ca": "reemborsament",
    "en": "refund"
  },
  "procesado": {
    "ca": "procesat",
    "en": "procesed"
  },
  "valioso": {
    "ca": "valiós",
    "en": "valious"
  },
  "amp": {
    "ca": "amp",
    "en": "amp"
  },
  "otoño": {
    "ca": "tardor",
    "en": "autumn"
  },
  "horizonte": {
    "ca": "horitzó",
    "en": "horizon"
  },
  "amanecer": {
    "ca": "alba",
    "en": "sunrise"
  },
  "original": {
    "ca": "original",
    "en": "original"
  },
  "padding": {
    "ca": "padding",
    "en": "padding"
  },
  "interior": {
    "ca": "interior",
    "en": "inner"
  },
  "obtenido": {
    "ca": "obtenit",
    "en": "obtened"
  },
  "consumo": {
    "ca": "consum",
    "en": "usage"
  },
  "puntero": {
    "ca": "punter",
    "en": "pointer"
  },
  "recibidos": {
    "ca": "recibits",
    "en": "recibed"
  },
  "formal": {
    "ca": "formal",
    "en": "formal"
  },
  "v": {
    "ca": "v",
    "en": "v"
  },
  "micro": {
    "ca": "micro",
    "en": "micro"
  },
  "silenciado": {
    "ca": "silenciat",
    "en": "muted"
  },
  "diagnóstico": {
    "ca": "diagnòstic",
    "en": "diagnostic"
  },
  "métrica": {
    "ca": "mètrica",
    "en": "metric"
  },
  "studycoins": {
    "ca": "studycoins",
    "en": "studycoins"
  },
  "criterio": {
    "ca": "criteri",
    "en": "criterion"
  },
  "esperado": {
    "ca": "esperat",
    "en": "espered"
  },
  "provisional": {
    "ca": "provisional",
    "en": "provisional"
  },
  "experiencia": {
    "ca": "experiència",
    "en": "experience"
  },
  "compartidas": {
    "ca": "compartides",
    "en": "shared"
  },
  "aceptada": {
    "ca": "acceptada",
    "en": "accepted"
  },
  "esfuerzo": {
    "ca": "esforç",
    "en": "effort"
  },
  "teen": {
    "ca": "teen",
    "en": "teen"
  },
  "itinerario": {
    "ca": "itinerari",
    "en": "roadmap"
  },
  "triángulo": {
    "ca": "triangle",
    "en": "triangle"
  },
  "ordenación": {
    "ca": "ordenació",
    "en": "ordenation"
  },
  "dinámica": {
    "ca": "dinàmica",
    "en": "dynamic"
  },
  "relaciones": {
    "ca": "relacions",
    "en": "relations"
  },
  "progress": {
    "ca": "progress",
    "en": "progress"
  },
  "acogedora": {
    "ca": "acollidora",
    "en": "cozy"
  },
  "planificada": {
    "ca": "planificada",
    "en": "planned"
  },
  "tranquila": {
    "ca": "tranquil·la",
    "en": "calm"
  },
  "mañana": {
    "ca": "demà",
    "en": "tomorrow"
  },
  "half": {
    "ca": "half",
    "en": "half"
  },
  "aplicada": {
    "ca": "aplicada",
    "en": "applied"
  },
  "haciendo": {
    "ca": "fent",
    "en": "doing"
  },
  "def": {
    "ca": "def",
    "en": "def"
  },
  "acumulados": {
    "ca": "acumulats",
    "en": "acumuled"
  },
  "severidades": {
    "ca": "severitats",
    "en": "severities"
  },
  "puestos": {
    "ca": "llocs",
    "en": "positions"
  },
  "contraste": {
    "ca": "contrast",
    "en": "contrast"
  },
  "nitidez": {
    "ca": "nitidesa",
    "en": "sharpness"
  },
  "anon": {
    "ca": "anon",
    "en": "anon"
  },
  "key": {
    "ca": "key",
    "en": "key"
  },
  "ganados": {
    "ca": "ganats",
    "en": "ganed"
  },
  "solicitado": {
    "ca": "sol·licitat",
    "en": "requested"
  },
  "reactivada": {
    "ca": "reactivada",
    "en": "reactivated"
  },
  "inventario": {
    "ca": "inventari",
    "en": "inventory"
  },
  "propio": {
    "ca": "propi",
    "en": "own"
  },
  "sana": {
    "ca": "sana",
    "en": "healthy"
  },
  "inercia": {
    "ca": "inèrcia",
    "en": "inertia"
  },
  "identificar": {
    "ca": "identificar",
    "en": "identify"
  },
  "curricular": {
    "ca": "curricular",
    "en": "curriculum"
  },
  "vapid": {
    "ca": "vapid",
    "en": "vapid"
  },
  "relación": {
    "ca": "relació",
    "en": "relation"
  },
  "jugadas": {
    "ca": "jugades",
    "en": "played"
  },
  "ganador": {
    "ca": "guanyador",
    "en": "winner"
  },
  "seleccionadas": {
    "ca": "seleccionades",
    "en": "selected"
  },
  "fines": {
    "ca": "finalitats",
    "en": "purposes"
  },
  "conectados": {
    "ca": "conectats",
    "en": "conected"
  },
  "reactivar": {
    "ca": "reactivar",
    "en": "reactivate"
  },
  "fácil": {
    "ca": "fàcil",
    "en": "easy"
  },
  "franja": {
    "ca": "franja",
    "en": "slot"
  },
  "preferida": {
    "ca": "preferida",
    "en": "preferred"
  },
  "huecos": {
    "ca": "buits",
    "en": "slots"
  },
  "cola": {
    "ca": "cua",
    "en": "queue"
  },
  "nextversion": {
    "ca": "nextversion",
    "en": "nextversion"
  },
  "ranking": {
    "ca": "ranking",
    "en": "ranking"
  },
  "comprobar": {
    "ca": "comprovar",
    "en": "check"
  },
  "exacta": {
    "ca": "exacta",
    "en": "exact"
  },
  "descanso": {
    "ca": "descans",
    "en": "break"
  },
  "sincronizando": {
    "ca": "sincronitzant",
    "en": "syncing"
  },
  "login": {
    "ca": "login",
    "en": "login"
  },
  "aceptación": {
    "ca": "aceptació",
    "en": "aceptation"
  },
  "vinculado": {
    "ca": "vinculat",
    "en": "vinculed"
  },
  "cinética": {
    "ca": "cinètica",
    "en": "kinetic"
  },
  "simplificar": {
    "ca": "simplificar",
    "en": "simplify"
  },
  "profundos": {
    "ca": "profunds",
    "en": "deep"
  },
  "sprint": {
    "ca": "sprint",
    "en": "sprint"
  },
  "cuaderno": {
    "ca": "quadern",
    "en": "notebook"
  },
  "sol": {
    "ca": "sol",
    "en": "sun"
  },
  "length": {
    "ca": "length",
    "en": "length"
  },
  "midstream": {
    "ca": "midstream",
    "en": "midstream"
  },
  "abort": {
    "ca": "abort",
    "en": "abort"
  },
  "saldo": {
    "ca": "saldo",
    "en": "balance"
  },
  "mov": {
    "ca": "mov",
    "en": "mov"
  },
  "flashcard": {
    "ca": "flashcard",
    "en": "flashcard"
  },
  "relajación": {
    "ca": "relajació",
    "en": "relajation"
  },
  "mínima": {
    "ca": "mínima",
    "en": "minimum"
  },
  "entrar": {
    "ca": "entrar",
    "en": "enter"
  },
  "hechos": {
    "ca": "fets",
    "en": "done"
  },
  "pasar": {
    "ca": "passar",
    "en": "send"
  },
  "tutoría": {
    "ca": "tutoria",
    "en": "tutoring"
  },
  "db": {
    "ca": "db",
    "en": "db"
  },
  "toca": {
    "ca": "toca",
    "en": "tap"
  },
  "empleado": {
    "ca": "empleat",
    "en": "empleed"
  },
  "plazas": {
    "ca": "places",
    "en": "spots"
  },
  "sustituir": {
    "ca": "substituir",
    "en": "replace"
  },
  "xpmult": {
    "ca": "xpmult",
    "en": "xpmult"
  },
  "atenuar": {
    "ca": "atenuar",
    "en": "duck"
  },
  "deriva": {
    "ca": "deriva",
    "en": "drift"
  },
  "orbital": {
    "ca": "orbital",
    "en": "orbital"
  },
  "border": {
    "ca": "border",
    "en": "border"
  },
  "x1m": {
    "ca": "x1m",
    "en": "x1m"
  },
  "stream": {
    "ca": "stream",
    "en": "stream"
  },
  "desplazamiento": {
    "ca": "desplaçament",
    "en": "scroll"
  },
  "ip": {
    "ca": "ip",
    "en": "ip"
  },
  "portugués": {
    "ca": "portuguès",
    "en": "portuguese"
  },
  "pt": {
    "ca": "pt",
    "en": "pt"
  },
  "deshabilitadas": {
    "ca": "deshabilitades",
    "en": "disabled"
  },
  "awaiting": {
    "ca": "awaiting",
    "en": "awaiting"
  },
  "reply": {
    "ca": "reply",
    "en": "reply"
  },
  "corrigiendo": {
    "ca": "corregint",
    "en": "grading"
  },
  "palabras": {
    "ca": "paraules",
    "en": "words"
  },
  "conversaciones": {
    "ca": "conversacions",
    "en": "conversations"
  },
  "eres": {
    "ca": "ets",
    "en": "you are"
  },
  "leer": {
    "ca": "llegir",
    "en": "read"
  },
  "jornada": {
    "ca": "jornada",
    "en": "day"
  },
  "fin": {
    "ca": "fi",
    "en": "end"
  },
  "sugerir": {
    "ca": "suggerir",
    "en": "suggest"
  },
  "sincronizado": {
    "ca": "sincronitzat",
    "en": "synced"
  },
  "capacidad": {
    "ca": "capacitat",
    "en": "capacity"
  },
  "populares": {
    "ca": "populars",
    "en": "popular"
  },
  "fallos": {
    "ca": "errors",
    "en": "mistakes"
  },
  "close": {
    "ca": "close",
    "en": "close"
  },
  "cambio": {
    "ca": "canvi",
    "en": "change"
  },
  "tasa": {
    "ca": "taxa",
    "en": "rate"
  },
  "lección": {
    "ca": "lliçó",
    "en": "lesson"
  },
  "verificar": {
    "ca": "verificar",
    "en": "verify"
  },
  "rls": {
    "ca": "rls",
    "en": "rls"
  },
  "requerir": {
    "ca": "requerir",
    "en": "require"
  },
  "round": {
    "ca": "round",
    "en": "round"
  },
  "results": {
    "ca": "results",
    "en": "results"
  },
  "config": {
    "ca": "config",
    "en": "config"
  },
  "change": {
    "ca": "change",
    "en": "change"
  },
  "country": {
    "ca": "country",
    "en": "country"
  },
  "desactivada": {
    "ca": "desactivada",
    "en": "disabled"
  },
  "seleccionados": {
    "ca": "seleccionats",
    "en": "seleccioned"
  },
  "caso": {
    "ca": "cas",
    "en": "case"
  },
  "reconectando": {
    "ca": "reconnectant",
    "en": "reconnecting"
  },
  "meta": {
    "ca": "meta",
    "en": "goal"
  },
  "pelo": {
    "ca": "cabell",
    "en": "hair"
  },
  "ropa": {
    "ca": "roba",
    "en": "clothing"
  },
  "responder": {
    "ca": "respondre",
    "en": "answer"
  },
  "proponer": {
    "ca": "proposar",
    "en": "propose"
  },
  "adhesiva": {
    "ca": "adhesiva",
    "en": "sticky"
  },
  "katex": {
    "ca": "katex",
    "en": "katex"
  },
  "group": {
    "ca": "group",
    "en": "group"
  },
  "class": {
    "ca": "class",
    "en": "class"
  },
  "planteamiento": {
    "ca": "plantejament",
    "en": "setup"
  },
  "clara": {
    "ca": "clara",
    "en": "clear"
  },
  "ritmo": {
    "ca": "ritme",
    "en": "pace"
  },
  "rey": {
    "ca": "rei",
    "en": "king"
  },
  "clima": {
    "ca": "clima",
    "en": "weather"
  },
  "ctrl": {
    "ca": "ctrl",
    "en": "ctrl"
  },
  "cmd": {
    "ca": "cmd",
    "en": "cmd"
  },
  "aurora": {
    "ca": "aurora",
    "en": "aurora"
  },
  "destinatario": {
    "ca": "destinatari",
    "en": "recipient"
  },
  "ca": {
    "ca": "ca",
    "en": "ca"
  },
  "desestimados": {
    "ca": "desestimats",
    "en": "desestimed"
  },
  "action": {
    "ca": "action",
    "en": "action"
  },
  "juegos": {
    "ca": "jocs",
    "en": "games"
  },
  "player": {
    "ca": "player",
    "en": "player"
  },
  "truth": {
    "ca": "truth",
    "en": "truth"
  },
  "or": {
    "ca": "or",
    "en": "or"
  },
  "lie": {
    "ca": "lie",
    "en": "lie"
  },
  "n": {
    "ca": "n",
    "en": "n"
  },
  "francés": {
    "ca": "francès",
    "en": "french"
  },
  "fr": {
    "ca": "fr",
    "en": "fr"
  },
  "declarar": {
    "ca": "declarar",
    "en": "declare"
  },
  "bachillerato": {
    "ca": "batxillerat",
    "en": "high school"
  },
  "repetir": {
    "ca": "repetir",
    "en": "retake"
  },
  "ordenar": {
    "ca": "ordenar",
    "en": "sort"
  },
  "anuncios": {
    "ca": "anuncis",
    "en": "announcements"
  },
  "automatizada": {
    "ca": "automatitzada",
    "en": "automated"
  },
  "tono": {
    "ca": "to",
    "en": "tone"
  },
  "piel": {
    "ca": "pell",
    "en": "skin"
  },
  "tengo": {
    "ca": "tinc",
    "en": "I have"
  },
  "rápida": {
    "ca": "ràpida",
    "en": "fast"
  },
  "usos": {
    "ca": "usos",
    "en": "uses"
  },
  "creada": {
    "ca": "creada",
    "en": "created"
  },
  "adult": {
    "ca": "adult",
    "en": "adult"
  },
  "líneas": {
    "ca": "línies",
    "en": "lines"
  },
  "mitocondrias": {
    "ca": "mitocondris",
    "en": "mitochondria"
  },
  "olas": {
    "ca": "onades",
    "en": "waves"
  },
  "mar": {
    "ca": "mar",
    "en": "sea"
  },
  "liga": {
    "ca": "lliga",
    "en": "league"
  },
  "época": {
    "ca": "època",
    "en": "era"
  },
  "significado": {
    "ca": "significat",
    "en": "significed"
  },
  "desestimado": {
    "ca": "desestimat",
    "en": "desestimed"
  },
  "estancada": {
    "ca": "estancada",
    "en": "stalled"
  },
  "event": {
    "ca": "event",
    "en": "event"
  },
  "most": {
    "ca": "most",
    "en": "most"
  },
  "likely": {
    "ca": "likely",
    "en": "likely"
  },
  "avanzadas": {
    "ca": "avançades",
    "en": "advanced"
  },
  "informativa": {
    "ca": "informativa",
    "en": "informational"
  },
  "mayor": {
    "ca": "major",
    "en": "higher"
  },
  "suspendidos": {
    "ca": "suspendits",
    "en": "suspended"
  },
  "descartados": {
    "ca": "descartats",
    "en": "descarted"
  },
  "24h": {
    "ca": "24h",
    "en": "24h"
  },
  "desconexión": {
    "ca": "desconnexió",
    "en": "disconnect"
  },
  "ideas": {
    "ca": "ideas",
    "en": "ideas"
  },
  "respondidas": {
    "ca": "respostes",
    "en": "answered"
  },
  "interesante": {
    "ca": "interessant",
    "en": "interesting"
  },
  "equipos": {
    "ca": "equips",
    "en": "teams"
  },
  "lápiz": {
    "ca": "llapis",
    "en": "pencil"
  },
  "matemáticas": {
    "ca": "matemàtiques",
    "en": "mathematics"
  },
  "reproducir": {
    "ca": "reproduir",
    "en": "play"
  },
  "naturaleza": {
    "ca": "natura",
    "en": "nature"
  },
  "cosméticos": {
    "ca": "cosmètics",
    "en": "cosmetics"
  },
  "moderation": {
    "ca": "moderation",
    "en": "moderation"
  },
  "sync": {
    "ca": "sync",
    "en": "sync"
  },
  "draw": {
    "ca": "draw",
    "en": "draw"
  },
  "intermedia": {
    "ca": "intermèdia",
    "en": "intermediate"
  },
  "bloqueados": {
    "ca": "bloqueats",
    "en": "bloqueed"
  },
  "dominadas": {
    "ca": "dominades",
    "en": "mastered"
  },
  "respondida": {
    "ca": "resposta",
    "en": "answered"
  },
  "encanta": {
    "ca": "encanta",
    "en": "loves"
  },
  "rectángulo": {
    "ca": "rectangle",
    "en": "rectangle"
  },
  "concepto": {
    "ca": "concepte",
    "en": "concept"
  },
  "repasando": {
    "ca": "repassant",
    "en": "reviewing"
  },
  "reiniciar": {
    "ca": "reiniciar",
    "en": "reset"
  },
  "fallbacks": {
    "ca": "fallbacks",
    "en": "fallbacks"
  },
  "cancelled": {
    "ca": "cancelled",
    "en": "cancelled"
  },
  "destacada": {
    "ca": "destacada",
    "en": "featured"
  },
  "operativo": {
    "ca": "operatiu",
    "en": "operational"
  },
  "refrescar": {
    "ca": "refrescar",
    "en": "refresh"
  },
  "básicas": {
    "ca": "bàsiques",
    "en": "basic"
  },
  "visitadas": {
    "ca": "visitades",
    "en": "visited"
  },
  "prev": {
    "ca": "prev",
    "en": "prev"
  },
  "regenerar": {
    "ca": "regenerar",
    "en": "regenerate"
  },
  "rotar": {
    "ca": "rotar",
    "en": "rotate"
  },
  "miércoles": {
    "ca": "dimecres",
    "en": "wednesday"
  },
  "abandonar": {
    "ca": "abandonar",
    "en": "leave"
  },
  "permitido": {
    "ca": "permès",
    "en": "allowed"
  },
  "estratega": {
    "ca": "estrateg",
    "en": "strategist"
  },
  "imparable": {
    "ca": "imparable",
    "en": "unstoppable"
  },
  "repasado": {
    "ca": "repasat",
    "en": "repased"
  },
  "dominado": {
    "ca": "dominat",
    "en": "domined"
  },
  "standard": {
    "ca": "standard",
    "en": "standard"
  },
  "advanced": {
    "ca": "advanced",
    "en": "advanced"
  },
  "encolado": {
    "ca": "encolat",
    "en": "encoled"
  },
  "cancelar": {
    "ca": "cancel·lar",
    "en": "cancel"
  },
  "selected": {
    "ca": "selected",
    "en": "selected"
  },
  "insignia": {
    "ca": "insígnia",
    "en": "badge"
  },
  "expulsar": {
    "ca": "expulsar",
    "en": "kick"
  },
  "pestañas": {
    "ca": "pestanyes",
    "en": "tabs"
  },
  "g": {
    "ca": "g",
    "en": "g"
  },
  "privadas": {
    "ca": "privades",
    "en": "private"
  },
  "finished": {
    "ca": "finished",
    "en": "finished"
  },
  "objetiva": {
    "ca": "objectiva",
    "en": "objective"
  },
  "disabled": {
    "ca": "disabled",
    "en": "disabled"
  },
  "pausadas": {
    "ca": "pausades",
    "en": "paused"
  },
  "resolved": {
    "ca": "resolved",
    "en": "resolved"
  },
  "adjuntar": {
    "ca": "adjuntar",
    "en": "attach"
  },
  "anterior": {
    "ca": "anterior",
    "en": "previous"
  },
  "guardada": {
    "ca": "desada",
    "en": "saved"
  },
  "revocado": {
    "ca": "revocat",
    "en": "revoced"
  },
  "distance": {
    "ca": "distance",
    "en": "distance"
  },
  "deshacer": {
    "ca": "desfer",
    "en": "undo"
  },
  "adivinar": {
    "ca": "endevinar",
    "en": "guess"
  },
  "reportar": {
    "ca": "denunciar",
    "en": "report"
  },
  "marcadas": {
    "ca": "marcades",
    "en": "marked"
  },
  "gusta": {
    "ca": "agrada",
    "en": "likes"
  },
  "ts": {
    "ca": "ts",
    "en": "ts"
  },
  "ciencias": {
    "ca": "ciències",
    "en": "ciences"
  },
  "aprendiz": {
    "ca": "aprenent",
    "en": "apprentice"
  },
  "detener": {
    "ca": "aturar",
    "en": "stop"
  },
  "ninguna": {
    "ca": "cap",
    "en": "none"
  },
  "economy": {
    "ca": "economy",
    "en": "economy"
  },
  "trabajo": {
    "ca": "feina",
    "en": "work"
  },
  "private": {
    "ca": "private",
    "en": "private"
  },
  "copiado": {
    "ca": "copiat",
    "en": "copied"
  },
  "portada": {
    "ca": "portada",
    "en": "home"
  },
  "secrets": {
    "ca": "secrets",
    "en": "secrets"
  },
  "viernes": {
    "ca": "divendres",
    "en": "friday"
  },
  "domingo": {
    "ca": "diumenge",
    "en": "sunday"
  },
  "ajustes": {
    "ca": "ajustos",
    "en": "settings"
  },
  "english": {
    "ca": "english",
    "en": "english"
  },
  "vez": {
    "ca": "vegada",
    "en": "time"
  },
  "euskera": {
    "ca": "basc",
    "en": "basque"
  },
  "gallego": {
    "ca": "gallec",
    "en": "galician"
  },
  "t": {
    "ca": "t",
    "en": "t"
  },
  "friends": {
    "ca": "friends",
    "en": "friends"
  },
  "implica": {
    "ca": "implica",
    "en": "implies"
  },
  "erudito": {
    "ca": "erudit",
    "en": "scholar"
  },
  "maestro": {
    "ca": "mestre",
    "en": "master"
  },
  "closed": {
    "ca": "closed",
    "en": "closed"
  },
  "member": {
    "ca": "member",
    "en": "member"
  },
  "public": {
    "ca": "public",
    "en": "public"
  },
  "fijada": {
    "ca": "fixada",
    "en": "pinned"
  },
  "urgent": {
    "ca": "urgent",
    "en": "urgent"
  },
  "medium": {
    "ca": "medium",
    "en": "medium"
  },
  "martes": {
    "ca": "dimarts",
    "en": "tuesday"
  },
  "jueves": {
    "ca": "dijous",
    "en": "thursday"
  },
  "sábado": {
    "ca": "dissabte",
    "en": "saturday"
  },
  "grueso": {
    "ca": "gruixut",
    "en": "thick"
  },
  "català": {
    "ca": "català",
    "en": "català"
  },
  "imagen": {
    "ca": "imatge",
    "en": "image"
  },
  "flecha": {
    "ca": "fletxa",
    "en": "arrow"
  },
  "elipse": {
    "ca": "el·lipse",
    "en": "ellipse"
  },
  "extras": {
    "ca": "extras",
    "en": "extras"
  },
  "record": {
    "ca": "record",
    "en": "record"
  },
  "mentor": {
    "ca": "mentor",
    "en": "mentor"
  },
  "gi": {
    "ca": "gi",
    "en": "gi"
  },
  "año": {
    "ca": "any",
    "en": "year"
  },
  "reset": {
    "ca": "reset",
    "en": "reset"
  },
  "retry": {
    "ca": "retry",
    "en": "retry"
  },
  "delta": {
    "ca": "delta",
    "en": "delta"
  },
  "owner": {
    "ca": "owner",
    "en": "owner"
  },
  "vetar": {
    "ca": "vetar",
    "en": "ban"
  },
  "lunes": {
    "ca": "dilluns",
    "en": "monday"
  },
  "alt": {
    "ca": "alt",
    "en": "alt"
  },
  "free": {
    "ca": "free",
    "en": "free"
  },
  "plus": {
    "ca": "plus",
    "en": "plus"
  },
  "host": {
    "ca": "host",
    "en": "host"
  },
  "warn": {
    "ca": "warn",
    "en": "warn"
  },
  "high": {
    "ca": "high",
    "en": "high"
  },
  "goma": {
    "ca": "goma",
    "en": "eraser"
  },
  "fino": {
    "ca": "fi",
    "en": "thin"
  },
  "útil": {
    "ca": "útil",
    "en": "useful"
  },
  "pro": {
    "ca": "pro",
    "en": "pro"
  },
  "low": {
    "ca": "low",
    "en": "low"
  },
  "2px": {
    "ca": "2px",
    "en": "2px"
  },
  "3px": {
    "ca": "3px",
    "en": "3px"
  },
  "5px": {
    "ca": "5px",
    "en": "5px"
  },
  "8px": {
    "ca": "8px",
    "en": "8px"
  },
  "aa": {
    "ca": "aa",
    "en": "aa"
  },
  "fp": {
    "ca": "fp",
    "en": "fp"
  },
  "armario": {
    "ca": "armari",
    "en": "closet"
  },
  "armarios": {
    "ca": "armaris",
    "en": "closets"
  },
  "onda": {
    "ca": "ona",
    "en": "wave"
  },
  "anfitriona": {
    "ca": "amfitriona",
    "en": "host"
  },
  "aplica": {
    "ca": "aplica",
    "en": "apply"
  },
  "mensuales": {
    "ca": "mensuals",
    "en": "monthly"
  },
  "insertar": {
    "ca": "inserir",
    "en": "insert"
  },
  "inserta": {
    "ca": "insereix",
    "en": "insert"
  },
  "estancado": {
    "ca": "estancat",
    "en": "stagnant"
  },
  "básicos": {
    "ca": "bàsics",
    "en": "basic"
  },
  "intermedios": {
    "ca": "intermedis",
    "en": "intermediate"
  },
  "abandona": {
    "ca": "abandona",
    "en": "leaves"
  },
  "abandonado": {
    "ca": "abandonat",
    "en": "abandoned"
  },
  "accesos": {
    "ca": "accessos",
    "en": "accesses"
  },
  "voces": {
    "ca": "veus",
    "en": "voices"
  },
  "estilos": {
    "ca": "estils",
    "en": "styles"
  },
  "conserva": {
    "ca": "conserva",
    "en": "keeps"
  },
  "diagrama": {
    "ca": "diagrama",
    "en": "diagram"
  },
  "petición": {
    "ca": "petició",
    "en": "request"
  },
  "presupuestos": {
    "ca": "pressupostos",
    "en": "budgets"
  },
  "carga": {
    "ca": "càrrega",
    "en": "load"
  },
  "claves": {
    "ca": "claus",
    "en": "keys"
  },
  "verbo": {
    "ca": "verb",
    "en": "verb"
  },
  "incidente": {
    "ca": "incident",
    "en": "incident"
  },
  "pudo": {
    "ca": "va poder",
    "en": "could"
  },
  "pudieron": {
    "ca": "van poder",
    "en": "could"
  },
  "puedes": {
    "ca": "pots",
    "en": "you can"
  },
  "pueden": {
    "ca": "poden",
    "en": "can"
  },
  "debe": {
    "ca": "ha de",
    "en": "must"
  },
  "escribe": {
    "ca": "escriu",
    "en": "write"
  },
  "válido": {
    "ca": "vàlid",
    "en": "valid"
  },
  "importar": {
    "ca": "importar",
    "en": "import"
  },
  "vincular": {
    "ca": "vincular",
    "en": "link"
  },
  "desconectar": {
    "ca": "desconnectar",
    "en": "disconnect"
  },
  "metadatos": {
    "ca": "metadades",
    "en": "metadata"
  },
  "transcripción": {
    "ca": "transcripció",
    "en": "transcript"
  },
  "subtítulos": {
    "ca": "subtítols",
    "en": "subtitles"
  },
  "diapositivas": {
    "ca": "diapositives",
    "en": "slides"
  },
  "combinación": {
    "ca": "combinació",
    "en": "combination"
  },
  "combinaciones": {
    "ca": "combinacions",
    "en": "combinations"
  },
  "canciones": {
    "ca": "cançons",
    "en": "tracks"
  },
  "canción": {
    "ca": "cançó",
    "en": "track"
  },
  "escuchar": {
    "ca": "escoltar",
    "en": "listen"
  },
  "quitar": {
    "ca": "treure",
    "en": "remove"
  },
  "renombrar": {
    "ca": "canviar el nom",
    "en": "rename"
  },
  "añade": {
    "ca": "afegeix",
    "en": "add"
  },
  "creado": {
    "ca": "creat",
    "en": "created"
  },
  "encontrado": {
    "ca": "trobat",
    "en": "found"
  },
  "encontrada": {
    "ca": "trobada",
    "en": "found"
  },
  "eliminado": {
    "ca": "eliminat",
    "en": "deleted"
  },
  "eliminada": {
    "ca": "eliminada",
    "en": "deleted"
  },
  "correctamente": {
    "ca": "correctament",
    "en": "successfully"
  },
  "obligatorio": {
    "ca": "obligatori",
    "en": "required"
  },
  "obligatorios": {
    "ca": "obligatoris",
    "en": "required"
  },
  "subiendo": {
    "ca": "pujant",
    "en": "uploading"
  },
  "subido": {
    "ca": "pujat",
    "en": "uploaded"
  },
  "pegado": {
    "ca": "enganxat",
    "en": "pasted"
  },
  "pega": {
    "ca": "enganxa",
    "en": "paste"
  },
  "pegar": {
    "ca": "enganxar",
    "en": "paste"
  },
  "vídeos": {
    "ca": "vídeos",
    "en": "videos"
  }
};

export function contractCatalan(text: string): string {
  return text
    .replace(/\bde\s+el\b/gi, 'del')
    .replace(/\bde\s+els\b/gi, 'dels')
    .replace(/\ba\s+el\b/gi, 'al')
    .replace(/\ba\s+els\b/gi, 'als')
    .replace(/\bde\s+([aàeèiíoòuùh])/gi, "d'$1")
    .replace(/\bDe\s+([aàeèiíoòuùh])/g, "D'$1")
    .replace(/\bel\s+([aàeèiíoòuùh])/gi, "l'$1")
    .replace(/\bEl\s+([aàeèiíoòuùh])/g, "L'$1");
}

export function fixEnglishGrammar(text: string): string {
  return text
    .replace(/\bthe\s+my\b/gi, 'my')
    .replace(/\bthe\s+your\b/gi, 'your')
    .replace(/\bthe\s+their\b/gi, 'their')
    .replace(/\bthe\s+our\b/gi, 'our')
    .replace(/\ba\s+([aeiou])/gi, 'an $1')
    .replace(/\bA\s+([aeiou])/g, 'An $1');
}


export function lookupWithInflection(word: string, locale: 'ca' | 'en'): string | null {
  const lower = word.toLowerCase();
  if (VOCAB_DICT[lower]) return VOCAB_DICT[lower][locale];

  // Plural ending with "es"
  if (lower.endsWith('es')) {
    const stem = lower.slice(0, -2);
    if (VOCAB_DICT[stem]) {
      const base = VOCAB_DICT[stem][locale];
      if (locale === 'ca') {
        return base.endsWith('l') || base.endsWith('r') || base.endsWith('t') || base.endsWith('d') || base.endsWith('c') ? base + 's' : base + 'es';
      } else {
        return base;
      }
    }
  }

  // Plural ending with "s"
  if (lower.endsWith('s')) {
    const stem = lower.slice(0, -1);
    if (VOCAB_DICT[stem]) {
      const base = VOCAB_DICT[stem][locale];
      if (locale === 'ca') {
        if (base.endsWith('a')) return base.slice(0, -1) + 'es';
        return base + 's';
      } else {
        return base.endsWith('e') ? base + 's' : base;
      }
    }
  }

  // Feminine ending with "a"
  if (lower.endsWith('a')) {
    const stem = lower.slice(0, -1) + 'o';
    if (VOCAB_DICT[stem]) {
      const base = VOCAB_DICT[stem][locale];
      if (locale === 'ca') {
        return base.endsWith('o') ? base.slice(0, -1) + 'a' : base + 'a';
      } else {
        return base;
      }
    }
  }

  // Feminine plural ending with "as"
  if (lower.endsWith('as')) {
    const stem = lower.slice(0, -2) + 'o';
    if (VOCAB_DICT[stem]) {
      const base = VOCAB_DICT[stem][locale];
      if (locale === 'ca') {
        return base.endsWith('o') ? base.slice(0, -1) + 'es' : base + 'es';
      } else {
        return base;
      }
    }
  }

  return null;
}
