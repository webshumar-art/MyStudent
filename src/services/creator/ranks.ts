export type CreatorRankKey = 'CREATOR' | 'CREATOR_PLUS' | 'CREATOR_PARTNER';

export type CreatorMembershipStatus = 'ACTIVE' | 'SUSPENDED' | 'ENDED';

export type CreatorApplicationStatus =
  | 'PENDING'
  | 'IN_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'SUSPENDED';

export interface CreatorRankCapabilities {
  badgeProfile: boolean;
  creatorHub: boolean;
  promoCodeAndLink: boolean;
  promoAnalytics: boolean;
  eventProposals: boolean;
  featuredPostRequests: boolean;
  teamContact: boolean;
  higherFeaturedVisibility: boolean;
  advancedEventTools: boolean;
  earlyFeatureAccess: boolean;
  officialCampaigns: boolean;
  priorityTeamContact: boolean;
  betaFeatureTesting: boolean;
  maxFeaturedPerMonth: number;
  featuredPriorityBoost: number;
  maxActiveEvents: number;
}

export interface CreatorRankDefinition {
  key: CreatorRankKey;
  order: number;
  name: string;
  shortLabel: string;
  tagline: string;
  description: string;
  badgeSummary: string;
  perks: string[];
  capabilities: CreatorRankCapabilities;
  visualTheme: {
    pillBg: string;
    pillBorder: string;
    pillText: string;
    iconTone: string;
    glowClass: string;
  };
}

export const CREATOR_TERMS_VERSION = 'v1.0-2026';

export const CREATOR_PROGRAM_TERMS_SUMMARY =
  'Participación colaborativa oficial en MyStudent Creator Program. Uso responsable de códigos e invitaciones, respeto absoluto a las normas comunitarias y de menores, sin atribución fraudulenta ni promesas económicas no autorizadas.';

export const CREATOR_RANK_CATALOG: Record<CreatorRankKey, CreatorRankDefinition> = {
  CREATOR: {
    key: 'CREATOR',
    order: 1,
    name: 'Creator',
    shortLabel: 'Creator',
    tagline: 'Rango inicial de colaboradores aprobados en MyStudent',
    description:
      'Pensado para estudiantes y divulgadores que comparten métodos de estudio, apuntes o contenido educativo con la comunidad.',
    badgeSummary:
      'Insignia oficial de participación en el MyStudent Creator Program (rango Creator). No implica verificación de identidad real.',
    perks: [
      'Insignia Creator en el perfil y publicaciones',
      'Acceso completo al Creator Hub privado',
      'Código personalizado y enlace oficial de invitación',
      'Estadísticas reales de visitas y registros atribuidos',
      'Acceso a propuestas de eventos comunitarios',
      'Solicitud de publicaciones destacadas en el muro',
      'Contacto directo con el equipo mediante sugerencias',
    ],
    capabilities: {
      badgeProfile: true,
      creatorHub: true,
      promoCodeAndLink: true,
      promoAnalytics: true,
      eventProposals: true,
      featuredPostRequests: true,
      teamContact: true,
      higherFeaturedVisibility: false,
      advancedEventTools: false,
      earlyFeatureAccess: false,
      officialCampaigns: false,
      priorityTeamContact: false,
      betaFeatureTesting: false,
      maxFeaturedPerMonth: 2,
      featuredPriorityBoost: 1,
      maxActiveEvents: 2,
    },
    visualTheme: {
      pillBg: 'bg-sky-50/95 dark:bg-sky-950/55',
      pillBorder: 'border-sky-300/80 dark:border-sky-700/70',
      pillText: 'text-sky-700 dark:text-sky-300',
      iconTone: 'text-sky-600 dark:text-sky-400',
      glowClass: 'shadow-xs',
    },
  },
  CREATOR_PLUS: {
    key: 'CREATOR_PLUS',
    order: 2,
    name: 'Creator Plus',
    shortLabel: 'Creator+',
    tagline: 'Rango avanzado por constancia, calidad y colaboración activa',
    description:
      'Asignado manualmente por el equipo administrativo a creadores con aportación destacada, rigor educativo y buena convivencia.',
    badgeSummary:
      'Insignia oficial de rango avanzado Creator Plus dentro del MyStudent Creator Program. No implica verificación de identidad real.',
    perks: [
      'Todo lo incluido en Creator',
      'Mayor prioridad y visibilidad para publicaciones destacadas aprobadas',
      'Herramientas ampliadas para eventos y mayor cupo activo',
      'Acceso anticipado a determinadas novedades de MyStudent',
      'Reconocimiento especial en comunidad y directorio',
      'Más oportunidades de colaboración con el equipo',
    ],
    capabilities: {
      badgeProfile: true,
      creatorHub: true,
      promoCodeAndLink: true,
      promoAnalytics: true,
      eventProposals: true,
      featuredPostRequests: true,
      teamContact: true,
      higherFeaturedVisibility: true,
      advancedEventTools: true,
      earlyFeatureAccess: true,
      officialCampaigns: false,
      priorityTeamContact: false,
      betaFeatureTesting: false,
      maxFeaturedPerMonth: 5,
      featuredPriorityBoost: 2,
      maxActiveEvents: 5,
    },
    visualTheme: {
      pillBg: 'bg-blue-600/12 dark:bg-blue-500/20',
      pillBorder: 'border-blue-400/80 dark:border-blue-500/60',
      pillText: 'text-blue-700 dark:text-blue-200',
      iconTone: 'text-blue-600 dark:text-blue-300',
      glowClass: 'shadow-sm ring-1 ring-blue-400/30',
    },
  },
  CREATOR_PARTNER: {
    key: 'CREATOR_PARTNER',
    order: 3,
    name: 'Creator Partner',
    shortLabel: 'Partner',
    tagline: 'Rango estratégico para referentes y aliados oficiales del ecosistema',
    description:
      'Distintivo estratégico otorgado por administración a creadores de referencia que colaboran estrechamente en campañas y pruebas.',
    badgeSummary:
      'Insignia estratégica Creator Partner del MyStudent Creator Program. Acredita colaboración oficial dentro del programa, no identidad civil.',
    perks: [
      'Todo lo incluido en Creator Plus',
      'Insignia distintiva especial Partner con acabado premium',
      'Participación en pruebas de nuevas funcionalidades',
      'Contacto prioritario con el equipo de MyStudent',
      'Participación en campañas oficiales y retos globales',
      'Reconocimiento destacado dentro de la plataforma',
    ],
    capabilities: {
      badgeProfile: true,
      creatorHub: true,
      promoCodeAndLink: true,
      promoAnalytics: true,
      eventProposals: true,
      featuredPostRequests: true,
      teamContact: true,
      higherFeaturedVisibility: true,
      advancedEventTools: true,
      earlyFeatureAccess: true,
      officialCampaigns: true,
      priorityTeamContact: true,
      betaFeatureTesting: true,
      maxFeaturedPerMonth: 10,
      featuredPriorityBoost: 3,
      maxActiveEvents: 10,
    },
    visualTheme: {
      pillBg: 'bg-gradient-to-r from-indigo-500/15 via-blue-500/15 to-cyan-500/15 dark:from-indigo-500/25 dark:via-blue-500/25 dark:to-cyan-500/20',
      pillBorder: 'border-indigo-400/85 dark:border-indigo-400/65',
      pillText: 'text-indigo-700 dark:text-indigo-200',
      iconTone: 'text-indigo-600 dark:text-cyan-300',
      glowClass: 'shadow-sm ring-1 ring-indigo-400/40',
    },
  },
};

export const CREATOR_RANK_LIST: CreatorRankDefinition[] = [
  CREATOR_RANK_CATALOG.CREATOR,
  CREATOR_RANK_CATALOG.CREATOR_PLUS,
  CREATOR_RANK_CATALOG.CREATOR_PARTNER,
];

export function isValidCreatorRank(value: unknown): value is CreatorRankKey {
  return value === 'CREATOR' || value === 'CREATOR_PLUS' || value === 'CREATOR_PARTNER';
}

export function getCreatorRankDefinition(rank?: string | null): CreatorRankDefinition {
  if (isValidCreatorRank(rank)) {
    return CREATOR_RANK_CATALOG[rank];
  }
  return CREATOR_RANK_CATALOG.CREATOR;
}

export function hasCreatorRankOrHigher(
  currentRank: string | null | undefined,
  requiredRank: CreatorRankKey
): boolean {
  if (!isValidCreatorRank(currentRank)) return false;
  return CREATOR_RANK_CATALOG[currentRank].order >= CREATOR_RANK_CATALOG[requiredRank].order;
}
