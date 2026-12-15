import { eq } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import { aiProviderConfig } from '../../../db/schema.ts';
import type {
  AIProviderAdapter,
  AIProviderError,
  AIProviderGenerateInput,
  AIProviderResult,
  AIProviderTestResult,
  OllamaDiscoveredModel,
  OllamaRuntimeConfig,
} from '../types.ts';
import { combineAbortAndTimeout } from './OpenAICompatibleProvider.ts';

interface InternalOllamaConfig {
  baseUrl: string;
  defaultModel: string;
  authToken: string;
  source: 'env' | 'database' | 'default';
  updatedAt: string | null;
}

const DEFAULT_OLLAMA_MODEL = (process.env.OLLAMA_DEFAULT_MODEL || 'llama3.2').trim() || 'llama3.2';
const DEFAULT_TIMEOUT_MS = Math.min(
  180_000,
  Math.max(5_000, Number(process.env.OLLAMA_TIMEOUT_MS || 60_000))
);
const MAX_CONCURRENT = Math.min(
  8,
  Math.max(1, Number(process.env.OLLAMA_MAX_CONCURRENT || 2))
);

function isCloudMetadataOrBlockedHost(hostnameRaw: string): boolean {
  const host = hostnameRaw.replace(/^\[|\]$/g, '').toLowerCase().trim();
  if (!host) return true;
  if (host === '0.0.0.0' || host === '::' || host === '::0') return true;
  if (
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    host === '100.100.100.200' ||
    host.startsWith('fe80:')
  ) {
    return true;
  }
  const allowLocalhost = process.env.OLLAMA_ALLOW_LOCALHOST !== 'false';
  if (!allowLocalhost) {
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host === '127.0.0.1' ||
      host === '::1'
    ) {
      return true;
    }
  }
  return false;
}

export function validateOllamaBaseUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw new Error('La URL base de Ollama no puede estar vacía.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('La URL base de Ollama no tiene un formato válido (usa http:// o https://).');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Ollama solo permite protocolos http:// o https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('La URL de Ollama no puede incluir usuario ni contraseña embebidos.');
  }
  if (parsed.search || parsed.hash) {
    throw new Error('La URL base de Ollama no debe incluir parámetros query ni fragmentos.');
  }
  if (isCloudMetadataOrBlockedHost(parsed.hostname)) {
    throw new Error('Host de Ollama bloqueado por seguridad (metadatos/dirección no permitida).');
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

function getEnvBaseUrlSafe(): string {
  const raw = (process.env.OLLAMA_BASE_URL || '').trim();
  if (!raw) return '';
  try {
    return validateOllamaBaseUrl(raw);
  } catch {
    return '';
  }
}

let runtimeConfig: InternalOllamaConfig = {
  baseUrl: getEnvBaseUrlSafe(),
  defaultModel: DEFAULT_OLLAMA_MODEL,
  authToken: (process.env.OLLAMA_AUTH_TOKEN || '').trim(),
  source: getEnvBaseUrlSafe() ? 'env' : 'default',
  updatedAt: null,
};

let dbLoaded = false;

export function getSanitizedOllamaConfig(): OllamaRuntimeConfig {
  return {
    baseUrl: runtimeConfig.baseUrl,
    defaultModel: runtimeConfig.defaultModel,
    hasAuthToken: Boolean(runtimeConfig.authToken),
    source: runtimeConfig.source,
    updatedAt: runtimeConfig.updatedAt,
  };
}

export function setOllamaRuntimeConfig(next: {
  baseUrl?: string;
  defaultModel?: string;
  authToken?: string | null;
  clearAuthToken?: boolean;
  source?: 'env' | 'database' | 'default';
  updatedAt?: string | null;
}): OllamaRuntimeConfig {
  const updatedBaseUrl =
    next.baseUrl !== undefined
      ? next.baseUrl.trim() === ''
        ? ''
        : validateOllamaBaseUrl(next.baseUrl)
      : runtimeConfig.baseUrl;

  const updatedModel =
    next.defaultModel !== undefined && next.defaultModel.trim()
      ? next.defaultModel.trim().slice(0, 120)
      : runtimeConfig.defaultModel;

  let updatedToken = runtimeConfig.authToken;
  if (next.clearAuthToken) {
    updatedToken = '';
  } else if (typeof next.authToken === 'string' && next.authToken.trim()) {
    updatedToken = next.authToken.trim();
  }

  runtimeConfig = {
    baseUrl: updatedBaseUrl,
    defaultModel: updatedModel,
    authToken: updatedToken,
    source: next.source || (updatedBaseUrl ? 'database' : 'default'),
    updatedAt: next.updatedAt !== undefined ? next.updatedAt : new Date().toISOString(),
  };
  dbLoaded = true;
  return getSanitizedOllamaConfig();
}

export async function ensureOllamaConfigLoaded(canQueryConfigJson: boolean): Promise<void> {
  if (dbLoaded || !canQueryConfigJson) return;
  dbLoaded = true;
  try {
    const [row] = await db
      .select({ configJson: aiProviderConfig.configJson, updatedAt: aiProviderConfig.updatedAt })
      .from(aiProviderConfig)
      .where(eq(aiProviderConfig.providerKey, 'ollama'))
      .limit(1);

    const cfg = (row?.configJson || {}) as Record<string, unknown>;
    const dbUrlRaw = typeof cfg.baseUrl === 'string' ? cfg.baseUrl.trim() : '';
    const dbModel = typeof cfg.defaultModel === 'string' ? cfg.defaultModel.trim() : '';
    const dbToken = typeof cfg.authToken === 'string' ? cfg.authToken.trim() : '';

    const envUrl = getEnvBaseUrlSafe();
    const envToken = (process.env.OLLAMA_AUTH_TOKEN || '').trim();

    let validatedDbUrl = '';
    if (dbUrlRaw) {
      try {
        validatedDbUrl = validateOllamaBaseUrl(dbUrlRaw);
      } catch {
        validatedDbUrl = '';
      }
    }

    const finalUrl = validatedDbUrl || envUrl;
    const finalSource: 'env' | 'database' | 'default' = validatedDbUrl
      ? 'database'
      : envUrl
      ? 'env'
      : 'default';

    runtimeConfig = {
      baseUrl: finalUrl,
      defaultModel: dbModel || DEFAULT_OLLAMA_MODEL,
      authToken: dbToken || envToken,
      source: finalSource,
      updatedAt: row?.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    };
  } catch {
    // keep env defaults safely
  }
}

export function resetOllamaConfigCacheForTests() {
  dbLoaded = false;
  const envUrl = getEnvBaseUrlSafe();
  runtimeConfig = {
    baseUrl: envUrl,
    defaultModel: DEFAULT_OLLAMA_MODEL,
    authToken: (process.env.OLLAMA_AUTH_TOKEN || '').trim(),
    source: envUrl ? 'env' : 'default',
    updatedAt: null,
  };
}

// ==================== CONCURRENCY SEMAPHORE ====================
let activeCount = 0;
const waiters: Array<{ resolve: () => void; reject: (err: Error) => void }> = [];

async function acquireOllamaSlot(signal?: AbortSignal): Promise<() => void> {
  if (signal?.aborted) {
    const err = new Error('Solicitud Ollama cancelada.') as AIProviderError;
    err.code = 'ABORTED';
    err.providerKey = 'ollama';
    throw err;
  }

  if (activeCount < MAX_CONCURRENT) {
    activeCount += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      activeCount = Math.max(0, activeCount - 1);
      const next = waiters.shift();
      if (next) next.resolve();
    };
  }

  await new Promise<void>((resolve, reject) => {
    const entry = {
      resolve: () => {
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve();
      },
      reject: (err: Error) => {
        if (signal) signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    };
    const onAbort = () => {
      const idx = waiters.indexOf(entry);
      if (idx >= 0) waiters.splice(idx, 1);
      const err = new Error('Solicitud Ollama cancelada en espera.') as AIProviderError;
      err.code = 'ABORTED';
      err.providerKey = 'ollama';
      reject(err);
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    waiters.push(entry);
  });

  activeCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeCount = Math.max(0, activeCount - 1);
    const next = waiters.shift();
    if (next) next.resolve();
  };
}

function makeOllamaError(
  message: string,
  code: string,
  opts: { httpStatus?: number; retryable?: boolean } = {}
): AIProviderError {
  const err = new Error(message) as AIProviderError;
  err.code = code;
  err.httpStatus = opts.httpStatus;
  err.retryable = Boolean(opts.retryable);
  err.providerKey = 'ollama';
  return err;
}

function buildOllamaMessages(input: AIProviderGenerateInput) {
  const sysText =
    (input.jsonMode || input.responseSchema) &&
    !input.systemInstruction.toLowerCase().includes('json')
      ? `${input.systemInstruction}\n\nResponde estrictamente con JSON válido.`
      : input.systemInstruction;

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string; images?: string[] }> = [
    { role: 'system', content: sysText },
  ];

  if (input.history && input.history.length > 0) {
    for (const item of input.history) {
      if (!item.content.trim()) continue;
      messages.push({ role: item.role, content: item.content });
    }
  }

  const extraTexts: string[] = [];
  const images: string[] = [];
  if (input.documents && input.documents.length > 0) {
    for (const doc of input.documents) {
      if (doc.dataBase64 && doc.mimeType.startsWith('image/')) {
        images.push(doc.dataBase64);
      } else if (doc.extractedText.trim()) {
        extraTexts.push(`[Contenido de ${doc.fileName}]\n${doc.extractedText.slice(0, 40000)}`);
      } else {
        extraTexts.push(`[Documento adjunto: ${doc.fileName} (${doc.mimeType})]`);
      }
    }
  }

  const promptContent = [...extraTexts, input.prompt].filter(Boolean).join('\n\n');
  messages.push({
    role: 'user',
    content: promptContent,
    ...(images.length > 0 ? { images } : {}),
  });

  return messages;
}

function getHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (runtimeConfig.authToken) {
    headers.Authorization = `Bearer ${runtimeConfig.authToken}`;
  }
  return headers;
}

export async function discoverOllamaModels(): Promise<OllamaDiscoveredModel[]> {
  if (!runtimeConfig.baseUrl) {
    throw makeOllamaError(
      'Ollama no tiene una URL base configurada en el servidor.',
      'PROVIDER_NOT_CONFIGURED'
    );
  }
  const { signal, timedOut, cleanup } = combineAbortAndTimeout(undefined, 12_000);
  try {
    const res = await fetch(`${runtimeConfig.baseUrl}/api/tags`, {
      method: 'GET',
      headers: getHeaders(),
      signal,
    });
    if (!res.ok) {
      throw makeOllamaError(`Ollama respondió HTTP ${res.status} al listar modelos.`, 'PROVIDER_UNAVAILABLE', {
        httpStatus: res.status,
      });
    }
    const data = (await res.json().catch(() => ({}))) as {
      models?: Array<{
        name?: string;
        model?: string;
        size?: number;
        modified_at?: string;
        details?: { parameter_size?: string; family?: string };
      }>;
    };
    return (data.models || [])
      .map((m) => ({
        name: String(m.name || m.model || ''),
        model: String(m.model || m.name || ''),
        size: typeof m.size === 'number' ? m.size : undefined,
        parameterSize: m.details?.parameter_size,
        family: m.details?.family,
        modifiedAt: m.modified_at,
      }))
      .filter((m) => m.name.length > 0);
  } catch (err) {
    if (timedOut()) {
      throw makeOllamaError('Tiempo de espera agotado conectando con Ollama.', 'PROVIDER_TIMEOUT');
    }
    throw err instanceof Error ? err : makeOllamaError(String(err), 'PROVIDER_UNAVAILABLE');
  } finally {
    cleanup();
  }
}

export async function testOllamaConnection(): Promise<AIProviderTestResult> {
  if (!runtimeConfig.baseUrl) {
    return {
      ok: false,
      providerKey: 'ollama',
      configured: false,
      latencyMs: 0,
      error: 'Configura la URL base de Ollama (o OLLAMA_BASE_URL) antes de probar la conexión.',
    };
  }
  const start = Date.now();
  try {
    const models = await discoverOllamaModels();
    const latencyMs = Date.now() - start;
    return {
      ok: true,
      providerKey: 'ollama',
      configured: true,
      latencyMs,
      modelTested: runtimeConfig.defaultModel,
      detail: `Conectado a Ollama (${models.length} modelos detectados en /api/tags).`,
    };
  } catch (err) {
    return {
      ok: false,
      providerKey: 'ollama',
      configured: true,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'No se pudo conectar con Ollama.',
    };
  }
}

export class OllamaProvider implements AIProviderAdapter {
  readonly providerKey = 'ollama' as const;

  isConfigured(): boolean {
    return Boolean(runtimeConfig.baseUrl);
  }

  private assertEndpoint(): string {
    if (!runtimeConfig.baseUrl) {
      throw makeOllamaError(
        'Ollama no está configurado (falta URL base de Ollama en servidor o Admin).',
        'PROVIDER_NOT_CONFIGURED',
        { retryable: false }
      );
    }
    return `${runtimeConfig.baseUrl}/api/chat`;
  }

  private normalizeError(
    err: unknown,
    abortedByCaller?: boolean,
    timedOut?: boolean
  ): AIProviderError {
    if (timedOut) {
      return makeOllamaError('Tiempo de espera agotado al consultar Ollama.', 'PROVIDER_TIMEOUT', {
        retryable: true,
      });
    }
    if (abortedByCaller || (err instanceof Error && err.name === 'AbortError')) {
      return makeOllamaError('Generación detenida por el usuario.', 'ABORTED', {
        retryable: false,
      });
    }
    if (err && typeof err === 'object' && 'code' in err && 'providerKey' in err) {
      return err as AIProviderError;
    }
    const msg = err instanceof Error ? err.message : String(err || 'Error de conexión con Ollama');
    return makeOllamaError(msg, 'PROVIDER_UNAVAILABLE', { retryable: true });
  }

  async generateText(input: AIProviderGenerateInput): Promise<AIProviderResult> {
    const endpoint = this.assertEndpoint();
    const release = await acquireOllamaSlot(input.signal);
    const { signal, timedOut, cleanup } = combineAbortAndTimeout(input.signal, DEFAULT_TIMEOUT_MS);

    try {
      const payload: Record<string, unknown> = {
        model: input.modelKey || runtimeConfig.defaultModel,
        messages: buildOllamaMessages(input),
        stream: false,
        options: {
          num_predict: input.maxOutputTokens || 4096,
        },
      };
      if (input.jsonMode || input.responseSchema) {
        payload.format = 'json';
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
        signal,
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: { content?: string };
        prompt_eval_count?: number;
        eval_count?: number;
        done_reason?: string;
      };

      if (!res.ok) {
        const retryable = res.status >= 500 || res.status === 429 || res.status === 408;
        throw makeOllamaError(
          data.error || `Error HTTP ${res.status} en Ollama.`,
          res.status === 401 || res.status === 403 ? 'PROVIDER_AUTH_ERROR' : 'PROVIDER_UNAVAILABLE',
          { httpStatus: res.status, retryable }
        );
      }

      return {
        text: String(data.message?.content || ''),
        inputTokens: Number(data.prompt_eval_count || 0),
        outputTokens: Number(data.eval_count || 0),
        finishReason: data.done_reason || 'stop',
      };
    } catch (err) {
      throw this.normalizeError(err, input.signal?.aborted, timedOut());
    } finally {
      cleanup();
      release();
    }
  }

  async generateStream(
    input: AIProviderGenerateInput,
    onDelta: (delta: string) => void
  ): Promise<AIProviderResult> {
    const endpoint = this.assertEndpoint();
    const release = await acquireOllamaSlot(input.signal);
    const { signal, timedOut, cleanup } = combineAbortAndTimeout(input.signal, DEFAULT_TIMEOUT_MS);

    try {
      const payload: Record<string, unknown> = {
        model: input.modelKey || runtimeConfig.defaultModel,
        messages: buildOllamaMessages(input),
        stream: true,
        options: {
          num_predict: input.maxOutputTokens || 4096,
        },
      };
      if (input.jsonMode || input.responseSchema) {
        payload.format = 'json';
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
        signal,
      });

      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw makeOllamaError(
          data.error || `Error HTTP ${res.status} en Ollama.`,
          res.status === 401 || res.status === 403 ? 'PROVIDER_AUTH_ERROR' : 'PROVIDER_UNAVAILABLE',
          { httpStatus: res.status, retryable: res.status >= 500 }
        );
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let inputTokens = 0;
      let outputTokens = 0;
      let finishReason: string | undefined;

      while (true) {
        const { value, done } = await reader.read();
        if (done || signal.aborted) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          try {
            const parsed = JSON.parse(line) as {
              message?: { content?: string };
              done?: boolean;
              done_reason?: string;
              prompt_eval_count?: number;
              eval_count?: number;
            };
            const delta = parsed.message?.content || '';
            if (delta) {
              fullText += delta;
              onDelta(delta);
            }
            if (parsed.done) {
              inputTokens = Number(parsed.prompt_eval_count || inputTokens);
              outputTokens = Number(parsed.eval_count || outputTokens);
              finishReason = parsed.done_reason || 'stop';
            }
          } catch {
            // skip malformed NDJSON line
          }
        }
      }

      return { text: fullText, inputTokens, outputTokens, finishReason };
    } catch (err) {
      throw this.normalizeError(err, input.signal?.aborted, timedOut());
    } finally {
      cleanup();
      release();
    }
  }
}
