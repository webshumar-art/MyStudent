import { GoogleGenAI } from '@google/genai';
import JSZip from 'jszip';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiAssessments,
  aiDocuments,
  aiGeneratedMaterials,
  aiStudyPlans,
  importedMedia,
  mediaAnalysisJobs,
  mediaAnalysisResults,
  notes,
  studyRoomMaterials,
  studyRoomMembers,
} from '../../db/schema.ts';
import { executeGatewayText } from '../ai/AIGateway.ts';
import { extractTextFromDocx, sanitizeFileName } from '../ai/AIFileProcessor.ts';
import type { AIOperationKey } from '../ai/types.ts';

function extractJsonFromText(raw: string): Record<string, unknown> | null {
  const cleaned = String(raw || '').replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(cleaned.slice(start, end + 1));
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}
import {
  getValidProviderAccessToken,
  logIntegrationSync,
  upsertUserConnection,
} from './ConnectionService.ts';
import { safeFetchPublicUrl, validateExternalUrlSyntax } from './urlSafety.ts';

export type MediaSourceType =
  | 'upload_video'
  | 'youtube'
  | 'canva'
  | 'web'
  | 'google_drive'
  | 'google_docs'
  | 'google_classroom';

export type TransformationType =
  | 'summary'
  | 'notes'
  | 'outline'
  | 'flashcards'
  | 'exercises'
  | 'exam'
  | 'quiz'
  | 'glossary'
  | 'explanation'
  | 'study_plan';

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
]);

const MAX_UPLOADED_VIDEO_MB = Math.min(
  35,
  Math.max(5, Number.parseInt(process.env['CONNECT_MAX_VIDEO_MB'] || '20', 10) || 20)
);

export function detectExternalUrlSource(rawUrl: string): {
  sourceType: 'youtube' | 'canva' | 'spotify' | 'google_drive' | 'google_docs' | 'web';
  externalId: string | null;
} {
  const parsed = validateExternalUrlSyntax(rawUrl);
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  // YouTube
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be' ||
    host === 'www.youtube-nocookie.com'
  ) {
    let vid: string | null = null;
    if (host === 'youtu.be') {
      vid = pathname.split('/').filter(Boolean)[0] || null;
    } else if (pathname === '/watch') {
      vid = parsed.searchParams.get('v');
    } else if (pathname.startsWith('/shorts/') || pathname.startsWith('/embed/') || pathname.startsWith('/live/')) {
      vid = pathname.split('/').filter(Boolean)[1] || null;
    }
    const cleanId = vid && /^[\w-]{11}$/.test(vid) ? vid : null;
    return { sourceType: 'youtube', externalId: cleanId };
  }

  // Canva
  if (host === 'canva.com' || host === 'www.canva.com') {
    const match = pathname.match(/\/design\/([A-Za-z0-9_-]+)/);
    return { sourceType: 'canva', externalId: match ? match[1] : null };
  }

  // Spotify
  if (host === 'open.spotify.com') {
    const match = pathname.match(/\/playlist\/([A-Za-z0-9]+)/);
    return { sourceType: 'spotify', externalId: match ? match[1] : null };
  }

  // Google Docs
  if (host === 'docs.google.com') {
    const docMatch = pathname.match(/\/document\/d\/([A-Za-z0-9_-]+)/);
    if (docMatch) return { sourceType: 'google_docs', externalId: docMatch[1] };
    const presMatch = pathname.match(/\/presentation\/d\/([A-Za-z0-9_-]+)/);
    if (presMatch) return { sourceType: 'google_drive', externalId: presMatch[1] };
  }

  // Google Drive
  if (host === 'drive.google.com') {
    const fileMatch = pathname.match(/\/file\/d\/([A-Za-z0-9_-]+)/);
    const idParam = parsed.searchParams.get('id');
    return { sourceType: 'google_drive', externalId: fileMatch?.[1] || idParam || null };
  }

  return { sourceType: 'web', externalId: null };
}

function parseIso8601DurationSeconds(iso: string | undefined): number | null {
  if (!iso) return null;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const sec = Number(m[3] || 0);
  const total = h * 3600 + min * 60 + sec;
  return total > 0 ? total : null;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'");
}

function stripWebHtmlToText(html: string): { title: string; description: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = decodeHtmlEntities((titleMatch?.[1] || '').replace(/<[^>]+>/g, '').trim()).slice(0, 180);

  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i) ||
    html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["'][^>]*>/i);
  const description = decodeHtmlEntities((descMatch?.[1] || '').trim()).slice(0, 400);

  const cleaned = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<(header|footer|nav|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr|section|article|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const text = decodeHtmlEntities(cleaned)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 65000);

  return { title, description, text };
}

export function cleanTranscriptInput(rawText: string): string {
  const lines = String(rawText || '')
    .replace(/^WEBVTT.*$/gim, '')
    .replace(/^\d+$/gm, '')
    .replace(/^\d{2}:\d{2}:\d{2}[.,]\d{3}\s+-->\s+\d{2}:\d{2}:\d{2}[.,]\d{3}.*$/gm, '')
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.join('\n').slice(0, 75000);
}

async function upsertLinkedAIDocument(params: {
  userId: string;
  subjectId?: string | null;
  fileName: string;
  mimeType: string;
  extractedText: string;
  existingDocId?: string | null;
}): Promise<string> {
  if (params.existingDocId) {
    await db
      .update(aiDocuments)
      .set({
        fileName: params.fileName,
        extractedText: params.extractedText.slice(0, 80000),
        sizeBytes: Buffer.byteLength(params.extractedText, 'utf8'),
        status: 'READY',
      })
      .where(and(eq(aiDocuments.id, params.existingDocId), eq(aiDocuments.userId, params.userId)));
    return params.existingDocId;
  }

  const [doc] = await db
    .insert(aiDocuments)
    .values({
      userId: params.userId,
      subjectId: params.subjectId || null,
      fileName: sanitizeFileName(params.fileName),
      mimeType: params.mimeType,
      sizeBytes: Buffer.byteLength(params.extractedText, 'utf8'),
      extractedText: params.extractedText.slice(0, 80000),
      status: 'READY',
      storageMode: 'PERMANENT',
    })
    .returning({ id: aiDocuments.id });

  return doc.id;
}

export async function importExternalLink(params: {
  userId: string;
  url: string;
  subjectId?: string | null;
  userTranscript?: string;
}) {
  const startedAt = Date.now();
  const parsed = validateExternalUrlSyntax(params.url);
  const { sourceType, externalId } = detectExternalUrlSource(parsed.toString());

  if (sourceType === 'spotify') {
    throw new Error(
      'Este enlace corresponde a una lista de Spotify. Impórtala desde la opción Spotify para traer canciones y metadatos.'
    );
  }
  if (sourceType === 'google_docs' || sourceType === 'google_drive') {
    throw new Error(
      'Para documentos privados de Google Drive o Docs, usa el selector oficial de Google Workspace en "Adjuntar / Conectar".'
    );
  }

  // 1. YouTube
  if (sourceType === 'youtube') {
    if (!externalId) {
      throw new Error('No se reconoció un identificador de vídeo de YouTube válido en este enlace.');
    }
    const watchUrl = `https://www.youtube.com/watch?v=${externalId}`;
    let title = `Vídeo de YouTube (${externalId})`;
    let channelTitle = '';
    let description = '';
    let durationSeconds: number | null = null;
    let thumbnailUrl = `https://i.ytimg.com/vi/${externalId}/hqdefault.jpg`;

    // Safe official oEmbed lookup
    try {
      const oembedResp = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
        { signal: AbortSignal.timeout(7000) }
      );
      if (oembedResp.ok) {
        const oem = (await oembedResp.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (oem.title) title = oem.title;
        if (oem.author_name) channelTitle = oem.author_name;
        if (oem.thumbnail_url) thumbnailUrl = oem.thumbnail_url;
      }
    } catch {
      // Fallback below
    }

    // Optional official YouTube Data API v3 metadata (no unofficial scraping)
    const ytKey = (process.env['YOUTUBE_API_KEY'] || '').trim();
    let captionsAvailableCount = 0;
    if (ytKey) {
      try {
        const apiUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
        apiUrl.searchParams.set('part', 'snippet,contentDetails');
        apiUrl.searchParams.set('id', externalId);
        apiUrl.searchParams.set('key', ytKey);
        const ytResp = await fetch(apiUrl.toString(), { signal: AbortSignal.timeout(7000) });
        if (ytResp.ok) {
          const ytJson = (await ytResp.json()) as {
            items?: Array<{
              snippet?: { title?: string; description?: string; channelTitle?: string };
              contentDetails?: { duration?: string; caption?: string };
            }>;
          };
          const item = ytJson.items?.[0];
          if (item?.snippet?.title) title = item.snippet.title;
          if (item?.snippet?.channelTitle) channelTitle = item.snippet.channelTitle;
          if (item?.snippet?.description) description = item.snippet.description.slice(0, 3000);
          durationSeconds = parseIso8601DurationSeconds(item?.contentDetails?.duration);
          if (item?.contentDetails?.caption === 'true') captionsAvailableCount = 1;
        }
      } catch {
        // non-fatal
      }
    }

    const cleanedUserTranscript = params.userTranscript ? cleanTranscriptInput(params.userTranscript) : '';
    const hasTranscript = cleanedUserTranscript.length >= 20;
    const transcriptSource = hasTranscript ? 'user' : 'none';
    const status = hasTranscript ? 'READY' : 'METADATA_ONLY';

    const extractedText = hasTranscript
      ? `Fuente: YouTube (${watchUrl})\nTítulo: ${title}${channelTitle ? `\nCanal: ${channelTitle}` : ''}\n\n[Transcripción aportada por el usuario]\n${cleanedUserTranscript}`
      : '';

    const [existing] = await db
      .select()
      .from(importedMedia)
      .where(
        and(
          eq(importedMedia.userId, params.userId),
          eq(importedMedia.sourceType, 'youtube'),
          eq(importedMedia.externalId, externalId)
        )
      )
      .limit(1);

    let linkedDocumentId: string | null = existing?.linkedDocumentId || null;
    if (hasTranscript) {
      linkedDocumentId = await upsertLinkedAIDocument({
        userId: params.userId,
        subjectId: params.subjectId ?? existing?.subjectId,
        fileName: `YouTube - ${title.slice(0, 70)}.txt`,
        mimeType: 'text/plain',
        extractedText,
        existingDocId: linkedDocumentId,
      });
    }

    const rawMeta = {
      channelTitle,
      description,
      captionsAvailableCount,
      youtubeUrl: watchUrl,
    };

    const row = existing
      ? (
          await db
            .update(importedMedia)
            .set({
              title,
              thumbnailUrl,
              durationSeconds,
              rawMetadataJson: rawMeta,
              extractedText: hasTranscript ? extractedText : existing.extractedText,
              transcriptSource: hasTranscript ? transcriptSource : existing.transcriptSource,
              linkedDocumentId,
              status: hasTranscript ? 'READY' : existing.extractedText ? 'READY' : status,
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
              sourceType: 'youtube',
              externalId,
              sourceUrl: watchUrl,
              title,
              thumbnailUrl,
              mimeType: 'video/youtube',
              durationSeconds,
              rawMetadataJson: rawMeta,
              extractedText,
              transcriptSource,
              linkedDocumentId,
              status,
            })
            .returning()
        )[0];

    await logIntegrationSync({
      userId: params.userId,
      provider: 'youtube',
      action: hasTranscript ? 'import_youtube_with_transcript' : 'import_youtube_metadata',
      status: 'SUCCESS',
      details: `ID ${externalId} · ${status}`,
      durationMs: Date.now() - startedAt,
    });

    return row;
  }

  // 2. Canva
  if (sourceType === 'canva') {
    const cleanUrl = parsed.toString();
    let title = externalId ? `Diseño de Canva (${externalId})` : 'Diseño de Canva';
    let thumbnailUrl = '';
    let extractedText = '';
    let status: 'READY' | 'METADATA_ONLY' = 'METADATA_ONLY';
    let transcriptSource: 'official' | 'none' = 'none';
    const rawMeta: Record<string, unknown> = { canvaUrl: cleanUrl };

    if (externalId) {
      try {
        const token = await getValidProviderAccessToken(params.userId, 'canva');
        const designResp = await fetch(
          `https://api.canva.com/rest/v1/designs/${encodeURIComponent(externalId)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(8000),
          }
        );
        if (designResp.ok) {
          const data = (await designResp.json()) as {
            design?: {
              id?: string;
              title?: string;
              thumbnail?: { url?: string };
              urls?: { edit_url?: string; view_url?: string };
              page_count?: number;
            };
          };
          if (data.design?.title) title = data.design.title;
          if (data.design?.thumbnail?.url) thumbnailUrl = data.design.thumbnail.url;
          rawMeta.pageCount = data.design?.page_count;
          rawMeta.apiVerified = true;

          // Optional page metadata under design:content:read
          const pagesLines: string[] = [];
          try {
            const pagesResp = await fetch(
              `https://api.canva.com/rest/v1/designs/${encodeURIComponent(externalId)}/pages?limit=25`,
              {
                headers: { Authorization: `Bearer ${token}` },
                signal: AbortSignal.timeout(6000),
              }
            );
            if (pagesResp.ok) {
              const pagesData = (await pagesResp.json()) as {
                items?: Array<{ index?: number; thumbnail?: { url?: string } }>;
              };
              const pageTotal = pagesData.items?.length;
              if (pageTotal) {
                rawMeta.fetchedPages = pageTotal;
                pagesLines.push(`Páginas detectadas por API: ${pageTotal}`);
              }
            }
          } catch {
            // optional page metadata
          }

          extractedText = [
            `Diseño autorizado de Canva: ${title}`,
            `Enlace: ${cleanUrl}`,
            `Diapositivas/páginas: ${data.design?.page_count || rawMeta.fetchedPages || 'N/D'}`,
            ...pagesLines,
          ].join('\n');
          transcriptSource = 'official';
        } else if (designResp.status === 401) {
          await upsertUserConnection({
            userId: params.userId,
            provider: 'canva',
            status: 'EXPIRED',
            lastError: 'Sesión de Canva caducada (401). Pulsa Reconectar.',
          });
        } else if (designResp.status === 403) {
          await upsertUserConnection({
            userId: params.userId,
            provider: 'canva',
            status: 'ERROR',
            lastError: 'Permisos insuficientes (403) en Canva. Verifica los scopes design:meta:read y design:content:read.',
          });
        }
      } catch {
        // Canva not connected or design private -> do NOT fabricate access
      }
    }

    const [existing] = externalId
      ? await db
          .select()
          .from(importedMedia)
          .where(
            and(
              eq(importedMedia.userId, params.userId),
              eq(importedMedia.sourceType, 'canva'),
              eq(importedMedia.externalId, externalId)
            )
          )
          .limit(1)
      : [];

    const row = existing
      ? (
          await db
            .update(importedMedia)
            .set({
              title,
              thumbnailUrl,
              rawMetadataJson: { ...(existing.rawMetadataJson || {}), ...rawMeta },
              extractedText: extractedText || existing.extractedText,
              transcriptSource: transcriptSource !== 'none' ? transcriptSource : existing.transcriptSource,
              status: existing.extractedText.length > 180 ? 'READY' : status,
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
              sourceType: 'canva',
              externalId,
              sourceUrl: cleanUrl,
              title,
              thumbnailUrl,
              mimeType: 'application/vnd.canva.design',
              rawMetadataJson: rawMeta,
              extractedText,
              transcriptSource,
              status,
            })
            .returning()
        )[0];

    await logIntegrationSync({
      userId: params.userId,
      provider: 'canva',
      action: 'import_canva_link',
      status: 'SUCCESS',
      details: `${externalId || 'url'} · ${row.status}`,
      durationMs: Date.now() - startedAt,
    });
    return row;
  }

  // 3. Web link (strict SSRF-safe fetch)
  const fetched = await safeFetchPublicUrl(parsed.toString());
  if (fetched.status >= 400) {
    throw new Error(`La página web respondió con estado HTTP ${fetched.status}.`);
  }

  let title = fetched.finalUrl;
  let description = '';
  let extractedText = '';

  if (fetched.contentType.includes('text/html') || fetched.contentType.includes('xhtml')) {
    const parsedHtml = stripWebHtmlToText(fetched.bodyText);
    title = parsedHtml.title || fetched.finalUrl;
    description = parsedHtml.description;
    extractedText = parsedHtml.text;
  } else if (fetched.contentType.includes('text/plain') || fetched.contentType.includes('json')) {
    extractedText = fetched.bodyText.slice(0, 65000);
  } else {
    throw new Error('Ese enlace apunta a un binario que no es texto ni página web. Sube el archivo directamente.');
  }

  if (extractedText.length < 40) {
    throw new Error('No se pudo extraer contenido textual legible de esta página web (puede requerir JavaScript o inicio de sesión).');
  }

  const fullDocText = `Fuente web: ${fetched.finalUrl}\nTítulo: ${title}${description ? `\nResumen meta: ${description}` : ''}\n\n${extractedText}`;
  const docId = await upsertLinkedAIDocument({
    userId: params.userId,
    subjectId: params.subjectId,
    fileName: `Web - ${title.slice(0, 65)}.txt`,
    mimeType: 'text/plain',
    extractedText: fullDocText,
  });

  const [row] = await db
    .insert(importedMedia)
    .values({
      userId: params.userId,
      subjectId: params.subjectId || null,
      sourceType: 'web',
      externalId: null,
      sourceUrl: fetched.finalUrl,
      title,
      mimeType: fetched.contentType.split(';')[0] || 'text/html',
      rawMetadataJson: { description, status: fetched.status },
      extractedText: fullDocText,
      transcriptSource: 'document',
      linkedDocumentId: docId,
      status: 'READY',
    })
    .returning();

  await logIntegrationSync({
    userId: params.userId,
    provider: 'web',
    action: 'import_web_link',
    status: 'SUCCESS',
    details: `${parsed.hostname} (${extractedText.length} chars)`,
    durationMs: Date.now() - startedAt,
  });

  return row;
}

export async function attachYoutubeTranscript(params: {
  userId: string;
  mediaId: string;
  transcript: string;
}) {
  const [existing] = await db
    .select()
    .from(importedMedia)
    .where(and(eq(importedMedia.id, params.mediaId), eq(importedMedia.userId, params.userId)))
    .limit(1);

  if (!existing) {
    throw new Error('Elemento multimedia no encontrado.');
  }

  const cleaned = cleanTranscriptInput(params.transcript);
  if (cleaned.length < 25) {
    throw new Error('La transcripción aportada es demasiado corta (mínimo 25 caracteres).');
  }

  const extractedText = `Fuente: ${existing.sourceType} (${existing.sourceUrl})\nTítulo: ${existing.title}\n\n[Transcripción aportada por el usuario]\n${cleaned}`;
  const linkedDocumentId = await upsertLinkedAIDocument({
    userId: params.userId,
    subjectId: existing.subjectId,
    fileName: `${existing.title.slice(0, 70)}.txt`,
    mimeType: 'text/plain',
    extractedText,
    existingDocId: existing.linkedDocumentId,
  });

  const [updated] = await db
    .update(importedMedia)
    .set({
      extractedText,
      transcriptSource: 'user',
      linkedDocumentId,
      status: 'READY',
      errorMessage: '',
      updatedAt: new Date(),
    })
    .where(eq(importedMedia.id, existing.id))
    .returning();

  return updated;
}

async function extractTextFromPptx(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideNames = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  const sections: string[] = [];
  for (let i = 0; i < slideNames.length; i += 1) {
    const xml = await zip.file(slideNames[i])?.async('string');
    if (!xml) continue;
    const text = xml
      .replace(/<\/a:p>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{2,}/g, '\n')
      .trim();
    if (text) {
      sections.push(`--- Diapositiva ${i + 1} ---\n${text}`);
    }
  }
  return sections.join('\n\n').slice(0, 75000);
}

export async function importCanvaExportFile(params: {
  userId: string;
  mediaId?: string;
  subjectId?: string | null;
  fileName: string;
  mimeType: string;
  dataBase64: string;
}) {
  const cleanB64 = params.dataBase64.includes(',') ? params.dataBase64.split(',')[1] : params.dataBase64;
  const buffer = Buffer.from(cleanB64, 'base64');
  if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
    throw new Error('Archivo inválido o superior a 15 MB.');
  }

  const lower = params.fileName.toLowerCase();
  let extractedText = '';
  let resolvedMime = params.mimeType;

  if (lower.endsWith('.pptx')) {
    resolvedMime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    extractedText = await extractTextFromPptx(buffer);
  } else if (lower.endsWith('.docx')) {
    resolvedMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    extractedText = await extractTextFromDocx(buffer);
  } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    resolvedMime = 'text/plain';
    extractedText = buffer.toString('utf8').slice(0, 75000);
  } else if (lower.endsWith('.pdf') || resolvedMime === 'application/pdf') {
    resolvedMime = 'application/pdf';
    // Ask Gemini to read & extract slides text cleanly from the exported Canva PDF
    const gw = await executeGatewayText({
      meta: { userId: params.userId, operationKey: 'summarize_short' },
      systemInstruction:
        'Extrae todo el texto visible y la estructura diapositiva por diapositiva de esta presentación exportada en PDF. No inventes contenido.',
      prompt: 'Extrae fielmente cada diapositiva, títulos, listas y notas visibles.',
      documents: [
        {
          id: 'canva-pdf',
          fileName: sanitizeFileName(params.fileName),
          mimeType: 'application/pdf',
          extractedText: '',
          dataBase64: cleanB64,
        },
      ],
      maxOutputTokens: 4096,
    });
    extractedText = gw.text;
  } else {
    throw new Error('Exportación no compatible. Sube PDF, PPTX, DOCX o TXT exportado desde Canva.');
  }

  if (!extractedText.trim()) {
    throw new Error('No se pudo extraer texto legible del archivo exportado.');
  }

  const docId = await upsertLinkedAIDocument({
    userId: params.userId,
    subjectId: params.subjectId,
    fileName: sanitizeFileName(params.fileName),
    mimeType: resolvedMime,
    extractedText,
  });

  if (params.mediaId) {
    const [existing] = await db
      .select()
      .from(importedMedia)
      .where(and(eq(importedMedia.id, params.mediaId), eq(importedMedia.userId, params.userId)))
      .limit(1);
    if (existing) {
      const [updated] = await db
        .update(importedMedia)
        .set({
          extractedText,
          transcriptSource: 'document',
          linkedDocumentId: docId,
          status: 'READY',
          errorMessage: '',
          updatedAt: new Date(),
        })
        .where(eq(importedMedia.id, existing.id))
        .returning();
      return updated;
    }
  }

  const [created] = await db
    .insert(importedMedia)
    .values({
      userId: params.userId,
      subjectId: params.subjectId || null,
      sourceType: 'canva',
      externalId: null,
      sourceUrl: '',
      title: sanitizeFileName(params.fileName).replace(/\.(pdf|pptx|docx|txt|md)$/i, ''),
      mimeType: resolvedMime,
      rawMetadataJson: { importedFromExport: true, fileName: params.fileName },
      extractedText,
      transcriptSource: 'document',
      linkedDocumentId: docId,
      status: 'READY',
    })
    .returning();

  return created;
}

export async function startUploadedVideoAnalysis(params: {
  userId: string;
  subjectId?: string | null;
  fileName: string;
  mimeType: string;
  dataBase64: string;
}) {
  const safeName = sanitizeFileName(params.fileName);
  let mime = String(params.mimeType || '').toLowerCase().trim();
  if (!mime || mime === 'application/octet-stream') {
    if (safeName.toLowerCase().endsWith('.mov')) mime = 'video/quicktime';
    else if (safeName.toLowerCase().endsWith('.webm')) mime = 'video/webm';
    else if (safeName.toLowerCase().endsWith('.mp4')) mime = 'video/mp4';
  }
  if (!ALLOWED_VIDEO_MIMES.has(mime)) {
    throw new Error('Formato de vídeo no compatible. Sube un archivo MP4, MOV o WebM.');
  }

  const cleanB64 = params.dataBase64.includes(',') ? params.dataBase64.split(',')[1] : params.dataBase64;
  const buffer = Buffer.from(cleanB64, 'base64');
  const maxBytes = MAX_UPLOADED_VIDEO_MB * 1024 * 1024;
  if (buffer.length === 0) {
    throw new Error('El archivo de vídeo está vacío.');
  }
  if (buffer.length > maxBytes) {
    throw new Error(`El vídeo supera el límite actual de ${MAX_UPLOADED_VIDEO_MB} MB.`);
  }

  const apiKey = (process.env['GEMINI_API_KEY'] || '').trim();
  if (!apiKey) {
    throw new Error('El análisis multimodal de vídeo requiere configurar GEMINI_API_KEY en el servidor.');
  }

  const [media] = await db
    .insert(importedMedia)
    .values({
      userId: params.userId,
      subjectId: params.subjectId || null,
      sourceType: 'upload_video',
      externalId: null,
      sourceUrl: '',
      title: safeName.replace(/\.(mp4|mov|webm)$/i, ''),
      mimeType: mime,
      rawMetadataJson: { fileName: safeName, sizeBytes: buffer.length },
      extractedText: '',
      transcriptSource: 'none',
      status: 'PROCESSING',
    })
    .returning();

  const [job] = await db
    .insert(mediaAnalysisJobs)
    .values({
      userId: params.userId,
      importedMediaId: media.id,
      operationType: 'video_transcribe_and_notes',
      status: 'PROCESSING',
      progressPct: 15,
      startedAt: new Date(),
    })
    .returning();

  // Asynchronous non-blocking processing with temporary Gemini File cleanup
  void processUploadedVideoInBackground({
    userId: params.userId,
    subjectId: params.subjectId || null,
    mediaId: media.id,
    jobId: job.id,
    fileName: safeName,
    mimeType: mime,
    buffer,
    apiKey,
  });

  return { media, job };
}

async function processUploadedVideoInBackground(params: {
  userId: string;
  subjectId: string | null;
  mediaId: string;
  jobId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  apiKey: string;
}) {
  const ai = new GoogleGenAI({
    apiKey: params.apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  let uploadedRemoteName: string | null = null;
  const startedAt = Date.now();

  try {
    const blob = new Blob([new Uint8Array(params.buffer)], { type: params.mimeType });
    const uploaded = await ai.files.upload({
      file: blob,
      config: { mimeType: params.mimeType, displayName: params.fileName },
    });
    uploadedRemoteName = uploaded.name || null;

    await db
      .update(mediaAnalysisJobs)
      .set({ progressPct: 45 })
      .where(eq(mediaAnalysisJobs.id, params.jobId));

    let currentFile = uploaded;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      if (currentFile.state !== 'PROCESSING') break;
      await new Promise((r) => setTimeout(r, 2000));
      if (!uploaded.name) break;
      currentFile = await ai.files.get({ name: uploaded.name });
    }

    if (currentFile.state === 'FAILED') {
      throw new Error('El motor multimodal no pudo procesar este archivo de vídeo.');
    }

    await db
      .update(mediaAnalysisJobs)
      .set({ progressPct: 75 })
      .where(eq(mediaAnalysisJobs.id, params.jobId));

    const resp = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-preview',
      contents: [
        {
          role: 'user',
          parts: [
            {
              fileData: {
                fileUri: currentFile.uri,
                mimeType: params.mimeType,
              },
            },
            {
              text: 'Analiza el vídeo completo (audio e imagen). Devuelve en español claro y estructurado:\n1) Transcripción fiel de lo que se dice (o descripción exacta de lo mostrado si no hay voz) con marcas temporales aproximadas.\n2) Resumen educativo y conceptos clave.\n3) Puntos importantes para estudiar.',
            },
          ],
        },
      ],
    });

    const extracted = (resp.text || '').trim();
    if (!extracted) {
      throw new Error('No se obtuvo transcripción ni análisis del vídeo.');
    }

    const docId = await upsertLinkedAIDocument({
      userId: params.userId,
      subjectId: params.subjectId,
      fileName: `Vídeo - ${params.fileName}.txt`,
      mimeType: 'text/plain',
      extractedText: extracted,
    });

    await db
      .update(importedMedia)
      .set({
        extractedText: extracted.slice(0, 75000),
        transcriptSource: 'gemini',
        linkedDocumentId: docId,
        status: 'READY',
        errorMessage: '',
        updatedAt: new Date(),
      })
      .where(eq(importedMedia.id, params.mediaId));

    await db
      .update(mediaAnalysisJobs)
      .set({
        status: 'COMPLETED',
        progressPct: 100,
        completedAt: new Date(),
      })
      .where(eq(mediaAnalysisJobs.id, params.jobId));

    await logIntegrationSync({
      userId: params.userId,
      provider: 'upload_video',
      action: 'video_analyzed',
      status: 'SUCCESS',
      details: `${params.fileName} (${Math.round(params.buffer.length / 1024)} KB)`,
      durationMs: Date.now() - startedAt,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error procesando vídeo';
    await db
      .update(importedMedia)
      .set({ status: 'FAILED', errorMessage: message, updatedAt: new Date() })
      .where(eq(importedMedia.id, params.mediaId));
    await db
      .update(mediaAnalysisJobs)
      .set({ status: 'FAILED', errorMessage: message, completedAt: new Date() })
      .where(eq(mediaAnalysisJobs.id, params.jobId));
    await logIntegrationSync({
      userId: params.userId,
      provider: 'upload_video',
      action: 'video_analyzed',
      status: 'ERROR',
      details: message,
      durationMs: Date.now() - startedAt,
    });
  } finally {
    if (uploadedRemoteName) {
      await ai.files.delete({ name: uploadedRemoteName }).catch(() => {});
    }
  }
}

const TRANSFORMATION_META: Record<
  TransformationType,
  { label: string; op: AIOperationKey; prompt: string }
> = {
  summary: {
    label: 'Resumen estructurado',
    op: 'summarize_full',
    prompt: 'Crea un resumen académico claro, estructurado por secciones e ideas principales.',
  },
  notes: {
    label: 'Apuntes completos',
    op: 'summarize_full',
    prompt: 'Redacta apuntes de estudio completos listos para repasar, con definiciones y ejemplos.',
  },
  outline: {
    label: 'Esquema visual en Markdown',
    op: 'summarize_short',
    prompt: 'Organiza el contenido en un esquema jerárquico muy limpio con puntos clave y relaciones.',
  },
  flashcards: {
    label: 'Flashcards de repaso',
    op: 'flashcards',
    prompt: 'Genera entre 8 y 12 flashcards (pregunta/frente y respuesta/reverso) en formato estructurado.',
  },
  exercises: {
    label: 'Ejercicios prácticos',
    op: 'homework',
    prompt: 'Crea 5 ejercicios prácticos guiados con su solución explicada al final.',
  },
  exam: {
    label: 'Examen simulado',
    op: 'test',
    prompt: 'Elabora un examen mixto de 8 preguntas (test + desarrollo corto) con plantilla de corrección.',
  },
  quiz: {
    label: 'Preguntas tipo test',
    op: 'test',
    prompt: 'Crea un cuestionario de 8 preguntas tipo test con 4 opciones (A-D), respuesta correcta y justificación.',
  },
  glossary: {
    label: 'Glosario de conceptos',
    op: 'explain',
    prompt: 'Extrae los términos clave y crea un glosario ordenado con definiciones claras.',
  },
  explanation: {
    label: 'Explicación didáctica',
    op: 'explain',
    prompt: 'Explica los conceptos paso a paso como un profesor particular paciente y cercano.',
  },
  study_plan: {
    label: 'Plan de estudio',
    op: 'study_plan',
    prompt: 'Diseña un plan de estudio práctico dividido en bloques cortos para dominar este material.',
  },
};

export async function transformImportedMedia(params: {
  userId: string;
  mediaId: string;
  transformationType: TransformationType;
  customInstructions?: string;
}) {
  const [media] = await db
    .select()
    .from(importedMedia)
    .where(and(eq(importedMedia.id, params.mediaId), eq(importedMedia.userId, params.userId)))
    .limit(1);

  if (!media) {
    throw new Error('Elemento multimedia no encontrado.');
  }

  if (media.status === 'PROCESSING') {
    throw new Error('Este vídeo todavía se está procesando. Espera unos segundos.');
  }

  if (media.transcriptSource === 'none' || !media.extractedText.trim()) {
    throw new Error(
      media.sourceType === 'youtube'
        ? 'Solo disponemos de los metadatos básicos de este vídeo de YouTube. Pega una transcripción o sube un archivo autorizado antes de transformarlo para evitar inventar contenido.'
        : media.sourceType === 'canva'
        ? 'No pudimos leer las diapositivas privadas de Canva automáticamente. Sube el PDF o PPTX exportado desde Canva para analizarlo con rigor.'
        : 'Este recurso aún no tiene texto extraído disponible para analizar.'
    );
  }

  const meta = TRANSFORMATION_META[params.transformationType] || TRANSFORMATION_META.summary;
  const userNote = params.customInstructions?.trim()
    ? `\nInstrucciones adicionales del estudiante: ${params.customInstructions.trim()}`
    : '';

  const systemInstruction = `Eres MyStudent AI Connect. Transformas contenido educativo real de fuentes externas autorizadas.
REGLA CRÍTICA DE VERACIDAD: Utiliza EXCLUSIVAMENTE la información presente en el contenido extraído proporcionado y los metadatos confirmados. Si algo no aparece en la fuente, dilo claramente sin inventar datos. Respeta la fuente original indicando el título "${media.title}".`;

  const gateway = await executeGatewayText({
    meta: { userId: params.userId, operationKey: meta.op },
    systemInstruction,
    prompt: `Recurso origen (${media.sourceType}): ${media.title}\nEnlace: ${media.sourceUrl || 'Archivo subido'}\n\nCONTENIDO EXTRAÍDO VERIFICADO:\n${media.extractedText.slice(0, 42000)}\n\nTAREA: ${meta.prompt}${userNote}`,
    maxOutputTokens: 4096,
  });

  let structuredJson: Record<string, unknown> = {
    sourceType: media.sourceType,
    sourceUrl: media.sourceUrl,
    transcriptSource: media.transcriptSource,
  };

  if (params.transformationType === 'flashcards') {
    try {
      const parsed = extractJsonFromText(gateway.text);
      if (parsed) structuredJson = { ...structuredJson, ...(parsed as Record<string, unknown>) };
    } catch {
      // markdown fallback stored
    }
  }

  const [savedResult] = await db
    .insert(mediaAnalysisResults)
    .values({
      userId: params.userId,
      importedMediaId: media.id,
      transformationType: params.transformationType,
      title: `${meta.label} · ${media.title}`.slice(0, 180),
      markdownContent: gateway.text,
      structuredJson,
      modelUsed: gateway.modelKey,
      creditsCharged: gateway.creditsCharged,
    })
    .returning();

  return savedResult;
}

export async function saveMediaResultToWorkspace(params: {
  userId: string;
  resultId: string;
  destination: 'notes' | 'materials' | 'study_room';
  subjectId?: string | null;
  roomId?: string | null;
}) {
  const [result] = await db
    .select()
    .from(mediaAnalysisResults)
    .where(and(eq(mediaAnalysisResults.id, params.resultId), eq(mediaAnalysisResults.userId, params.userId)))
    .limit(1);

  if (!result) throw new Error('Resultado de análisis no encontrado.');

  const [media] = await db
    .select()
    .from(importedMedia)
    .where(eq(importedMedia.id, result.importedMediaId))
    .limit(1);

  const originLine = media?.sourceUrl
    ? `\n\n---\nOrigen: ${media.sourceType} (${media.sourceUrl})`
    : `\n\n---\nOrigen: ${media?.sourceType || 'MyStudent AI Connect'}`;

  if (params.destination === 'notes') {
    const [note] = await db
      .insert(notes)
      .values({
        userId: params.userId,
        subjectId: params.subjectId ?? media?.subjectId ?? null,
        title: result.title.slice(0, 180),
        content: `${result.markdownContent}${originLine}`,
        category: 'AI Connect',
      })
      .returning();

    await db
      .update(mediaAnalysisResults)
      .set({ savedNoteId: note.id })
      .where(eq(mediaAnalysisResults.id, result.id));

    return { destination: 'notes', savedId: note.id, note };
  }

  if (params.destination === 'materials') {
    const [mat] = await db
      .insert(aiGeneratedMaterials)
      .values({
        userId: params.userId,
        subjectId: params.subjectId ?? media?.subjectId ?? null,
        sourceDocumentId: media?.linkedDocumentId || null,
        materialType: result.transformationType === 'flashcards' ? 'FLASHCARDS' : 'SUMMARY',
        title: result.title.slice(0, 180),
        payload: {
          markdown: result.markdownContent,
          sourceType: media?.sourceType,
          sourceUrl: media?.sourceUrl,
          transformationType: result.transformationType,
        },
      })
      .returning();

    await db
      .update(mediaAnalysisResults)
      .set({ savedMaterialId: mat.id })
      .where(eq(mediaAnalysisResults.id, result.id));

    return { destination: 'materials', savedId: mat.id, material: mat };
  }

  if (params.destination === 'study_room') {
    if (!params.roomId) throw new Error('Selecciona una sala de estudio.');
    const [member] = await db
      .select()
      .from(studyRoomMembers)
      .where(and(eq(studyRoomMembers.roomId, params.roomId), eq(studyRoomMembers.userId, params.userId)))
      .limit(1);
    if (!member || member.status !== 'ACTIVE') {
      throw new Error('No tienes permiso para compartir en esa sala de estudio.');
    }

    const fullContent = `${result.markdownContent}${originLine}`;
    const safeTitle = result.title.slice(0, 180);
    const [roomMat] = await db
      .insert(studyRoomMaterials)
      .values({
        roomId: params.roomId,
        uploadedBy: params.userId,
        sourceType: 'NOTE_SHARE',
        title: safeTitle,
        fileName: sanitizeFileName(`${safeTitle.slice(0, 80)}.md`),
        mimeType: 'text/markdown',
        sizeBytes: Buffer.byteLength(fullContent, 'utf8'),
        extractedText: fullContent,
        processingStatus: 'READY',
      })
      .returning();

    return { destination: 'study_room', savedId: roomMat.id, roomMaterial: roomMat };
  }

  throw new Error('Destino de guardado no reconocido.');
}

export async function listUserImportedMedia(userId: string, limit = 30) {
  const items = await db
    .select()
    .from(importedMedia)
    .where(eq(importedMedia.userId, userId))
    .orderBy(desc(importedMedia.createdAt))
    .limit(limit);

  const jobs = await db
    .select()
    .from(mediaAnalysisJobs)
    .where(eq(mediaAnalysisJobs.userId, userId))
    .orderBy(desc(mediaAnalysisJobs.createdAt))
    .limit(50);

  const results = await db
    .select()
    .from(mediaAnalysisResults)
    .where(eq(mediaAnalysisResults.userId, userId))
    .orderBy(desc(mediaAnalysisResults.createdAt))
    .limit(60);

  return { items, jobs, results };
}

export async function deleteImportedMedia(userId: string, mediaId: string): Promise<boolean> {
  const [deleted] = await db
    .delete(importedMedia)
    .where(and(eq(importedMedia.id, mediaId), eq(importedMedia.userId, userId)))
    .returning({ id: importedMedia.id });
  return Boolean(deleted);
}

export async function listRemoteCanvaDesigns(userId: string, overrideAccessToken?: string) {
  const token = overrideAccessToken || (await getValidProviderAccessToken(userId, 'canva'));
  const resp = await fetch(
    'https://api.canva.com/rest/v1/designs?ownership=any&sort_by=modified_descending',
    {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(9000),
    }
  );

  if (!resp.ok) {
    if (resp.status === 401) {
      const authMsg = 'Tu sesión de Canva caducó (401). Pulsa Reconectar para continuar.';
      await upsertUserConnection({ userId, provider: 'canva', status: 'EXPIRED', lastError: authMsg });
      await logIntegrationSync({ userId, provider: 'canva', action: 'list_designs', status: 'ERROR', details: authMsg });
      throw new Error(authMsg);
    }
    if (resp.status === 403) {
      const permMsg =
        'Permisos insuficientes (403) en Canva. Verifica los scopes design:meta:read y design:content:read.';
      await upsertUserConnection({ userId, provider: 'canva', status: 'ERROR', lastError: permMsg });
      await logIntegrationSync({ userId, provider: 'canva', action: 'list_designs', status: 'ERROR', details: permMsg });
      throw new Error(permMsg);
    }
    throw new Error(`Canva respondió con estado ${resp.status} al listar diseños.`);
  }

  const data = (await resp.json()) as {
    items?: Array<{
      id: string;
      title?: string;
      thumbnail?: { url?: string };
      urls?: { edit_url?: string; view_url?: string };
      page_count?: number;
      updated_at?: number;
    }>;
  };

  return (data.items || []).map((d) => ({
    id: d.id,
    title: d.title || 'Diseño de Canva sin título',
    thumbnailUrl: d.thumbnail?.url || '',
    editUrl: d.urls?.edit_url || `https://www.canva.com/design/${d.id}/edit`,
    viewUrl: d.urls?.view_url || `https://www.canva.com/design/${d.id}/view`,
    pageCount: d.page_count || null,
    updatedAt: d.updated_at ? new Date(d.updated_at * 1000).toISOString() : null,
  }));
}
