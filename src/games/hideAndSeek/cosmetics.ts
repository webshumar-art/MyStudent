export type GameCosmeticSlot = 'hat' | 'accessory' | 'trail' | 'celebration';

export interface GameAvatarAppearance {
  primaryColor: string;
  secondaryColor: string;
  hairColor: string;
  skinColor: string;
  hatSlug: string | null;
  accessorySlug: string | null;
  trailSlug: string | null;
  celebrationSlug: string | null;
}

export interface GameCosmeticCatalogItem {
  slug: string;
  slot: GameCosmeticSlot;
  name: string;
  description: string;
  priceCoins: number;
  minLevel: number;
  accentColor: string;
}

export const DEFAULT_GAME_APPEARANCE: GameAvatarAppearance = {
  primaryColor: '#ED6B56',
  secondaryColor: '#3E6FAC',
  hairColor: '#49352E',
  skinColor: '#F4BD8F',
  hatSlug: null,
  accessorySlug: null,
  trailSlug: null,
  celebrationSlug: null,
};

export const AVATAR_COLOR_PALETTE = {
  primary: ['#ED6B56', '#2563EB', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899', '#0EA5E9', '#334155'],
  secondary: ['#3E6FAC', '#1E293B', '#0F766E', '#6D28D9', '#B45309', '#9D174D', '#0369A1', '#475569'],
  hair: ['#49352E', '#1F1B18', '#9A6338', '#D6A85C', '#B84A39', '#64748B', '#4F46E5', '#F3E5AB'],
  skin: ['#F4BD8F', '#FDE2C8', '#E2A174', '#B9784E', '#8C5232', '#613821'],
} as const;

export const GAME_COSMETICS_CATALOG: readonly GameCosmeticCatalogItem[] = [
  {
    slug: 'game-hat-cap',
    slot: 'hat',
    name: 'Gorra Campus',
    description: 'Gorra deportiva bicolor para moverte con estilo por el campus.',
    priceCoins: 35,
    minLevel: 1,
    accentColor: '#2563EB',
  },
  {
    slug: 'game-hat-grad',
    slot: 'hat',
    name: 'Birrete Erudito',
    description: 'Birrete académico clásico con borla dorada.',
    priceCoins: 75,
    minLevel: 2,
    accentColor: '#F59E0B',
  },
  {
    slug: 'game-hat-crown',
    slot: 'hat',
    name: 'Corona Dorada',
    description: 'Corona brillante para campeones de Hide & Seek y Prop Hunt.',
    priceCoins: 160,
    minLevel: 4,
    accentColor: '#FBBF24',
  },
  {
    slug: 'game-acc-glasses',
    slot: 'accessory',
    name: 'Gafas Enfoque',
    description: 'Montura ligera intelectual para detectar cada detalle.',
    priceCoins: 30,
    minLevel: 1,
    accentColor: '#0EA5E9',
  },
  {
    slug: 'game-acc-backpack',
    slot: 'accessory',
    name: 'Mochila Explorador',
    description: 'Mochila táctica de estudiante lista para la acción.',
    priceCoins: 60,
    minLevel: 1,
    accentColor: '#10B981',
  },
  {
    slug: 'game-acc-headphones',
    slot: 'accessory',
    name: 'Auriculares Lo-Fi',
    description: 'Cascos inalámbricos inspirados en MyStudent Audio.',
    priceCoins: 95,
    minLevel: 2,
    accentColor: '#8B5CF6',
  },
  {
    slug: 'game-trail-spark',
    slot: 'trail',
    name: 'Estela Estelar',
    description: 'Destellos suaves que acompañan tu carrera en el mapa.',
    priceCoins: 85,
    minLevel: 2,
    accentColor: '#38BDF8',
  },
  {
    slug: 'game-trail-leaf',
    slot: 'trail',
    name: 'Estela Botánica',
    description: 'Pequeñas hojas luminosas tras tus pasos.',
    priceCoins: 105,
    minLevel: 3,
    accentColor: '#34D399',
  },
  {
    slug: 'game-cel-confetti',
    slot: 'celebration',
    name: 'Salto Triunfal',
    description: 'Animación festiva con halo dorado en el lobby y resultados.',
    priceCoins: 90,
    minLevel: 2,
    accentColor: '#F472B6',
  },
];

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}

export function sanitizeAppearance(
  raw: Partial<GameAvatarAppearance> | null | undefined,
  unlockedSlugs?: ReadonlySet<string>
): GameAvatarAppearance {
  const src = raw ?? {};
  const checkSlug = (slug: unknown, expectedSlot: GameCosmeticSlot): string | null => {
    if (typeof slug !== 'string' || !slug) return null;
    const item = GAME_COSMETICS_CATALOG.find((candidate) => candidate.slug === slug && candidate.slot === expectedSlot);
    if (!item) return null;
    if (unlockedSlugs && !unlockedSlugs.has(item.slug)) return null;
    return item.slug;
  };
  return {
    primaryColor: sanitizeHexColor(src.primaryColor, DEFAULT_GAME_APPEARANCE.primaryColor),
    secondaryColor: sanitizeHexColor(src.secondaryColor, DEFAULT_GAME_APPEARANCE.secondaryColor),
    hairColor: sanitizeHexColor(src.hairColor, DEFAULT_GAME_APPEARANCE.hairColor),
    skinColor: sanitizeHexColor(src.skinColor, DEFAULT_GAME_APPEARANCE.skinColor),
    hatSlug: checkSlug(src.hatSlug, 'hat'),
    accessorySlug: checkSlug(src.accessorySlug, 'accessory'),
    trailSlug: checkSlug(src.trailSlug, 'trail'),
    celebrationSlug: checkSlug(src.celebrationSlug, 'celebration'),
  };
}
