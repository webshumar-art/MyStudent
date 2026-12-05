import type {
  AIProviderAdapter,
  AIProviderError,
  AIProviderGenerateInput,
  AIProviderResult,
} from '../types.ts';
import { combineAbortAndTimeout } from './OpenAICompatibleProvider.ts';

const ANTHROPIC_ENDPOINT = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const SUPPORTED_ANTHROPIC_IMAGES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
]);

function makeAnthropicError(
  message: string,
  code: string,
  options: { httpStatus?: number; retryable?: boolean; retryAfterMs?: number } = {}
): AIProviderError {
  const err = new Error(message) as AIProviderError;
  err.code = code;
  err.httpStatus = options.httpStatus;
  err.retryable = Boolean(options.retryable);
  err.retryAfterMs = options.retryAfterMs;
  err.providerKey = 'anthropic';
  return err;
}

function parseRetryAfterHeader(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const secs = Number(headerVal);
  if (Number.isFinite(secs) && secs > 0) return Math.min(10_000, Math.round(secs * 1000));
  return undefined;
}

function getApiKey(): string {
  const key = (process.env.ANTHROPIC_API_KEY || '').trim();
  if (!key) {
    throw makeAnthropicError(
      'Anthropic no está configurado en el servidor (falta ANTHROPIC_API_KEY).',
      'PROVIDER_NOT_CONFIGURED',
      { retryable: false }
    );
  }
  return key;
}

function classifyAnthropicHttpError(
  status: number,
  rawMessage?: string,
  retryAfterMs?: number
): AIProviderError {
  if (status === 401 || status === 403) {
    return makeAnthropicError(
      rawMessage || 'Credenciales de Anthropic inválidas o sin permisos.',
      'PROVIDER_AUTH_ERROR',
      { httpStatus: status, retryable: false }
    );
  }
  if (status === 429 || status === 529) {
    return makeAnthropicError(
      rawMessage || `Anthropic sobrecargado o en límite de peticiones (${status}).`,
      'PROVIDER_RATE_LIMIT',
      { httpStatus: status, retryable: true, retryAfterMs }
    );
  }
  if (status === 408 || status === 504) {
    return makeAnthropicError(
      rawMessage || 'Tiempo de espera agotado al consultar Anthropic.',
      'PROVIDER_TIMEOUT',
      { httpStatus: status, retryable: true }
    );
  }
  if (status >= 500) {
    return makeAnthropicError(
      rawMessage || `Anthropic no disponible temporalmente (HTTP ${status}).`,
      'PROVIDER_UNAVAILABLE',
      { httpStatus: status, retryable: true }
    );
  }
  return makeAnthropicError(
    rawMessage || `Error HTTP ${status} al consultar Anthropic.`,
    'PROVIDER_ERROR',
    { httpStatus: status, retryable: false }
  );
}

function buildAnthropicPayload(input: AIProviderGenerateInput, stream: boolean) {
  const sysParts = [input.systemInstruction.trim()].filter(Boolean);
  if (input.jsonMode || input.responseSchema) {
    sysParts.push(
      'Devuelve exclusivamente JSON válido y bien formado, sin texto explicativo ni bloques markdown.'
    );
  }
  const system = sysParts.join('\n\n');

  const messages: Array<{ role: 'user' | 'assistant'; content: string | Array<Record<string, unknown>> }> = [];

  if (input.history && input.history.length > 0) {
    for (const item of input.history) {
      if (!item.content.trim()) continue;
      const last = messages[messages.length - 1];
      if (last && last.role === item.role && typeof last.content === 'string') {
        last.content = `${last.content}\n\n${item.content}`;
      } else {
        messages.push({ role: item.role, content: item.content });
      }
    }
  }

  const userParts: Array<Record<string, unknown>> = [];
  if (input.documents && input.documents.length > 0) {
    for (const doc of input.documents) {
      if (doc.dataBase64 && SUPPORTED_ANTHROPIC_IMAGES.has(doc.mimeType)) {
        userParts.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: doc.mimeType,
            data: doc.dataBase64,
          },
        });
      } else if (doc.extractedText.trim()) {
        userParts.push({
          type: 'text',
          text: `[Contenido de ${doc.fileName}]\n${doc.extractedText.slice(0, 40000)}`,
        });
      } else {
        userParts.push({
          type: 'text',
          text: `[Documento adjunto: ${doc.fileName} (${doc.mimeType})]`,
        });
      }
    }
  }
  userParts.push({ type: 'text', text: input.prompt });

  const last = messages[messages.length - 1];
  if (last && last.role === 'user') {
    const prevParts: Array<Record<string, unknown>> =
      typeof last.content === 'string'
        ? [{ type: 'text', text: last.content }]
        : last.content;
    last.content = [...prevParts, ...userParts];
  } else {
    messages.push({ role: 'user', content: userParts });
  }

  return {
    model: input.modelKey,
    system,
    messages,
    max_tokens: input.maxOutputTokens || 4096,
    ...(stream ? { stream: true } : {}),
  };
}

export class AnthropicProvider implements AIProviderAdapter {
  readonly providerKey = 'anthropic' as const;

  isConfigured(): boolean {
    return Boolean((process.env.ANTHROPIC_API_KEY || '').trim());
  }

  private normalizeError(
    err: unknown,
    abortedByCaller?: boolean,
    timedOut?: boolean
  ): AIProviderError {
    if (timedOut) {
      return makeAnthropicError(
        'Tiempo de espera agotado al conectar con Anthropic.',
        'PROVIDER_TIMEOUT',
        { retryable: true }
      );
    }
    if (abortedByCaller || (err instanceof Error && err.name === 'AbortError')) {
      return makeAnthropicError('Generación detenida por el usuario.', 'ABORTED', {
        retryable: false,
      });
    }
    if (err && typeof err === 'object' && 'code' in err && 'providerKey' in err) {
      return err as AIProviderError;
    }
    const msg = err instanceof Error ? err.message : String(err || 'Error de red en Anthropic');
    return makeAnthropicError(msg, 'PROVIDER_UNAVAILABLE', { retryable: true });
  }

  async generateText(input: AIProviderGenerateInput): Promise<AIProviderResult> {
    const apiKey = getApiKey();
    const payload = buildAnthropicPayload(input, false);
    const { signal, timedOut, cleanup } = combineAbortAndTimeout(input.signal, 60_000);

    try {
      const res = await fetch(ANTHROPIC_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify(payload),
        signal,
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: { message?: string; type?: string };
        content?: Array<{ type?: string; text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
        stop_reason?: string;
      };

      if (!res.ok) {
        throw classifyAnthropicHttpError(
          res.status,
          data.error?.message,
          parseRetryAfterHeader(res.headers.get('retry-after'))
        );
      }

      const text = (data.content || [])
        .filter((b) => b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text)
        .join('');

      return {
        text,
        inputTokens: Number(data.usage?.input_tokens || 0),
        outputTokens: Number(data.usage?.output_tokens || 0),
        finishReason: data.stop_reason,
      };
    } catch (err) {
      throw this.normalizeError(err, input.signal?.aborted, timedOut());
    } finally {
      cleanup();
    }
  }

  async generateStream(
    input: AIProviderGenerateInput,
    onDelta: (delta: string) => void
  ): Promise<AIProviderResult> {
    const apiKey = getApiKey();
    const payload = buildAnthropicPayload(input, true);
    const { signal, timedOut, cleanup } = combineAbortAndTimeout(input.signal, 60_000);

    try {
      const res = await fetch(ANTHROPIC_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify(payload),
        signal,
      });

      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        throw classifyAnthropicHttpError(
          res.status,
          data.error?.message,
          parseRetryAfterHeader(res.headers.get('retry-after'))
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
          if (!line.startsWith('data:')) continue;
          const jsonPart = line.slice(5).trim();
          if (!jsonPart || jsonPart === '[DONE]') continue;
          try {
            const parsed = JSON.parse(jsonPart) as {
              type?: string;
              message?: { usage?: { input_tokens?: number } };
              delta?: { type?: string; text?: string; stop_reason?: string };
              usage?: { output_tokens?: number };
            };
            if (parsed.type === 'message_start' && parsed.message?.usage?.input_tokens) {
              inputTokens = Number(parsed.message.usage.input_tokens);
            } else if (
              parsed.type === 'content_block_delta' &&
              parsed.delta?.type === 'text_delta' &&
              parsed.delta.text
            ) {
              fullText += parsed.delta.text;
              onDelta(parsed.delta.text);
            } else if (parsed.type === 'message_delta') {
              if (parsed.usage?.output_tokens) {
                outputTokens = Number(parsed.usage.output_tokens);
              }
              if (parsed.delta?.stop_reason) {
                finishReason = parsed.delta.stop_reason;
              }
            }
          } catch {
            // skip malformed SSE line
          }
        }
      }

      return { text: fullText, inputTokens, outputTokens, finishReason };
    } catch (err) {
      throw this.normalizeError(err, input.signal?.aborted, timedOut());
    } finally {
      cleanup();
    }
  }
}
