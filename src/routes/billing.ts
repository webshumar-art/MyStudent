import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import { and, count, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminLogs,
  aiPlanLimits,
  billingMinorPurchaseRequests,
  billingPayments,
  billingPlans,
  billingSettings,
  billingSubscriptions,
  billingWebhookEvents,
  notifications,
  profiles,
} from '../db/schema.ts';
import {
  isSuperAdmin,
  requireAuth,
  requireOnboarded,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';
import { isBillingSchemaReady } from '../services/billing/BillingSchemaService.ts';
import {
  getBillingSettingsSafe,
  getPublicBillingCatalog,
  getUserEntitlements,
  normalizeFeatures,
  normalizePlanKey,
} from '../services/billing/PlanEntitlementService.ts';
import {
  cancelUserSubscriptionAtPeriodEnd,
  changeUserSubscriptionPlan,
  checkMinorPurchaseEligibility,
  createStripeCheckoutForUser,
  createStripePortalSessionForUser,
  getStripeProviderDiagnostics,
  handleStripeWebhook,
  issueStripeRefundForPayment,
  reactivateUserSubscription,
} from '../services/billing/StripeBillingService.ts';
import { buildMyStudentEmailHtml } from '../services/email.ts';
import type { PlanKey } from '../services/billing/types.ts';

const router = Router();

// Lightweight in-memory rate limiter for checkout / sensitive billing mutations (per user)
const checkoutHits = new Map<string, number[]>();
function checkCheckoutRateLimit(userId: string, maxPer5Min = 8): boolean {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const recent = (checkoutHits.get(userId) || []).filter((t) => now - t < windowMs);
  if (recent.length >= maxPer5Min) {
    checkoutHits.set(userId, recent);
    return false;
  }
  recent.push(now);
  checkoutHits.set(userId, recent);
  return true;
}

function hasForbiddenClientBillingTampering(body: Record<string, unknown>): boolean {
  const forbiddenKeys = [
    'amount',
    'amountCents',
    'price',
    'priceCents',
    'monthlyPriceCents',
    'annualPriceCents',
    'currency',
    'status',
    'subscriptionStatus',
    'credits',
    'monthlyCredits',
    'role',
    'discount',
    'coupon',
  ];
  return forbiddenKeys.some((k) => body[k] !== undefined);
}

/**
 * Raw Express webhook handler — MUST be mounted with express.raw({ type: 'application/json' })
 * BEFORE express.json() in server.ts so Stripe signature verification sees the exact payload Buffer.
 */
export async function stripeWebhookExpressHandler(req: Request, res: Response) {
  try {
    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({ error: 'Cuerpo raw requerido para validar firma Stripe.' });
    }
    const sigHeader = req.headers['stripe-signature'];
    const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
    const result = await handleStripeWebhook(req.body, signature);
    return res.json(result);
  } catch (error) {
    const statusCode = (error as { statusCode?: number })?.statusCode || 400;
    const message = error instanceof Error ? error.message : 'Error procesando webhook de Stripe.';
    console.error('Stripe webhook error:', message);
    return res.status(statusCode).json({ error: message });
  }
}

// ==================== PUBLIC PLANS CATALOG ====================
router.get('/public-plans', async (_req: Request, res: Response) => {
  try {
    const catalog = await getPublicBillingCatalog();
    res.json(catalog);
  } catch (error) {
    console.error('GET /api/billing/public-plans error:', error);
    res.status(500).json({ error: 'No se pudo cargar el catálogo de planes.' });
  }
});

// ==================== AUTHENTICATED USER BILLING ROUTES ====================
router.get('/me', requireAuth, requireOnboarded, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.profile!.id;
    const [entitlements, plusCheck, proCheck, ready] = await Promise.all([
      getUserEntitlements(userId),
      checkMinorPurchaseEligibility({ userId, planKey: 'PLUS', interval: 'MONTHLY' }),
      checkMinorPurchaseEligibility({ userId, planKey: 'PRO', interval: 'MONTHLY' }),
      isBillingSchemaReady(),
    ]);

    let payments: Array<{
      id: string;
      planKey: string;
      billingInterval: string;
      paymentMethodType: string;
      amountCents: number;
      currency: string;
      taxAmountCents: number;
      status: string;
      refundedAmountCents: number;
      failureReason: string;
      receiptUrl: string;
      paidAt: Date | null;
      refundedAt: Date | null;
      createdAt: Date;
    }> = [];
    let minorRequests: Array<{
      id: string;
      requestedPlanKey: string;
      requestedInterval: string;
      guardianFullName: string;
      guardianEmail: string;
      guardianRelationship: string;
      status: string;
      expiresAt: Date;
      guardianConfirmedAt: Date | null;
      reviewNote: string;
      createdAt: Date;
    }> = [];

    if (ready) {
      const [payRows, reqRows] = await Promise.all([
        db
          .select({
            id: billingPayments.id,
            planKey: billingPayments.planKey,
            billingInterval: billingPayments.billingInterval,
            paymentMethodType: billingPayments.paymentMethodType,
            amountCents: billingPayments.amountCents,
            currency: billingPayments.currency,
            taxAmountCents: billingPayments.taxAmountCents,
            status: billingPayments.status,
            refundedAmountCents: billingPayments.refundedAmountCents,
            failureReason: billingPayments.failureReason,
            receiptUrl: billingPayments.receiptUrl,
            paidAt: billingPayments.paidAt,
            refundedAt: billingPayments.refundedAt,
            createdAt: billingPayments.createdAt,
          })
          .from(billingPayments)
          .where(eq(billingPayments.userId, userId))
          .orderBy(desc(billingPayments.createdAt))
          .limit(25),
        db
          .select({
            id: billingMinorPurchaseRequests.id,
            requestedPlanKey: billingMinorPurchaseRequests.requestedPlanKey,
            requestedInterval: billingMinorPurchaseRequests.requestedInterval,
            guardianFullName: billingMinorPurchaseRequests.guardianFullName,
            guardianEmail: billingMinorPurchaseRequests.guardianEmail,
            guardianRelationship: billingMinorPurchaseRequests.guardianRelationship,
            status: billingMinorPurchaseRequests.status,
            expiresAt: billingMinorPurchaseRequests.expiresAt,
            guardianConfirmedAt: billingMinorPurchaseRequests.guardianConfirmedAt,
            reviewNote: billingMinorPurchaseRequests.reviewNote,
            createdAt: billingMinorPurchaseRequests.createdAt,
          })
          .from(billingMinorPurchaseRequests)
          .where(eq(billingMinorPurchaseRequests.minorUserId, userId))
          .orderBy(desc(billingMinorPurchaseRequests.createdAt))
          .limit(15),
      ]);
      payments = payRows;
      minorRequests = reqRows;
    }

    const nowMs = Date.now();
    const activeApprovedApprovals = minorRequests
      .filter((r) => r.status === 'APPROVED' && new Date(r.expiresAt).getTime() > nowMs)
      .map((r) => `${r.requestedPlanKey}:${r.requestedInterval}`);

    res.json({
      entitlements,
      minorProtection: {
        requiresGuardianApproval: plusCheck.requiresGuardianApproval || proCheck.requiresGuardianApproval,
        verifiedGuardianOnAccount: plusCheck.verifiedGuardianOnAccount,
        activeApprovedApprovals,
        requests: minorRequests,
      },
      payments,
    });
  } catch (error) {
    console.error('GET /api/billing/me error:', error);
    res.status(500).json({ error: 'No se pudo cargar tu estado de suscripción.' });
  }
});

router.post('/minor-approval-request', requireAuth, requireOnboarded, async (req: AuthRequest, res: Response) => {
  try {
    const ready = await isBillingSchemaReady();
    if (!ready) {
      return res.status(503).json({
        error: 'El sistema de facturación aún no está inicializado en Supabase.',
      });
    }

    const planKey = String(req.body.planKey || '').toUpperCase();
    const interval = String(req.body.interval || '').toUpperCase();
    const guardianFullName = String(req.body.guardianFullName || '').trim();
    const guardianEmail = String(req.body.guardianEmail || '').trim().toLowerCase();
    const guardianRelationship = String(req.body.guardianRelationship || 'PADRE_MADRE_TUTOR').trim();

    if (!['PLUS', 'PRO'].includes(planKey)) {
      return res.status(400).json({ error: 'Plan solicitado inválido.' });
    }
    if (!['MONTHLY', 'ANNUAL', 'ONE_TIME_ANNUAL'].includes(interval)) {
      return res.status(400).json({ error: 'Modalidad de facturación inválida.' });
    }
    if (guardianFullName.length < 3) {
      return res.status(400).json({ error: 'Indica el nombre completo del padre, madre o tutor legal.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail)) {
      return res.status(400).json({ error: 'Indica un correo electrónico válido del tutor legal.' });
    }
    if (guardianEmail === (req.profile!.email || '').toLowerCase()) {
      return res.status(400).json({
        error: 'El correo del tutor legal debe ser distinto al correo de la cuenta del estudiante.',
      });
    }

    const approvalCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const expiresAt = new Date(Date.now() + 72 * 3600_000);

    const [created] = await db
      .insert(billingMinorPurchaseRequests)
      .values({
        minorUserId: req.profile!.id,
        requestedPlanKey: planKey,
        requestedInterval: interval,
        guardianFullName: guardianFullName.slice(0, 120),
        guardianEmail: guardianEmail.slice(0, 160),
        guardianRelationship: guardianRelationship.slice(0, 60),
        approvalCode,
        status: 'PENDING',
        expiresAt,
      })
      .returning({
        id: billingMinorPurchaseRequests.id,
        requestedPlanKey: billingMinorPurchaseRequests.requestedPlanKey,
        requestedInterval: billingMinorPurchaseRequests.requestedInterval,
        guardianFullName: billingMinorPurchaseRequests.guardianFullName,
        guardianEmail: billingMinorPurchaseRequests.guardianEmail,
        guardianRelationship: billingMinorPurchaseRequests.guardianRelationship,
        status: billingMinorPurchaseRequests.status,
        expiresAt: billingMinorPurchaseRequests.expiresAt,
        createdAt: billingMinorPurchaseRequests.createdAt,
      });

    // Optional real email notification to the legal guardian if Resend is configured
    let emailSent = false;
    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    const emailFrom = (process.env.EMAIL_FROM || '').trim();
    if (resendKey && emailFrom) {
      try {
        const studentName = req.profile!.displayName || req.profile!.username || 'Un estudiante';
        const intervalLabel =
          interval === 'MONTHLY'
            ? 'suscripción mensual'
            : interval === 'ANNUAL'
            ? 'suscripción anual'
            : 'pase anual de pago único';
        const { html, text } = buildMyStudentEmailHtml({
          title: 'Solicitud de autorización de compra en MyStudent',
          body: `${studentName} ha solicitado contratar el plan MyStudent ${planKey} (${intervalLabel}).\n\nPor protección de menores, esta contratación requiere la aprobación explícita de su madre, padre o tutor legal.\n\nCódigo de autorización para el tutor: ${approvalCode}\n\nEste código caduca en 72 horas. Si no reconoces esta solicitud, ignora este mensaje.`,
          categoryLabel: 'Protección de menores',
        });
        const mailRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: emailFrom,
            to: [guardianEmail],
            subject: `Autorización de tutor requerida — MyStudent ${planKey}`,
            html,
            text,
          }),
        });
        emailSent = mailRes.ok;
      } catch {
        emailSent = false;
      }
    }

    res.status(201).json({
      request: created,
      emailSent,
      message: emailSent
        ? 'Hemos enviado un código de verificación al correo de tu padre, madre o tutor legal.'
        : 'Solicitud registrada. Tu tutor legal puede confirmarla con el código o el equipo de administración puede revisarla en Autorizaciones de menores.',
    });
  } catch (error) {
    console.error('POST /api/billing/minor-approval-request error:', error);
    res.status(500).json({ error: 'No se pudo registrar la solicitud de autorización.' });
  }
});

router.post('/minor-approval-verify', requireAuth, requireOnboarded, async (req: AuthRequest, res: Response) => {
  try {
    const ready = await isBillingSchemaReady();
    if (!ready) {
      return res.status(503).json({ error: 'Esquema de facturación no inicializado.' });
    }

    const requestId = String(req.body.requestId || '').trim();
    const submittedCode = String(req.body.verificationCode || '').trim().toUpperCase();
    const guardianConfirmed = Boolean(req.body.guardianConfirmed);

    if (!requestId || !submittedCode || !guardianConfirmed) {
      return res.status(400).json({
        error: 'Introduce el código del tutor y marca la confirmación del responsable adulto.',
      });
    }

    const [row] = await db
      .select()
      .from(billingMinorPurchaseRequests)
      .where(
        and(
          eq(billingMinorPurchaseRequests.id, requestId),
          eq(billingMinorPurchaseRequests.minorUserId, req.profile!.id)
        )
      )
      .limit(1);

    if (!row) {
      return res.status(404).json({ error: 'Solicitud no encontrada.' });
    }
    if (row.status !== 'PENDING') {
      return res.status(400).json({ error: `La solicitud ya se encuentra en estado ${row.status}.` });
    }
    if (new Date(row.expiresAt).getTime() <= Date.now()) {
      await db
        .update(billingMinorPurchaseRequests)
        .set({ status: 'EXPIRED', updatedAt: new Date() })
        .where(eq(billingMinorPurchaseRequests.id, row.id));
      return res.status(400).json({ error: 'La solicitud ha caducado. Genera una nueva.' });
    }

    const expectedBuf = Buffer.from(row.approvalCode.toUpperCase());
    const providedBuf = Buffer.from(submittedCode);
    const codeMatch =
      expectedBuf.length === providedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, providedBuf);

    if (!codeMatch) {
      return res.status(400).json({ error: 'El código de autorización del tutor no coincide.' });
    }

    const now = new Date();
    const [updated] = await db
      .update(billingMinorPurchaseRequests)
      .set({
        status: 'APPROVED',
        guardianConfirmedAt: now,
        reviewNote: 'Confirmado por el tutor legal mediante código de verificación.',
        updatedAt: now,
      })
      .where(eq(billingMinorPurchaseRequests.id, row.id))
      .returning({
        id: billingMinorPurchaseRequests.id,
        requestedPlanKey: billingMinorPurchaseRequests.requestedPlanKey,
        requestedInterval: billingMinorPurchaseRequests.requestedInterval,
        status: billingMinorPurchaseRequests.status,
        guardianConfirmedAt: billingMinorPurchaseRequests.guardianConfirmedAt,
        expiresAt: billingMinorPurchaseRequests.expiresAt,
      });

    res.json({ request: updated });
  } catch (error) {
    console.error('POST /api/billing/minor-approval-verify error:', error);
    res.status(500).json({ error: 'No se pudo validar el código de autorización.' });
  }
});

router.post('/checkout', requireAuth, requireOnboarded, async (req: AuthRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    if (hasForbiddenClientBillingTampering(body)) {
      return res.status(400).json({
        error: 'Los importes, monedas y estados de suscripción se calculan exclusivamente en el servidor.',
        code: 'CLIENT_PRICE_TAMPERING_REJECTED',
      });
    }

    const userId = req.profile!.id;
    if (!checkCheckoutRateLimit(userId)) {
      return res.status(429).json({
        error: 'Has realizado demasiados intentos de pago seguidos. Espera unos minutos.',
      });
    }

    const planKey = String(body.planKey || '').toUpperCase();
    const interval = String(body.interval || '').toUpperCase();
    const paymentMethodPreference =
      body.paymentMethodPreference === 'bizum' ? 'bizum' : 'card';

    if (planKey !== 'PLUS' && planKey !== 'PRO') {
      return res.status(400).json({ error: 'Solo los planes PLUS y PRO requieren pago.' });
    }
    if (!['MONTHLY', 'ANNUAL', 'ONE_TIME_ANNUAL'].includes(interval)) {
      return res.status(400).json({ error: 'Intervalo de facturación inválido.' });
    }

    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const result = await createStripeCheckoutForUser({
      userId,
      email: req.profile!.email,
      displayName: req.profile!.displayName || req.profile!.username || req.profile!.email,
      planKey,
      interval: interval as 'MONTHLY' | 'ANNUAL' | 'ONE_TIME_ANNUAL',
      paymentMethodPreference,
      reqOrigin: originHeader,
    });

    res.json(result);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    const message = error instanceof Error ? error.message : 'No se pudo iniciar la pasarela de pago.';
    res.status(code === 'GUARDIAN_APPROVAL_REQUIRED' ? 403 : 400).json({ error: message, code });
  }
});

router.get('/checkout-status', requireAuth, requireOnboarded, async (req: AuthRequest, res: Response) => {
  try {
    // Strictly reads server-authoritative DB state (never upgrades from URL query params!)
    const entitlements = await getUserEntitlements(req.profile!.id);
    res.json({ entitlements });
  } catch (error) {
    console.error('GET /api/billing/checkout-status error:', error);
    res.status(500).json({ error: 'No se pudo comprobar el estado de la suscripción.' });
  }
});

router.post('/portal', requireAuth, requireOnboarded, async (req: AuthRequest, res: Response) => {
  try {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const result = await createStripePortalSessionForUser(req.profile!.id, originHeader);
    res.json(result);
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : 'No se pudo abrir el portal de facturación.',
    });
  }
});

router.post('/cancel', requireAuth, requireOnboarded, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.profile!.id;
    const updated = await cancelUserSubscriptionAtPeriodEnd(userId);
    const entitlements = await getUserEntitlements(userId);

    try {
      await db.insert(notifications).values({
        userId,
        type: 'BILLING',
        title: 'Renovación cancelada',
        body: updated.currentPeriodEnd
          ? `Tu plan seguirá activo hasta el ${new Date(updated.currentPeriodEnd).toLocaleDateString('es-ES')} y después volverá automáticamente a Free.`
          : 'Tu renovación se ha cancelado correctamente.',
        linkPath: '/plans',
      });
    } catch {
      // ignore non-blocking notification failure
    }

    res.json({ subscription: updated, entitlements });
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : 'No se pudo cancelar la suscripción.',
    });
  }
});

router.post('/reactivate', requireAuth, requireOnboarded, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.profile!.id;
    const updated = await reactivateUserSubscription(userId);
    const entitlements = await getUserEntitlements(userId);
    res.json({ subscription: updated, entitlements });
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : 'No se pudo reactivar la renovación.',
    });
  }
});

router.post('/change-plan', requireAuth, requireOnboarded, async (req: AuthRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    if (hasForbiddenClientBillingTampering(body)) {
      return res.status(400).json({
        error: 'Los importes y estados del plan se calculan exclusivamente en el servidor.',
        code: 'CLIENT_PRICE_TAMPERING_REJECTED',
      });
    }

    const planKey = String(body.planKey || '').toUpperCase();
    const interval = String(body.interval || '').toUpperCase();
    if ((planKey !== 'PLUS' && planKey !== 'PRO') || (interval !== 'MONTHLY' && interval !== 'ANNUAL')) {
      return res.status(400).json({ error: 'Plan o intervalo de cambio inválido.' });
    }

    const userId = req.profile!.id;
    const updated = await changeUserSubscriptionPlan({
      userId,
      targetPlanKey: planKey,
      targetInterval: interval,
    });
    const entitlements = await getUserEntitlements(userId);
    res.json({ subscription: updated, entitlements });
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : 'No se pudo cambiar de plan.',
    });
  }
});

// ==================== ADMIN & SUPERADMIN BILLING ROUTES ====================
router.get(
  '/admin/overview',
  requireAuth,
  requireOnboarded,
  requireRole(['ADMIN', 'SUPERADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const canManageSensitiveBilling = isSuperAdmin(req.profile!.role);
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

      const [settings, diagnostics, catalog, limitRows] = await Promise.all([
        getBillingSettingsSafe(),
        getStripeProviderDiagnostics(),
        getPublicBillingCatalog(),
        db.select().from(aiPlanLimits),
      ]);

      if (!settings.schemaReady) {
        return res.json({
          schemaReady: false,
          canManageSensitiveBilling,
          settings,
          providerDiagnostics: diagnostics,
          plans: catalog.plans.map((p) => ({
            ...p,
            stripeProductId: '',
            stripeMonthlyPriceId: '',
            stripeAnnualPriceId: '',
          })),
          subscriptions: [],
          payments: [],
          webhookEvents: [],
          minorRequests: [],
          analytics: {
            totalUsers: 0,
            freeUsers: 0,
            plusUsers: 0,
            proUsers: 0,
            activeSubs: 0,
            trialingSubs: 0,
            pastDueSubs: 0,
            cancelledSubs: 0,
            conversionRate: 0,
            mrrCents: 0,
            totalConfirmedEurCents: 0,
            totalRefundedEurCents: 0,
            monthlyRevenueTrend: [],
          },
        });
      }

      const [planRows, allSubRows, totalProfilesCountRow, minorReqRows] = await Promise.all([
        db.select().from(billingPlans),
        db.select().from(billingSubscriptions).orderBy(desc(billingSubscriptions.updatedAt)),
        db.select({ value: count() }).from(profiles),
        db
          .select()
          .from(billingMinorPurchaseRequests)
          .orderBy(desc(billingMinorPurchaseRequests.createdAt))
          .limit(40),
      ]);

      const limitMap = new Map(limitRows.map((l) => [normalizePlanKey(l.planKey), l]));
      const adminPlans = planRows
        .map((p) => {
          const pk = normalizePlanKey(p.planKey);
          const lim = limitMap.get(pk);
          return {
            planKey: pk,
            name: p.name,
            tagline: p.tagline,
            description: p.description,
            badgeLabel: p.badgeLabel,
            sortOrder: p.sortOrder,
            isActive: p.isActive,
            isPublic: p.isPublic,
            monthlyPriceCents: p.monthlyPriceCents,
            annualPriceCents: p.annualPriceCents,
            stripeProductId: canManageSensitiveBilling ? p.stripeProductId : '',
            stripeMonthlyPriceId: canManageSensitiveBilling ? p.stripeMonthlyPriceId : '',
            stripeAnnualPriceId: canManageSensitiveBilling ? p.stripeAnnualPriceId : '',
            allowOneTimeAnnualBizum: p.allowOneTimeAnnualBizum,
            features: normalizeFeatures(pk, p.featuresJson),
            limits: lim || null,
            updatedAt: p.updatedAt,
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder);

      // Join profile summary for subscriptions and minor requests
      const userIdsToLoad = Array.from(
        new Set([
          ...allSubRows.map((s) => s.userId),
          ...minorReqRows.map((m) => m.minorUserId),
        ])
      );

      let matchedProfileIds: Set<string> | null = null;
      if (q) {
        const matched = await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(
            or(
              ilike(profiles.displayName, `%${q}%`),
              ilike(profiles.username, `%${q}%`),
              ilike(profiles.email, `%${q}%`)
            )
          )
          .limit(60);
        matchedProfileIds = new Set(matched.map((m) => m.id));
      }

      const profileRows =
        userIdsToLoad.length > 0
          ? await db
              .select({
                id: profiles.id,
                displayName: profiles.displayName,
                username: profiles.username,
                email: profiles.email,
                ageTier: profiles.ageTier,
              })
              .from(profiles)
              .where(inArray(profiles.id, userIdsToLoad))
          : [];

      const profileMap = new Map(profileRows.map((p) => [p.id, p]));

      const filteredSubs = allSubRows
        .filter((s) => (matchedProfileIds ? matchedProfileIds.has(s.userId) : true))
        .slice(0, 80)
        .map((s) => {
          const prof = profileMap.get(s.userId);
          return {
            id: s.id,
            userId: s.userId,
            displayName: prof?.displayName || prof?.username || 'Usuario',
            username: prof?.username || '',
            email: canManageSensitiveBilling ? prof?.email || '' : undefined,
            ageTier: prof?.ageTier || 'UNDECLARED',
            planKey: s.planKey,
            billingInterval: s.billingInterval,
            status: s.status,
            provider: s.provider,
            paymentMethodType: s.paymentMethodType,
            currentPeriodStart: s.currentPeriodStart,
            currentPeriodEnd: s.currentPeriodEnd,
            cancelAtPeriodEnd: s.cancelAtPeriodEnd,
            lastPaymentError: s.lastPaymentError,
            updatedAt: s.updatedAt,
          };
        });

      // Aggregated analytics strictly derived from real DB rows
      const totalUsers = Number(totalProfilesCountRow[0]?.value || 0);
      let activeSubs = 0;
      let trialingSubs = 0;
      let pastDueSubs = 0;
      let cancelledSubs = 0;
      let plusUsers = 0;
      let proUsers = 0;
      let mrrCents = 0;

      const planPriceMap = new Map(adminPlans.map((p) => [p.planKey, p]));
      const nowMs = Date.now();

      for (const s of allSubRows) {
        if (s.status === 'ACTIVE') activeSubs++;
        else if (s.status === 'TRIALING') trialingSubs++;
        else if (s.status === 'PAST_DUE') pastDueSubs++;
        else if (s.status === 'CANCELLED') cancelledSubs++;

        const isEntitledPaid =
          s.planKey !== 'FREE' &&
          (s.status === 'ACTIVE' ||
            s.status === 'TRIALING' ||
            (s.status === 'CANCELLED' &&
              s.currentPeriodEnd &&
              new Date(s.currentPeriodEnd).getTime() > nowMs));

        if (isEntitledPaid) {
          if (s.planKey === 'PLUS') plusUsers++;
          if (s.planKey === 'PRO') proUsers++;

          const planDef = planPriceMap.get(normalizePlanKey(s.planKey));
          if (planDef && (s.status === 'ACTIVE' || s.status === 'CANCELLED')) {
            if (s.billingInterval === 'MONTHLY' && planDef.monthlyPriceCents) {
              mrrCents += planDef.monthlyPriceCents;
            } else if (
              (s.billingInterval === 'ANNUAL' || s.billingInterval === 'ONE_TIME_ANNUAL') &&
              planDef.annualPriceCents
            ) {
              mrrCents += Math.round(planDef.annualPriceCents / 12);
            }
          }
        }
      }

      const paidUsersCount = plusUsers + proUsers;
      const freeUsers = Math.max(0, totalUsers - paidUsersCount);
      const conversionRate =
        totalUsers > 0 ? Math.round((paidUsersCount / totalUsers) * 1000) / 10 : 0;

      const allPayRows = await db
        .select()
        .from(billingPayments)
        .orderBy(desc(billingPayments.createdAt))
        .limit(300);

      let totalConfirmedEurCents = 0;
      let totalRefundedEurCents = 0;
      const monthBuckets = new Map<string, number>();

      for (const pay of allPayRows) {
        if (
          pay.status === 'SUCCEEDED' ||
          pay.status === 'PARTIALLY_REFUNDED' ||
          pay.status === 'REFUNDED'
        ) {
          const net = Math.max(0, pay.amountCents - (pay.refundedAmountCents || 0));
          totalConfirmedEurCents += net;
          totalRefundedEurCents += pay.refundedAmountCents || 0;
          const dt = pay.paidAt || pay.createdAt;
          const key = new Date(dt).toISOString().slice(0, 7);
          monthBuckets.set(key, (monthBuckets.get(key) || 0) + net);
        }
      }

      const monthlyRevenueTrend = Array.from(monthBuckets.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-6)
        .map(([month, cents]) => ({ month, cents }));

      // Sensitive records strictly restricted to SUPERADMIN
      let payments: Array<Record<string, unknown>> = [];
      let webhookEvents: Array<typeof billingWebhookEvents.$inferSelect> = [];
      if (canManageSensitiveBilling) {
        const payUserIds = Array.from(new Set(allPayRows.slice(0, 60).map((p) => p.userId)));
        const payProfs =
          payUserIds.length > 0
            ? await db
                .select({
                  id: profiles.id,
                  displayName: profiles.displayName,
                  email: profiles.email,
                })
                .from(profiles)
                .where(inArray(profiles.id, payUserIds))
            : [];
        const payProfMap = new Map(payProfs.map((p) => [p.id, p]));

        payments = allPayRows.slice(0, 60).map((p) => ({
          ...p,
          userDisplayName: payProfMap.get(p.userId)?.displayName || 'Usuario',
          userEmail: payProfMap.get(p.userId)?.email || '',
        }));

        webhookEvents = await db
          .select()
          .from(billingWebhookEvents)
          .orderBy(desc(billingWebhookEvents.createdAt))
          .limit(30);
      }

      const minorRequests = minorReqRows.map((m) => {
        const prof = profileMap.get(m.minorUserId);
        return {
          id: m.id,
          minorUserId: m.minorUserId,
          studentName: prof?.displayName || prof?.username || 'Estudiante',
          studentAgeTier: prof?.ageTier || 'UNDECLARED',
          requestedPlanKey: m.requestedPlanKey,
          requestedInterval: m.requestedInterval,
          guardianFullName: m.guardianFullName,
          guardianEmail: canManageSensitiveBilling ? m.guardianEmail : '***',
          guardianRelationship: m.guardianRelationship,
          status: m.status,
          guardianConfirmedAt: m.guardianConfirmedAt,
          reviewNote: m.reviewNote,
          expiresAt: m.expiresAt,
          createdAt: m.createdAt,
        };
      });

      res.json({
        schemaReady: true,
        canManageSensitiveBilling,
        settings,
        providerDiagnostics: diagnostics,
        plans: adminPlans,
        subscriptions: filteredSubs,
        payments,
        webhookEvents,
        minorRequests,
        analytics: {
          totalUsers,
          freeUsers,
          plusUsers,
          proUsers,
          activeSubs,
          trialingSubs,
          pastDueSubs,
          cancelledSubs,
          conversionRate,
          mrrCents,
          totalConfirmedEurCents,
          totalRefundedEurCents,
          monthlyRevenueTrend,
        },
      });
    } catch (error) {
      console.error('GET /api/billing/admin/overview error:', error);
      res.status(500).json({ error: 'No se pudo cargar el panel de facturación.' });
    }
  }
);

router.patch(
  '/admin/settings',
  requireAuth,
  requireOnboarded,
  requireRole(['SUPERADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const ready = await isBillingSchemaReady();
      if (!ready) {
        return res.status(503).json({
          error: 'Debes aplicar la migración SQL 0016 antes de modificar ajustes comerciales.',
        });
      }

      const current = await getBillingSettingsSafe();
      const nextLegalVerified =
        req.body.legalOwnerVerified !== undefined
          ? Boolean(req.body.legalOwnerVerified)
          : Boolean(current.legalOwnerVerified);
      const nextBillingEnabled =
        req.body.billingEnabled !== undefined
          ? Boolean(req.body.billingEnabled)
          : Boolean(current.billingEnabled);

      if (nextBillingEnabled && !nextLegalVerified) {
        return res.status(400).json({
          error:
            'Antes de activar el cobro comercial debes confirmar la revisión legal y fiscal por parte del titular adulto responsable.',
        });
      }

      const requestedBizumMode =
        req.body.bizumMode !== undefined ? String(req.body.bizumMode).toUpperCase() : current.bizumMode;
      if (!['DISABLED', 'ONE_TIME_ONLY'].includes(requestedBizumMode)) {
        return res.status(400).json({
          error: 'Bizum solo admite pago único anual (ONE_TIME_ONLY) o desactivado (DISABLED).',
        });
      }

      const [updated] = await db
        .update(billingSettings)
        .set({
          ...(req.body.activeProvider !== undefined
            ? { activeProvider: req.body.activeProvider === 'none' ? 'none' : 'stripe' }
            : {}),
          billingEnabled: nextBillingEnabled,
          legalOwnerVerified: nextLegalVerified,
          ...(req.body.testMode !== undefined ? { testMode: Boolean(req.body.testMode) } : {}),
          ...(req.body.stripeEnabled !== undefined
            ? { stripeEnabled: Boolean(req.body.stripeEnabled) }
            : {}),
          ...(req.body.bizumEnabled !== undefined
            ? { bizumEnabled: Boolean(req.body.bizumEnabled) }
            : {}),
          bizumMode: requestedBizumMode,
          ...(req.body.taxIncluded !== undefined
            ? { taxIncluded: Boolean(req.body.taxIncluded) }
            : {}),
          ...(req.body.taxRatePercent !== undefined
            ? { taxRatePercent: Math.min(50, Math.max(0, Number(req.body.taxRatePercent))) }
            : {}),
          ...(req.body.taxDisplayNote !== undefined
            ? { taxDisplayNote: String(req.body.taxDisplayNote).slice(0, 300) }
            : {}),
          ...(req.body.minorRequireGuardianApproval !== undefined
            ? { minorRequireGuardianApproval: Boolean(req.body.minorRequireGuardianApproval) }
            : {}),
          ...(req.body.trialDays !== undefined
            ? { trialDays: Math.min(30, Math.max(0, Math.round(Number(req.body.trialDays)))) }
            : {}),
          updatedBy: req.profile!.id,
          updatedAt: new Date(),
        })
        .where(eq(billingSettings.id, 'default'))
        .returning();

      await db.insert(adminLogs).values({
        actorId: req.profile!.id,
        action: 'BILLING_SETTINGS_UPDATED',
        targetType: 'BILLING_SETTINGS',
        targetId: 'default',
        metadata: {
          billingEnabled: updated.billingEnabled,
          testMode: updated.testMode,
          stripeEnabled: updated.stripeEnabled,
          bizumEnabled: updated.bizumEnabled,
          legalOwnerVerified: updated.legalOwnerVerified,
        },
      });

      const diagnostics = await getStripeProviderDiagnostics();
      res.json({ settings: updated, providerDiagnostics: diagnostics });
    } catch (error) {
      console.error('PATCH /api/billing/admin/settings error:', error);
      res.status(500).json({ error: 'No se pudo actualizar la configuración de facturación.' });
    }
  }
);

router.patch(
  '/admin/plans/:planKey',
  requireAuth,
  requireOnboarded,
  requireRole(['SUPERADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const ready = await isBillingSchemaReady();
      if (!ready) {
        return res.status(503).json({
          error: 'Debes aplicar la migración SQL 0016 antes de editar los planes comerciales.',
        });
      }

      const rawKey = String(req.params.planKey || '').toUpperCase();
      if (!['FREE', 'PLUS', 'PRO'].includes(rawKey)) {
        return res.status(400).json({ error: 'Plan desconocido.' });
      }
      const planKey = rawKey as PlanKey;

      const [existing] = await db
        .select()
        .from(billingPlans)
        .where(eq(billingPlans.planKey, planKey))
        .limit(1);

      if (!existing) {
        return res.status(404).json({ error: 'Plan no encontrado.' });
      }

      const parseNullableCents = (val: unknown, fallback: number | null): number | null => {
        if (val === undefined) return fallback;
        if (val === null || val === '') return null;
        const num = Math.round(Number(val));
        if (!Number.isFinite(num) || num < 0) return fallback;
        return num;
      };

      const monthlyPriceCents =
        planKey === 'FREE' ? 0 : parseNullableCents(req.body.monthlyPriceCents, existing.monthlyPriceCents);
      const annualPriceCents =
        planKey === 'FREE' ? 0 : parseNullableCents(req.body.annualPriceCents, existing.annualPriceCents);
      const nextIsActive =
        req.body.isActive !== undefined ? Boolean(req.body.isActive) : existing.isActive;

      if (
        planKey !== 'FREE' &&
        nextIsActive &&
        !(monthlyPriceCents && monthlyPriceCents > 0) &&
        !(annualPriceCents && annualPriceCents > 0)
      ) {
        return res.status(400).json({
          error: 'Un plan de pago no puede activarse sin al menos un precio válido en euros (€).',
        });
      }

      const nextFeatures = normalizeFeatures(
        planKey,
        req.body.featuresJson ? { ...existing.featuresJson, ...req.body.featuresJson } : existing.featuresJson
      );

      const result = await db.transaction(async (tx) => {
        const [updatedPlan] = await tx
          .update(billingPlans)
          .set({
            ...(req.body.name !== undefined ? { name: String(req.body.name).trim().slice(0, 60) } : {}),
            ...(req.body.tagline !== undefined ? { tagline: String(req.body.tagline).slice(0, 140) } : {}),
            ...(req.body.description !== undefined
              ? { description: String(req.body.description).slice(0, 400) }
              : {}),
            ...(req.body.badgeLabel !== undefined
              ? { badgeLabel: String(req.body.badgeLabel).slice(0, 40) }
              : {}),
            isActive: nextIsActive,
            ...(req.body.isPublic !== undefined ? { isPublic: Boolean(req.body.isPublic) } : {}),
            monthlyPriceCents,
            annualPriceCents,
            ...(req.body.stripeProductId !== undefined
              ? { stripeProductId: String(req.body.stripeProductId).trim() }
              : {}),
            ...(req.body.stripeMonthlyPriceId !== undefined
              ? { stripeMonthlyPriceId: String(req.body.stripeMonthlyPriceId).trim() }
              : {}),
            ...(req.body.stripeAnnualPriceId !== undefined
              ? { stripeAnnualPriceId: String(req.body.stripeAnnualPriceId).trim() }
              : {}),
            ...(req.body.allowOneTimeAnnualBizum !== undefined
              ? {
                  allowOneTimeAnnualBizum:
                    planKey === 'FREE' ? false : Boolean(req.body.allowOneTimeAnnualBizum),
                }
              : {}),
            featuresJson: nextFeatures,
            updatedBy: req.profile!.id,
            updatedAt: new Date(),
          })
          .where(eq(billingPlans.planKey, planKey))
          .returning();

        // Sync linked technical AI limits if provided
        if (req.body.limits && typeof req.body.limits === 'object') {
          const l = req.body.limits as Record<string, unknown>;
          await tx
            .update(aiPlanLimits)
            .set({
              ...(l.monthlyCredits !== undefined
                ? { monthlyCredits: Math.max(0, Math.round(Number(l.monthlyCredits))) }
                : {}),
              ...(l.dailyRequestLimit !== undefined
                ? { dailyRequestLimit: Math.max(1, Math.round(Number(l.dailyRequestLimit))) }
                : {}),
              ...(l.perMinuteLimit !== undefined
                ? { perMinuteLimit: Math.max(1, Math.round(Number(l.perMinuteLimit))) }
                : {}),
              ...(l.maxConcurrentRequests !== undefined
                ? { maxConcurrentRequests: Math.max(1, Math.round(Number(l.maxConcurrentRequests))) }
                : {}),
              ...(l.maxFileBytes !== undefined
                ? { maxFileBytes: Math.max(256_000, Math.round(Number(l.maxFileBytes))) }
                : {}),
              ...(l.maxFilesPerDay !== undefined
                ? { maxFilesPerDay: Math.max(1, Math.round(Number(l.maxFilesPerDay))) }
                : {}),
              updatedAt: new Date(),
            })
            .where(eq(aiPlanLimits.planKey, planKey));
        }

        await tx.insert(adminLogs).values({
          actorId: req.profile!.id,
          action: 'BILLING_PLAN_UPDATED',
          targetType: 'BILLING_PLAN',
          targetId: planKey,
          metadata: {
            isActive: updatedPlan.isActive,
            monthlyPriceCents: updatedPlan.monthlyPriceCents,
            annualPriceCents: updatedPlan.annualPriceCents,
          },
        });

        return updatedPlan;
      });

      res.json({ plan: result });
    } catch (error) {
      console.error('PATCH /api/billing/admin/plans/:planKey error:', error);
      res.status(500).json({ error: 'No se pudo actualizar el plan comercial.' });
    }
  }
);

router.post(
  '/admin/payments/:id/refund',
  requireAuth,
  requireOnboarded,
  requireRole(['SUPERADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const reason = req.body.reason ? String(req.body.reason).slice(0, 240) : undefined;
      const result = await issueStripeRefundForPayment({
        paymentId: req.params.id,
        actorId: req.profile!.id,
        reason,
      });
      res.json(result);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'No se pudo ejecutar el reembolso en Stripe.',
      });
    }
  }
);

router.patch(
  '/admin/minor-requests/:id',
  requireAuth,
  requireOnboarded,
  requireRole(['ADMIN', 'SUPERADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const ready = await isBillingSchemaReady();
      if (!ready) {
        return res.status(503).json({ error: 'Esquema de facturación no inicializado.' });
      }

      const status = String(req.body.status || '').toUpperCase();
      if (!['APPROVED', 'REJECTED'].includes(status)) {
        return res.status(400).json({ error: 'Estado inválido (APPROVED o REJECTED).' });
      }
      const reviewNote = String(req.body.reviewNote || '').slice(0, 300);
      const now = new Date();

      const [updated] = await db
        .update(billingMinorPurchaseRequests)
        .set({
          status,
          approvedByUserId: req.profile!.id,
          guardianConfirmedAt: status === 'APPROVED' ? now : null,
          reviewNote:
            reviewNote ||
            (status === 'APPROVED'
              ? 'Autorización verificada y aprobada por administración.'
              : 'Solicitud rechazada por administración.'),
          updatedAt: now,
        })
        .where(eq(billingMinorPurchaseRequests.id, req.params.id))
        .returning();

      if (!updated) {
        return res.status(404).json({ error: 'Solicitud no encontrada.' });
      }

      await db.insert(adminLogs).values({
        actorId: req.profile!.id,
        action: `BILLING_MINOR_REQUEST_${status}`,
        targetType: 'BILLING_MINOR_REQUEST',
        targetId: updated.id,
        metadata: {
          minorUserId: updated.minorUserId,
          planKey: updated.requestedPlanKey,
          interval: updated.requestedInterval,
        },
      });

      try {
        await db.insert(notifications).values({
          userId: updated.minorUserId,
          type: 'BILLING',
          title:
            status === 'APPROVED'
              ? 'Autorización de compra aprobada'
              : 'Autorización de compra rechazada',
          body:
            status === 'APPROVED'
              ? `Tu tutor legal/administración ha aprobado la solicitud para el plan ${updated.requestedPlanKey}.`
              : `Tu solicitud de autorización para el plan ${updated.requestedPlanKey} no fue aprobada.${reviewNote ? ` Motivo: ${reviewNote}` : ''}`,
          linkPath: '/plans',
        });
      } catch {
        // non-blocking
      }

      res.json({ request: updated });
    } catch (error) {
      console.error('PATCH /api/billing/admin/minor-requests/:id error:', error);
      res.status(500).json({ error: 'No se pudo resolver la solicitud.' });
    }
  }
);

export default router;
