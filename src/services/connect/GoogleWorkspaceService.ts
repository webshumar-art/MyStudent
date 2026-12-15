import JSZip from 'jszip';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiDocuments,
  externalCourseMappings,
  externalCourseworkMappings,
  importedMedia,
  notes,
  subjects,
  tasks,
} from '../../db/schema.ts';
import { extractTextFromDocx, sanitizeFileName } from '../ai/AIFileProcessor.ts';
import { executeGatewayText } from '../ai/AIGateway.ts';
import {
  getGoogleWorkspaceServerConfig,
  getStoredGoogleWorkspaceToken,
  logIntegrationSync,
  markGoogleWorkspaceConnectionsExpired,
  upsertUserConnection,
} from './ConnectionService.ts';

interface GoogleTokenInfo {
  aud?: string;
  sub?: string;
  email?: string;
  scope?: string;
  expires_in?: string;
  error_description?: string;
}

export async function resolveGoogleWorkspaceAccessToken(
  userId: string,
  headerToken?: string
): Promise<string> {
  const direct = String(headerToken || '').replace(/^Bearer\s+/i, '').trim();
  if (direct) return direct;
  const stored = await getStoredGoogleWorkspaceToken(userId);
  if (stored) return stored;
  throw new Error('Falta el token de sesión de Google Workspace. Pulsa "Continuar con Google" primero.');
}

export async function verifyGoogleAccessToken(accessToken: string): Promise<GoogleTokenInfo> {
  const clean = String(accessToken || '').replace(/^Bearer\s+/i, '').trim();
  if (!clean) {
    throw new Error('Falta el token de sesión de Google Workspace. Pulsa "Continuar con Google" primero.');
  }
  const resp = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(clean)}`,
    { signal: AbortSignal.timeout(7000) }
  );
  const info = (await resp.json().catch(() => ({}))) as GoogleTokenInfo;
  if (!resp.ok || info.error_description) {
    throw new Error('Tu sesión temporal de Google Workspace ha caducado. Vuelve a autorizar con Google.');
  }

  // Security: Check audience matches configured Client ID if set
  const gwConfig = await getGoogleWorkspaceServerConfig();
  if (gwConfig.configured && gwConfig.clientId && info.aud && info.aud !== gwConfig.clientId) {
    throw new Error('El token de acceso no corresponde a la audiencia autorizada de MyStudent Integrations.');
  }

  const scopes = String(info.scope || '').split(/\s+/).filter(Boolean);
  const hasWorkspaceScope = scopes.some(
    (s) => s.includes('drive') || s.includes('documents') || s.includes('classroom')
  );
  if (!hasWorkspaceScope) {
    throw new Error('El token no incluye los permisos de Google Workspace requeridos.');
  }

  return info;
}

export async function verifyDriveToken(accessToken: string): Promise<GoogleTokenInfo> {
  const info = await verifyGoogleAccessToken(accessToken);
  const scopes = String(info.scope || '').split(/\s+/).filter(Boolean);
  const hasDrive = scopes.some(
    (s) =>
      s.endsWith('/drive.file') ||
      s.endsWith('/drive.metadata.readonly') ||
      s.endsWith('/drive.readonly') ||
      s.endsWith('/drive')
  );
  if (!hasDrive) {
    throw new Error('Se requieren permisos de Google Drive para realizar esta operación.');
  }
  return info;
}

export async function verifyDocsToken(accessToken: string): Promise<GoogleTokenInfo> {
  const info = await verifyGoogleAccessToken(accessToken);
  const scopes = String(info.scope || '').split(/\s+/).filter(Boolean);
  const hasDocs = scopes.some(
    (s) =>
      s.endsWith('/documents.readonly') ||
      s.endsWith('/documents') ||
      s.endsWith('/drive.file') ||
      s.endsWith('/drive.readonly') ||
      s.endsWith('/drive')
  );
  if (!hasDocs) {
    throw new Error('Se requieren permisos de Google Docs para leer este documento.');
  }
  return info;
}

export async function verifyClassroomToken(accessToken: string): Promise<GoogleTokenInfo> {
  const info = await verifyGoogleAccessToken(accessToken);
  const scopes = String(info.scope || '').split(/\s+/).filter(Boolean);
  const hasClassroom = scopes.some((s) => s.includes('classroom'));
  if (!hasClassroom) {
    throw new Error('Se requieren permisos de Google Classroom para acceder a los cursos.');
  }
  return info;
}

export async function syncGoogleConnectionMetadata(params: {
  userId: string;
  accessToken: string;
  accountName?: string;
}): Promise<GoogleTokenInfo> {
  const cleanToken = params.accessToken.replace(/^Bearer\s+/i, '').trim();
  const info = await verifyGoogleAccessToken(cleanToken);
  const scopes = String(info.scope || '').split(/\s+/).filter(Boolean);
  const label = params.accountName || info.email || 'Cuenta Google Workspace';

  const hasDrive = scopes.some((s) => s.includes('drive'));
  const hasDocs = scopes.some((s) => s.includes('documents') || s.includes('drive.file'));
  const hasClassroom = scopes.some((s) => s.includes('classroom'));

  const expiresSec = Number.parseInt(info.expires_in || '3600', 10) || 3600;

  if (hasDrive) {
    await upsertUserConnection({
      userId: params.userId,
      provider: 'google_drive',
      status: 'CONNECTED',
      externalAccountId: info.sub || '',
      externalAccountName: label,
      scopes: scopes.filter((s) => s.includes('drive')),
      accessToken: cleanToken,
      expiresInSeconds: expiresSec,
      lastError: '',
    });
  }
  if (hasDocs) {
    await upsertUserConnection({
      userId: params.userId,
      provider: 'google_docs',
      status: 'CONNECTED',
      externalAccountId: info.sub || '',
      externalAccountName: label,
      scopes: scopes.filter((s) => s.includes('documents') || s.includes('drive')),
      accessToken: cleanToken,
      expiresInSeconds: expiresSec,
      lastError: '',
    });
  }
  if (hasClassroom) {
    await upsertUserConnection({
      userId: params.userId,
      provider: 'google_classroom',
      status: 'CONNECTED',
      externalAccountId: info.sub || '',
      externalAccountName: label,
      scopes: scopes.filter((s) => s.includes('classroom')),
      accessToken: cleanToken,
      expiresInSeconds: expiresSec,
      lastError: '',
    });
  }

  await logIntegrationSync({
    userId: params.userId,
    provider: 'google_drive',
    action: 'sync_session',
    status: 'SUCCESS',
    details: `Sesión Google Workspace conectada (${label}).`,
  });

  return info;
}

export async function listGoogleDriveFiles(params: {
  userId: string;
  accessToken: string;
  query?: string;
}) {
  try {
    await verifyDriveToken(params.accessToken);
  } catch (err) {
    await markGoogleWorkspaceConnectionsExpired(
      params.userId,
      err instanceof Error ? err.message : 'Sesión de Google Workspace caducada.'
    );
    throw err;
  }
  const cleanToken = params.accessToken.replace(/^Bearer\s+/i, '').trim();

  const qParts = ['trashed = false'];
  if (params.query?.trim()) {
    const escaped = params.query.trim().replace(/['\\]/g, '');
    qParts.push(`name contains '${escaped}'`);
  }

  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', qParts.join(' and '));
  url.searchParams.set('pageSize', '30');
  url.searchParams.set(
    'fields',
    'files(id,name,mimeType,size,modifiedTime,webViewLink,iconLink)'
  );
  url.searchParams.set('orderBy', 'modifiedTime desc');

  const resp = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${cleanToken}` },
    signal: AbortSignal.timeout(9000),
  });
  if (!resp.ok) {
    if (resp.status === 401) {
      await markGoogleWorkspaceConnectionsExpired(
        params.userId,
        'Tu sesión de Google Drive caducó (401). Pulsa "Continuar con Google" para renovarla.'
      );
      throw new Error('Tu sesión de Google Drive caducó (401). Pulsa "Continuar con Google".');
    }
    if (resp.status === 403) {
      const permMsg =
        'Permisos insuficientes (403) en Google Drive. Verifica los scopes concedidos o la pantalla de consentimiento.';
      await upsertUserConnection({
        userId: params.userId,
        provider: 'google_drive',
        status: 'ERROR',
        lastError: permMsg,
      });
      await logIntegrationSync({
        userId: params.userId,
        provider: 'google_drive',
        action: 'list_files',
        status: 'ERROR',
        details: permMsg,
      });
      throw new Error(permMsg);
    }
    throw new Error(`Google Drive devolvió error ${resp.status}.`);
  }
  const data = (await resp.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      modifiedTime?: string;
      webViewLink?: string;
      iconLink?: string;
    }>;
  };
  return data.files || [];
}

async function extractTextFromDrivePptx(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });
  const parts: string[] = [];
  for (let i = 0; i < slides.length; i += 1) {
    const xml = await zip.file(slides[i])?.async('string');
    if (!xml) continue;
    const text = xml
      .replace(/<\/a:p>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .trim();
    if (text) parts.push(`Diapositiva ${i + 1}:\n${text}`);
  }
  return parts.join('\n\n').slice(0, 75000);
}

export async function importGoogleDriveFile(params: {
  userId: string;
  accessToken: string;
  fileId: string;
  subjectId?: string | null;
}) {
  const startedAt = Date.now();
  await verifyDriveToken(params.accessToken);
  const cleanToken = params.accessToken.replace(/^Bearer\s+/i, '').trim();

  const metaResp = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.fileId)}?fields=id,name,mimeType,size,webViewLink`,
    { headers: { Authorization: `Bearer ${cleanToken}` }, signal: AbortSignal.timeout(8000) }
  );
  if (!metaResp.ok) {
    if (metaResp.status === 401) {
      await markGoogleWorkspaceConnectionsExpired(
        params.userId,
        'Tu sesión de Google Drive caducó (401). Pulsa "Continuar con Google" para renovarla.'
      );
      throw new Error('Tu sesión de Google Drive caducó (401). Pulsa "Continuar con Google".');
    }
    if (metaResp.status === 403) {
      const permMsg =
        'Permisos insuficientes (403) para leer ese archivo de Google Drive. Selecciona el archivo mediante Google Picker o revisa los permisos.';
      await upsertUserConnection({
        userId: params.userId,
        provider: 'google_drive',
        status: 'ERROR',
        lastError: permMsg,
      });
      await logIntegrationSync({
        userId: params.userId,
        provider: 'google_drive',
        action: 'import_file',
        status: 'ERROR',
        details: permMsg,
      });
      throw new Error(permMsg);
    }
    throw new Error(
      metaResp.status === 404
        ? 'No se encontró ese archivo en Google Drive.'
        : 'No tienes permiso para acceder a ese archivo en Google Drive.'
    );
  }
  const meta = (await metaResp.json()) as {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    webViewLink?: string;
  };

  if (meta.mimeType === 'application/vnd.google-apps.document') {
    return importGoogleDoc({
      userId: params.userId,
      accessToken: cleanToken,
      documentId: meta.id,
      subjectId: params.subjectId,
    });
  }

  let extractedText = '';
  if (
    meta.mimeType === 'application/vnd.google-apps.presentation' ||
    meta.mimeType === 'application/vnd.google-apps.spreadsheet'
  ) {
    const expResp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(meta.id)}/export?mimeType=text/plain`,
      { headers: { Authorization: `Bearer ${cleanToken}` }, signal: AbortSignal.timeout(12000) }
    );
    if (!expResp.ok) {
      throw new Error('No se pudo exportar este documento de Google Drive.');
    }
    extractedText = (await expResp.text()).slice(0, 75000);
  } else {
    const dlResp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(meta.id)}?alt=media`,
      { headers: { Authorization: `Bearer ${cleanToken}` }, signal: AbortSignal.timeout(15000) }
    );
    if (!dlResp.ok) {
      throw new Error('No se pudo descargar el contenido del archivo desde Google Drive.');
    }
    const arr = await dlResp.arrayBuffer();
    const buffer = Buffer.from(arr);
    if (buffer.length > 15 * 1024 * 1024) {
      throw new Error('El archivo de Google Drive supera los 15 MB permitidos.');
    }

    if (
      meta.mimeType === 'text/plain' ||
      meta.mimeType === 'text/markdown' ||
      meta.mimeType === 'text/csv'
    ) {
      extractedText = buffer.toString('utf8').slice(0, 75000);
    } else if (
      meta.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      extractedText = await extractTextFromDocx(buffer);
    } else if (
      meta.mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ) {
      extractedText = await extractTextFromDrivePptx(buffer);
    } else if (meta.mimeType === 'application/pdf') {
      const gw = await executeGatewayText({
        meta: { userId: params.userId, operationKey: 'summarize_short' },
        systemInstruction:
          'Extrae íntegramente el texto y estructura académica de este documento PDF sin inventar nada.',
        prompt: 'Extrae el texto principal completo de forma ordenada y legible.',
        documents: [
          {
            id: `drive-${meta.id}`,
            fileName: sanitizeFileName(meta.name),
            mimeType: 'application/pdf',
            extractedText: '',
            dataBase64: buffer.toString('base64'),
          },
        ],
        maxOutputTokens: 4096,
      });
      extractedText = gw.text;
    } else {
      throw new Error(`Formato no compatible (${meta.mimeType}). Sube o importa PDF, Google Docs, DOCX, PPTX o TXT.`);
    }
  }

  if (!extractedText.trim()) {
    throw new Error('El archivo no contenía texto legible para estudiar.');
  }

  const [existing] = await db
    .select()
    .from(importedMedia)
    .where(
      and(
        eq(importedMedia.userId, params.userId),
        eq(importedMedia.sourceType, 'google_drive'),
        eq(importedMedia.externalId, meta.id)
      )
    )
    .limit(1);

  let docId = existing?.linkedDocumentId || null;
  if (docId) {
    await db
      .update(aiDocuments)
      .set({
        fileName: sanitizeFileName(meta.name),
        sizeBytes: Buffer.byteLength(extractedText, 'utf8'),
        extractedText: extractedText.slice(0, 80000),
      })
      .where(and(eq(aiDocuments.id, docId), eq(aiDocuments.userId, params.userId)));
  } else {
    const [doc] = await db
      .insert(aiDocuments)
      .values({
        userId: params.userId,
        subjectId: params.subjectId || null,
        fileName: sanitizeFileName(meta.name),
        mimeType: meta.mimeType,
        sizeBytes: Buffer.byteLength(extractedText, 'utf8'),
        extractedText: extractedText.slice(0, 80000),
        status: 'READY',
        storageMode: 'PERMANENT',
      })
      .returning({ id: aiDocuments.id });
    docId = doc.id;
  }

  const row = existing
    ? (
        await db
          .update(importedMedia)
          .set({
            title: meta.name,
            sourceUrl: meta.webViewLink || '',
            mimeType: meta.mimeType,
            extractedText,
            transcriptSource: 'document',
            linkedDocumentId: docId,
            status: 'READY',
            updatedAt: new Date(),
          })
          .where(eq(importedMedia.id, existing.id))
          .returning()
      )[0]
    : (
        await db
          .insert(importedMedia)
          .values({
            userId: params.userId,
            subjectId: params.subjectId || null,
            sourceType: 'google_drive',
            externalId: meta.id,
            sourceUrl: meta.webViewLink || '',
            title: meta.name,
            mimeType: meta.mimeType,
            extractedText,
            transcriptSource: 'document',
            linkedDocumentId: docId,
            status: 'READY',
          })
          .returning()
      )[0];

  await logIntegrationSync({
    userId: params.userId,
    provider: 'google_drive',
    action: 'import_file',
    status: 'SUCCESS',
    details: `${meta.name}`,
    durationMs: Date.now() - startedAt,
  });

  return row;
}

export function extractParagraphsFromGoogleDoc(docJson: {
  title?: string;
  body?: {
    content?: Array<{
      paragraph?: {
        paragraphStyle?: { namedStyleType?: string };
        bullet?: unknown;
        elements?: Array<{ textRun?: { content?: string } }>;
      };
      table?: {
        tableRows?: Array<{
          tableCells?: Array<{
            content?: Array<{
              paragraph?: { elements?: Array<{ textRun?: { content?: string } }> };
            }>;
          }>;
        }>;
      };
    }>;
  };
}): { title: string; markdown: string } {
  const title = (docJson.title || 'Documento de Google Docs').trim();
  const blocks: string[] = [`# ${title}\n`];

  for (const el of docJson.body?.content || []) {
    if (el.paragraph) {
      const raw = (el.paragraph.elements || [])
        .map((r) => r.textRun?.content || '')
        .join('')
        .replace(/\n+$/, '');
      if (!raw.trim()) continue;
      const style = el.paragraph.paragraphStyle?.namedStyleType || '';
      if (style === 'HEADING_1') blocks.push(`## ${raw}`);
      else if (style === 'HEADING_2') blocks.push(`### ${raw}`);
      else if (style === 'HEADING_3') blocks.push(`#### ${raw}`);
      else if (el.paragraph.bullet) blocks.push(`- ${raw}`);
      else blocks.push(raw);
    } else if (el.table?.tableRows) {
      for (const row of el.table.tableRows) {
        const cells = (row.tableCells || []).map((cell) =>
          (cell.content || [])
            .map((p) => (p.paragraph?.elements || []).map((r) => r.textRun?.content || '').join('').trim())
            .filter(Boolean)
            .join(' ')
        );
        if (cells.some(Boolean)) blocks.push(`| ${cells.join(' | ')} |`);
      }
    }
  }

  return { title, markdown: blocks.join('\n').slice(0, 75000) };
}

export async function importGoogleDoc(params: {
  userId: string;
  accessToken: string;
  documentId: string;
  subjectId?: string | null;
}) {
  const startedAt = Date.now();
  await verifyDocsToken(params.accessToken);
  const cleanToken = params.accessToken.replace(/^Bearer\s+/i, '').trim();

  // Extract ID if full URL was pasted
  let cleanId = params.documentId.trim();
  const urlMatch = cleanId.match(/\/document\/d\/([A-Za-z0-9_-]+)/);
  if (urlMatch) cleanId = urlMatch[1];

  const docResp = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(cleanId)}`,
    { headers: { Authorization: `Bearer ${cleanToken}` }, signal: AbortSignal.timeout(10000) }
  );
  if (!docResp.ok) {
    if (docResp.status === 401) {
      await markGoogleWorkspaceConnectionsExpired(
        params.userId,
        'Tu sesión de Google Docs caducó (401). Pulsa "Continuar con Google" para renovarla.'
      );
      throw new Error('Tu sesión de Google Docs caducó (401). Pulsa "Continuar con Google".');
    }
    if (docResp.status === 403) {
      const permMsg =
        'Permisos insuficientes (403) en Google Docs. Verifica que el documento sea accesible y el scope documents.readonly esté concedido.';
      await upsertUserConnection({
        userId: params.userId,
        provider: 'google_docs',
        status: 'ERROR',
        lastError: permMsg,
      });
      await logIntegrationSync({
        userId: params.userId,
        provider: 'google_docs',
        action: 'import_doc',
        status: 'ERROR',
        details: permMsg,
      });
      throw new Error(permMsg);
    }
    throw new Error(
      docResp.status === 404
        ? 'El Google Doc no existe o fue eliminado.'
        : `Google Docs API devolvió error ${docResp.status}.`
    );
  }

  const docJson = (await docResp.json()) as Parameters<typeof extractParagraphsFromGoogleDoc>[0];
  const parsed = extractParagraphsFromGoogleDoc(docJson);
  const sourceUrl = `https://docs.google.com/document/d/${cleanId}/edit`;

  const [existing] = await db
    .select()
    .from(importedMedia)
    .where(
      and(
        eq(importedMedia.userId, params.userId),
        eq(importedMedia.sourceType, 'google_docs'),
        eq(importedMedia.externalId, cleanId)
      )
    )
    .limit(1);

  let docId = existing?.linkedDocumentId || null;
  if (docId) {
    await db
      .update(aiDocuments)
      .set({
        fileName: sanitizeFileName(`${parsed.title}.md`),
        extractedText: parsed.markdown,
      })
      .where(eq(aiDocuments.id, docId));
  } else {
    const [inserted] = await db
      .insert(aiDocuments)
      .values({
        userId: params.userId,
        subjectId: params.subjectId || null,
        fileName: sanitizeFileName(`${parsed.title}.md`),
        mimeType: 'text/markdown',
        sizeBytes: Buffer.byteLength(parsed.markdown, 'utf8'),
        extractedText: parsed.markdown,
        status: 'READY',
        storageMode: 'PERMANENT',
      })
      .returning({ id: aiDocuments.id });
    docId = inserted.id;
  }

  const row = existing
    ? (
        await db
          .update(importedMedia)
          .set({
            title: parsed.title,
            sourceUrl,
            extractedText: parsed.markdown,
            transcriptSource: 'document',
            linkedDocumentId: docId,
            status: 'READY',
            updatedAt: new Date(),
          })
          .where(eq(importedMedia.id, existing.id))
          .returning()
      )[0]
    : (
        await db
          .insert(importedMedia)
          .values({
            userId: params.userId,
            subjectId: params.subjectId || null,
            sourceType: 'google_docs',
            externalId: cleanId,
            sourceUrl,
            title: parsed.title,
            mimeType: 'application/vnd.google-apps.document',
            extractedText: parsed.markdown,
            transcriptSource: 'document',
            linkedDocumentId: docId,
            status: 'READY',
          })
          .returning()
      )[0];

  await logIntegrationSync({
    userId: params.userId,
    provider: 'google_docs',
    action: 'import_doc',
    status: 'SUCCESS',
    details: `${parsed.title}`,
    durationMs: Date.now() - startedAt,
  });

  return row;
}

export async function listAndSyncClassroomCourses(params: {
  userId: string;
  accessToken: string;
}) {
  await verifyClassroomToken(params.accessToken);
  const cleanToken = params.accessToken.replace(/^Bearer\s+/i, '').trim();

  const resp = await fetch(
    'https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=30',
    { headers: { Authorization: `Bearer ${cleanToken}` }, signal: AbortSignal.timeout(9000) }
  );
  if (!resp.ok) {
    if (resp.status === 401) {
      await markGoogleWorkspaceConnectionsExpired(
        params.userId,
        'Tu sesión de Google Classroom caducó (401). Pulsa "Continuar con Google".'
      );
      throw new Error('Tu sesión de Google Classroom caducó (401). Pulsa "Continuar con Google".');
    }
    if (resp.status === 403) {
      const permMsg =
        'Permisos insuficientes (403) en Google Classroom. Activa el acceso a Classroom al pulsar "Continuar con Google".';
      await upsertUserConnection({
        userId: params.userId,
        provider: 'google_classroom',
        status: 'ERROR',
        lastError: permMsg,
      });
      await logIntegrationSync({
        userId: params.userId,
        provider: 'google_classroom',
        action: 'list_courses',
        status: 'ERROR',
        details: permMsg,
      });
      throw new Error(permMsg);
    }
    throw new Error(`Google Classroom respondió con estado ${resp.status}.`);
  }
  const data = (await resp.json()) as {
    courses?: Array<{
      id: string;
      name: string;
      section?: string;
      room?: string;
    }>;
  };

  for (const c of data.courses || []) {
    await db
      .insert(externalCourseMappings)
      .values({
        userId: params.userId,
        provider: 'google_classroom',
        externalCourseId: c.id,
        externalCourseName: c.name,
        section: c.section || '',
        room: c.room || '',
      })
      .onConflictDoUpdate({
        target: [
          externalCourseMappings.userId,
          externalCourseMappings.provider,
          externalCourseMappings.externalCourseId,
        ],
        set: {
          externalCourseName: c.name,
          section: c.section || '',
          room: c.room || '',
          updatedAt: new Date(),
        },
      });
  }

  return db
    .select()
    .from(externalCourseMappings)
    .where(eq(externalCourseMappings.userId, params.userId))
    .orderBy(desc(externalCourseMappings.updatedAt));
}

export async function linkClassroomCourseToSubject(params: {
  userId: string;
  mappingId: string;
  subjectId: string | null;
  createSubjectIfNull?: boolean;
}) {
  const [mapping] = await db
    .select()
    .from(externalCourseMappings)
    .where(and(eq(externalCourseMappings.id, params.mappingId), eq(externalCourseMappings.userId, params.userId)))
    .limit(1);

  if (!mapping) throw new Error('Curso de Classroom no encontrado.');

  let targetSubjectId = params.subjectId;
  if (!targetSubjectId && params.createSubjectIfNull) {
    const [createdSub] = await db
      .insert(subjects)
      .values({
        userId: params.userId,
        name: mapping.externalCourseName.slice(0, 80),
        color: '#2563eb',
        teacher: mapping.section || '',
      })
      .returning();
    targetSubjectId = createdSub.id;
  }

  const [updated] = await db
    .update(externalCourseMappings)
    .set({ subjectId: targetSubjectId, updatedAt: new Date() })
    .where(eq(externalCourseMappings.id, mapping.id))
    .returning();

  return updated;
}

export async function syncClassroomCourseContent(params: {
  userId: string;
  accessToken: string;
  externalCourseId: string;
}) {
  const startedAt = Date.now();
  await verifyClassroomToken(params.accessToken);
  const cleanToken = params.accessToken.replace(/^Bearer\s+/i, '').trim();

  const [mapping] = await db
    .select()
    .from(externalCourseMappings)
    .where(
      and(
        eq(externalCourseMappings.userId, params.userId),
        eq(externalCourseMappings.provider, 'google_classroom'),
        eq(externalCourseMappings.externalCourseId, params.externalCourseId)
      )
    )
    .limit(1);

  if (!mapping) throw new Error('Sincroniza primero tus cursos de Classroom.');

  const headers = { Authorization: `Bearer ${cleanToken}` };
  const [cwResp, matResp, annResp] = await Promise.all([
    fetch(`https://classroom.googleapis.com/v1/courses/${encodeURIComponent(params.externalCourseId)}/courseWork?pageSize=25`, { headers }).catch(() => null),
    fetch(`https://classroom.googleapis.com/v1/courses/${encodeURIComponent(params.externalCourseId)}/courseWorkMaterials?pageSize=25`, { headers }).catch(() => null),
    fetch(`https://classroom.googleapis.com/v1/courses/${encodeURIComponent(params.externalCourseId)}/announcements?pageSize=15`, { headers }).catch(() => null),
  ]);

  let importedTasksCount = 0;
  let importedNotesCount = 0;

  if (cwResp?.ok) {
    const cwData = (await cwResp.json()) as {
      courseWork?: Array<{
        id: string;
        title?: string;
        description?: string;
        alternateLink?: string;
        dueDate?: { year: number; month: number; day: number };
        state?: string;
      }>;
    };

    for (const cw of cwData.courseWork || []) {
      const [existing] = await db
        .select()
        .from(externalCourseworkMappings)
        .where(
          and(
            eq(externalCourseworkMappings.userId, params.userId),
            eq(externalCourseworkMappings.provider, 'google_classroom'),
            eq(externalCourseworkMappings.itemType, 'coursework'),
            eq(externalCourseworkMappings.externalItemId, cw.id)
          )
        )
        .limit(1);

      const dueAt = cw.dueDate
        ? new Date(Date.UTC(cw.dueDate.year, (cw.dueDate.month || 1) - 1, cw.dueDate.day || 1, 23, 59))
        : null;

      if (!existing) {
        const [task] = await db
          .insert(tasks)
          .values({
            userId: params.userId,
            subjectId: mapping.subjectId || null,
            title: (cw.title || 'Tarea de Classroom').slice(0, 180),
            description: `${cw.description || ''}${cw.alternateLink ? `\n\nEnlace Classroom: ${cw.alternateLink}` : ''}`.trim(),
            dueDate: dueAt,
            priority: 'MEDIUM',
            status: 'PENDING',
          })
          .returning();

        await db.insert(externalCourseworkMappings).values({
          userId: params.userId,
          courseMappingId: mapping.id,
          provider: 'google_classroom',
          itemType: 'coursework',
          externalItemId: cw.id,
          title: cw.title || 'Tarea de Classroom',
          dueAt,
          state: cw.state || '',
          alternateLink: cw.alternateLink || '',
          linkedTaskId: task.id,
          rawMetadataJson: cw as unknown as Record<string, unknown>,
        });
        importedTasksCount += 1;
      }
    }
  }

  if (matResp?.ok) {
    const matData = (await matResp.json()) as {
      courseWorkMaterial?: Array<{
        id: string;
        title?: string;
        description?: string;
        alternateLink?: string;
      }>;
    };

    for (const mat of matData.courseWorkMaterial || []) {
      const [existing] = await db
        .select()
        .from(externalCourseworkMappings)
        .where(
          and(
            eq(externalCourseworkMappings.userId, params.userId),
            eq(externalCourseworkMappings.provider, 'google_classroom'),
            eq(externalCourseworkMappings.itemType, 'material'),
            eq(externalCourseworkMappings.externalItemId, mat.id)
          )
        )
        .limit(1);

      if (!existing) {
        const content = `# ${mat.title || 'Material de Classroom'}\n\n${mat.description || ''}${mat.alternateLink ? `\n\nEnlace Classroom: ${mat.alternateLink}` : ''}`.trim();
        const [note] = await db
          .insert(notes)
          .values({
            userId: params.userId,
            subjectId: mapping.subjectId || null,
            title: (mat.title || 'Material Classroom').slice(0, 180),
            content,
            category: 'Google Classroom',
          })
          .returning();

        const [doc] = await db
          .insert(aiDocuments)
          .values({
            userId: params.userId,
            subjectId: mapping.subjectId || null,
            fileName: sanitizeFileName(`Classroom - ${mat.title || mat.id}.md`),
            mimeType: 'text/markdown',
            sizeBytes: Buffer.byteLength(content, 'utf8'),
            extractedText: content,
            status: 'READY',
            storageMode: 'PERMANENT',
          })
          .returning({ id: aiDocuments.id });

        await db.insert(externalCourseworkMappings).values({
          userId: params.userId,
          courseMappingId: mapping.id,
          provider: 'google_classroom',
          itemType: 'material',
          externalItemId: mat.id,
          title: mat.title || 'Material Classroom',
          alternateLink: mat.alternateLink || '',
          linkedNoteId: note.id,
          linkedDocumentId: doc.id,
          rawMetadataJson: mat as unknown as Record<string, unknown>,
        });
        importedNotesCount += 1;
      }
    }
  }

  let announcements: Array<{ id: string; text?: string; updateTime?: string; alternateLink?: string }> = [];
  if (annResp?.ok) {
    const annJson = (await annResp.json()) as {
      announcements?: Array<{ id: string; text?: string; updateTime?: string; alternateLink?: string }>;
    };
    announcements = annJson.announcements || [];
  }

  await db
    .update(externalCourseMappings)
    .set({ lastSyncedAt: new Date(), updatedAt: new Date() })
    .where(eq(externalCourseMappings.id, mapping.id));

  await logIntegrationSync({
    userId: params.userId,
    provider: 'google_classroom',
    action: 'sync_course',
    status: 'SUCCESS',
    details: `${mapping.externalCourseName}: +${importedTasksCount} tareas, +${importedNotesCount} materiales`,
    durationMs: Date.now() - startedAt,
  });

  const items = await db
    .select()
    .from(externalCourseworkMappings)
    .where(eq(externalCourseworkMappings.courseMappingId, mapping.id))
    .orderBy(desc(externalCourseworkMappings.syncedAt));

  return { mapping, items, announcements, importedTasksCount, importedNotesCount };
}
