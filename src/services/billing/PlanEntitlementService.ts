import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiCreditBalances,
  aiCreditTransactions,
  aiPlanLimits,
  billingPlans,
  billingSettings,
  billingSubscriptions,
  type PlanFeaturesSpec,
} from '../../db/schema.ts';
import { isBillingSchemaReady } from './BillingSchemaService.ts';
import type {
  BillingInterval,
  PaymentMethodType,
  PlanEntitlementFeatures,
  PlanKey,
  PlanLimitsView,
  PublicBillingPlan,
  SubscriptionStatus,
  UserEntitlements,
  UserSubscriptionView,
} from './types.ts';

const DEFAULT_FEATURES_BY_PLAN: Record<PlanKey, PlanEntitlementFeatures> = {
  FREE: {
    allowedOperations: [
      'chat',
      'explain',
      'summarize_short',
      'flashcards',
      'test',
      'homework',
      'study_plan',
      'voice_turn',
    ],
    allowedModelTiers: ['ECONOMY', 'STANDARD'],
    maxFlashcardsPerDeck: 12,
    maxAssessmentQuestions: 10,
    maxSavedDocuments: 15,
    advancedAnalyticsEnabled: false,
    priorityFeaturesEnabled: false,
    highlights: [
      'Organización académica, horario semanal, calendario y apuntes',
      'Acceso completo a MyStudent Academy y comunidad segura',
      'Créditos mensuales gratuitos en MyStudent AI (Tutor, Resúmenes breves, Flashcards y Tests)',
    ],
  },
  PLUS: {
    allowedOperations: [
      'chat',
      'explain',
      'summarize_short',
      'summarize_full',
      'flashcards',
      'test',
      'homework',
      'study_plan',
      'diagnostic',
      'voice_turn',
    ],
    allowedModelTiers: ['ECONOMY', 'STANDARD'],
    maxFlashcardsPerDeck: 25,
    maxAssessmentQuestions: 20,
    maxSavedDocuments: 60,
    advancedAnalyticsEnabled: false,
    priorityFeaturesEnabled: false,
    highlights: [
      'Mayor cupo mensual de créditos de MyStudent AI y límite diario ampliado',
      'Resúmenes completos por apartados, diagnósticos y más flashcards/tests',
      'Mayor capacidad para subir PDF, DOCX e imágenes de apuntes',
    ],
  },
  PRO: {
    allowedOperations: [
      'chat',
      'explain',
      'summarize_short',
      'summarize_full',
      'flashcards',
      'test',
      'homework',
      'study_plan',
      'diagnostic',
      'voice_turn',
    ],
    allowedModelTiers: ['ECONOMY', 'STANDARD', 'ADVANCED'],
    maxFlashcardsPerDeck: 40,
    maxAssessmentQuestions: 30,
    maxSavedDocuments: 200,
    advancedAnalyticsEnabled: true,
    priorityFeaturesEnabled: true,
    highlights: [
      'Capacidad superior de créditos mensuales, peticiones y concurrencia',
      'Acceso a modelos avanzados y archivos más amplios',
      'Análisis detallado de progreso y acceso prioritario a nuevas funciones',
    ],
  },
};

const DEFAULT_LIMITS_BY_PLAN: Record<PlanKey, PlanLimitsView> = {
  FREE: {
    planKey: 'FREE',
    displayName: 'Free',
    monthlyCredits: 100,
    dailyRequestLimit: 35,
    perMinuteLimit: 8,
    maxConcurrentRequests: 2,
    maxFileBytes: 2_097_152,
    maxFilesPerDay: 8,
    enabled: true,
  },
  PLUS: {
    planKey: 'PLUS',
    displayName: 'Plus',
    monthlyCredits: 600,
    dailyRequestLimit: 120,
    perMinuteLimit: 15,
    maxConcurrentRequests: 3,
    maxFileBytes: 5_242_880,
    maxFilesPerDay: 25,
    enabled: true,
  },
  PRO: {
    planKey: 'PRO',
    displayName: 'Pro',
    monthlyCredits: 1800,
    dailyRequestLimit: 300,
    perMinuteLimit: 25,
    maxConcurrentRequests: 4,
    maxFileBytes: 10_485_760,
    maxFilesPerDay: 60,
    enabled: true,
  },
};

export function normalizePlanKey(val: unknown): PlanKey {
  const s = String(val || 'FREE').toUpperCase();
  if (s === 'PLUS' || s === 'PRO') return s;
  return 'FREE';
}

export function normalizeFeatures(
  planKey: PlanKey,
  raw?: Partial<PlanFeaturesSpec> | null
): PlanEntitlementFeatures {
  const base = DEFAULT_FEATURES_BY_PLAN[planKey];
  return {
    allowedOperations:
      Array.isArray(raw?.allowedOperations) && raw.allowedOperations.length > 0
        ? raw.allowedOperations.map(String)
        : base.allowedOperations,
    allowedModelTiers:
      Array.isArray(raw?.allowedModelTiers) && raw.allowedModelTiers.length > 0
        ? raw.allowedModelTiers.map(String)
        : base.allowedModelTiers,
    maxFlashcardsPerDeck: Math.max(
      5,
      Number(raw?.maxFlashcardsPerDeck || base.maxFlashcardsPerDeck)
    ),
    maxAssessmentQuestions: Math.max(
      5,
      Number(raw?.maxAssessmentQuestions || base.maxAssessmentQuestions)
    ),
    maxSavedDocuments: Math.max(5, Number(raw?.maxSavedDocuments || base.maxSavedDocuments)),
    advancedAnalyticsEnabled:
      typeof raw?.advancedAnalyticsEnabled === 'boolean'
        ? raw.advancedAnalyticsEnabled
        : base.advancedAnalyticsEnabled,
    priorityFeaturesEnabled:
      typeof raw?.priorityFeaturesEnabled === 'boolean'
        ? raw.priorityFeaturesEnabled
        : base.priorityFeaturesEnabled,
    highlights:
      Array.isArray(raw?.highlights) && raw.highlights.length > 0
        ? raw.highlights.map(String)
        : base.highlights,
  };
}

function nextMonthlyRenewalDate(from = new Date()): Date {
  const next = new Date(from);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

export async function getBillingSettingsSafe() {
  const ready = await isBillingSchemaReady();
  if (!ready) {
    return {
      schemaReady: false,
      id: 'default',
      activeProvider: 'stripe',
      billingEnabled: false,
      testMode: true,
      stripeEnabled: false,
      bizumEnabled: false,
      bizumMode: 'ONE_TIME_ONLY',
      currency: 'eur',
      taxIncluded: true,
      taxRatePercent: 21.0,
      taxDisplayNote:
        'Precios en euros (€). IVA e impuestos aplicables detallados antes de confirmar en Stripe Checkout.',
      minorRequireGuardianApproval: true,
      trialDays: 0,
      legalOwnerVerified: false,
      lastWebhookSyncAt: null as Date | null,
      lastWebhookError: '',
    };
  }

  let [row] = await db
    .select()
    .from(billingSettings)
    .where(eq(billingSettings.id, 'default'))
    .limit(1);

  if (!row) {
    await db.insert(billingSettings).values({ id: 'default' }).onConflictDoNothing();
    [row] = await db
      .select()
      .from(billingSettings)
      .where(eq(billingSettings.id, 'default'))
      .limit(1);
  }

  return {
    schemaReady: true,
    ...(row || {
      id: 'default',
      activeProvider: 'stripe',
      billingEnabled: false,
      testMode: true,
      stripeEnabled: false,
      bizumEnabled: false,
      bizumMode: 'ONE_TIME_ONLY',
      currency: 'eur',
      taxIncluded: true,
      taxRatePercent: 21.0,
      taxDisplayNote:
        'Precios en euros (€). IVA e impuestos aplicables detallados antes de confirmar en Stripe Checkout.',
      minorRequireGuardianApproval: true,
      trialDays: 0,
      legalOwnerVerified: false,
      lastWebhookSyncAt: null,
      lastWebhookError: '',
    }),
  };
}

export async function getPublicBillingCatalog(): Promise<{
  schemaReady: boolean;
  billingEnabled: boolean;
  testMode: boolean;
  stripeEnabled: boolean;
  bizumEnabled: boolean;
  bizumMode: string;
  currency: string;
  taxIncluded: boolean;
  taxRatePercent: number;
  taxDisplayNote: string;
  trialDays: number;
  minorRequireGuardianApproval: boolean;
  plans: PublicBillingPlan[];
}> {
  const [settings, limitRows] = await Promise.all([
    getBillingSettingsSafe(),
    db.select().from(aiPlanLimits),
  ]);

  const limitMap = new Map(limitRows.map((l) => [normalizePlanKey(l.planKey), l]));
  const commercialRows = settings.schemaReady ? await db.select().from(billingPlans) : [];
  const commercialMap = new Map(commercialRows.map((p) => [normalizePlanKey(p.planKey), p]));

  const stripeSecretConfigured = Boolean((process.env.STRIPE_SECRET_KEY || '').trim());
  const keysOrder: PlanKey[] = ['FREE', 'PLUS', 'PRO'];

  const plans: PublicBillingPlan[] = keysOrder
    .map((key, idx) => {
      const limRow = limitMap.get(key);
      const comRow = commercialMap.get(key);
      const baseLim = DEFAULT_LIMITS_BY_PLAN[key];
      const limits: PlanLimitsView = {
        planKey: key,
        displayName: limRow?.displayName || baseLim.displayName,
        monthlyCredits: Number(limRow?.monthlyCredits ?? baseLim.monthlyCredits),
        dailyRequestLimit: Number(limRow?.dailyRequestLimit ?? baseLim.dailyRequestLimit),
        perMinuteLimit: Number(limRow?.perMinuteLimit ?? baseLim.perMinuteLimit),
        maxConcurrentRequests: Number(
          limRow?.maxConcurrentRequests ?? baseLim.maxConcurrentRequests
        ),
        maxFileBytes: Number(limRow?.maxFileBytes ?? baseLim.maxFileBytes),
        maxFilesPerDay: Number(limRow?.maxFilesPerDay ?? baseLim.maxFilesPerDay),
        enabled: limRow?.enabled ?? baseLim.enabled,
      };

      const isActive = key === 'FREE' ? comRow?.isActive ?? true : Boolean(comRow?.isActive);
      const isPublic = comRow?.isPublic ?? true;
      const monthlyPriceCents =
        key === 'FREE' ? 0 : comRow?.monthlyPriceCents ?? null;
      const annualPriceCents =
        key === 'FREE' ? 0 : comRow?.annualPriceCents ?? null;

      const hasPaidPrice =
        (monthlyPriceCents !== null && monthlyPriceCents > 0) ||
        (annualPriceCents !== null && annualPriceCents > 0);

      const purchasable =
        key !== 'FREE' &&
        settings.schemaReady &&
        settings.billingEnabled &&
        settings.stripeEnabled &&
        stripeSecretConfigured &&
        isActive &&
        hasPaidPrice;

      return {
        planKey: key,
        name: comRow?.name || (key === 'FREE' ? 'Free' : key === 'PLUS' ? 'Plus' : 'Pro'),
        tagline:
          comRow?.tagline ||
          (key === 'FREE'
            ? 'Esencial para estudiar'
            : key === 'PLUS'
            ? 'Para estudio diario intensivo'
            : 'Máxima capacidad y análisis'),
        description: comRow?.description || '',
        badgeLabel:
          comRow?.badgeLabel ||
          (key === 'FREE' ? 'Gratis' : purchasable ? 'Disponible' : 'Pendiente de activar'),
        sortOrder: comRow?.sortOrder ?? idx + 1,
        isActive,
        isPublic,
        purchasable,
        monthlyPriceCents,
        annualPriceCents,
        allowOneTimeAnnualBizum: Boolean(comRow?.allowOneTimeAnnualBizum),
        limits,
        features: normalizeFeatures(key, comRow?.featuresJson),
      };
    })
    .filter((p) => p.isPublic)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return {
    schemaReady: settings.schemaReady,
    billingEnabled: Boolean(settings.billingEnabled),
    testMode: Boolean(settings.testMode),
    stripeEnabled: Boolean(settings.stripeEnabled && stripeSecretConfigured),
    bizumEnabled: Boolean(settings.bizumEnabled && settings.bizumMode !== 'DISABLED'),
    bizumMode: String(settings.bizumMode || 'ONE_TIME_ONLY'),
    currency: String(settings.currency || 'eur'),
    taxIncluded: Boolean(settings.taxIncluded),
    taxRatePercent: Number(settings.taxRatePercent ?? 21),
    taxDisplayNote: String(settings.taxDisplayNote || ''),
    trialDays: Number(settings.trialDays || 0),
    minorRequireGuardianApproval: Boolean(settings.minorRequireGuardianApproval),
    plans,
  };
}

/**
 * Synchronizes a user's subscription lifecycle (e.g. if CANCELLED period or TRIALING ended)
 * and ensures their AI credit balance reflects their effective plan without granting duplicate credits.
 */
export async function syncUserSubscriptionLifecycle(userId: string): Promise<UserSubscriptionView> {
  const ready = await isBillingSchemaReady();
  if (!ready) {
    return {
      id: null,
      planKey: 'FREE',
      effectivePlanKey: 'FREE',
      billingInterval: 'NONE',
      status: 'FREE',
      provider: 'none',
      paymentMethodType: 'none',
      hasProviderCustomer: false,
      hasProviderSubscription: false,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      canceledAt: null,
      endedAt: null,
      trialEndsAt: null,
      lastPaymentError: '',
    };
  }

  let [sub] = await db
    .select()
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, userId))
    .limit(1);

  if (!sub) {
    await db
      .insert(billingSubscriptions)
      .values({
        userId,
        planKey: 'FREE',
        billingInterval: 'NONE',
        status: 'FREE',
        provider: 'none',
        paymentMethodType: 'none',
      })
      .onConflictDoNothing({ target: billingSubscriptions.userId });

    [sub] = await db
      .select()
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.userId, userId))
      .limit(1);
  }

  if (!sub) {
    return {
      id: null,
      planKey: 'FREE',
      effectivePlanKey: 'FREE',
      billingInterval: 'NONE',
      status: 'FREE',
      provider: 'none',
      paymentMethodType: 'none',
      hasProviderCustomer: false,
      hasProviderSubscription: false,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      canceledAt: null,
      endedAt: null,
      trialEndsAt: null,
      lastPaymentError: '',
    };
  }

  const now = new Date();
  let currentStatus = String(sub.status || 'FREE').toUpperCase() as SubscriptionStatus;
  let planKey = normalizePlanKey(sub.planKey);

  // Automatic downgrade at end of cancelled / one-time paid period
  if (
    planKey !== 'FREE' &&
    (currentStatus === 'CANCELLED' ||
      (currentStatus === 'ACTIVE' && sub.cancelAtPeriodEnd)) &&
    sub.currentPeriodEnd &&
    new Date(sub.currentPeriodEnd).getTime() <= now.getTime()
  ) {
    const [expiredRow] = await db
      .update(billingSubscriptions)
      .set({
        status: 'EXPIRED',
        planKey: 'FREE',
        billingInterval: 'NONE',
        endedAt: now,
        cancelAtPeriodEnd: false,
        updatedAt: now,
      })
      .where(eq(billingSubscriptions.id, sub.id))
      .returning();

    if (expiredRow) {
      sub = expiredRow;
      currentStatus = 'EXPIRED';
      planKey = 'FREE';
      await applyPlanToAICredits({
        userId,
        planKey: 'FREE',
        referenceId: `sub_expired:${sub.id}:${now.toISOString().slice(0, 10)}`,
        reason: 'Finalización del periodo contratado: cambio automático al plan Free',
        resetCreditsToNewAllowance: true,
      });
    }
  }

  // Compute effective plan strictly on the server
  let effectivePlanKey: PlanKey = 'FREE';
  if (planKey !== 'FREE') {
    if (currentStatus === 'ACTIVE' || currentStatus === 'TRIALING') {
      effectivePlanKey = planKey;
    } else if (
      currentStatus === 'CANCELLED' &&
      sub.currentPeriodEnd &&
      new Date(sub.currentPeriodEnd).getTime() > now.getTime()
    ) {
      effectivePlanKey = planKey;
    }
    // Note: PAST_DUE, EXPIRED, PENDING do NOT grant paid plan privileges
  }

  return {
    id: sub.id,
    planKey,
    effectivePlanKey,
    billingInterval: (sub.billingInterval || 'NONE') as BillingInterval,
    status: currentStatus,
    provider: sub.provider || 'none',
    paymentMethodType: (sub.paymentMethodType || 'none') as PaymentMethodType,
    hasProviderCustomer: Boolean(sub.providerCustomerId),
    hasProviderSubscription: Boolean(sub.providerSubscriptionId),
    currentPeriodStart: sub.currentPeriodStart ? new Date(sub.currentPeriodStart).toISOString() : null,
    currentPeriodEnd: sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toISOString() : null,
    cancelAtPeriodEnd: Boolean(sub.cancelAtPeriodEnd),
    canceledAt: sub.canceledAt ? new Date(sub.canceledAt).toISOString() : null,
    endedAt: sub.endedAt ? new Date(sub.endedAt).toISOString() : null,
    trialEndsAt: sub.trialEndsAt ? new Date(sub.trialEndsAt).toISOString() : null,
    lastPaymentError: sub.lastPaymentError || '',
  };
}

/**
 * Synchronizes ai_credit_balances with the user's current plan and optionally grants
 * cycle credits idempotently via `referenceId` (prevents duplicate webhook credit grants).
 */
export async function applyPlanToAICredits(params: {
  userId: string;
  planKey: PlanKey;
  referenceId?: string;
  reason?: string;
  resetCreditsToNewAllowance?: boolean;
  cycleStartAt?: Date;
  cycleRenewsAt?: Date;
}) {
  const [planLim] = await db
    .select()
    .from(aiPlanLimits)
    .where(eq(aiPlanLimits.planKey, params.planKey))
    .limit(1);

  const allowance = Number(
    planLim?.monthlyCredits ?? DEFAULT_LIMITS_BY_PLAN[params.planKey].monthlyCredits
  );
  const now = new Date();
  const renewsAt = params.cycleRenewsAt || nextMonthlyRenewalDate(now);
  const cycleStart = params.cycleStartAt || now;

  return db.transaction(async (tx) => {
    if (params.referenceId) {
      const [alreadyRecorded] = await tx
        .select({ id: aiCreditTransactions.id })
        .from(aiCreditTransactions)
        .where(
          and(
            eq(aiCreditTransactions.userId, params.userId),
            eq(aiCreditTransactions.referenceId, params.referenceId)
          )
        )
        .limit(1);

      if (alreadyRecorded) {
        const [existingBal] = await tx
          .select()
          .from(aiCreditBalances)
          .where(eq(aiCreditBalances.userId, params.userId))
          .limit(1);
        return { balance: existingBal, deduplicated: true };
      }
    }

    const [existing] = await tx
      .select()
      .from(aiCreditBalances)
      .where(eq(aiCreditBalances.userId, params.userId))
      .for('update');

    if (!existing) {
      const [created] = await tx
        .insert(aiCreditBalances)
        .values({
          userId: params.userId,
          planKey: params.planKey,
          monthlyAllowance: allowance,
          creditsRemaining: allowance,
          creditsUsedCycle: 0,
          activeRequests: 0,
          cycleStartAt: cycleStart,
          cycleRenewsAt: renewsAt,
        })
        .returning();

      await tx.insert(aiCreditTransactions).values({
        userId: params.userId,
        delta: allowance,
        balanceAfter: allowance,
        txType: 'CYCLE_RESET',
        operationKey: 'billing',
        referenceId: params.referenceId || null,
        reason: params.reason || `Activación inicial del plan ${params.planKey}`,
      });

      return { balance: created, deduplicated: false };
    }

    let nextCredits = existing.creditsRemaining;
    let nextUsedCycle = existing.creditsUsedCycle;

    if (params.resetCreditsToNewAllowance) {
      if (params.planKey === 'FREE') {
        nextCredits = Math.min(existing.creditsRemaining, allowance);
        nextUsedCycle = 0;
      } else {
        nextCredits = allowance;
        nextUsedCycle = 0;
      }
    } else if (allowance > existing.monthlyAllowance) {
      // Upgrading mid-cycle grants the difference at minimum, or full new allowance
      const diff = allowance - existing.monthlyAllowance;
      nextCredits = Math.max(allowance, existing.creditsRemaining + diff);
    }

    const [updated] = await tx
      .update(aiCreditBalances)
      .set({
        planKey: params.planKey,
        monthlyAllowance: allowance,
        creditsRemaining: nextCredits,
        creditsUsedCycle: nextUsedCycle,
        cycleStartAt: params.cycleStartAt || existing.cycleStartAt,
        cycleRenewsAt: params.cycleRenewsAt || existing.cycleRenewsAt,
        updatedAt: now,
      })
      .where(eq(aiCreditBalances.userId, params.userId))
      .returning();

    const delta = updated.creditsRemaining - existing.creditsRemaining;
    if (delta !== 0 || params.planKey !== existing.planKey || params.referenceId) {
      await tx.insert(aiCreditTransactions).values({
        userId: params.userId,
        delta,
        balanceAfter: updated.creditsRemaining,
        txType: 'CYCLE_RESET',
        operationKey: 'billing',
        referenceId: params.referenceId || null,
        reason: params.reason || `Sincronización de plan ${params.planKey}`,
      });
    }

    return { balance: updated, deduplicated: false };
  });
}

/**
 * Centralized server-side entitlement resolver used across MyStudent AI, Documents,
 * Analytics, Profile & Billing endpoints.
 */
export async function getUserEntitlements(userId: string): Promise<UserEntitlements> {
  const [subscription, settings] = await Promise.all([
    syncUserSubscriptionLifecycle(userId),
    getBillingSettingsSafe(),
  ]);

  // Also check if admin manually assigned a higher plan in ai_credit_balances while billing is off
  let effectivePlanKey = subscription.effectivePlanKey;
  if (effectivePlanKey === 'FREE' && subscription.status === 'FREE') {
    const [bal] = await db
      .select({ planKey: aiCreditBalances.planKey })
      .from(aiCreditBalances)
      .where(eq(aiCreditBalances.userId, userId))
      .limit(1);
    const balPlan = normalizePlanKey(bal?.planKey);
    if (balPlan !== 'FREE' && !settings.billingEnabled) {
      effectivePlanKey = balPlan;
    }
  }

  const [limRow] = await db
    .select()
    .from(aiPlanLimits)
    .where(eq(aiPlanLimits.planKey, effectivePlanKey))
    .limit(1);

  const comRow = settings.schemaReady
    ? (
        await db
          .select()
          .from(billingPlans)
          .where(eq(billingPlans.planKey, effectivePlanKey))
          .limit(1)
      )[0]
    : undefined;

  const baseLim = DEFAULT_LIMITS_BY_PLAN[effectivePlanKey];
  const limits: PlanLimitsView = {
    planKey: effectivePlanKey,
    displayName: limRow?.displayName || baseLim.displayName,
    monthlyCredits: Number(limRow?.monthlyCredits ?? baseLim.monthlyCredits),
    dailyRequestLimit: Number(limRow?.dailyRequestLimit ?? baseLim.dailyRequestLimit),
    perMinuteLimit: Number(limRow?.perMinuteLimit ?? baseLim.perMinuteLimit),
    maxConcurrentRequests: Number(
      limRow?.maxConcurrentRequests ?? baseLim.maxConcurrentRequests
    ),
    maxFileBytes: Number(limRow?.maxFileBytes ?? baseLim.maxFileBytes),
    maxFilesPerDay: Number(limRow?.maxFilesPerDay ?? baseLim.maxFilesPerDay),
    enabled: limRow?.enabled ?? baseLim.enabled,
  };

  return {
    effectivePlanKey,
    subscription: {
      ...subscription,
      effectivePlanKey,
    },
    limits,
    features: normalizeFeatures(effectivePlanKey, comRow?.featuresJson),
    billingEnabled: Boolean(settings.billingEnabled),
    testMode: Boolean(settings.testMode),
    bizumEnabled: Boolean(settings.bizumEnabled && settings.bizumMode !== 'DISABLED'),
    schemaReady: settings.schemaReady,
  };
}

export async function assertAIOperationAllowed(userId: string, operationKey: string) {
  const ent = await getUserEntitlements(userId);
  if (
    ent.subscription.status === 'PAST_DUE' &&
    ent.subscription.planKey !== 'FREE' &&
    ent.effectivePlanKey === 'FREE'
  ) {
    // User fell back to FREE limits while payment is PAST_DUE; allow FREE operations normally
  }

  const opPermitted =
    ent.features.allowedOperations.includes(operationKey) ||
    (operationKey === 'voice_turn' && ent.features.allowedOperations.includes('chat'));

  if (ent.billingEnabled && !opPermitted) {
    const err = new Error(
      `La herramienta "${operationKey}" requiere un plan superior al plan ${ent.effectivePlanKey} actual.`
    ) as Error & { code?: string };
    err.code = 'PLAN_FEATURE_LOCKED';
    throw err;
  }

  return ent;
}
