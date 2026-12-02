import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  emailLogs,
  notificationDeliveries,
  notificationPreferences,
  profiles,
} from '../db/schema.ts';

export type EmailTemplateKey =
  | 'VERIFICATION'
  | 'PASSWORD_RECOVERY'
  | 'SECURITY_ALERT'
  | 'INVITATION'
  | 'ACADEMIC_REMINDER'
  | 'GROUP_NOTIFICATION'
  | 'SUPPORT_REPLY'
  | 'PLATFORM_NOTICE';

export type EmailCategory =
  | 'SECURITY'
  | 'ACADEMIC'
  | 'SOCIAL'
  | 'INVITATIONS'
  | 'EVENTS'
  | 'CHALLENGES'
  | 'SUPPORT'
  | 'SYSTEM';

export interface EmailServiceStatus {
  configured: boolean;
  provider: 'resend' | 'none';
  fromAddress: string | null;
  missingVars: string[];
}

export function getEmailServiceStatus(): EmailServiceStatus {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromAddress = (process.env.EMAIL_FROM || '').trim();
  const missingVars: string[] = [];
  if (!apiKey) missingVars.push('RESEND_API_KEY');
  if (!fromAddress) missingVars.push('EMAIL_FROM');

  return {
    configured: Boolean(apiKey && fromAddress),
    provider: apiKey && fromAddress ? 'resend' : 'none',
    fromAddress: fromAddress || null,
    missingVars,
  };
}

function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function buildMyStudentEmailHtml(input: {
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  categoryLabel?: string;
}): { html: string; text: string } {
  const safeTitle = escapeHtml(input.title);
  const safeBody = escapeHtml(input.body).replace(/\n/g, '<br />');
  const safeCategory = escapeHtml(input.categoryLabel || 'Aviso de plataforma');
  const safeCtaUrl = input.ctaUrl ? escapeHtml(input.ctaUrl) : '';
  const safeCtaLabel = input.ctaLabel ? escapeHtml(input.ctaLabel) : 'Abrir MyStudent';

  const html = `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:20px 28px;border-bottom:1px solid #f1f5f9;">
                <span style="display:inline-block;width:28px;height:28px;line-height:28px;text-align:center;border-radius:8px;background:#2563eb;color:#ffffff;font-weight:700;font-size:14px;vertical-align:middle;">M</span>
                <span style="font-weight:700;font-size:16px;margin-left:8px;vertical-align:middle;color:#0f172a;">MyStudent</span>
                <span style="float:right;font-size:11px;color:#64748b;line-height:28px;">${safeCategory}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.3;color:#0f172a;">${safeTitle}</h1>
                <p style="margin:0 0 24px 0;font-size:14px;line-height:1.6;color:#334155;">${safeBody}</p>
                ${
                  safeCtaUrl
                    ? `<a href="${safeCtaUrl}" style="display:inline-block;padding:11px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">${safeCtaLabel}</a>`
                    : ''
                }
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;background:#f8fafc;border-top:1px solid #f1f5f9;font-size:11px;color:#64748b;">
                Puedes gestionar tus preferencias de correo en cualquier momento desde Configuración de perfil &gt; Notificaciones en MyStudent.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = `${input.title}\n\n${input.body}${input.ctaUrl ? `\n\n${input.ctaLabel || 'Abrir'}: ${input.ctaUrl}` : ''}\n\n---\nMyStudent`;

  return { html, text };
}

function isEmailAllowedByPreferences(
  prefs: typeof notificationPreferences.$inferSelect | undefined,
  category: EmailCategory
): boolean {
  // Security & verification emails are essential and always permitted
  if (category === 'SECURITY') return true;
  if (!prefs) return true;
  if (!prefs.emailEnabled) return false;
  if (prefs.unsubscribedOptionalEmails && category !== 'SUPPORT') return false;

  switch (category) {
    case 'ACADEMIC':
      return prefs.academicReminders;
    case 'SOCIAL':
      return prefs.socialActivity;
    case 'INVITATIONS':
      return prefs.invitations;
    case 'EVENTS':
      return prefs.events;
    case 'CHALLENGES':
      return prefs.challenges;
    case 'SUPPORT':
    case 'SYSTEM':
    default:
      return true;
  }
}

async function sendViaResend(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.EMAIL_FROM || '').trim();
  const replyTo = (process.env.EMAIL_REPLY_TO || '').trim();

  if (!apiKey || !from) {
    return { ok: false, error: 'Servicio Resend no configurado (faltan RESEND_API_KEY o EMAIL_FROM).' };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });

    const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!response.ok) {
      return {
        ok: false,
        error: data?.message || `Resend respondió con código HTTP ${response.status}.`,
      };
    }
    return { ok: true, messageId: data.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red enviando correo por Resend.',
    };
  }
}

export async function sendEmailNotification(input: {
  userId: string;
  templateKey: EmailTemplateKey;
  category: EmailCategory;
  subject: string;
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): Promise<{ sent: boolean; status: string; reason?: string; logId?: string }> {
  const [userRow] = await db
    .select({ id: profiles.id, email: profiles.email })
    .from(profiles)
    .where(eq(profiles.id, input.userId))
    .limit(1);

  if (!userRow || !userRow.email || userRow.email.endsWith('@no-email.local')) {
    return { sent: false, status: 'SKIPPED', reason: 'El usuario no tiene un correo electrónico válido.' };
  }

  const [prefs] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, input.userId))
    .limit(1);

  if (!isEmailAllowedByPreferences(prefs, input.category)) {
    await db.insert(notificationDeliveries).values({
      userId: input.userId,
      channel: 'EMAIL',
      category: input.category,
      status: 'SKIPPED',
      errorMessage: 'Desactivado en preferencias del usuario.',
    });
    return { sent: false, status: 'SKIPPED', reason: 'Desactivado en preferencias del usuario.' };
  }

  const statusInfo = getEmailServiceStatus();
  const masked = maskEmail(userRow.email);
  const { html, text } = buildMyStudentEmailHtml({
    title: input.title,
    body: input.body,
    ctaLabel: input.ctaLabel,
    ctaUrl: input.ctaUrl,
    categoryLabel: input.category,
  });

  if (!statusInfo.configured) {
    const [logRow] = await db
      .insert(emailLogs)
      .values({
        recipientUserId: input.userId,
        recipientEmailMasked: masked,
        templateKey: input.templateKey,
        subject: input.subject,
        category: input.category,
        provider: 'none',
        status: 'SKIPPED_UNCONFIGURED',
        errorMessage: `Faltan variables de entorno: ${statusInfo.missingVars.join(', ')}`,
        payloadMeta: {
          title: input.title,
          body: input.body,
          ctaLabel: input.ctaLabel || null,
          ctaUrl: input.ctaUrl || null,
        },
      })
      .returning();

    return {
      sent: false,
      status: 'SKIPPED_UNCONFIGURED',
      reason: 'Proveedor de correo no configurado.',
      logId: logRow?.id,
    };
  }

  const res = await sendViaResend({
    to: userRow.email,
    subject: input.subject,
    html,
    text,
  });

  const finalStatus = res.ok ? 'SENT' : 'FAILED';
  const [logRow] = await db
    .insert(emailLogs)
    .values({
      recipientUserId: input.userId,
      recipientEmailMasked: masked,
      templateKey: input.templateKey,
      subject: input.subject,
      category: input.category,
      provider: 'resend',
      providerMessageId: res.messageId || null,
      status: finalStatus,
      errorMessage: res.error || null,
      payloadMeta: {
        title: input.title,
        body: input.body,
        ctaLabel: input.ctaLabel || null,
        ctaUrl: input.ctaUrl || null,
      },
    })
    .returning();

  await db.insert(notificationDeliveries).values({
    userId: input.userId,
    channel: 'EMAIL',
    category: input.category,
    status: res.ok ? 'SENT' : 'FAILED',
    providerMessageId: res.messageId || null,
    errorMessage: res.error || null,
  });

  return {
    sent: res.ok,
    status: finalStatus,
    reason: res.error,
    logId: logRow?.id,
  };
}

export async function retryEmailLog(emailLogId: string): Promise<{
  ok: boolean;
  status: string;
  error?: string;
}> {
  const statusInfo = getEmailServiceStatus();
  if (!statusInfo.configured) {
    return {
      ok: false,
      status: 'SKIPPED_UNCONFIGURED',
      error: `Faltan variables de entorno: ${statusInfo.missingVars.join(', ')}`,
    };
  }

  const [row] = await db
    .select()
    .from(emailLogs)
    .where(eq(emailLogs.id, emailLogId))
    .limit(1);

  if (!row) {
    return { ok: false, status: 'FAILED', error: 'Registro de correo no encontrado.' };
  }
  if (!row.recipientUserId) {
    return { ok: false, status: 'FAILED', error: 'Destinatario no disponible para reintento.' };
  }

  const [userRow] = await db
    .select({ email: profiles.email })
    .from(profiles)
    .where(eq(profiles.id, row.recipientUserId))
    .limit(1);

  if (!userRow?.email || userRow.email.endsWith('@no-email.local')) {
    return { ok: false, status: 'FAILED', error: 'El usuario ya no dispone de correo válido.' };
  }

  const meta = (row.payloadMeta || {}) as Record<string, unknown>;
  const { html, text } = buildMyStudentEmailHtml({
    title: String(meta.title || row.subject),
    body: String(meta.body || 'Notificación de MyStudent.'),
    ctaLabel: meta.ctaLabel ? String(meta.ctaLabel) : undefined,
    ctaUrl: meta.ctaUrl ? String(meta.ctaUrl) : undefined,
    categoryLabel: row.category,
  });

  const res = await sendViaResend({
    to: userRow.email,
    subject: row.subject,
    html,
    text,
  });

  await db
    .update(emailLogs)
    .set({
      provider: 'resend',
      providerMessageId: res.messageId || row.providerMessageId,
      status: res.ok ? 'SENT' : 'FAILED',
      attemptCount: row.attemptCount + 1,
      errorMessage: res.error || null,
      updatedAt: new Date(),
    })
    .where(eq(emailLogs.id, row.id));

  await db.insert(notificationDeliveries).values({
    userId: row.recipientUserId,
    channel: 'EMAIL',
    category: row.category,
    status: res.ok ? 'SENT' : 'FAILED',
    providerMessageId: res.messageId || null,
    errorMessage: res.error || null,
  });

  return { ok: res.ok, status: res.ok ? 'SENT' : 'FAILED', error: res.error };
}
