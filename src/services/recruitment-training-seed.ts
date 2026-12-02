import { db } from '../db/index.ts';
import { recruitmentTrainingModules, recruitmentTrainingProgress } from '../db/schema.ts';
import { isMigration0015Applied } from './academy-student-seed.ts';
import { eq } from 'drizzle-orm';

export interface StaffTrainingSeedItem {
  id: string;
  slug: string;
  targetRole: 'MODERATOR' | 'ADMIN';
  title: string;
  summary: string;
  contentMarkdown: string;
  keyPoints: string[];
  practicalCases: Array<{ scenario: string; expectedAction: string }>;
  estimatedMinutes: number;
  displayOrder: number;
  isPublished: boolean;
}

export const RECRUITMENT_TRAINING_SEED: StaffTrainingSeedItem[] = [
  // ==================== MODERATOR SYLLABUS ====================
  {
    id: 'rtm-mod-1',
    slug: 'mod-normas-y-convivencia',
    targetRole: 'MODERATOR',
    title: '1. Normas de MyStudent y Convivencia Escolar',
    summary:
      'Principios rectores de respeto, seguridad de menores, integridad académica y lenguaje aceptable en comunidad y clases.',
    contentMarkdown: `## Marco general de convivencia en MyStudent
MyStudent es un entorno educativo diseñado para estudiantes de Primaria, ESO, Bachillerato, Universidad y Oposiciones. Como Moderador/a tu función principal es proteger el clima de estudio con criterio educativo, proporcionalidad y serenidad.

### Pilares obligatorios
1. **Tolerancia cero ante acoso, amenazas, humillación o doxxing**: cualquier publicación o mensaje directo reportado con insultos graves, difusión de datos personales o suplantación debe ser contenido de inmediato.
2. **Protección reforzada de menores**: nunca solicites datos personales privados fuera de los flujos verificados de autorización parental ni permitas enlaces externos sospechosos en grupos abiertos.
3. **Integridad académica**: los apuntes y grupos colaborativos buscan ayudar a comprender la materia, no suplantar exámenes oficiales ni difundir contenido ilícito o con derechos vulnerados.
4. **Claridad sin hostilidad**: al aplicar una advertencia o cierre de hilo, comunica siempre la norma concreta aplicada de forma neutral y respetuosa.`,
    keyPoints: [
      'Aplica criterios objetivos basados en las normas publicadas, nunca en afinidades personales.',
      'Distingue entre un error inocente de un estudiante nuevo y una conducta reiterada o malintencionada.',
      'Documenta siempre la razón exacta de cada acción en el registro de moderación.',
    ],
    practicalCases: [
      {
        scenario:
          'Un alumno comparte en un grupo de estudio capturas con insultos hacia un compañero de su clase.',
        expectedAction:
          'Ocultar o eliminar la publicación de inmediato, emitir advertencia formal (o suspensión temporal si es reincidente) y conservar referencia del reporte sin exponer al reportante.',
      },
      {
        scenario:
          'Dos estudiantes discuten acaloradamente sobre la solución de un ejercicio sin insultos personales.',
        expectedAction:
          'No sancionar precipitadamente; intervenir recordando el respeto en el debate y redirigir hacia la explicación académica.',
      },
    ],
    estimatedMinutes: 15,
    displayOrder: 1,
    isPublished: true,
  },
  {
    id: 'rtm-mod-2',
    slug: 'mod-sanciones-graduadas-y-reportes',
    targetRole: 'MODERATOR',
    title: '2. Escala Graduada de Sanciones y Triaje de Reportes',
    summary:
      'Cómo priorizar reportes por severidad y aplicar la escala de 5 niveles desde aviso preventivo hasta escalado de bloqueo.',
    contentMarkdown: `## Escala de actuación graduada (5 niveles)
Toda medida disciplinaria debe guardar proporción entre la gravedad del hecho, el impacto en terceros y el historial previo del usuario.

### Niveles de respuesta
- **Nivel 1 · Aviso educativo / recordatorio**: primer incidente leve (spam accidental, título confuso, publicación fuera de tema).
- **Nivel 2 · Retirada de contenido + advertencia registrada**: lenguaje inapropiado menor, enlaces promocionales no autorizados o desinformación reiterada.
- **Nivel 3 · Silencio o restricción temporal (24–72 h)**: reincidencia tras aviso previo, discusiones agresivas o abuso del sistema de mensajes.
- **Nivel 4 · Suspensión temporal de cuenta (escalada a Admin si excede ámbito de moderador)**: acoso persistente, evasión de restricciones con cuentas secundarias o suplantación leve.
- **Nivel 5 · Bloqueo inmediato y escalado urgente a Administración**: amenazas graves, contenido ilegal, grooming/riesgo sobre menores o compromiso de seguridad.`,
    keyPoints: [
      'Prioriza primero los reportes con prioridad ALTA/CRÍTICA relacionados con seguridad de menores o acoso.',
      'Nunca reveles la identidad de quien envió el reporte.',
      'Si tienes conflicto de interés o cercanía con el usuario reportado, abstente y reasigna el caso.',
    ],
    practicalCases: [
      {
        scenario:
          'Llega un reporte por spam repetido de enlaces externos en 4 grupos distintos en 10 minutos.',
        expectedAction:
          'Retirar los mensajes masivos, aplicar restricción preventiva e investigar si la cuenta fue comprometida; escalar a Admin si hay patrón de bot.',
      },
    ],
    estimatedMinutes: 18,
    displayOrder: 2,
    isPublished: true,
  },
  {
    id: 'rtm-mod-3',
    slug: 'mod-imparcialidad-y-menores',
    targetRole: 'MODERATOR',
    title: '3. Imparcialidad, Conflictos de Interés y Seguridad de Menores',
    summary:
      'Protocolo de abstención ante conocidos, trato con familias/tutores y escalado prioritario en incidentes sensibles.',
    contentMarkdown: `## Neutralidad y protección de la infancia
El rol de Moderador implica responsabilidad fiduciaria frente a toda la comunidad educativa.

### Reglas de imparcialidad
1. **Abstención obligatoria**: si un reporte involucra a un amigo cercano, compañero directo de clase o a alguien con quien mantienes una disputa previa, debes abstenerte de resolverlo y dejar constancia para otro Moderador o Admin.
2. **Privacidad de datos de menores**: los menores de 14 años en España cuentan con flujo específico de autorización de madre/padre/tutor legal. Ningún moderador puede validar manualmente documentos de identidad ni almacenar datos fuera del sistema legal oficial.
3. **No prometer resoluciones fuera de competencia**: si una familia solicita rectificación o supresión RGPD (ARCO+), deriva el caso al canal de Administración y Soporte Legal.`,
    keyPoints: [
      'Jamás utilices herramientas de moderación en disputas personales.',
      'Cualquier indicio de riesgo hacia un menor se escala en el acto a ADMIN/SUPERADMIN con captura y marca temporal.',
      'No compartas capturas de reportes internos en chats externos ni redes sociales.',
    ],
    practicalCases: [
      {
        scenario:
          'Un usuario conocido tuyo de tu instituto te pide por mensaje privado que borres una advertencia legítima que otro moderador le puso.',
        expectedAction:
          'Rechazar la petición cordialmente explicando el canal oficial de revisión/soporte y notificar a Administración si insiste.',
      },
    ],
    estimatedMinutes: 14,
    displayOrder: 3,
    isPublished: true,
  },
  {
    id: 'rtm-mod-4',
    slug: 'mod-soporte-privacidad-y-escalado',
    targetRole: 'MODERATOR',
    title: '4. Tickets de Soporte, Confidencialidad y Límites del Rol',
    summary:
      'Uso adecuado de notas internas vs respuestas públicas, respeto a la privacidad y cuándo escalar a Administración.',
    contentMarkdown: `## Atención en tickets y comunicación profesional
Cuando un moderador tiene acceso autorizado al panel de soporte o reportes:

- **Notas internas**: reservadas para contexto técnico, antecedentes y coordinación de equipo. El usuario nunca ve el texto interno; aun así, redacta siempre de forma profesional, objetiva y verificable.
- **Cero acceso a datos privados innecesarios**: nunca solicites contraseñas, tokens ni datos bancarios/sensibles al usuario.
- **Límites claros del Moderador**: un moderador no cambia roles administrativos, no accede a backups globales, no modifica textos legales ni ajusta configuraciones críticas del sistema.`,
    keyPoints: [
      'Usa plantillas claras, empatía y pasos accionables en la respuesta visible.',
      'Nunca copies contenido de notas internas en mensajes públicos.',
      'Escala de inmediato fallos técnicos críticos, brechas de datos o solicitudes ARCO+.',
    ],
    practicalCases: [
      {
        scenario:
          'Un estudiante abre un ticket diciendo que no recuerda su contraseña y pide que se la cambies manualmente.',
        expectedAction:
          'Indicarle el flujo oficial de recuperación de contraseña por correo; nunca pedirle datos privados ni intentar acceder a su sesión.',
      },
    ],
    estimatedMinutes: 12,
    displayOrder: 4,
    isPublished: true,
  },

  // ==================== ADMIN SYLLABUS (GATED) ====================
  {
    id: 'rtm-adm-1',
    slug: 'adm-centro-control-y-analitica-sin-pii',
    targetRole: 'ADMIN',
    title: '1. Centro de Control y Analítica Agregada sin PII',
    summary:
      'Gobierno de la plataforma, lectura de métricas agregadas y regla estricta de acceso excepcional bajo auditoría.',
    contentMarkdown: `## Arquitectura del Centro de Control Administrativo
La administración de MyStudent se rige por el principio de **mínimo privilegio y privacidad por diseño**.

### Analítica vs Datos Personales (PII)
1. **Vistas globales y KPIs agregados**: los paneles de Analíticas y Resumen muestran métricas de uso anónimas o agregadas (usuarios activos, sesiones de estudio, tasa de resolución, uso de IA). Nunca se muestran correos, teléfonos ni mensajes privados en reportes estadísticos.
2. **Acceso individual excepcional (Expediente de Usuario)**: consultar datos identificativos de un usuario solo se justifica ante un ticket de soporte activo, una investigación de abuso, una solicitud legal ARCO+ o verificación de seguridad. Todo acceso administrativo queda registrado en \`admin_logs\`.
3. **Separación ADMIN vs SUPERADMIN**: solo SUPERADMIN puede promover o degradar otros administradores y gestionar operaciones soberanas críticas.`,
    keyPoints: [
      'La visibilidad global no equivale a derecho de inspección arbitraria de cuentas privadas.',
      'Toda acción crítica (cambio de rol, suspensión, bloqueo, edición legal) genera registro de auditoría inmutable.',
      'Verifica siempre el impacto antes de modificar ajustes globales de plataforma.',
    ],
    practicalCases: [
      {
        scenario:
          'Un administrador desea revisar los apuntes privados de un estudiante por simple curiosidad para ver cómo estudia.',
        expectedAction:
          'Prohibido tajantemente. El acceso a información individual sin causa operativa/soporte viola RGPD y políticas internas.',
      },
    ],
    estimatedMinutes: 16,
    displayOrder: 5,
    isPublished: true,
  },
  {
    id: 'rtm-adm-2',
    slug: 'adm-usuarios-roles-seguridad-e-incidentes',
    targetRole: 'ADMIN',
    title: '2. Gestión de Usuarios, Roles, Seguridad e Incidentes',
    summary:
      'Ciclo de vida de cuentas, bloqueos/suspensiones motivadas, respuesta a incidentes y control de permisos de staff.',
    contentMarkdown: `## Gestión responsable de cuentas y permisos
Los administradores gestionan estados de cuenta (\`ACTIVE\`, \`SUSPENDED\`, \`BLOCKED\`) y roles operativos (\`STUDENT\`, \`MODERATOR\`).

### Buenas prácticas operativas
- **Motivación obligatoria**: ninguna suspensión o bloqueo se ejecuta sin motivo escrito claro y verificable. En suspensiones temporales debe establecerse fecha de revisión/fin.
- **Delegación controlada**: los permisos de moderadores revisores en Selección de personal o edición de Academy se conceden de forma granular y revocable.
- **Gestión de incidentes y backups**: ante una degradación de servicio o alerta de seguridad, abre incidente en Estado del sistema, coordina mitigación y verifica la integridad de copias de seguridad antes de restablecer el tráfico normal.`,
    keyPoints: [
      'Nunca otorgues el rol ADMIN por automatismo ni fuera del flujo formal aprobado.',
      'Cualquier modificación de estado de cuenta exige confirmación explícita y justificación auditada.',
      'Revisa periódicamente la matriz de roles y permisos para evitar privilegios huérfanos.',
    ],
    practicalCases: [
      {
        scenario:
          'Se detectan múltiples intentos fallidos de acceso y creación anómala de cuentas desde un patrón automatizado.',
        expectedAction:
          'Registrar incidente de seguridad, bloquear las cuentas abusivas con motivo documentado, revisar auditoría reciente y aplicar límites preventivos.',
      },
    ],
    estimatedMinutes: 18,
    displayOrder: 6,
    isPublished: true,
  },
  {
    id: 'rtm-adm-3',
    slug: 'adm-legal-rgpd-menores-y-versionado',
    targetRole: 'ADMIN',
    title: '3. Cumplimiento Legal (RGPD/LOPDGDD), Menores y Versionado',
    summary:
      'Gestión de documentos legales inmutables, autorizaciones de tutores de menores de 14 años y derechos ARCO+.',
    contentMarkdown: `## Cumplimiento normativo y protección de datos
MyStudent opera conforme al RGPD europeo y la LOPDGDD española.

### Responsabilidades legales de Administración
1. **Documentos legales versionados**: Política de Privacidad, Términos de Uso y Aviso de Cookies utilizan placeholders configurables y versiones históricas trazables. Nunca se sobrescribe el historial pasado sin crear nueva versión.
2. **Autorización parental (<14 años)**: validar con rigor documental las solicitudes de tutores legales antes de habilitar cuentas de menores sujetos a consentimiento parental.
3. **Solicitudes ARCO+ (Acceso, Rectificación, Supresión, Oposición, Portabilidad, Limitación)**: respetar los plazos legales de respuesta (máximo 30 días), validar la identidad del solicitante y documentar cada cierre en el módulo Legal.`,
    keyPoints: [
      'Los placeholders legales permiten actualizar datos del responsable sin reescribir manualmente todo el texto.',
      'Las aprobaciones de tutor legal requieren comprobación coherente y nunca deben hacerse a ciegas.',
      'El historial de consentimientos de usuarios debe mantenerse íntegro como evidencia de cumplimiento.',
    ],
    practicalCases: [
      {
        scenario:
          'Un usuario solicita la supresión definitiva de sus datos personales (derecho al olvido) mediante el panel ARCO+.',
        expectedAction:
          'Verificar titularidad, comprobar si existen obligaciones legales de conservación bloqueada, ejecutar el procedimiento y cerrar la solicitud dejando constancia dentro del plazo legal.',
      },
    ],
    estimatedMinutes: 20,
    displayOrder: 7,
    isPublished: true,
  },
  {
    id: 'rtm-adm-4',
    slug: 'adm-seleccion-personal-y-cms-academy',
    targetRole: 'ADMIN',
    title: '4. Selección de Personal y Gestión de MyStudent Academy',
    summary:
      'Evaluación imparcial de candidaturas, separación estricta entre aprobar y asignar rol, y mantenimiento del catálogo educativo.',
    contentMarkdown: `## Gobierno de Postulaciones y Curación Educativa
### Selección de personal (Staff Recruitment)
- **Evaluación integral**: un candidato debe valorarse por su historial, motivación, respuestas prácticas y nota objetiva + manual en el examen.
- **Separación estricta**: aprobar una candidatura nunca cambia el rol automáticamente. La asignación de rol (\`MODERATOR\` o \`ADMIN\`) requiere acción explícita posterior, y para \`ADMIN\` solo puede ejecutarla \`SUPERADMIN\`.
- **Banco privado de preguntas**: el banco de preguntas de exámenes de selección es estrictamente confidencial y nunca debe filtrarse al catálogo público.

### Gestión de MyStudent Academy (Estudiantes)
- Administrar asignaturas, categorías, temas, ejemplos resueltos, flashcards y tests verificados asegurando precisión pedagógica, nivel adecuado (\`Básico\`, \`Intermedio\`, \`Avanzado\`) y estado de revisión al día.`,
    keyPoints: [
      'Nunca apruebes ni resuelvas tu propia candidatura ni la de personas con conflicto de interés.',
      'Las observaciones internas del tribunal de selección jamás deben ser visibles para el candidato.',
      'Mantén los contenidos de MyStudent Academy rigurosamente verificados antes de publicarlos.',
    ],
    practicalCases: [
      {
        scenario:
          'Un candidato saca 85% en la parte tipo test, pero dejó en blanco o con respuestas irresponsables los casos prácticos de moderación.',
        expectedAction:
          'Corregir manualmente las preguntas abiertas reflejando la falta de criterio, dejar la candidatura en revisión o denegar/solicitar entrevista según rúbrica.',
      },
    ],
    estimatedMinutes: 16,
    displayOrder: 8,
    isPublished: true,
  },
];

export function canAccessAdminTraining(params: {
  userRole: string;
  adminEligible: boolean;
  hasActiveOrNonWithdrawnAdminApplication: boolean;
}): boolean {
  if (params.userRole === 'ADMIN' || params.userRole === 'SUPERADMIN') return true;
  if (params.hasActiveOrNonWithdrawnAdminApplication) return true;
  if (params.adminEligible) return true;
  return false;
}

let seededTrainingDone = false;

export async function ensureRecruitmentTrainingSeed(): Promise<boolean> {
  const applied = await isMigration0015Applied();
  if (!applied) return false;
  if (seededTrainingDone) return true;

  try {
    const existing = await db.select({ id: recruitmentTrainingModules.id }).from(recruitmentTrainingModules);
    if (existing.length === 0) {
      for (let i = 0; i < RECRUITMENT_TRAINING_SEED.length; i++) {
        const mod = RECRUITMENT_TRAINING_SEED[i];
        await db
          .insert(recruitmentTrainingModules)
          .values({
            slug: mod.slug,
            moduleNumber: mod.displayOrder || i + 1,
            targetRole: mod.targetRole,
            category: mod.targetRole === 'ADMIN' ? 'ADMINISTRACIÓN' : 'MODERACIÓN',
            title: mod.title,
            description: mod.summary,
            contentMarkdown: mod.contentMarkdown,
            keyPoints: mod.keyPoints,
            practicalCases: mod.practicalCases.map((pc, idx) => ({
              title: `Caso práctico ${idx + 1}`,
              scenario: pc.scenario,
              resolution: pc.expectedAction,
              expectedAction: pc.expectedAction,
            })),
            estimatedMinutes: mod.estimatedMinutes,
            displayOrder: mod.displayOrder,
            isPublished: mod.isPublished,
          })
          .onConflictDoNothing({ target: recruitmentTrainingModules.slug });
      }
    }
    seededTrainingDone = true;
    return true;
  } catch (err) {
    console.warn('ensureRecruitmentTrainingSeed skipped:', err);
    return false;
  }
}

export async function getUserTrainingProgressMap(
  userId: string
): Promise<Map<string, { status: string; completedAt: Date | null }>> {
  const applied = await isMigration0015Applied();
  if (!applied) return new Map();

  const rows = await db
    .select()
    .from(recruitmentTrainingProgress)
    .where(eq(recruitmentTrainingProgress.userId, userId));

  return new Map(
    rows.map((r) => [r.moduleId, { status: r.status, completedAt: r.completedAt }])
  );
}
