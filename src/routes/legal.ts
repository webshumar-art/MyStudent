import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  accountDeletionRequests,
  adminLogs,
  cookieConsents,
  guardianAuthorizations,
  legalCompliancePlaceholders,
  legalDocuments,
  legalDocumentVersions,
  moderationActions,
  moderationAppeals,
  moderationPolicies,
  notifications,
  privacyRequests,
  profiles,
  supportMessages,
  supportTicketEvents,
  supportTickets,
  userAcceptances,
} from '../db/schema.ts';
import {
  isAdminRole,
  isStaffRole,
  requireAuth,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';
import { ensureAcademyAndLegalCatalogs } from '../services/academy-legal-seed.ts';
import {
  computeAgeTier,
  ensureLegalPlaceholderRow,
  getPlaceholderChecklist,
  normalizePrivacySettings,
} from '../services/privacy-legal.ts';
import { verifySupabaseToken } from '../services/supabase-admin.ts';

const router = Router();

// ==================== PUBLIC LEGAL, POLICIES & COOKIE ROUTES ====================

router.get('/public-config', async (_req, res) => {
  try {
    await ensureAcademyAndLegalCatalogs();
    const placeholders = await ensureLegalPlaceholderRow();
    const checklist = getPlaceholderChecklist(placeholders);

    res.json({
      under14RegistrationEnabled: Boolean(
        placeholders.under14RegistrationEnabled && placeholders.minorUnder14ProcedureValidated
      ),
      minorUnder14ProcedureValidated: Boolean(placeholders.minorUnder14ProcedureValidated),
      placeholderChecklist: checklist,
      placeholdersPublicSummary: {
        controllerIdentity: placeholders.controllerIdentity || null,
        legalContactEmail: placeholders.legalContactEmail || null,
        dpoContact: placeholders.dpoContact || null,
        hasPendingLegalReview: !checklist.allLegalFieldsFilled,
      },
      safeguards: {
        noCameraSurveillance: true,
        noFacialVerification: true,
        noBehavioralAds: true,
        analyticsBlockedBeforeConsent: true,
      },
    });
  } catch (error) {
    console.error('GET /legal/public-config error:', error);
    res.status(500).json({ error: 'No se pudo cargar la configuración legal pública.' });
  }
});

router.get('/documents', async (req, res) => {
  try {
    await ensureAcademyAndLegalCatalogs();
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim().toUpperCase();
    const audience = String(req.query.audience || '').trim().toUpperCase();

    const [docs, versions, placeholders] = await Promise.all([
      db.select().from(legalDocuments).orderBy(asc(legalDocuments.displayOrder)),
      db.select().from(legalDocumentVersions).orderBy(desc(legalDocumentVersions.createdAt)),
      ensureLegalPlaceholderRow(),
    ]);

    const checklist = getPlaceholderChecklist(placeholders);
    const versionsByDoc = new Map<string, typeof versions>();
    for (const v of versions) {
      const list = versionsByDoc.get(v.documentId) || [];
      list.push(v);
      versionsByDoc.set(v.documentId, list);
    }

    const enriched = docs
      .filter((d) => {
        if (category && d.category.toUpperCase() !== category) return false;
        if (audience && d.audience !== audience) return false;
        if (q) {
          const hay = `${d.title} ${d.summary} ${d.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((d) => {
        const docVersions = versionsByDoc.get(d.id) || [];
        const publishedVersion = docVersions.find((v) => v.status === 'PUBLISHED') || null;
        const currentVersion = publishedVersion || docVersions[0] || null;
        return {
          ...d,
          currentVersion: currentVersion
            ? {
                id: currentVersion.id,
                versionLabel: currentVersion.versionLabel,
                status: currentVersion.status,
                sectionsIndex: currentVersion.sectionsIndex,
                changeSummary: currentVersion.changeSummary,
                pendingLegalFields: currentVersion.pendingLegalFields,
                isCompleteForFinal: currentVersion.isCompleteForFinal,
                publishedAt: currentVersion.publishedAt,
                createdAt: currentVersion.createdAt,
              }
            : null,
          versionsCount: docVersions.length,
        };
      });

    res.json({
      documents: enriched,
      placeholderChecklist: checklist,
      draftBanner: checklist.allLegalFieldsFilled
        ? null
        : 'BORRADOR PENDIENTE DE REVISIÓN LEGAL: existen campos identificativos y regulatorios pendientes de completar antes de publicación definitiva.',
    });
  } catch (error) {
    console.error('GET /legal/documents error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los documentos legales.' });
  }
});

router.get('/documents/:slug', async (req, res) => {
  try {
    await ensureAcademyAndLegalCatalogs();
    const [doc] = await db
      .select()
      .from(legalDocuments)
      .where(eq(legalDocuments.slug, req.params.slug))
      .limit(1);

    if (!doc) {
      return res.status(404).json({ error: 'Documento legal no encontrado.' });
    }

    const [versions, placeholders] = await Promise.all([
      db
        .select()
        .from(legalDocumentVersions)
        .where(eq(legalDocumentVersions.documentId, doc.id))
        .orderBy(desc(legalDocumentVersions.createdAt)),
      ensureLegalPlaceholderRow(),
    ]);

    const requestedVersionId = req.query.versionId ? String(req.query.versionId) : null;
    const selectedVersion =
      (requestedVersionId ? versions.find((v) => v.id === requestedVersionId) : null) ||
      versions.find((v) => v.status === 'PUBLISHED') ||
      versions[0] ||
      null;

    res.json({
      document: doc,
      selectedVersion,
      versions: versions.map((v) => ({
        id: v.id,
        versionLabel: v.versionLabel,
        status: v.status,
        changeSummary: v.changeSummary,
        pendingLegalFields: v.pendingLegalFields,
        isCompleteForFinal: v.isCompleteForFinal,
        publishedAt: v.publishedAt,
        createdAt: v.createdAt,
      })),
      placeholderChecklist: getPlaceholderChecklist(placeholders),
    });
  } catch (error) {
    console.error('GET /legal/documents/:slug error:', error);
    res.status(500).json({ error: 'No se pudo cargar el documento legal.' });
  }
});

router.get('/coexistence', async (_req, res) => {
  try {
    await ensureAcademyAndLegalCatalogs();
    const policies = await db
      .select()
      .from(moderationPolicies)
      .where(eq(moderationPolicies.isActive, true))
      .orderBy(asc(moderationPolicies.displayOrder));

    res.json({
      policies,
      sanctionScale: policies[0]?.sanctionScale || [],
      minorSafeguards: [
        'Privacidad reforzada por defecto en cuentas de menores.',
        'Cero anuncios personalizados o seguimiento comercial.',
        'Cero vigilancia por cámara y cero verificación biométrica o facial.',
        'Control real sobre quién puede enviar solicitudes de amistad o mensajes directos.',
        'Reporte rápido de contenido/usuarios y bloqueo bidireccional inmediato.',
      ],
    });
  } catch (error) {
    console.error('GET /legal/coexistence error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las normas de convivencia.' });
  }
});

router.get('/cookies', async (req, res) => {
  try {
    const clientConsentId = String(req.query.clientConsentId || '').trim();
    if (!clientConsentId) {
      return res.json({
        consent: {
          necessary: true,
          analytics: false,
          preferences: false,
          policyVersion: '0.1-borrador',
          recorded: false,
        },
      });
    }

    const [row] = await db
      .select()
      .from(cookieConsents)
      .where(eq(cookieConsents.clientConsentId, clientConsentId))
      .limit(1);

    if (!row) {
      return res.json({
        consent: {
          clientConsentId,
          necessary: true,
          analytics: false,
          preferences: false,
          policyVersion: '0.1-borrador',
          recorded: false,
        },
      });
    }

    res.json({ consent: { ...row, recorded: true } });
  } catch (error) {
    console.error('GET /legal/cookies error:', error);
    res.status(500).json({ error: 'No se pudo consultar el consentimiento de cookies.' });
  }
});

router.post('/cookies', async (req, res) => {
  try {
    const clientConsentId =
      String(req.body.clientConsentId || '').trim() || `anon-${crypto.randomUUID()}`;
    const analytics = Boolean(req.body.analytics);
    const preferences = Boolean(req.body.preferences);
    const policyVersion = String(req.body.policyVersion || '0.1-borrador').slice(0, 40);

    let authenticatedProfileId: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const sb = await verifySupabaseToken(authHeader.split('Bearer ')[1]);
        if (sb) {
          const [prof] = await db
            .select({ id: profiles.id })
            .from(profiles)
            .where(eq(profiles.uid, sb.id))
            .limit(1);
          if (prof) authenticatedProfileId = prof.id;
        }
      } catch {
        // Optional auth association
      }
    }

    const [existing] = await db
      .select()
      .from(cookieConsents)
      .where(eq(cookieConsents.clientConsentId, clientConsentId))
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(cookieConsents)
        .set({
          userId: authenticatedProfileId || existing.userId,
          necessary: true,
          analytics,
          preferences,
          policyVersion,
          updatedAt: new Date(),
        })
        .where(eq(cookieConsents.id, existing.id))
        .returning();
      return res.json({ consent: { ...updated, recorded: true } });
    }

    const [created] = await db
      .insert(cookieConsents)
      .values({
        userId: authenticatedProfileId,
        clientConsentId,
        necessary: true,
        analytics,
        preferences,
        policyVersion,
      })
      .returning();

    res.status(201).json({ consent: { ...created, recorded: true } });
  } catch (error) {
    console.error('POST /legal/cookies error:', error);
    res.status(500).json({ error: 'No se pudo guardar la preferencia de cookies.' });
  }
});

// ==================== AUTHENTICATED STUDENT PRIVACY, GUARDIAN, ARCO+ & APPEALS ====================

router.get('/my-status', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureAcademyAndLegalCatalogs();
    const p = req.profile!;
    const userId = p.id;

    const [
      placeholders,
      acceptances,
      guardians,
      requests,
      deletions,
      appeals,
      myActions,
    ] = await Promise.all([
      ensureLegalPlaceholderRow(),
      db
        .select()
        .from(userAcceptances)
        .where(eq(userAcceptances.userId, userId))
        .orderBy(desc(userAcceptances.acceptedAt)),
      db
        .select()
        .from(guardianAuthorizations)
        .where(eq(guardianAuthorizations.minorUserId, userId))
        .orderBy(desc(guardianAuthorizations.createdAt)),
      db
        .select()
        .from(privacyRequests)
        .where(eq(privacyRequests.userId, userId))
        .orderBy(desc(privacyRequests.createdAt)),
      db
        .select()
        .from(accountDeletionRequests)
        .where(eq(accountDeletionRequests.userId, userId))
        .orderBy(desc(accountDeletionRequests.createdAt)),
      db
        .select()
        .from(moderationAppeals)
        .where(eq(moderationAppeals.userId, userId))
        .orderBy(desc(moderationAppeals.createdAt)),
      db
        .select()
        .from(moderationActions)
        .where(eq(moderationActions.targetUserId, userId))
        .orderBy(desc(moderationActions.createdAt))
        .limit(20),
    ]);

    res.json({
      ageInfo: {
        birthDate: p.birthDate || null,
        ageTier: p.ageTier || 'UNDECLARED',
        under14AccessLocked: Boolean(p.under14AccessLocked),
        under14RegistrationEnabled: Boolean(
          placeholders.under14RegistrationEnabled && placeholders.minorUnder14ProcedureValidated
        ),
      },
      schoolName: p.schoolName || '',
      privacySettings: normalizePrivacySettings(p.privacySettings, p.ageTier),
      acceptances,
      guardianAuthorizations: guardians,
      privacyRequests: requests,
      accountDeletionRequests: deletions,
      moderationAppeals: appeals,
      myModerationActions: myActions,
    });
  } catch (error) {
    console.error('GET /legal/my-status error:', error);
    res.status(500).json({ error: 'No se pudo cargar tu estado legal y de privacidad.' });
  }
});

router.post('/acceptances', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureAcademyAndLegalCatalogs();
    const userId = req.profile!.id;
    const rawItems = Array.isArray(req.body.items)
      ? req.body.items
      : [{ documentSlug: req.body.documentSlug, versionId: req.body.versionId, acceptanceType: req.body.acceptanceType }];

    const inserted = [];
    for (const item of rawItems) {
      const slug = String(item?.documentSlug || '').trim();
      if (!slug) continue;

      const [doc] = await db
        .select()
        .from(legalDocuments)
        .where(eq(legalDocuments.slug, slug))
        .limit(1);
      if (!doc) continue;

      const versions = await db
        .select()
        .from(legalDocumentVersions)
        .where(eq(legalDocumentVersions.documentId, doc.id))
        .orderBy(desc(legalDocumentVersions.createdAt));

      const version =
        (item?.versionId ? versions.find((v) => v.id === String(item.versionId)) : null) ||
        versions.find((v) => v.status === 'PUBLISHED') ||
        versions[0];
      if (!version) continue;

      const validTypes = ['TERMS', 'PRIVACY', 'COOKIES', 'STAFF_NDA', 'STAFF_CODE', 'MINOR_POLICY', 'OTHER'];
      const acceptanceType = validTypes.includes(String(item?.acceptanceType || 'TERMS'))
        ? String(item?.acceptanceType || 'TERMS')
        : 'TERMS';

      const [row] = await db
        .insert(userAcceptances)
        .values({
          userId,
          documentId: doc.id,
          versionId: version.id,
          documentSlug: doc.slug,
          versionLabel: version.versionLabel,
          acceptanceType,
          accepted: true,
          metadata: {
            versionStatus: version.status,
            source: String(req.body.source || 'app'),
          },
        })
        .returning();
      inserted.push(row);
    }

    res.status(201).json({ acceptances: inserted });
  } catch (error) {
    console.error('POST /legal/acceptances error:', error);
    res.status(500).json({ error: 'No se pudo registrar la aceptación del documento.' });
  }
});

router.patch('/privacy-settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    const schoolName =
      req.body.schoolName !== undefined
        ? String(req.body.schoolName || '').trim().slice(0, 120)
        : p.schoolName;
    const normalized = normalizePrivacySettings(
      req.body.privacySettings !== undefined ? req.body.privacySettings : req.body,
      p.ageTier,
      p.privacySettings?.appearance
    );

    const [updated] = await db
      .update(profiles)
      .set({
        schoolName,
        privacySettings: normalized,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, p.id))
      .returning();

    res.json({
      schoolName: updated.schoolName,
      privacySettings: updated.privacySettings,
    });
  } catch (error) {
    console.error('PATCH /legal/privacy-settings error:', error);
    res.status(500).json({ error: 'No se pudo actualizar tu configuración de privacidad.' });
  }
});

router.patch('/age-info', requireAuth, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    const placeholders = await ensureLegalPlaceholderRow();
    const { ageYears, ageTier, normalizedBirthDate } = computeAgeTier(req.body.birthDate);

    if (!normalizedBirthDate || ageYears === null) {
      return res.status(400).json({
        error: 'Introduce una fecha de nacimiento válida (YYYY-MM-DD).',
      });
    }

    const under14Allowed = Boolean(
      placeholders.under14RegistrationEnabled && placeholders.minorUnder14ProcedureValidated
    );

    if (ageTier === 'UNDER_14' && !under14Allowed) {
      return res.status(403).json({
        error:
          'El uso autónomo para menores de 14 años está desactivado hasta que esté completado y validado el procedimiento de autorización parental verificable.',
        code: 'UNDER_14_DISABLED',
      });
    }

    let under14AccessLocked = false;
    if (ageTier === 'UNDER_14') {
      const [verifiedAuth] = await db
        .select({ id: guardianAuthorizations.id })
        .from(guardianAuthorizations)
        .where(
          and(
            eq(guardianAuthorizations.minorUserId, p.id),
            eq(guardianAuthorizations.verificationStatus, 'VERIFIED')
          )
        )
        .limit(1);
      under14AccessLocked = !verifiedAuth;
    }

    const nextPrivacy = normalizePrivacySettings(p.privacySettings, ageTier);

    const [updated] = await db
      .update(profiles)
      .set({
        birthDate: normalizedBirthDate,
        ageTier,
        under14AccessLocked,
        privacySettings: nextPrivacy,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, p.id))
      .returning();

    res.json({
      ageInfo: {
        birthDate: updated.birthDate,
        ageTier: updated.ageTier,
        under14AccessLocked: updated.under14AccessLocked,
        under14RegistrationEnabled: under14Allowed,
      },
      privacySettings: updated.privacySettings,
    });
  } catch (error) {
    console.error('PATCH /legal/age-info error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la información de edad.' });
  }
});

router.post('/guardian-authorizations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    const placeholders = await ensureLegalPlaceholderRow();
    const under14Allowed = Boolean(
      placeholders.under14RegistrationEnabled && placeholders.minorUnder14ProcedureValidated
    );

    if (!under14Allowed && p.ageTier !== 'TEEN_14_17') {
      return res.status(403).json({
        error:
          'El alta y autorización para menores de 14 años aún no está activada. Permanecerá bloqueada hasta validación legal del procedimiento.',
      });
    }

    const guardianFullName = String(req.body.guardianFullName || '').trim();
    const guardianEmail = String(req.body.guardianEmail || '').trim().toLowerCase();
    const relationship = String(req.body.relationship || 'MADRE_PADRE_TUTOR').trim();
    if (
      !guardianFullName ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail) ||
      guardianEmail === p.email.toLowerCase()
    ) {
      return res.status(400).json({
        error:
          'Indica el nombre del padre/madre/tutor legal y un correo electrónico distinto al de la cuenta del menor.',
      });
    }

    const verificationCode = `TUT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const consentScope = {
      account: true,
      academic: true,
      community: Boolean(req.body.allowCommunity),
    };

    const [created] = await db
      .insert(guardianAuthorizations)
      .values({
        minorUserId: p.id,
        guardianFullName,
        guardianEmail,
        relationship,
        verificationMethod: 'EMAIL_CODE_AND_ADMIN_REVIEW',
        verificationCode,
        verificationStatus: 'PENDING',
        consentScope,
        guardianConfirmedAt: req.body.guardianConfirmed ? new Date() : null,
      })
      .returning();

    res.status(201).json({ authorization: created });
  } catch (error) {
    console.error('POST /legal/guardian-authorizations error:', error);
    res.status(500).json({ error: 'No se pudo registrar la solicitud de autorización parental.' });
  }
});

router.post('/guardian-authorizations/:id/withdraw', requireAuth, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    const [existing] = await db
      .select()
      .from(guardianAuthorizations)
      .where(
        and(
          eq(guardianAuthorizations.id, req.params.id),
          eq(guardianAuthorizations.minorUserId, p.id)
        )
      )
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Autorización no encontrada.' });

    const now = new Date();
    const [updated] = await db
      .update(guardianAuthorizations)
      .set({
        verificationStatus: 'WITHDRAWN',
        withdrawnAt: now,
        updatedAt: now,
      })
      .where(eq(guardianAuthorizations.id, existing.id))
      .returning();

    if (p.ageTier === 'UNDER_14') {
      await db
        .update(profiles)
        .set({ under14AccessLocked: true, updatedAt: now })
        .where(eq(profiles.id, p.id));
    }

    res.json({ authorization: updated });
  } catch (error) {
    console.error('POST /legal/guardian-authorizations/:id/withdraw error:', error);
    res.status(500).json({ error: 'No se pudo retirar la autorización.' });
  }
});

// ARCO+ Privacy Requests integrated cleanly with existing Support Tickets
router.get('/privacy-requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(privacyRequests)
      .where(eq(privacyRequests.userId, req.profile!.id))
      .orderBy(desc(privacyRequests.createdAt));
    res.json({ requests: rows });
  } catch (error) {
    console.error('GET /legal/privacy-requests error:', error);
    res.status(500).json({ error: 'No se pudieron cargar tus solicitudes de privacidad.' });
  }
});

router.post('/privacy-requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const validTypes = [
      'ACCESS',
      'RECTIFICATION',
      'ERASURE',
      'RESTRICTION',
      'OBJECTION',
      'PORTABILITY',
      'CONSENT_WITHDRAWAL',
      'COMPLAINT',
    ];
    const requestType = String(req.body.requestType || '').toUpperCase();
    const description = String(req.body.description || '').trim();

    if (!validTypes.includes(requestType) || description.length < 10) {
      return res.status(400).json({
        error: 'Selecciona un tipo de derecho válido y describe tu solicitud (mínimo 10 caracteres).',
      });
    }

    const result = await db.transaction(async (tx) => {
      const [ticket] = await tx
        .insert(supportTickets)
        .values({
          userId,
          subject: `[Privacidad ${requestType}] Solicitud de derechos RGPD`,
          category: 'PRIVACIDAD',
          priority: requestType === 'ERASURE' || requestType === 'COMPLAINT' ? 'HIGH' : 'MEDIUM',
          status: 'OPEN',
        })
        .returning();

      await tx.insert(supportMessages).values({
        ticketId: ticket.id,
        senderId: userId,
        body: `Tipo de solicitud: ${requestType}\n\nDetalle del interesado:\n${description}`,
        isInternalNote: false,
      });

      await tx.insert(supportTicketEvents).values({
        ticketId: ticket.id,
        actorId: userId,
        eventType: 'CREATED_FROM_PRIVACY_CENTER',
        toValue: requestType,
        isInternal: false,
      });

      const [privReq] = await tx
        .insert(privacyRequests)
        .values({
          userId,
          requestType,
          status: 'SUBMITTED',
          description,
          supportTicketId: ticket.id,
        })
        .returning();

      return { privReq, ticket };
    });

    res.status(201).json({
      request: result.privReq,
      supportTicketId: result.ticket.id,
    });
  } catch (error) {
    console.error('POST /legal/privacy-requests error:', error);
    res.status(500).json({ error: 'No se pudo registrar tu solicitud de privacidad.' });
  }
});

// Structured Account Deletion Request (complementing existing immediate DELETE /api/auth/account)
router.get('/account-deletion', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(accountDeletionRequests)
      .where(eq(accountDeletionRequests.userId, req.profile!.id))
      .orderBy(desc(accountDeletionRequests.createdAt));
    res.json({ requests: rows });
  } catch (error) {
    console.error('GET /legal/account-deletion error:', error);
    res.status(500).json({ error: 'No se pudo consultar el estado de eliminación.' });
  }
});

router.post('/account-deletion', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const confirmationPhrase = String(req.body.confirmationPhrase || '').trim().toUpperCase();
    const reason = String(req.body.reason || '').trim().slice(0, 600);

    if (confirmationPhrase !== 'ELIMINAR') {
      return res.status(400).json({
        error: 'Escribe ELIMINAR para confirmar la solicitud estructurada de baja.',
      });
    }

    const existingOpen = await db
      .select()
      .from(accountDeletionRequests)
      .where(
        and(
          eq(accountDeletionRequests.userId, userId),
          inArray(accountDeletionRequests.status, ['REQUESTED', 'GRACE_PERIOD'])
        )
      )
      .limit(1);

    if (existingOpen.length > 0) {
      return res.status(409).json({
        error: 'Ya existe una solicitud de eliminación activa en curso.',
        request: existingOpen[0],
      });
    }

    const now = new Date();
    const scheduledPurgeAt = new Date(now.getTime() + 14 * 86400000);

    const [created] = await db
      .insert(accountDeletionRequests)
      .values({
        userId,
        status: 'GRACE_PERIOD',
        reason,
        confirmationPhrase,
        requestedAt: now,
        scheduledPurgeAt,
      })
      .returning();

    await db
      .update(profiles)
      .set({
        accountDeletionRequestedAt: now,
        accountDeletionScheduledFor: scheduledPurgeAt,
        updatedAt: now,
      })
      .where(eq(profiles.id, userId));

    res.status(201).json({ request: created });
  } catch (error) {
    console.error('POST /legal/account-deletion error:', error);
    res.status(500).json({ error: 'No se pudo registrar la solicitud de eliminación.' });
  }
});

router.delete('/account-deletion/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [existing] = await db
      .select()
      .from(accountDeletionRequests)
      .where(
        and(
          eq(accountDeletionRequests.id, req.params.id),
          eq(accountDeletionRequests.userId, userId)
        )
      )
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Solicitud de eliminación no encontrada.' });
    }
    if (!['REQUESTED', 'GRACE_PERIOD'].includes(existing.status)) {
      return res.status(400).json({ error: 'Esta solicitud ya no puede cancelarse.' });
    }

    const now = new Date();
    const [updated] = await db
      .update(accountDeletionRequests)
      .set({ status: 'CANCELLED', updatedAt: now })
      .where(eq(accountDeletionRequests.id, existing.id))
      .returning();

    await db
      .update(profiles)
      .set({
        accountDeletionRequestedAt: null,
        accountDeletionScheduledFor: null,
        updatedAt: now,
      })
      .where(eq(profiles.id, userId));

    res.json({ request: updated });
  } catch (error) {
    console.error('DELETE /legal/account-deletion/:id error:', error);
    res.status(500).json({ error: 'No se pudo cancelar la solicitud de eliminación.' });
  }
});

// Moderation Appeals
router.get('/appeals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(moderationAppeals)
      .where(eq(moderationAppeals.userId, req.profile!.id))
      .orderBy(desc(moderationAppeals.createdAt));
    res.json({ appeals: rows });
  } catch (error) {
    console.error('GET /legal/appeals error:', error);
    res.status(500).json({ error: 'No se pudieron cargar tus apelaciones.' });
  }
});

router.post('/appeals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const reason = String(req.body.reason || '').trim();
    const evidenceNote = String(req.body.evidenceNote || '').trim().slice(0, 1200);
    const moderationActionId = req.body.moderationActionId ? String(req.body.moderationActionId) : null;

    if (reason.length < 15) {
      return res.status(400).json({
        error: 'Explica los motivos de tu apelación con al menos 15 caracteres.',
      });
    }

    const [created] = await db
      .insert(moderationAppeals)
      .values({
        userId,
        moderationActionId,
        reason,
        evidenceNote,
        status: 'PENDING',
      })
      .returning();

    res.status(201).json({ appeal: created });
  } catch (error) {
    console.error('POST /legal/appeals error:', error);
    res.status(500).json({ error: 'No se pudo enviar tu apelación.' });
  }
});

// ==================== ADMIN LEGAL, COMPLIANCE, GUARDIAN & ARCO+ PANEL ====================

router.get('/admin/overview', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), async (_req, res) => {
  try {
    await ensureAcademyAndLegalCatalogs();
    const [
      placeholders,
      docs,
      versions,
      guardians,
      requests,
      deletions,
      policies,
      appeals,
    ] = await Promise.all([
      ensureLegalPlaceholderRow(),
      db.select().from(legalDocuments).orderBy(asc(legalDocuments.displayOrder)),
      db.select().from(legalDocumentVersions).orderBy(desc(legalDocumentVersions.createdAt)),
      db.select().from(guardianAuthorizations).orderBy(desc(guardianAuthorizations.createdAt)).limit(50),
      db.select().from(privacyRequests).orderBy(desc(privacyRequests.createdAt)).limit(50),
      db.select().from(accountDeletionRequests).orderBy(desc(accountDeletionRequests.createdAt)).limit(50),
      db.select().from(moderationPolicies).orderBy(asc(moderationPolicies.displayOrder)),
      db.select().from(moderationAppeals).orderBy(desc(moderationAppeals.createdAt)).limit(50),
    ]);

    const userIds = Array.from(
      new Set([
        ...guardians.map((g) => g.minorUserId),
        ...requests.map((r) => r.userId),
        ...deletions.map((d) => d.userId),
        ...appeals.map((a) => a.userId),
      ])
    );
    const userRows =
      userIds.length > 0
        ? await db
            .select({
              id: profiles.id,
              username: profiles.username,
              displayName: profiles.displayName,
              ageTier: profiles.ageTier,
              status: profiles.status,
            })
            .from(profiles)
            .where(inArray(profiles.id, userIds))
        : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    res.json({
      placeholders,
      placeholderChecklist: getPlaceholderChecklist(placeholders),
      documents: docs.map((d) => ({
        ...d,
        versions: versions.filter((v) => v.documentId === d.id),
      })),
      guardianAuthorizations: guardians.map((g) => ({
        ...g,
        minorUser: userMap.get(g.minorUserId) || null,
      })),
      privacyRequests: requests.map((r) => ({
        ...r,
        user: userMap.get(r.userId) || null,
      })),
      accountDeletionRequests: deletions.map((d) => ({
        ...d,
        user: userMap.get(d.userId) || null,
      })),
      moderationPolicies: policies,
      moderationAppeals: appeals.map((a) => ({
        ...a,
        user: userMap.get(a.userId) || null,
      })),
    });
  } catch (error) {
    console.error('GET /legal/admin/overview error:', error);
    res.status(500).json({ error: 'No se pudo cargar el centro de cumplimiento legal.' });
  }
});

router.get('/admin/placeholders', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), async (_req, res) => {
  try {
    const rawPlaceholders = await ensureLegalPlaceholderRow();
    const checklist = getPlaceholderChecklist(rawPlaceholders);

    // Map fields for frontend compatibility
    const placeholders = {
      ...rawPlaceholders,
      controllerIdentity: rawPlaceholders.controllerIdentity || '',
      taxIdentificationNumber: rawPlaceholders.taxIdNif || '',
      registeredAddress: rawPlaceholders.legalAddress || '',
      contactEmail: rawPlaceholders.legalContactEmail || '',
      dpoContact: rawPlaceholders.dpoContact || '',
      notes: rawPlaceholders.lastLegalReviewNote || '',
      registryDetails: rawPlaceholders.legalRepresentatives || '',
      supervisoryAuthority: 'Agencia Española de Protección de Datos (AEPD)',
      isFullyConfigured: checklist.allLegalFieldsFilled,
      lastReviewedAt: rawPlaceholders.updatedAt,
      hostingProviders: ['Supabase Inc. (AWS eu-west-1)', 'Vercel Inc. (Edge CDN)'],
      serverLocations: ['Unión Europea (Fráncfort / Irlanda)'],
      retentionSchedules: rawPlaceholders.retentionSchedules || [],
      legalBasesSummary: [
        { purpose: 'Gestión académica privada', basis: 'Consentimiento y ejecución del servicio' },
        { purpose: 'Comunidad y convivencia escolar', basis: 'Interés legítimo y normas del centro' },
      ],
    };

    res.json({
      placeholders,
      missingFields: checklist.missingFields,
      placeholderChecklist: checklist,
    });
  } catch (error) {
    console.error('GET /legal/admin/placeholders error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los datos societarios.' });
  }
});

const INFO_REQUIRED_PREFIX = '[INFO_REQUIRED] ';

function formatGuardianAuthRow<T extends { verificationStatus: string; adminReviewNotes?: string | null; notes?: string | null }>(row: T) {
  const rawReview = String(row.adminReviewNotes || '');
  const hasMarker = rawReview.startsWith(INFO_REQUIRED_PREFIX);
  const cleanReviewNotes = hasMarker ? rawReview.slice(INFO_REQUIRED_PREFIX.length) : rawReview;
  const effectiveStatus =
    row.verificationStatus === 'PENDING' && hasMarker
      ? 'INFO_REQUIRED'
      : row.verificationStatus;

  return {
    ...row,
    verificationStatus: effectiveStatus,
    adminReviewNotes: cleanReviewNotes,
  };
}

const getGuardianAuthorizationsHandler = async (req: AuthRequest, res: any) => {
  try {
    const statusFilter = String(req.query.status || 'ALL').toUpperCase();
    const conditions = [];
    if (statusFilter !== 'ALL' && ['VERIFIED', 'REJECTED'].includes(statusFilter)) {
      conditions.push(eq(guardianAuthorizations.verificationStatus, statusFilter));
    } else if (statusFilter === 'PENDING' || statusFilter === 'INFO_REQUIRED') {
      conditions.push(inArray(guardianAuthorizations.verificationStatus, ['PENDING', 'INFO_REQUIRED']));
    }

    const rawRows = await db
      .select()
      .from(guardianAuthorizations)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(guardianAuthorizations.createdAt));

    const rows = rawRows
      .map(formatGuardianAuthRow)
      .filter((r) => statusFilter === 'ALL' || r.verificationStatus === statusFilter);

    const userIds = Array.from(new Set(rows.map((g) => g.minorUserId)));
    const userRows = userIds.length > 0
      ? await db
          .select({
            id: profiles.id,
            username: profiles.username,
            displayName: profiles.displayName,
            ageTier: profiles.ageTier,
            birthDate: profiles.birthDate,
          })
          .from(profiles)
          .where(inArray(profiles.id, userIds))
      : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    res.json({
      authorizations: rows.map((g) => {
        const u = userMap.get(g.minorUserId);
        const ageCalc = u ? computeAgeTier(u.birthDate) : null;
        return {
          ...g,
          studentId: g.minorUserId,
          studentUsername: u?.username || 'sin-usuario',
          studentDisplayName: u?.displayName || 'Estudiante',
          studentAge: ageCalc?.ageYears || (u?.ageTier === 'UNDER_14' ? 13 : 15),
          guardianName: g.guardianFullName,
          status: g.verificationStatus === 'WITHDRAWN' ? 'EXPIRED' : g.verificationStatus,
        };
      }),
    });
  } catch (error) {
    console.error('GET /legal/guardian-authorizations error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las autorizaciones parentales.' });
  }
};

router.get('/guardian-authorizations', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), getGuardianAuthorizationsHandler);
router.get('/admin/guardian-authorizations', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), getGuardianAuthorizationsHandler);

router.get('/privacy-requests', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), async (_req, res) => {
  try {
    const rows = await db.select().from(privacyRequests).orderBy(desc(privacyRequests.createdAt));
    const userIds = Array.from(new Set(rows.map((r) => r.userId)));
    const userRows = userIds.length > 0
      ? await db.select({ id: profiles.id, email: profiles.email, displayName: profiles.displayName }).from(profiles).where(inArray(profiles.id, userIds))
      : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    res.json({
      requests: rows.map((r) => {
        const u = userMap.get(r.userId);
        return {
          ...r,
          userEmail: u?.email || 'correo@mystudent.es',
          userDisplayName: u?.displayName || 'Usuario',
        };
      }),
    });
  } catch (error) {
    console.error('GET /legal/privacy-requests error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las solicitudes de privacidad.' });
  }
});

router.get('/appeals', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isStaffRole(req.profile!.role)) {
      return res.status(403).json({ error: 'Sin permisos para consultar apelaciones.' });
    }
    const rows = await db.select().from(moderationAppeals).orderBy(desc(moderationAppeals.createdAt));
    const userIds = Array.from(new Set(rows.map((a) => a.userId)));
    const userRows = userIds.length > 0
      ? await db.select({ id: profiles.id, displayName: profiles.displayName }).from(profiles).where(inArray(profiles.id, userIds))
      : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    res.json({
      appeals: rows.map((a) => {
        const u = userMap.get(a.userId);
        return {
          ...a,
          userDisplayName: u?.displayName || 'Usuario',
        };
      }),
    });
  } catch (error) {
    console.error('GET /legal/appeals error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las apelaciones.' });
  }
});

const savePlaceholdersHandler = async (req: AuthRequest, res: any) => {
  try {
    const current = await ensureLegalPlaceholderRow();
    const next = {
      controllerIdentity:
        req.body.controllerIdentity !== undefined
          ? String(req.body.controllerIdentity).trim()
          : current.controllerIdentity,
      taxIdNif:
        req.body.taxIdentificationNumber !== undefined
          ? String(req.body.taxIdentificationNumber).trim()
          : req.body.taxIdNif !== undefined
          ? String(req.body.taxIdNif).trim()
          : current.taxIdNif,
      legalAddress:
        req.body.registeredAddress !== undefined
          ? String(req.body.registeredAddress).trim()
          : req.body.legalAddress !== undefined
          ? String(req.body.legalAddress).trim()
          : current.legalAddress,
      fiscalAddress:
        req.body.fiscalAddress !== undefined ? String(req.body.fiscalAddress).trim() : current.fiscalAddress,
      legalContactEmail:
        req.body.contactEmail !== undefined
          ? String(req.body.contactEmail).trim()
          : req.body.legalContactEmail !== undefined
          ? String(req.body.legalContactEmail).trim()
          : current.legalContactEmail,
      dpoContact:
        req.body.dpoContact !== undefined ? String(req.body.dpoContact).trim() : current.dpoContact,
      legalRepresentatives:
        req.body.registryDetails !== undefined
          ? String(req.body.registryDetails).trim()
          : req.body.legalRepresentatives !== undefined
          ? String(req.body.legalRepresentatives).trim()
          : current.legalRepresentatives,
      contractedProcessors:
        req.body.contractedProcessors !== undefined
          ? String(req.body.contractedProcessors).trim()
          : current.contractedProcessors,
      dataLocationsTransfers:
        req.body.dataLocationsTransfers !== undefined
          ? String(req.body.dataLocationsTransfers).trim()
          : current.dataLocationsTransfers,
      retentionSchedules:
        req.body.retentionSchedules !== undefined
          ? String(req.body.retentionSchedules).trim()
          : current.retentionSchedules,
      legalBasesMatrix:
        req.body.legalBasesMatrix !== undefined
          ? String(req.body.legalBasesMatrix).trim()
          : current.legalBasesMatrix,
      minorUnder14ProcedureValidated:
        req.body.minorUnder14ProcedureValidated !== undefined
          ? Boolean(req.body.minorUnder14ProcedureValidated)
          : current.minorUnder14ProcedureValidated,
      under14RegistrationEnabled:
        req.body.under14RegistrationEnabled !== undefined
          ? Boolean(req.body.under14RegistrationEnabled)
          : current.under14RegistrationEnabled,
      lastLegalReviewNote:
        req.body.notes !== undefined
          ? String(req.body.notes).trim()
          : req.body.lastLegalReviewNote !== undefined
          ? String(req.body.lastLegalReviewNote).trim()
          : current.lastLegalReviewNote,
    };

    const tempCheck = getPlaceholderChecklist({ ...current, ...next });
    if (next.under14RegistrationEnabled && (!next.minorUnder14ProcedureValidated || !tempCheck.allLegalFieldsFilled)) {
      return res.status(400).json({
        error:
          'No se puede activar el registro de menores de 14 años hasta completar todos los datos legales pendientes y validar formalmente el procedimiento de autorización parental.',
      });
    }

    const [updated] = await db
      .update(legalCompliancePlaceholders)
      .set({
        ...next,
        updatedBy: req.profile!.id,
        updatedAt: new Date(),
      })
      .where(eq(legalCompliancePlaceholders.id, 'default'))
      .returning();

    await db.insert(adminLogs).values({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'LEGAL_PLACEHOLDERS_UPDATED',
      targetType: 'LEGAL_COMPLIANCE',
      targetId: 'default',
      metadata: {
        completedCount: tempCheck.completedCount,
        totalCount: tempCheck.totalCount,
        under14RegistrationEnabled: updated.under14RegistrationEnabled,
      },
    });

    const checklist = getPlaceholderChecklist(updated);
    const mappedPlaceholders = {
      ...updated,
      controllerIdentity: updated.controllerIdentity || '',
      taxIdentificationNumber: updated.taxIdNif || '',
      registeredAddress: updated.legalAddress || '',
      contactEmail: updated.legalContactEmail || '',
      dpoContact: updated.dpoContact || '',
      notes: updated.lastLegalReviewNote || '',
      registryDetails: updated.legalRepresentatives || '',
      supervisoryAuthority: 'Agencia Española de Protección de Datos (AEPD)',
      isFullyConfigured: checklist.allLegalFieldsFilled,
      lastReviewedAt: updated.updatedAt,
      hostingProviders: ['Supabase Inc. (AWS eu-west-1)', 'Vercel Inc. (Edge CDN)'],
      serverLocations: ['Unión Europea (Fráncfort / Irlanda)'],
      retentionSchedules: updated.retentionSchedules || [],
      legalBasesSummary: [
        { purpose: 'Gestión académica privada', basis: 'Consentimiento y ejecución del servicio' },
        { purpose: 'Comunidad y convivencia escolar', basis: 'Interés legítimo y normas del centro' },
      ],
    };

    res.json({
      placeholders: mappedPlaceholders,
      placeholderChecklist: checklist,
    });
  } catch (error) {
    console.error('Save /legal/admin/placeholders error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la configuración legal.' });
  }
};

router.patch('/admin/placeholders', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), savePlaceholdersHandler);
router.put('/admin/placeholders', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), savePlaceholdersHandler);

// Document Versions List (includes contentMarkdown for side-by-side diff comparison)
router.get(
  '/admin/documents/:docId/versions',
  requireAuth,
  requireRole(['ADMIN', 'SUPERADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const docId = req.params.docId;
      const versions = await db
        .select()
        .from(legalDocumentVersions)
        .where(eq(legalDocumentVersions.documentId, docId))
        .orderBy(desc(legalDocumentVersions.createdAt));

      res.json({
        versions: versions.map((v) => ({
          ...v,
          versionNumber: v.versionLabel,
        })),
      });
    } catch (error) {
      console.error('GET /legal/admin/documents/:docId/versions error:', error);
      res.status(500).json({ error: 'No se pudieron cargar las versiones del documento.' });
    }
  }
);

// Restore previous version as a brand-new DRAFT revision (non-destructive)
router.post(
  '/admin/documents/:docId/revert',
  requireAuth,
  requireRole(['ADMIN', 'SUPERADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const docId = req.params.docId;
      const targetVersionId = String(req.body.versionId || '').trim();
      const changeSummary = String(req.body.changeSummary || '').trim();

      const [doc] = await db
        .select()
        .from(legalDocuments)
        .where(eq(legalDocuments.id, docId))
        .limit(1);
      if (!doc) return res.status(404).json({ error: 'Documento legal no encontrado.' });

      const [targetVersion] = await db
        .select()
        .from(legalDocumentVersions)
        .where(eq(legalDocumentVersions.id, targetVersionId))
        .limit(1);
      if (!targetVersion) return res.status(404).json({ error: 'Versión a restaurar no encontrada.' });

      const existingVersions = await db
        .select({ label: legalDocumentVersions.versionLabel })
        .from(legalDocumentVersions)
        .where(eq(legalDocumentVersions.documentId, docId));

      const nextVersionLabel = req.body.versionLabel
        ? String(req.body.versionLabel).trim()
        : `${existingVersions.length + 1}.0-draft`;

      const [newVersion] = await db
        .insert(legalDocumentVersions)
        .values({
          documentId: doc.id,
          versionLabel: nextVersionLabel,
          status: 'DRAFT',
          contentMarkdown: targetVersion.contentMarkdown,
          sectionsIndex: targetVersion.sectionsIndex,
          changeSummary:
            changeSummary ||
            `Restaurado como nuevo borrador a partir de la versión ${targetVersion.versionLabel}`,
          pendingLegalFields: targetVersion.pendingLegalFields || [],
          isCompleteForFinal: false,
          createdBy: req.profile!.id,
        })
        .returning();

      await db.insert(adminLogs).values({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'LEGAL_VERSION_REVERTED_AS_NEW',
        targetType: 'LEGAL_DOCUMENT_VERSION',
        targetId: newVersion.id,
        metadata: {
          documentSlug: doc.slug,
          revertedFromVersionId: targetVersion.id,
          revertedFromLabel: targetVersion.versionLabel,
          newVersionLabel: nextVersionLabel,
        },
      });

      res.status(201).json({
        version: {
          ...newVersion,
          versionNumber: newVersion.versionLabel,
        },
      });
    } catch (error) {
      console.error('POST /legal/admin/documents/:docId/revert error:', error);
      res.status(500).json({ error: 'No se pudo restaurar la versión como nuevo borrador.' });
    }
  }
);

// Create new immutable legal version (NEVER overwrite published/accepted versions)
router.post('/admin/documents/:docId/versions', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const versionLabel = String(req.body.versionLabel || '').trim();
    const contentMarkdown = String(req.body.contentMarkdown || '').trim();
    const changeSummary = String(req.body.changeSummary || '').trim();

    if (!versionLabel || !contentMarkdown) {
      return res.status(400).json({ error: 'Indica etiqueta de versión y contenido del documento.' });
    }

    const [doc] = await db
      .select()
      .from(legalDocuments)
      .where(eq(legalDocuments.id, req.params.docId))
      .limit(1);
    if (!doc) return res.status(404).json({ error: 'Documento legal no encontrado.' });

    const [created] = await db
      .insert(legalDocumentVersions)
      .values({
        documentId: doc.id,
        versionLabel,
        status: 'DRAFT',
        contentMarkdown,
        sectionsIndex: Array.isArray(req.body.sectionsIndex) ? req.body.sectionsIndex : [],
        changeSummary: changeSummary || `Nuevo borrador v${versionLabel}`,
        pendingLegalFields: Array.isArray(req.body.pendingLegalFields)
          ? req.body.pendingLegalFields.map(String)
          : [],
        isCompleteForFinal: Boolean(req.body.isCompleteForFinal),
        createdBy: req.profile!.id,
      })
      .returning();

    await db.insert(adminLogs).values({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'LEGAL_VERSION_CREATED',
      targetType: 'LEGAL_DOCUMENT_VERSION',
      targetId: created.id,
      metadata: { documentSlug: doc.slug, versionLabel },
    });

    res.status(201).json({ version: created });
  } catch (error) {
    console.error('POST /legal/admin/documents/:docId/versions error:', error);
    res.status(500).json({ error: 'No se pudo crear la nueva versión legal (comprueba si la etiqueta ya existe).' });
  }
});

router.patch('/admin/versions/:versionId', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(legalDocumentVersions)
      .where(eq(legalDocumentVersions.id, req.params.versionId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Versión legal no encontrada.' });

    const acceptances = await db
      .select({ id: userAcceptances.id })
      .from(userAcceptances)
      .where(eq(userAcceptances.versionId, existing.id))
      .limit(1);

    const isImmutable =
      ['PUBLISHED', 'SUPERSEDED', 'ARCHIVED'].includes(existing.status) || acceptances.length > 0;

    const nextStatus = req.body.status ? String(req.body.status) : existing.status;

    if (
      isImmutable &&
      (req.body.contentMarkdown !== undefined || req.body.versionLabel !== undefined)
    ) {
      return res.status(409).json({
        error:
          'No se puede modificar el texto de una versión ya publicada o aceptada por usuarios. Crea una nueva versión.',
      });
    }

    const placeholders = await ensureLegalPlaceholderRow();
    const checklist = getPlaceholderChecklist(placeholders);

    if (nextStatus === 'PUBLISHED') {
      const isSuperAdminUser = req.profile!.role === 'SUPERADMIN';
      const forcePublish = Boolean(req.body.forcePublish || isSuperAdminUser);
      if (!checklist.allLegalFieldsFilled && !forcePublish) {
        return res.status(400).json({
          error:
            'No se puede publicar como versión legal definitiva mientras queden campos pendientes en el checklist jurídico. Usa publicación forzada como Superadmin si deseas anular esta comprobación.',
        });
      }
    }

    const now = new Date();
    const updated = await db.transaction(async (tx) => {
      if (nextStatus === 'PUBLISHED') {
        await tx
          .update(legalDocumentVersions)
          .set({ status: 'SUPERSEDED', updatedAt: now })
          .where(
            and(
              eq(legalDocumentVersions.documentId, existing.documentId),
              eq(legalDocumentVersions.status, 'PUBLISHED')
            )
          );
      }

      const [row] = await tx
        .update(legalDocumentVersions)
        .set({
          contentMarkdown:
            !isImmutable && req.body.contentMarkdown !== undefined
              ? String(req.body.contentMarkdown)
              : existing.contentMarkdown,
          changeSummary:
            req.body.changeSummary !== undefined
              ? String(req.body.changeSummary).trim()
              : existing.changeSummary,
          pendingLegalFields: req.body.clearPendingFields
            ? []
            : Array.isArray(req.body.pendingLegalFields)
            ? req.body.pendingLegalFields.map(String)
            : existing.pendingLegalFields,
          isCompleteForFinal:
            nextStatus === 'PUBLISHED'
              ? true
              : req.body.isCompleteForFinal !== undefined
              ? Boolean(req.body.isCompleteForFinal)
              : existing.isCompleteForFinal,
          status: nextStatus,
          reviewedBy: nextStatus === 'PENDING_REVIEW' ? req.profile!.id : existing.reviewedBy,
          reviewedAt: nextStatus === 'PENDING_REVIEW' ? now : existing.reviewedAt,
          approvedBy:
            nextStatus === 'APPROVED_FOR_PUBLICATION' ? req.profile!.id : existing.approvedBy,
          approvedAt:
            nextStatus === 'APPROVED_FOR_PUBLICATION' ? now : existing.approvedAt,
          publishedBy: nextStatus === 'PUBLISHED' ? req.profile!.id : existing.publishedBy,
          publishedAt: nextStatus === 'PUBLISHED' ? now : existing.publishedAt,
          effectiveAt: nextStatus === 'PUBLISHED' ? now : existing.effectiveAt,
          updatedAt: now,
        })
        .where(eq(legalDocumentVersions.id, existing.id))
        .returning();

      return row;
    });

    await db.insert(adminLogs).values({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: `LEGAL_VERSION_STATUS_${nextStatus}`,
      targetType: 'LEGAL_DOCUMENT_VERSION',
      targetId: existing.id,
      metadata: { previousStatus: existing.status, newStatus: nextStatus },
    });

    res.json({
      version: {
        ...updated,
        versionNumber: updated.versionLabel,
      },
    });
  } catch (error) {
    console.error('PATCH /legal/admin/versions/:versionId error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la versión legal.' });
  }
});

router.patch('/admin/guardian-authorizations/:id', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const rawStatus = String(req.body.status || req.body.verificationStatus || '').toUpperCase();
    const status = ['VERIFIED', 'REJECTED', 'INFO_REQUIRED'].includes(rawStatus)
      ? rawStatus
      : rawStatus === 'REVOKED'
      ? 'REJECTED'
      : 'PENDING';
    const notes = String(req.body.adminReviewNotes || req.body.notes || '').trim();
    const now = new Date();

    const [existing] = await db
      .select()
      .from(guardianAuthorizations)
      .where(eq(guardianAuthorizations.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Autorización parental no encontrada.' });

    let updated: typeof guardianAuthorizations.$inferSelect;
    try {
      const [row] = await db
        .update(guardianAuthorizations)
        .set({
          verificationStatus: status,
          verifiedByAdminId: req.profile!.id,
          verifiedAt: status === 'INFO_REQUIRED' ? null : now,
          notes,
          adminReviewNotes: notes,
          updatedAt: now,
        })
        .where(eq(guardianAuthorizations.id, existing.id))
        .returning();
      updated = row;
    } catch (updateErr: any) {
      // Fallback when guardian_authorizations_verification_status_check has not been extended with INFO_REQUIRED yet
      const pgCode = updateErr?.code || updateErr?.cause?.code;
      const errMsg = String(updateErr?.message || updateErr?.cause?.message || '');
      if (status === 'INFO_REQUIRED' && (pgCode === '23514' || errMsg.includes('verification_status'))) {
        const [fallbackRow] = await db
          .update(guardianAuthorizations)
          .set({
            verificationStatus: 'PENDING',
            verifiedByAdminId: req.profile!.id,
            verifiedAt: null,
            notes,
            adminReviewNotes: `${INFO_REQUIRED_PREFIX}${notes}`,
            updatedAt: now,
          })
          .where(eq(guardianAuthorizations.id, existing.id))
          .returning();
        updated = fallbackRow;
      } else {
        throw updateErr;
      }
    }

    if (status === 'VERIFIED') {
      await db
        .update(profiles)
        .set({ under14AccessLocked: false, updatedAt: now })
        .where(eq(profiles.id, existing.minorUserId));

      await db.insert(notifications).values({
        userId: existing.minorUserId,
        type: 'SYSTEM',
        title: 'Autorización parental aprobada',
        body: 'Un administrador ha verificado y aprobado tu autorización parental. Tu cuenta ya está completamente activa.',
        linkPath: '/dashboard',
      });
    } else if (status === 'INFO_REQUIRED') {
      await db.insert(notifications).values({
        userId: existing.minorUserId,
        type: 'SYSTEM',
        title: 'Información adicional requerida en tu autorización parental',
        body: `El equipo de cumplimiento ha solicitado información adicional: ${notes || 'Por favor revisa la documentación aportada.'}`,
        linkPath: '/legal',
      });
    }

    await db.insert(adminLogs).values({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: `GUARDIAN_AUTH_${status}`,
      targetType: 'GUARDIAN_AUTHORIZATION',
      targetId: existing.id,
      metadata: { minorUserId: existing.minorUserId, notes },
    });

    res.json({ authorization: formatGuardianAuthRow(updated) });
  } catch (error) {
    console.error('PATCH /legal/admin/guardian-authorizations/:id error:', error);
    res.status(500).json({ error: 'No se pudo resolver la autorización parental.' });
  }
});

router.patch('/admin/privacy-requests/:id', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(privacyRequests)
      .where(eq(privacyRequests.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Solicitud de privacidad no encontrada.' });

    const validStatuses = ['SUBMITTED', 'IDENTITY_CHECK', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'];
    const status = validStatuses.includes(String(req.body.status))
      ? String(req.body.status)
      : existing.status;
    const now = new Date();
    const resolutionNote =
      req.body.resolutionNote !== undefined
        ? String(req.body.resolutionNote).trim()
        : existing.resolutionNote;

    const [updated] = await db
      .update(privacyRequests)
      .set({
        status,
        identityVerified:
          req.body.identityVerified !== undefined
            ? Boolean(req.body.identityVerified)
            : existing.identityVerified,
        resolutionNote,
        handledBy: req.profile!.id,
        resolvedAt: status === 'COMPLETED' || status === 'REJECTED' ? now : existing.resolvedAt,
        updatedAt: now,
      })
      .where(eq(privacyRequests.id, existing.id))
      .returning();

    if (existing.supportTicketId) {
      await db
        .update(supportTickets)
        .set({
          status:
            status === 'COMPLETED' || status === 'REJECTED'
              ? 'RESOLVED'
              : status === 'IN_PROGRESS'
              ? 'IN_REVIEW'
              : 'OPEN',
          updatedAt: now,
        })
        .where(eq(supportTickets.id, existing.supportTicketId));
    }

    await db.insert(notifications).values({
      userId: existing.userId,
      type: 'SYSTEM',
      title: `Actualización de solicitud ARCO+ (${existing.requestType})`,
      body: resolutionNote || `Estado actualizado a ${status}.`,
      linkPath: '/legal',
    });

    await db.insert(adminLogs).values({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'PRIVACY_REQUEST_UPDATED',
      targetType: 'PRIVACY_REQUEST',
      targetId: existing.id,
      metadata: { status, requestType: existing.requestType },
    });

    res.json({ request: updated });
  } catch (error) {
    console.error('PATCH /legal/admin/privacy-requests/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la solicitud de privacidad.' });
  }
});

router.patch('/admin/policies/:id', requireAuth, requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(moderationPolicies)
      .where(eq(moderationPolicies.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Política de convivencia no encontrada.' });

    const [updated] = await db
      .update(moderationPolicies)
      .set({
        ruleSummary:
          req.body.ruleSummary !== undefined
            ? String(req.body.ruleSummary).trim()
            : existing.ruleSummary,
        detailedRules:
          req.body.detailedRules !== undefined
            ? String(req.body.detailedRules).trim()
            : existing.detailedRules,
        minorProtectionNote:
          req.body.minorProtectionNote !== undefined
            ? String(req.body.minorProtectionNote).trim()
            : existing.minorProtectionNote,
        isActive:
          req.body.isActive !== undefined ? Boolean(req.body.isActive) : existing.isActive,
        updatedBy: req.profile!.id,
        updatedAt: new Date(),
      })
      .where(eq(moderationPolicies.id, existing.id))
      .returning();

    res.json({ policy: updated });
  } catch (error) {
    console.error('PATCH /legal/admin/policies/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la norma de convivencia.' });
  }
});

router.patch('/admin/appeals/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isStaffRole(req.profile!.role)) {
      return res.status(403).json({ error: 'Sin permisos para revisar apelaciones.' });
    }

    const [existing] = await db
      .select()
      .from(moderationAppeals)
      .where(eq(moderationAppeals.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Apelación no encontrada.' });

    const valid = ['PENDING', 'UNDER_REVIEW', 'UPHELD', 'OVERTURNED'];
    const status = valid.includes(String(req.body.status)) ? String(req.body.status) : existing.status;
    const resolutionNote = String(req.body.resolutionNote || existing.resolutionNote || '').trim();
    const now = new Date();

    const [updated] = await db
      .update(moderationAppeals)
      .set({
        status,
        resolutionNote,
        reviewedBy: req.profile!.id,
        resolvedAt: status === 'UPHELD' || status === 'OVERTURNED' ? now : existing.resolvedAt,
        updatedAt: now,
      })
      .where(eq(moderationAppeals.id, existing.id))
      .returning();

    if (status === 'OVERTURNED' && req.body.restoreAccount && isAdminRole(req.profile!.role)) {
      await db
        .update(profiles)
        .set({
          status: 'ACTIVE',
          statusReason: '',
          suspendedUntil: null,
          blockedAt: null,
          updatedAt: now,
        })
        .where(eq(profiles.id, existing.userId));
    }

    await db.insert(notifications).values({
      userId: existing.userId,
      type: 'SYSTEM',
      title: 'Resolución sobre tu apelación',
      body: resolutionNote || `Estado actualizado a ${status}.`,
      linkPath: '/legal',
    });

    await db.insert(adminLogs).values({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: `MODERATION_APPEAL_${status}`,
      targetType: 'MODERATION_APPEAL',
      targetId: existing.id,
      metadata: { targetUserId: existing.userId },
    });

    res.json({ appeal: updated });
  } catch (error) {
    console.error('PATCH /legal/admin/appeals/:id error:', error);
    res.status(500).json({ error: 'No se pudo resolver la apelación.' });
  }
});

export default router;
