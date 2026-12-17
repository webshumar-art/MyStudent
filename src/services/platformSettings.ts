import { eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import { platformSettings } from '../db/schema.ts';

export type BannerTone = 'info' | 'warning' | 'success' | 'danger';

export interface PlatformSettingsShape {
  platformName: string;
  allowRegistration: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maxUploadSizeMb: number;
  defaultLocale: string;
  modulesEnabled: {
    academic: boolean;
    schedule: boolean;
    study: boolean;
    reminders: boolean;
    classes: boolean;
    social: boolean;
    messages: boolean;
    gamification: boolean;
    sanctuary3d: boolean;
    studyRooms: boolean;
    party: boolean;
    hideAndSeek: boolean;
    quizArena: boolean;
    seasons: boolean;
    missions: boolean;
    portfolio: boolean;
    resourceExchange: boolean;
    ai: boolean;
    academy: boolean;
    audio: boolean;
    support: boolean;
    connectYoutube: boolean;
    connectCanva: boolean;
    connectSpotify: boolean;
    connectGoogleDrive: boolean;
    connectGoogleDocs: boolean;
    connectGoogleClassroom: boolean;
    [key: string]: boolean;
  };
  siteConfig: {
    tagline: string;
    heroTitle: string;
    heroSubtitle: string;
    heroCtaLabel: string;
    supportEmail: string;
    footerText: string;
    accentColor: string;
  };
  globalBanner: {
    enabled: boolean;
    title: string;
    message: string;
    tone: BannerTone;
    linkLabel: string;
    linkUrl: string;
  };
  gamificationConfig: {
    xpMultiplier: number;
    dailyLoginCoins: number;
    studyMinuteXp: number;
    partyRewardsEnabled: boolean;
  };
  notificationsConfig: {
    pushEnabledGlobally: boolean;
    emailEnabledGlobally: boolean;
    digestEnabled: boolean;
  };
  securityConfig: {
    requireVerifiedEmailForSensitive: boolean;
    strictRateLimiting: boolean;
    auditRetentionDays: number;
  };
  operationalLimits: {
    maxPostsPerHour: number;
    maxInvitesPerDay: number;
    maxGroupMembers: number;
  };
  quizArenaConfig: {
    nicknameMinLength: number;
    nicknameMaxLength: number;
  };
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsShape = {
  platformName: 'MyStudent',
  allowRegistration: true,
  maintenanceMode: false,
  maintenanceMessage:
    'Estamos realizando tareas de mantenimiento programado. Volveremos enseguida.',
  maxUploadSizeMb: 2,
  defaultLocale: 'es',
  modulesEnabled: {
    academic: true,
    schedule: true,
    study: true,
    reminders: true,
    classes: true,
    social: true,
    messages: true,
    gamification: true,
    sanctuary3d: true,
    studyRooms: true,
    party: true,
    hideAndSeek: true,
    quizArena: true,
    seasons: true,
    missions: true,
    portfolio: true,
    resourceExchange: true,
    ai: true,
    academy: true,
    audio: true,
    support: true,
    connectYoutube: true,
    connectCanva: true,
    connectSpotify: true,
    connectGoogleDrive: true,
    connectGoogleDocs: true,
    connectGoogleClassroom: true,
  },
  siteConfig: {
    tagline: 'Plataforma educativa y social · 100% gratuita',
    heroTitle: 'Tu agenda académica, estudio guiado e IA educativa en un solo lugar.',
    heroSubtitle:
      'MyStudent reúne tu horario semanal, deberes, exámenes y apuntes junto a MyStudent Academy (lecciones interactivas, flashcards y tests), MyStudent AI y una comunidad segura para tu clase, sin anuncios ni suscripciones.',
    heroCtaLabel: 'Empezar gratis ahora',
    supportEmail: 'soporte@mystudent.app',
    footerText: 'MyStudent — Plataforma educativa y social 100% gratuita',
    accentColor: '#2563eb',
  },
  globalBanner: {
    enabled: false,
    title: '',
    message: '',
    tone: 'info',
    linkLabel: '',
    linkUrl: '',
  },
  gamificationConfig: {
    xpMultiplier: 1,
    dailyLoginCoins: 15,
    studyMinuteXp: 2,
    partyRewardsEnabled: true,
  },
  notificationsConfig: {
    pushEnabledGlobally: true,
    emailEnabledGlobally: true,
    digestEnabled: false,
  },
  securityConfig: {
    requireVerifiedEmailForSensitive: false,
    strictRateLimiting: true,
    auditRetentionDays: 365,
  },
  operationalLimits: {
    maxPostsPerHour: 20,
    maxInvitesPerDay: 25,
    maxGroupMembers: 150,
  },
  quizArenaConfig: {
    nicknameMinLength: 2,
    nicknameMaxLength: 18,
  },
};

export function sanitizeSafeUrl(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 400);
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return '';
}

export function mergePlatformSettings(
  raw: Record<string, unknown> | undefined | null
): PlatformSettingsShape {
  const val = (raw || {}) as Record<string, unknown>;
  const rawModules = ((val.modulesEnabled as Record<string, unknown>) || {}) as Record<
    string,
    unknown
  >;
  const normalizedModules: PlatformSettingsShape['modulesEnabled'] = {
    ...DEFAULT_PLATFORM_SETTINGS.modulesEnabled,
  };
  for (const [k, v] of Object.entries(rawModules)) {
    if (typeof v === 'boolean') {
      if (k === 'study_rooms') {
        normalizedModules.studyRooms = v;
      } else {
        normalizedModules[k] = v;
      }
    }
  }
  if (typeof rawModules.studyRooms === 'boolean') {
    normalizedModules.studyRooms = rawModules.studyRooms;
  }

  const rawSite = ((val.siteConfig as Record<string, unknown>) || {}) as Record<string, unknown>;
  const rawBanner = ((val.globalBanner as Record<string, unknown>) || {}) as Record<
    string,
    unknown
  >;
  const rawGamif = ((val.gamificationConfig as Record<string, unknown>) || {}) as Record<
    string,
    unknown
  >;
  const rawNotif = ((val.notificationsConfig as Record<string, unknown>) || {}) as Record<
    string,
    unknown
  >;
  const rawSecurity = ((val.securityConfig as Record<string, unknown>) || {}) as Record<
    string,
    unknown
  >;
  const rawLimits = ((val.operationalLimits as Record<string, unknown>) || {}) as Record<
    string,
    unknown
  >;
  const rawQuizArena = ((val.quizArenaConfig as Record<string, unknown>) || {}) as Record<
    string,
    unknown
  >;

  const rawTone = String(rawBanner.tone || 'info');
  const tone: BannerTone =
    rawTone === 'warning' || rawTone === 'success' || rawTone === 'danger' ? rawTone : 'info';

  const rawAccent = String(rawSite.accentColor || '').trim();
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(rawAccent)
    ? rawAccent
    : DEFAULT_PLATFORM_SETTINGS.siteConfig.accentColor;

  const xpMult = Number(rawGamif.xpMultiplier);

  return {
    platformName:
      typeof val.platformName === 'string' && val.platformName.trim()
        ? val.platformName.trim().slice(0, 60)
        : DEFAULT_PLATFORM_SETTINGS.platformName,
    allowRegistration:
      val.allowRegistration !== undefined
        ? Boolean(val.allowRegistration)
        : DEFAULT_PLATFORM_SETTINGS.allowRegistration,
    maintenanceMode: Boolean(val.maintenanceMode),
    maintenanceMessage:
      typeof val.maintenanceMessage === 'string'
        ? val.maintenanceMessage.slice(0, 300)
        : DEFAULT_PLATFORM_SETTINGS.maintenanceMessage,
    maxUploadSizeMb: Math.min(
      5,
      Math.max(1, Number(val.maxUploadSizeMb ?? DEFAULT_PLATFORM_SETTINGS.maxUploadSizeMb) || 2)
    ),
    defaultLocale:
      typeof val.defaultLocale === 'string' && val.defaultLocale.trim()
        ? val.defaultLocale.trim().slice(0, 12)
        : DEFAULT_PLATFORM_SETTINGS.defaultLocale,
    modulesEnabled: normalizedModules,
    siteConfig: {
      tagline:
        typeof rawSite.tagline === 'string' && rawSite.tagline.trim()
          ? rawSite.tagline.trim().slice(0, 120)
          : DEFAULT_PLATFORM_SETTINGS.siteConfig.tagline,
      heroTitle:
        typeof rawSite.heroTitle === 'string' && rawSite.heroTitle.trim()
          ? rawSite.heroTitle.trim().slice(0, 180)
          : DEFAULT_PLATFORM_SETTINGS.siteConfig.heroTitle,
      heroSubtitle:
        typeof rawSite.heroSubtitle === 'string' && rawSite.heroSubtitle.trim()
          ? rawSite.heroSubtitle.trim().slice(0, 500)
          : DEFAULT_PLATFORM_SETTINGS.siteConfig.heroSubtitle,
      heroCtaLabel:
        typeof rawSite.heroCtaLabel === 'string' && rawSite.heroCtaLabel.trim()
          ? rawSite.heroCtaLabel.trim().slice(0, 50)
          : DEFAULT_PLATFORM_SETTINGS.siteConfig.heroCtaLabel,
      supportEmail:
        typeof rawSite.supportEmail === 'string' && rawSite.supportEmail.trim()
          ? rawSite.supportEmail.trim().slice(0, 120)
          : DEFAULT_PLATFORM_SETTINGS.siteConfig.supportEmail,
      footerText:
        typeof rawSite.footerText === 'string' && rawSite.footerText.trim()
          ? rawSite.footerText.trim().slice(0, 180)
          : DEFAULT_PLATFORM_SETTINGS.siteConfig.footerText,
      accentColor,
    },
    globalBanner: {
      enabled: Boolean(rawBanner.enabled),
      title: typeof rawBanner.title === 'string' ? rawBanner.title.trim().slice(0, 120) : '',
      message: typeof rawBanner.message === 'string' ? rawBanner.message.trim().slice(0, 350) : '',
      tone,
      linkLabel:
        typeof rawBanner.linkLabel === 'string' ? rawBanner.linkLabel.trim().slice(0, 60) : '',
      linkUrl: sanitizeSafeUrl(rawBanner.linkUrl),
    },
    gamificationConfig: {
      xpMultiplier:
        Number.isFinite(xpMult) && xpMult >= 0.5 && xpMult <= 10
          ? Math.round(xpMult * 10) / 10
          : DEFAULT_PLATFORM_SETTINGS.gamificationConfig.xpMultiplier,
      dailyLoginCoins: Math.min(
        500,
        Math.max(
          0,
          Number(
            rawGamif.dailyLoginCoins ?? DEFAULT_PLATFORM_SETTINGS.gamificationConfig.dailyLoginCoins
          ) || 0
        )
      ),
      studyMinuteXp: Math.min(
        50,
        Math.max(
          0,
          Number(
            rawGamif.studyMinuteXp ?? DEFAULT_PLATFORM_SETTINGS.gamificationConfig.studyMinuteXp
          ) || 0
        )
      ),
      partyRewardsEnabled:
        rawGamif.partyRewardsEnabled !== undefined
          ? Boolean(rawGamif.partyRewardsEnabled)
          : DEFAULT_PLATFORM_SETTINGS.gamificationConfig.partyRewardsEnabled,
    },
    notificationsConfig: {
      pushEnabledGlobally:
        rawNotif.pushEnabledGlobally !== undefined
          ? Boolean(rawNotif.pushEnabledGlobally)
          : DEFAULT_PLATFORM_SETTINGS.notificationsConfig.pushEnabledGlobally,
      emailEnabledGlobally:
        rawNotif.emailEnabledGlobally !== undefined
          ? Boolean(rawNotif.emailEnabledGlobally)
          : DEFAULT_PLATFORM_SETTINGS.notificationsConfig.emailEnabledGlobally,
      digestEnabled: Boolean(rawNotif.digestEnabled),
    },
    securityConfig: {
      requireVerifiedEmailForSensitive: Boolean(rawSecurity.requireVerifiedEmailForSensitive),
      strictRateLimiting:
        rawSecurity.strictRateLimiting !== undefined
          ? Boolean(rawSecurity.strictRateLimiting)
          : DEFAULT_PLATFORM_SETTINGS.securityConfig.strictRateLimiting,
      auditRetentionDays: Math.min(
        3650,
        Math.max(
          30,
          Number(
            rawSecurity.auditRetentionDays ??
              DEFAULT_PLATFORM_SETTINGS.securityConfig.auditRetentionDays
          ) || 365
        )
      ),
    },
    operationalLimits: {
      maxPostsPerHour: Math.min(
        500,
        Math.max(
          1,
          Number(
            rawLimits.maxPostsPerHour ?? DEFAULT_PLATFORM_SETTINGS.operationalLimits.maxPostsPerHour
          ) || 20
        )
      ),
      maxInvitesPerDay: Math.min(
        500,
        Math.max(
          1,
          Number(
            rawLimits.maxInvitesPerDay ??
              DEFAULT_PLATFORM_SETTINGS.operationalLimits.maxInvitesPerDay
          ) || 25
        )
      ),
      maxGroupMembers: Math.min(
        2000,
        Math.max(
          5,
          Number(
            rawLimits.maxGroupMembers ?? DEFAULT_PLATFORM_SETTINGS.operationalLimits.maxGroupMembers
          ) || 150
        )
      ),
    },
    quizArenaConfig: (() => {
      const minLen = Math.min(
        8,
        Math.max(
          2,
          Number(
            rawQuizArena.nicknameMinLength ??
              DEFAULT_PLATFORM_SETTINGS.quizArenaConfig.nicknameMinLength
          ) || 2
        )
      );
      const maxLen = Math.min(
        30,
        Math.max(
          minLen + 2,
          Number(
            rawQuizArena.nicknameMaxLength ??
              DEFAULT_PLATFORM_SETTINGS.quizArenaConfig.nicknameMaxLength
          ) || 18
        )
      );
      return {
        nicknameMinLength: minLen,
        nicknameMaxLength: maxLen,
      };
    })(),
  };
}

let cachedPlatformSettings: PlatformSettingsShape | null = null;
let cachedAt = 0;

export function invalidatePlatformSettingsCache() {
  cachedPlatformSettings = null;
  cachedAt = 0;
}

export async function getMergedPlatformSettings(
  forceRefresh = false
): Promise<PlatformSettingsShape> {
  if (!forceRefresh && cachedPlatformSettings && Date.now() - cachedAt < 8000) {
    return cachedPlatformSettings;
  }

  if (!isDatabaseConfigured()) {
    return mergePlatformSettings({});
  }

  try {
    const [row] = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'general'))
      .limit(1);
    const merged = mergePlatformSettings(row?.value as Record<string, unknown> | undefined);
    cachedPlatformSettings = merged;
    cachedAt = Date.now();
    return merged;
  } catch {
    return cachedPlatformSettings || mergePlatformSettings({});
  }
}
