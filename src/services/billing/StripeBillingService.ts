import Stripe from 'stripe';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  adminLogs,
  billingMinorPurchaseRequests,
  billingPayments,
  billingPlans,
  billingSettings,
  billingSubscriptions,
  billingWebhookEvents,
  guardianAuthorizations,
  notifications,
  profiles,
} from '../../db/schema.ts';
import { isBillingSchemaReady } from './BillingSchemaService.ts';
import {
  applyPlanToAICredits,
  getBillingSettingsSafe,
  normalizePlanKey,
} from './PlanEntitlementService.ts';
import type {
  BillingInterval,
  PlanKey,
  StripeConfigDiagnostics,
  SubscriptionStatus,
} from './types.ts';

function getStripeSecretKey(): string {
  return (process.env.STRIPE_SECRET_KEY || '').trim();
}

function getStripeWebhookSecret(): string {
  return (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
}

function getStripeClient(): Stripe {
  const key = getStripeSecretKey();
  if (!key) {
    const err = new Error(
      'Stripe no está configurado en el servidor (falta STRIPE_SECRET_KEY).'
    ) as Error & { code?: string };
    err.code = 'STRIPE_NOT_CONFIGURED';
    throw err;
  }
  return new Stripe(key);
}

function getAppBaseUrl(reqOrigin?: string): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  if (reqOrigin && /^https?:\/\//i.test(reqOrigin)) {
    return reqOrigin.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

function mapStripeSubStatus(status: string | undefined | null): SubscriptionStatus {
  switch (status) {
    case 'active':
      return 'ACTIVE';
    case 'trialing':
      return 'TRIALING';
    case 'past_due':
    case 'unpaid':
      return 'PAST_DUE';
    case 'canceled':
      return 'EXPIRED';
    case 'incomplete':
    case 'paused':
      return 'PENDING';
    case 'incomplete_expired':
      return 'EXPIRED';
    default:
      return 'FREE';
  }
}

function unixToDate(sec?: number | null): Date | null {
  if (!sec || !Number.isFinite(sec)) return null;
  return new Date(sec * 1000);
}

function extractSubscriptionPeriod(sub: Stripe.Subscription): {
  start: Date | null;
  end: Date | null;
} {
  const rawSub = sub as unknown as {
    current_period_start?: number;
    current_period_end?: number;
    items?: { data?: Array<{ current_period_start?: number; current_period_end?: number }> };
  };
  const startSec = rawSub.current_period_start ?? rawSub.items?.data?.[0]?.current_period_start;
  const endSec = rawSub.current_period_end ?? rawSub.items?.data?.[0]?.current_period_end;
  return {
    start: unixToDate(startSec),
    end: unixToDate(endSec),
  };
}

export async function getStripeProviderDiagnostics(): Promise<StripeConfigDiagnostics> {
  const settings = await getBillingSettingsSafe();
  const secret = getStripeSecretKey();
  const webhookSecret = getStripeWebhookSecret();
  const publishable = (process.env.STRIPE_PUBLISHABLE_KEY || '').trim();

  const secretKeyConfigured = Boolean(secret);
  const webhookSecretConfigured = Boolean(webhookSecret);
  const publishableKeyConfigured = Boolean(publishable);
  const isTestKey = secret.startsWith('sk_test_') || secret.startsWith('rk_test_');
  const isLiveKey = secret.startsWith('sk_live_') || secret.startsWith('rk_live_');
  const modeMismatch = Boolean(
    secretKeyConfigured &&
      ((settings.testMode && isLiveKey) || (!settings.testMode && isTestKey))
  );

  return {
    activeProvider: settings.activeProvider,
    billingEnabled: Boolean(settings.billingEnabled),
    testMode: Boolean(settings.testMode),
    stripeEnabled: Boolean(settings.stripeEnabled),
    bizumEnabled: Boolean(settings.bizumEnabled),
    bizumMode: String(settings.bizumMode || 'ONE_TIME_ONLY'),
    secretKeyConfigured,
    webhookSecretConfigured,
    publishableKeyConfigured,
    isTestKey,
    modeMismatch,
    readyForCheckout:
      settings.schemaReady &&
      Boolean(settings.billingEnabled) &&
      Boolean(settings.stripeEnabled) &&
      secretKeyConfigured &&
      !modeMismatch,
    legalOwnerVerified: Boolean(settings.legalOwnerVerified),
    lastWebhookSyncAt: settings.lastWebhookSyncAt
      ? new Date(settings.lastWebhookSyncAt).toISOString()
      : null,
    lastWebhookError: settings.lastWebhookError || '',
  };
}

export async function checkMinorPurchaseEligibility(params: {
  userId: string;
  planKey: 'PLUS' | 'PRO';
  interval: 'MONTHLY' | 'ANNUAL' | 'ONE_TIME_ANNUAL';
}): Promise<{
  requiresGuardianApproval: boolean;
  approved: boolean;
  approvedRequestId: string | null;
  latestRequest: typeof billingMinorPurchaseRequests.$inferSelect | null;
  verifiedGuardianOnAccount: boolean;
}> {
  const settings = await getBillingSettingsSafe();
  const [profile] = await db
    .select({ ageTier: profiles.ageTier })
    .from(profiles)
    .where(eq(profiles.id, params.userId))
    .limit(1);

  const ageTier = String(profile?.ageTier || 'UNDECLARED');
  const isMinor = ageTier === 'UNDER_14' || ageTier === 'TEEN_14_17' || ageTier === 'UNDECLARED';

  if (!settings.minorRequireGuardianApproval || !isMinor) {
    return {
      requiresGuardianApproval: false,
      approved: true,
      approvedRequestId: null,
      latestRequest: null,
      verifiedGuardianOnAccount: false,
    };
  }

  const [verifiedGuardian] = await db
    .select({ id: guardianAuthorizations.id })
    .from(guardianAuthorizations)
    .where(
      and(
        eq(guardianAuthorizations.minorUserId, params.userId),
        eq(guardianAuthorizations.verificationStatus, 'VERIFIED')
      )
    )
    .limit(1);

  if (!settings.schemaReady) {
    return {
      requiresGuardianApproval: true,
      approved: false,
      approvedRequestId: null,
      latestRequest: null,
      verifiedGuardianOnAccount: Boolean(verifiedGuardian),
    };
  }

  const requests = await db
    .select()
    .from(billingMinorPurchaseRequests)
    .where(eq(billingMinorPurchaseRequests.minorUserId, params.userId))
    .orderBy(desc(billingMinorPurchaseRequests.createdAt))
    .limit(10);

  const nowMs = Date.now();
  const approvedReq = requests.find(
    (r) =>
      r.status === 'APPROVED' &&
      r.requestedPlanKey === params.planKey &&
      r.requestedInterval === params.interval &&
      new Date(r.expiresAt).getTime() > nowMs
  );

  return {
    requiresGuardianApproval: true,
    approved: Boolean(approvedReq),
    approvedRequestId: approvedReq?.id || null,
    latestRequest: requests[0] || null,
    verifiedGuardianOnAccount: Boolean(verifiedGuardian),
  };
}

export async function createStripeCheckoutForUser(params: {
  userId: string;
  email: string;
  displayName: string;
  planKey: 'PLUS' | 'PRO';
  interval: 'MONTHLY' | 'ANNUAL' | 'ONE_TIME_ANNUAL';
  paymentMethodPreference?: 'card' | 'bizum';
  reqOrigin?: string;
}) {
  const ready = await isBillingSchemaReady();
  if (!ready) {
    throw new Error(
      'El esquema SQL de facturación (migración 0016) aún no está aplicado en Supabase.'
    );
  }

  const diag = await getStripeProviderDiagnostics();
  if (!diag.billingEnabled || !diag.stripeEnabled) {
    throw new Error(
      'La contratación de planes de pago está desactivada hasta completar la configuración comercial y legal.'
    );
  }
  if (!diag.secretKeyConfigured) {
    throw new Error('Stripe no tiene configurada la clave privada en el servidor.');
  }
  if (diag.modeMismatch) {
    throw new Error(
      'Incompatibilidad de entorno entre modo de pruebas/producción y la clave configurada de Stripe.'
    );
  }

  const [plan] = await db
    .select()
    .from(billingPlans)
    .where(eq(billingPlans.planKey, params.planKey))
    .limit(1);

  if (!plan || !plan.isActive) {
    throw new Error(`El plan ${params.planKey} no está disponible para contratación.`);
  }

  const wantBizum = params.paymentMethodPreference === 'bizum';
  if (wantBizum) {
    if (!diag.bizumEnabled || diag.bizumMode === 'DISABLED') {
      throw new Error('Bizum no está habilitado como método de pago.');
    }
    if (!plan.allowOneTimeAnnualBizum || params.interval !== 'ONE_TIME_ANNUAL') {
      throw new Error(
        'Bizum solo está disponible para pases anuales de pago único sin renovación automática.'
      );
    }
  } else if (params.interval === 'ONE_TIME_ANNUAL') {
    throw new Error('El intervalo seleccionado requiere tarjeta (mensual/anual) o Bizum puntual.');
  }

  // Server-authoritative price lookup (never from frontend!)
  const amountCents =
    params.interval === 'MONTHLY' ? plan.monthlyPriceCents : plan.annualPriceCents;

  if (!amountCents || amountCents <= 0) {
    throw new Error(
      `El plan ${plan.name} aún no tiene un precio válido configurado en euros.`
    );
  }

  // Minor protection enforcement
  const eligibility = await checkMinorPurchaseEligibility({
    userId: params.userId,
    planKey: params.planKey,
    interval: params.interval,
  });

  if (eligibility.requiresGuardianApproval && !eligibility.approved) {
    const err = new Error(
      'Por protección de menores, un padre, madre o tutor legal debe autorizar esta contratación antes de acceder al pago.'
    ) as Error & { code?: string };
    err.code = 'GUARDIAN_APPROVAL_REQUIRED';
    throw err;
  }

  const settings = await getBillingSettingsSafe();
  const stripe = getStripeClient();
  const baseUrl = getAppBaseUrl(params.reqOrigin);

  // Ensure or create Stripe Customer
  let [sub] = await db
    .select()
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, params.userId))
    .limit(1);

  let customerId = sub?.providerCustomerId || '';
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: params.email,
      name: params.displayName || undefined,
      metadata: {
        mystudent_user_id: params.userId,
      },
    });
    customerId = customer.id;

    if (sub) {
      [sub] = await db
        .update(billingSubscriptions)
        .set({
          provider: 'stripe',
          providerCustomerId: customerId,
          updatedAt: new Date(),
        })
        .where(eq(billingSubscriptions.id, sub.id))
        .returning();
    } else {
      [sub] = await db
        .insert(billingSubscriptions)
        .values({
          userId: params.userId,
          planKey: 'FREE',
          billingInterval: 'NONE',
          status: 'FREE',
          provider: 'stripe',
          paymentMethodType: 'none',
          providerCustomerId: customerId,
        })
        .returning();
    }
  }

  // Prevent duplicate concurrent active recurring subscription if user already has one
  if (
    sub?.providerSubscriptionId &&
    (sub.status === 'ACTIVE' || sub.status === 'TRIALING')
  ) {
    throw new Error(
      'Ya tienes una suscripción activa. Utiliza el cambio de plan o el Portal de Facturación para modificarla sin cobros duplicados.'
    );
  }

  const stripePriceId =
    params.interval === 'MONTHLY'
      ? plan.stripeMonthlyPriceId.trim()
      : params.interval === 'ANNUAL'
      ? plan.stripeAnnualPriceId.trim()
      : '';

  const metadata: Record<string, string> = {
    mystudent_user_id: params.userId,
    plan_key: params.planKey,
    billing_interval: params.interval,
    payment_method_preference: wantBizum ? 'bizum' : 'card',
    minor_approval_request_id: eligibility.approvedRequestId || '',
  };

  if (wantBizum) {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer: customerId,
      payment_method_types: ['bizum'],
      line_items: [
        {
          price_data: {
            currency: 'eur',
            unit_amount: amountCents,
            product_data: {
              name: `MyStudent ${plan.name} — Pase Anual (Pago único Bizum)`,
              description: 'Acceso durante 12 meses sin renovación automática.',
            },
          },
          quantity: 1,
        },
      ],
      metadata,
      payment_intent_data: {
        metadata,
      },
      success_url: `${baseUrl}/?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/?billing=cancelled`,
    } as any);

    if (eligibility.approvedRequestId) {
      await db
        .update(billingMinorPurchaseRequests)
        .set({ status: 'CONSUMED', updatedAt: new Date() })
        .where(eq(billingMinorPurchaseRequests.id, eligibility.approvedRequestId));
    }

    return { url: session.url, sessionId: session.id, mode: 'payment' as const };
  }

  const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = stripePriceId
    ? { price: stripePriceId, quantity: 1 }
    : {
        price_data: {
          currency: 'eur',
          unit_amount: amountCents,
          recurring: {
            interval: params.interval === 'ANNUAL' ? 'year' : 'month',
          },
          product_data: {
            name: `MyStudent ${plan.name} (${params.interval === 'ANNUAL' ? 'Anual' : 'Mensual'})`,
            description: plan.tagline || `Plan ${plan.name} de MyStudent`,
          },
        },
        quantity: 1,
      };

  const trialDays = Number(settings.trialDays || 0);
  const canTrial = trialDays > 0 && !sub?.trialEndsAt && !sub?.endedAt;

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    payment_method_types: ['card'],
    line_items: [lineItem],
    allow_promotion_codes: false,
    subscription_data: {
      metadata,
      ...(canTrial ? { trial_period_days: trialDays } : {}),
    },
    metadata,
    success_url: `${baseUrl}/?billing=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/?billing=cancelled`,
  } as any);

  if (eligibility.approvedRequestId) {
    await db
      .update(billingMinorPurchaseRequests)
      .set({ status: 'CONSUMED', updatedAt: new Date() })
      .where(eq(billingMinorPurchaseRequests.id, eligibility.approvedRequestId));
  }

  return { url: session.url, sessionId: session.id, mode: 'subscription' as const };
}

export async function createStripePortalSessionForUser(userId: string, reqOrigin?: string) {
  const ready = await isBillingSchemaReady();
  if (!ready) {
    throw new Error('El sistema de facturación aún no está inicializado en la base de datos.');
  }

  const [sub] = await db
    .select()
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, userId))
    .limit(1);

  if (!sub?.providerCustomerId) {
    throw new Error('Todavía no tienes un perfil de cliente en Stripe para gestionar pagos.');
  }

  const stripe = getStripeClient();
  const portalCfg = (process.env.STRIPE_PORTAL_CONFIGURATION_ID || '').trim();
  const baseUrl = getAppBaseUrl(reqOrigin);

  const session = await stripe.billingPortal.sessions.create({
    customer: sub.providerCustomerId,
    return_url: `${baseUrl}/?billing=portal_return`,
    ...(portalCfg ? { configuration: portalCfg } : {}),
  });

  return { url: session.url };
}

export async function cancelUserSubscriptionAtPeriodEnd(userId: string) {
  const ready = await isBillingSchemaReady();
  if (!ready) throw new Error('Esquema de facturación no disponible.');

  const [sub] = await db
    .select()
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, userId))
    .limit(1);

  if (!sub || sub.planKey === 'FREE' || (sub.status !== 'ACTIVE' && sub.status !== 'TRIALING')) {
    throw new Error('No tienes ninguna suscripción activa para cancelar.');
  }

  const now = new Date();
  if (sub.providerSubscriptionId) {
    const stripe = getStripeClient();
    const updatedStripeSub = await stripe.subscriptions.update(sub.providerSubscriptionId, {
      cancel_at_period_end: true,
    });
    const period = extractSubscriptionPeriod(updatedStripeSub);

    const [updated] = await db
      .update(billingSubscriptions)
      .set({
        cancelAtPeriodEnd: true,
        canceledAt: now,
        status: 'CANCELLED',
        currentPeriodEnd: period.end || sub.currentPeriodEnd,
        updatedAt: now,
      })
      .where(eq(billingSubscriptions.id, sub.id))
      .returning();

    return updated;
  }

  // One-time annual pass (e.g. Bizum): already non-renewing, confirm status & end date
  const [updated] = await db
    .update(billingSubscriptions)
    .set({
      cancelAtPeriodEnd: true,
      canceledAt: now,
      status: 'CANCELLED',
      updatedAt: now,
    })
    .where(eq(billingSubscriptions.id, sub.id))
    .returning();

  return updated;
}

export async function reactivateUserSubscription(userId: string) {
  const ready = await isBillingSchemaReady();
  if (!ready) throw new Error('Esquema de facturación no disponible.');

  const [sub] = await db
    .select()
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, userId))
    .limit(1);

  if (!sub?.providerSubscriptionId || !sub.cancelAtPeriodEnd) {
    throw new Error('No hay una renovación cancelada pendiente que se pueda reactivar.');
  }

  const stripe = getStripeClient();
  const updatedStripeSub = await stripe.subscriptions.update(sub.providerSubscriptionId, {
    cancel_at_period_end: false,
  });

  const [updated] = await db
    .update(billingSubscriptions)
    .set({
      cancelAtPeriodEnd: false,
      canceledAt: null,
      status: mapStripeSubStatus(updatedStripeSub.status),
      updatedAt: new Date(),
    })
    .where(eq(billingSubscriptions.id, sub.id))
    .returning();

  return updated;
}

export async function changeUserSubscriptionPlan(params: {
  userId: string;
  targetPlanKey: 'PLUS' | 'PRO';
  targetInterval: 'MONTHLY' | 'ANNUAL';
}) {
  const ready = await isBillingSchemaReady();
  if (!ready) throw new Error('Esquema de facturación no disponible.');

  const [sub, targetPlan] = await Promise.all([
    db
      .select()
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.userId, params.userId))
      .limit(1)
      .then((r) => r[0]),
    db
      .select()
      .from(billingPlans)
      .where(eq(billingPlans.planKey, params.targetPlanKey))
      .limit(1)
      .then((r) => r[0]),
  ]);

  if (!targetPlan || !targetPlan.isActive) {
    throw new Error('El plan seleccionado no está disponible.');
  }
  const amountCents =
    params.targetInterval === 'MONTHLY'
      ? targetPlan.monthlyPriceCents
      : targetPlan.annualPriceCents;
  if (!amountCents || amountCents <= 0) {
    throw new Error('El plan de destino no tiene precio configurado.');
  }

  if (!sub?.providerSubscriptionId || !['ACTIVE', 'TRIALING', 'CANCELLED'].includes(sub.status)) {
    throw new Error(
      'Para cambiar a este plan primero debes tener una suscripción recurrente activa o iniciar un nuevo checkout.'
    );
  }

  const stripe = getStripeClient();
  const stripeSub = await stripe.subscriptions.retrieve(sub.providerSubscriptionId);
  const firstItem = stripeSub.items.data[0];
  if (!firstItem) {
    throw new Error('No se encontró el elemento de suscripción en Stripe.');
  }

  const configuredPriceId =
    params.targetInterval === 'MONTHLY'
      ? targetPlan.stripeMonthlyPriceId.trim()
      : targetPlan.stripeAnnualPriceId.trim();

  let targetPriceId = configuredPriceId;
  if (!targetPriceId) {
    const productId =
      targetPlan.stripeProductId.trim() ||
      (typeof firstItem.price.product === 'string' ? firstItem.price.product : '');
    const createdPrice = await stripe.prices.create({
      currency: 'eur',
      unit_amount: amountCents,
      recurring: { interval: params.targetInterval === 'ANNUAL' ? 'year' : 'month' },
      ...(productId
        ? { product: productId }
        : { product_data: { name: `MyStudent ${targetPlan.name}` } }),
    });
    targetPriceId = createdPrice.id;
  }

  const updatedStripeSub = await stripe.subscriptions.update(stripeSub.id, {
    cancel_at_period_end: false,
    proration_behavior: 'create_prorations',
    metadata: {
      ...(stripeSub.metadata || {}),
      mystudent_user_id: params.userId,
      plan_key: params.targetPlanKey,
      billing_interval: params.targetInterval,
    },
    items: [{ id: firstItem.id, price: targetPriceId }],
  });

  const period = extractSubscriptionPeriod(updatedStripeSub);
  const nextStatus = mapStripeSubStatus(updatedStripeSub.status);

  const [updated] = await db
    .update(billingSubscriptions)
    .set({
      planKey: params.targetPlanKey,
      billingInterval: params.targetInterval,
      status: nextStatus,
      providerPriceId: targetPriceId,
      cancelAtPeriodEnd: false,
      canceledAt: null,
      currentPeriodStart: period.start || sub.currentPeriodStart,
      currentPeriodEnd: period.end || sub.currentPeriodEnd,
      updatedAt: new Date(),
    })
    .where(eq(billingSubscriptions.id, sub.id))
    .returning();

  await applyPlanToAICredits({
    userId: params.userId,
    planKey: params.targetPlanKey,
    referenceId: `plan_change:${stripeSub.id}:${params.targetPlanKey}:${params.targetInterval}:${Date.now()}`,
    reason: `Cambio de plan a ${params.targetPlanKey} (${params.targetInterval})`,
    resetCreditsToNewAllowance: false,
  });

  return updated;
}

async function resolveUserIdFromStripeRefs(params: {
  metadataUserId?: string | null;
  customerId?: string | null;
  subscriptionId?: string | null;
}): Promise<string | null> {
  if (params.metadataUserId) return params.metadataUserId;

  if (params.subscriptionId) {
    const [bySub] = await db
      .select({ userId: billingSubscriptions.userId })
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.providerSubscriptionId, params.subscriptionId))
      .limit(1);
    if (bySub) return bySub.userId;
  }

  if (params.customerId) {
    const [byCust] = await db
      .select({ userId: billingSubscriptions.userId })
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.providerCustomerId, params.customerId))
      .limit(1);
    if (byCust) return byCust.userId;
  }

  return null;
}

async function shouldApplyEventByTimestamp(
  userId: string,
  eventCreatedAt: Date
): Promise<boolean> {
  const [sub] = await db
    .select({ lastEventCreatedAt: billingSubscriptions.lastEventCreatedAt })
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, userId))
    .limit(1);
  if (!sub?.lastEventCreatedAt) return true;
  return eventCreatedAt.getTime() >= new Date(sub.lastEventCreatedAt).getTime();
}

async function createBillingNotification(params: {
  userId: string;
  title: string;
  body: string;
}) {
  try {
    await db.insert(notifications).values({
      userId: params.userId,
      type: 'BILLING',
      title: params.title,
      body: params.body,
      linkPath: '/plans',
    });
  } catch {
    // Non-blocking notification failure
  }
}

export async function handleStripeWebhook(rawBody: Buffer, signature: string | undefined) {
  const ready = await isBillingSchemaReady();
  if (!ready) {
    throw new Error('Esquema de facturación no inicializado en Supabase.');
  }

  const webhookSecret = getStripeWebhookSecret();
  if (!webhookSecret) {
    throw new Error('STRIPE_WEBHOOK_SECRET no configurado en el servidor.');
  }
  if (!signature) {
    throw new Error('Falta cabecera stripe-signature.');
  }

  const stripe = getStripeClient();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    const safeMsg = err instanceof Error ? err.message.slice(0, 220) : 'Firma webhook inválida';
    await db
      .update(billingSettings)
      .set({ lastWebhookError: safeMsg, updatedAt: new Date() })
      .where(eq(billingSettings.id, 'default'));
    const sigErr = new Error(`Firma de webhook inválida: ${safeMsg}`) as Error & {
      statusCode?: number;
    };
    sigErr.statusCode = 400;
    throw sigErr;
  }

  const eventCreatedAt = unixToDate(event.created) || new Date();

  // Strictly atomic idempotency check
  const insertedEvent = await db
    .insert(billingWebhookEvents)
    .values({
      provider: 'stripe',
      providerEventId: event.id,
      eventType: event.type,
      eventCreatedAt,
      processingStatus: 'PROCESSING',
    })
    .onConflictDoNothing({ target: billingWebhookEvents.providerEventId })
    .returning({ id: billingWebhookEvents.id });

  if (insertedEvent.length === 0) {
    return { received: true, duplicate: true, eventId: event.id };
  }

  const eventRowId = insertedEvent[0].id;

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = await resolveUserIdFromStripeRefs({
          metadataUserId: session.metadata?.mystudent_user_id,
          customerId: typeof session.customer === 'string' ? session.customer : null,
          subscriptionId: typeof session.subscription === 'string' ? session.subscription : null,
        });
        if (!userId) break;

        // Only activate one-time payment sessions (e.g. Bizum) here when payment_status === 'paid'
        if (session.mode === 'payment' && session.payment_status === 'paid') {
          const planKey = normalizePlanKey(session.metadata?.plan_key);
          const now = new Date();
          const oneYearLater = new Date(now);
          oneYearLater.setUTCFullYear(oneYearLater.getUTCFullYear() + 1);
          const method = session.metadata?.payment_method_preference === 'bizum' ? 'bizum' : 'card';

          const [subRow] = await db
            .insert(billingSubscriptions)
            .values({
              userId,
              planKey,
              billingInterval: 'ONE_TIME_ANNUAL',
              status: 'ACTIVE',
              provider: 'stripe',
              paymentMethodType: method,
              providerCustomerId: typeof session.customer === 'string' ? session.customer : null,
              providerSubscriptionId: null,
              currentPeriodStart: now,
              currentPeriodEnd: oneYearLater,
              cancelAtPeriodEnd: true,
              lastPaymentError: '',
              lastEventCreatedAt: eventCreatedAt,
            })
            .onConflictDoUpdate({
              target: billingSubscriptions.userId,
              set: {
                planKey,
                billingInterval: 'ONE_TIME_ANNUAL',
                status: 'ACTIVE',
                provider: 'stripe',
                paymentMethodType: method,
                providerCustomerId: typeof session.customer === 'string' ? session.customer : null,
                providerSubscriptionId: null,
                currentPeriodStart: now,
                currentPeriodEnd: oneYearLater,
                cancelAtPeriodEnd: true,
                lastPaymentError: '',
                lastEventCreatedAt: eventCreatedAt,
                updatedAt: now,
              },
            })
            .returning();

          const paymentIntentId =
            typeof session.payment_intent === 'string'
              ? session.payment_intent
              : `cs_${session.id}`;

          await db
            .insert(billingPayments)
            .values({
              userId,
              subscriptionId: subRow.id,
              provider: 'stripe',
              providerPaymentId: paymentIntentId,
              providerCheckoutSessionId: session.id,
              planKey,
              billingInterval: 'ONE_TIME_ANNUAL',
              paymentMethodType: method,
              amountCents: Number(session.amount_total || 0),
              currency: String(session.currency || 'eur'),
              taxAmountCents: Number(session.total_details?.amount_tax || 0),
              status: 'SUCCEEDED',
              paidAt: now,
            })
            .onConflictDoNothing({ target: billingPayments.providerPaymentId });

          await applyPlanToAICredits({
            userId,
            planKey,
            referenceId: `stripe_checkout:${session.id}`,
            reason: `Activación anual (${method === 'bizum' ? 'Bizum' : 'Pago único'}) plan ${planKey}`,
            resetCreditsToNewAllowance: true,
            cycleStartAt: now,
          });
        }
        break;
      }

      case 'checkout.session.async_payment_failed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = await resolveUserIdFromStripeRefs({
          metadataUserId: session.metadata?.mystudent_user_id,
          customerId: typeof session.customer === 'string' ? session.customer : null,
        });
        if (!userId) break;

        await db
          .insert(billingPayments)
          .values({
            userId,
            provider: 'stripe',
            providerPaymentId:
              typeof session.payment_intent === 'string'
                ? session.payment_intent
                : `cs_fail_${session.id}`,
            providerCheckoutSessionId: session.id,
            planKey: normalizePlanKey(session.metadata?.plan_key),
            billingInterval: String(session.metadata?.billing_interval || 'ONE_TIME_ANNUAL'),
            paymentMethodType:
              session.metadata?.payment_method_preference === 'bizum' ? 'bizum' : 'card',
            amountCents: Number(session.amount_total || 0),
            currency: String(session.currency || 'eur'),
            status: 'FAILED',
            failureReason: 'Pago asíncrono no completado o rechazado.',
          })
          .onConflictDoNothing({ target: billingPayments.providerPaymentId });
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const stripeSub = event.data.object as Stripe.Subscription;
        const userId = await resolveUserIdFromStripeRefs({
          metadataUserId: stripeSub.metadata?.mystudent_user_id,
          customerId: typeof stripeSub.customer === 'string' ? stripeSub.customer : null,
          subscriptionId: stripeSub.id,
        });
        if (!userId) break;

        const isNewer = await shouldApplyEventByTimestamp(userId, eventCreatedAt);
        if (!isNewer) {
          await db
            .update(billingWebhookEvents)
            .set({
              processingStatus: 'IGNORED',
              errorMessage: 'Evento antiguo fuera de orden ignorado.',
              processedAt: new Date(),
            })
            .where(eq(billingWebhookEvents.id, eventRowId));
          return { received: true, ignoredOutOfOrder: true, eventId: event.id };
        }

        const isDeleted = event.type === 'customer.subscription.deleted';
        const period = extractSubscriptionPeriod(stripeSub);
        let mappedStatus = isDeleted ? 'EXPIRED' : mapStripeSubStatus(stripeSub.status);
        if (!isDeleted && stripeSub.cancel_at_period_end && mappedStatus === 'ACTIVE') {
          mappedStatus = 'CANCELLED';
        }

        const rawPlanKey = normalizePlanKey(stripeSub.metadata?.plan_key);
        const rawInterval = String(
          stripeSub.metadata?.billing_interval ||
            (stripeSub.items?.data?.[0]?.price?.recurring?.interval === 'year'
              ? 'ANNUAL'
              : 'MONTHLY')
        ) as BillingInterval;
        const effectiveStoredPlan: PlanKey = isDeleted ? 'FREE' : rawPlanKey;
        const now = new Date();

        await db
          .insert(billingSubscriptions)
          .values({
            userId,
            planKey: effectiveStoredPlan,
            billingInterval: isDeleted ? 'NONE' : rawInterval,
            status: mappedStatus,
            provider: 'stripe',
            paymentMethodType: 'card',
            providerCustomerId: typeof stripeSub.customer === 'string' ? stripeSub.customer : null,
            providerSubscriptionId: isDeleted ? null : stripeSub.id,
            providerPriceId: stripeSub.items?.data?.[0]?.price?.id || null,
            currentPeriodStart: period.start,
            currentPeriodEnd: period.end,
            cancelAtPeriodEnd: Boolean(stripeSub.cancel_at_period_end),
            canceledAt: unixToDate(stripeSub.canceled_at),
            endedAt: isDeleted ? now : unixToDate(stripeSub.ended_at),
            trialEndsAt: unixToDate(stripeSub.trial_end),
            lastEventCreatedAt: eventCreatedAt,
          })
          .onConflictDoUpdate({
            target: billingSubscriptions.userId,
            set: {
              planKey: effectiveStoredPlan,
              billingInterval: isDeleted ? 'NONE' : rawInterval,
              status: mappedStatus,
              provider: 'stripe',
              paymentMethodType: 'card',
              providerCustomerId: typeof stripeSub.customer === 'string' ? stripeSub.customer : null,
              providerSubscriptionId: isDeleted ? null : stripeSub.id,
              providerPriceId: stripeSub.items?.data?.[0]?.price?.id || null,
              currentPeriodStart: period.start,
              currentPeriodEnd: period.end,
              cancelAtPeriodEnd: Boolean(stripeSub.cancel_at_period_end),
              canceledAt: unixToDate(stripeSub.canceled_at),
              endedAt: isDeleted ? now : unixToDate(stripeSub.ended_at),
              trialEndsAt: unixToDate(stripeSub.trial_end),
              lastEventCreatedAt: eventCreatedAt,
              updatedAt: now,
            },
          });

        if (isDeleted) {
          await applyPlanToAICredits({
            userId,
            planKey: 'FREE',
            referenceId: `stripe_sub_deleted:${stripeSub.id}:${event.id}`,
            reason: 'Suscripción finalizada en Stripe: retorno al plan Free',
            resetCreditsToNewAllowance: true,
          });
        } else if (mappedStatus === 'TRIALING') {
          await applyPlanToAICredits({
            userId,
            planKey: effectiveStoredPlan,
            referenceId: `stripe_trial:${stripeSub.id}`,
            reason: `Inicio de prueba en plan ${effectiveStoredPlan}`,
            resetCreditsToNewAllowance: true,
          });
        }
        break;
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice & {
          subscription?: string;
          payment_intent?: string;
          charge?: string;
          tax?: number;
          parent?: { subscription_details?: { subscription?: string; metadata?: Record<string, string> } };
        };
        const subscriptionId =
          invoice.subscription ||
          invoice.parent?.subscription_details?.subscription ||
          null;
        const customerId = typeof invoice.customer === 'string' ? invoice.customer : null;

        let stripeSubMeta: Record<string, string> =
          invoice.parent?.subscription_details?.metadata || {};
        if (subscriptionId && !stripeSubMeta.mystudent_user_id) {
          try {
            const retrieved = await stripe.subscriptions.retrieve(subscriptionId);
            stripeSubMeta = retrieved.metadata || {};
          } catch {
            // fallback to DB lookup
          }
        }

        const userId = await resolveUserIdFromStripeRefs({
          metadataUserId: stripeSubMeta.mystudent_user_id,
          customerId,
          subscriptionId,
        });
        if (!userId) break;

        const [existingSub] = await db
          .select()
          .from(billingSubscriptions)
          .where(eq(billingSubscriptions.userId, userId))
          .limit(1);

        const planKey = normalizePlanKey(stripeSubMeta.plan_key || existingSub?.planKey);
        const interval = (stripeSubMeta.billing_interval ||
          existingSub?.billingInterval ||
          'MONTHLY') as BillingInterval;
        const now = new Date();

        const linePeriodEnd = invoice.lines?.data?.[0]?.period?.end;
        const linePeriodStart = invoice.lines?.data?.[0]?.period?.start;

        const [subRow] = await db
          .insert(billingSubscriptions)
          .values({
            userId,
            planKey,
            billingInterval: interval,
            status: 'ACTIVE',
            provider: 'stripe',
            paymentMethodType: 'card',
            providerCustomerId: customerId,
            providerSubscriptionId: subscriptionId,
            currentPeriodStart: unixToDate(linePeriodStart) || now,
            currentPeriodEnd: unixToDate(linePeriodEnd) || undefined,
            lastPaymentError: '',
            lastEventCreatedAt: eventCreatedAt,
          })
          .onConflictDoUpdate({
            target: billingSubscriptions.userId,
            set: {
              planKey,
              billingInterval: interval,
              status: existingSub?.cancelAtPeriodEnd ? 'CANCELLED' : 'ACTIVE',
              provider: 'stripe',
              paymentMethodType: 'card',
              providerCustomerId: customerId,
              providerSubscriptionId: subscriptionId,
              currentPeriodStart: unixToDate(linePeriodStart) || existingSub?.currentPeriodStart || now,
              currentPeriodEnd: unixToDate(linePeriodEnd) || existingSub?.currentPeriodEnd || null,
              lastPaymentError: '',
              lastEventCreatedAt: eventCreatedAt,
              updatedAt: now,
            },
          })
          .returning();

        const paymentKey =
          (typeof invoice.payment_intent === 'string' && invoice.payment_intent) ||
          (typeof invoice.charge === 'string' && invoice.charge) ||
          `inv_${invoice.id}`;

        await db
          .insert(billingPayments)
          .values({
            userId,
            subscriptionId: subRow.id,
            provider: 'stripe',
            providerPaymentId: paymentKey,
            providerInvoiceId: invoice.id,
            planKey,
            billingInterval: interval,
            paymentMethodType: 'card',
            amountCents: Number(invoice.amount_paid || 0),
            currency: String(invoice.currency || 'eur'),
            taxAmountCents: Number(invoice.tax || 0),
            status: 'SUCCEEDED',
            receiptUrl: invoice.hosted_invoice_url || '',
            paidAt: now,
          })
          .onConflictDoNothing({ target: billingPayments.providerPaymentId });

        // Grant monthly/cycle AI credits idempotently by invoice.id
        if (planKey !== 'FREE') {
          await applyPlanToAICredits({
            userId,
            planKey,
            referenceId: `stripe_invoice:${invoice.id}`,
            reason: `Pago confirmado (${planKey} ${interval === 'ANNUAL' ? 'Anual' : 'Mensual'})`,
            resetCreditsToNewAllowance: true,
            cycleStartAt: now,
          });
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice & {
          subscription?: string;
          payment_intent?: string;
          parent?: { subscription_details?: { subscription?: string; metadata?: Record<string, string> } };
        };
        const subscriptionId =
          invoice.subscription ||
          invoice.parent?.subscription_details?.subscription ||
          null;
        const customerId = typeof invoice.customer === 'string' ? invoice.customer : null;
        const userId = await resolveUserIdFromStripeRefs({
          metadataUserId: invoice.parent?.subscription_details?.metadata?.mystudent_user_id,
          customerId,
          subscriptionId,
        });
        if (!userId) break;

        const now = new Date();
        const reason = 'No se pudo completar el cobro en Stripe. Actualiza tu método de pago.';

        const [subRow] = await db
          .update(billingSubscriptions)
          .set({
            status: 'PAST_DUE',
            lastPaymentError: reason,
            lastEventCreatedAt: eventCreatedAt,
            updatedAt: now,
          })
          .where(eq(billingSubscriptions.userId, userId))
          .returning();

        // NEVER grant credits on failed payment! Record failed attempt for user & admin visibility
        await db
          .insert(billingPayments)
          .values({
            userId,
            subscriptionId: subRow?.id || null,
            provider: 'stripe',
            providerPaymentId:
              typeof invoice.payment_intent === 'string'
                ? `${invoice.payment_intent}_fail_${event.id}`
                : `inv_fail_${invoice.id}_${event.id}`,
            providerInvoiceId: invoice.id,
            planKey: normalizePlanKey(subRow?.planKey),
            billingInterval: String(subRow?.billingInterval || 'MONTHLY'),
            paymentMethodType: 'card',
            amountCents: Number(invoice.amount_due || 0),
            currency: String(invoice.currency || 'eur'),
            status: 'FAILED',
            failureReason: reason,
          })
          .onConflictDoNothing({ target: billingPayments.providerPaymentId });

        await createBillingNotification({
          userId,
          title: 'Pago pendiente en tu suscripción',
          body: 'No hemos podido procesar la renovación de tu plan. Actualiza tu método de pago desde Mi suscripción.',
        });
        break;
      }

      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : null;
        if (!pi) break;

        const [paymentRow] = await db
          .select()
          .from(billingPayments)
          .where(eq(billingPayments.providerPaymentId, pi))
          .limit(1);

        if (!paymentRow) break;

        const refundedCents = Number(charge.amount_refunded || 0);
        const fullRefund = refundedCents >= paymentRow.amountCents && paymentRow.amountCents > 0;
        const now = new Date();

        await db
          .update(billingPayments)
          .set({
            status: fullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
            refundedAmountCents: refundedCents,
            refundedAt: now,
          })
          .where(eq(billingPayments.id, paymentRow.id));

        if (fullRefund) {
          await db
            .update(billingSubscriptions)
            .set({
              status: 'EXPIRED',
              planKey: 'FREE',
              billingInterval: 'NONE',
              endedAt: now,
              updatedAt: now,
            })
            .where(eq(billingSubscriptions.userId, paymentRow.userId));

          await applyPlanToAICredits({
            userId: paymentRow.userId,
            planKey: 'FREE',
            referenceId: `stripe_refund:${charge.id}`,
            reason: 'Reembolso completo aplicado: retorno al plan Free',
            resetCreditsToNewAllowance: true,
          });

          await createBillingNotification({
            userId: paymentRow.userId,
            title: 'Reembolso procesado',
            body: 'Tu reembolso se ha completado y tu cuenta ha regresado al plan Free.',
          });
        }
        break;
      }

      default:
        break;
    }

    const now = new Date();
    await Promise.all([
      db
        .update(billingWebhookEvents)
        .set({
          processingStatus: 'PROCESSED',
          processedAt: now,
        })
        .where(eq(billingWebhookEvents.id, eventRowId)),
      db
        .update(billingSettings)
        .set({
          lastWebhookSyncAt: now,
          lastWebhookError: '',
          updatedAt: now,
        })
        .where(eq(billingSettings.id, 'default')),
    ]);

    return { received: true, processed: true, eventId: event.id, type: event.type };
  } catch (err) {
    const safeMsg =
      err instanceof Error ? err.message.slice(0, 240) : 'Error procesando evento webhook';
    await Promise.all([
      db
        .update(billingWebhookEvents)
        .set({
          processingStatus: 'FAILED',
          errorMessage: safeMsg,
          processedAt: new Date(),
        })
        .where(eq(billingWebhookEvents.id, eventRowId)),
      db
        .update(billingSettings)
        .set({
          lastWebhookError: safeMsg,
          updatedAt: new Date(),
        })
        .where(eq(billingSettings.id, 'default')),
    ]);
    throw err;
  }
}

export async function issueStripeRefundForPayment(params: {
  paymentId: string;
  actorId: string;
  reason?: string;
}) {
  const ready = await isBillingSchemaReady();
  if (!ready) throw new Error('Esquema de facturación no disponible.');

  const [payment] = await db
    .select()
    .from(billingPayments)
    .where(eq(billingPayments.id, params.paymentId))
    .limit(1);

  if (!payment) throw new Error('Pago no encontrado.');
  if (payment.status !== 'SUCCEEDED' && payment.status !== 'PARTIALLY_REFUNDED') {
    throw new Error('Este pago no admite reembolso en su estado actual.');
  }
  if (!payment.providerPaymentId || !payment.providerPaymentId.startsWith('pi_')) {
    throw new Error('El identificador de pago en Stripe no corresponde a un PaymentIntent reembolsable.');
  }

  const stripe = getStripeClient();
  const refund = await stripe.refunds.create({
    payment_intent: payment.providerPaymentId,
    reason: 'requested_by_customer',
  });

  const now = new Date();
  await db
    .update(billingPayments)
    .set({
      status: 'REFUNDED',
      refundedAmountCents: payment.amountCents,
      refundedAt: now,
    })
    .where(eq(billingPayments.id, payment.id));

  await db
    .update(billingSubscriptions)
    .set({
      status: 'EXPIRED',
      planKey: 'FREE',
      billingInterval: 'NONE',
      endedAt: now,
      updatedAt: now,
    })
    .where(eq(billingSubscriptions.userId, payment.userId));

  await applyPlanToAICredits({
    userId: payment.userId,
    planKey: 'FREE',
    referenceId: `admin_refund:${refund.id}`,
    reason: params.reason || 'Reembolso ejecutado por SUPERADMIN',
    resetCreditsToNewAllowance: true,
  });

  await db.insert(adminLogs).values({
    actorId: params.actorId,
    action: 'BILLING_PAYMENT_REFUNDED',
    targetType: 'BILLING_PAYMENT',
    targetId: payment.id,
    metadata: {
      amountCents: payment.amountCents,
      refundId: refund.id,
      reason: params.reason || '',
    },
  });

  return { refundId: refund.id, status: refund.status };
}
