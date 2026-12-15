import type {
  AIProviderAdapter,
  AIProviderError,
  AIProviderGenerateInput,
  AIProviderKey,
  AIProviderResult,
} from '../types.ts';

export interface OpenAICompatibleOptions {
  providerKey: AIProviderKey;
  displayName: string;
  envKeyName: string;
  resolveEndpoint: () => string;
  resolveApiKey?: () => string;
  isConfiguredFn?: () => boolean;
  extraHeaders?: () => Record<string, string>;
  includeStreamUsage?: boolean;
  supportsJsonMode?: boolean;
  timeoutMs?: number;
  transformPayload?: (
    payload: Record<string, unknown>,
    input: AIProviderGenerateInput
  ) => Record<string, unknown>;
}

export function combineAbortAndTimeout(
  callerSignal?: AbortSignal,
  timeoutMs = 60_000
): {
  signal: AbortSignal;
  timedOut: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let isTimedOut = false;

  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal?.aborted) {
    controller.abort(callerSignal.reason);
  } else if (callerSignal) {
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timer = setTimeout(() => {
    isTimedOut = true;
    controller.abort(new Error('REQUEST_TIMEOUT'));
  }, Math.max(1_000, timeoutMs));

  return {
    signal: controller.signal,
    timedOut: () => isTimedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    },
  };
}

export function buildOpenAICompatibleMessages(input: AIProviderGenerateInput) {
  const sysText =
    (input.jsonMode || input.responseSchema) &&
    !input.systemInstruction.toLowerCase().includes('json')
      ? `${input.systemInstruction}\n\nDevuelve estrictamente JSON válido.`
      : input.systemInstruction;

  const messages: Array<Record<string, unknown>> = [{ role: 'system', content: sysText }];

  if (input.history && input.history.length > 0) {
    for (const item of input.history) {
      if (!item.content.trim()) continue;
      messages.push({ role: item.role, content: item.content });
    }
  }

  const contentParts: Array<Record<string, unknown>> = [];
  if (input.documents && input.documents.length > 0) {
    for (const doc of input.documents) {
      if (doc.dataBase64 && doc.mimeType.startsWith('image/')) {
        contentParts.push({
          type: 'image_url',
          image_url: {
            url: `data:${doc.mimeType};base64,${doc.dataBase64}`,
          },
        });
      } else if (doc.extractedText.trim()) {
        contentParts.push({
          type: 'text',
          text: `[Contenido de ${doc.fileName}]\n${doc.extractedText.slice(0, 40000)}`,
        });
      } else {
        contentParts.push({
          type: 'text',
          text: `[Documento adjunto: ${doc.fileName} (${doc.mimeType})]`,
        });
      }
    }
  }

  // If there are no image parts, plain string content is maximally compatible across Groq/Cerebras/Mistral/Cloudflare
  const hasImages = contentParts.some((p) => p.type === 'image_url');
  if (!hasImages) {
    const joinedText = [
      ...contentParts.map((p) => String(p.text || '')).filter(Boolean),
      input.prompt,
    ].join('\n\n');
    messages.push({ role: 'user', content: joinedText });
  } else {
    contentParts.push({ type: 'text', text: input.prompt });
    messages.push({ role: 'user', content: contentParts });
  }

  return messages;
}

export class OpenAICompatibleProvider implements AIProviderAdapter {
  readonly providerKey: AIProviderKey;
  private readonly options: OpenAICompatibleOptions;

  constructor(options: OpenAICompatibleOptions) {
    this.providerKey = options.providerKey;
    this.options = options;
  }

  isConfigured(): boolean {
    if (this.options.isConfiguredFn) return this.options.isConfiguredFn();
    return Boolean((process.env[this.options.envKeyName] || '').trim());
  }

  private makeError(
    message: string,
    code: string,
    opts: { httpStatus?: number; retryable?: boolean; retryAfterMs?: number } = {}
  ): AIProviderError {
    const err = new Error(message) as AIProviderError;
    err.code = code;
    err.httpStatus = opts.httpStatus;
    err.retryable = Boolean(opts.retryable);
    err.retryAfterMs = opts.retryAfterMs;
    err.providerKey = this.providerKey;
    return err;
  }

  private parseRetryAfterMs(headerVal: string | null): number | undefined {
    if (!headerVal) return undefined;
    const secs = Number(headerVal);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(10_000, Math.round(secs * 1000));
    }
    const ts = Date.parse(headerVal);
    if (Number.isFinite(ts)) {
      const diff = ts - Date.now();
      if (diff > 0) return Math.min(10_000, diff);
    }
    return undefined;
  }

  private getApiKey(): string {
    const key = this.options.resolveApiKey
      ? this.options.resolveApiKey()
      : (process.env[this.options.envKeyName] || '').trim();
    if (!key) {
      throw this.makeError(
        `${this.options.displayName} no está configurado en el servidor (falta ${this.options.envKeyName}).`,
        'PROVIDER_NOT_CONFIGURED',
        { retryable: false }
      );
    }
    return key;
  }

  private classifyHttpError(
    status: number,
    rawMessage?: string,
    retryAfterMs?: number,
    errorCode?: string
  ): AIProviderError {
    const name = this.options.displayName;
    const codeLower = (errorCode || '').toLowerCase();
    const msgLower = (rawMessage || '').toLowerCase();

    if (
      status === 401 ||
      status === 403 ||
      codeLower === 'invalid_api_key' ||
      msgLower.includes('invalid api key')
    ) {
      return this.makeError(
        rawMessage || `Credenciales de ${name} inválidas o sin permisos.`,
        'PROVIDER_AUTH_ERROR',
        { httpStatus: status, retryable: false }
      );
    }
    if (
      status === 404 ||
      codeLower === 'model_not_found' ||
      codeLower === 'model_decommissioned' ||
      msgLower.includes('does not exist') ||
      msgLower.includes('model_not_found') ||
      msgLower.includes('decommissioned') ||
      msgLower.includes('unknown model') ||
      msgLower.includes('model not found')
    ) {
      return this.makeError(
        rawMessage || `El modelo solicitado no existe o no está disponible en ${name}.`,
        'MODEL_UNAVAILABLE',
        { httpStatus: status, retryable: false }
      );
    }
    if (status === 429 || codeLower === 'rate_limit_exceeded') {
      return this.makeError(
        rawMessage || `${name} ha alcanzado el límite temporal de peticiones (429).`,
        'PROVIDER_RATE_LIMIT',
        { httpStatus: 429, retryable: true, retryAfterMs }
      );
    }
    if (status === 408 || status === 504) {
      return this.makeError(
        rawMessage || `Tiempo de espera agotado al consultar ${name}.`,
        'PROVIDER_TIMEOUT',
        { httpStatus: status, retryable: true }
      );
    }
    if (status >= 500) {
      return this.makeError(
        rawMessage || `${name} no disponible temporalmente (HTTP ${status}).`,
        'PROVIDER_UNAVAILABLE',
        { httpStatus: status, retryable: true }
      );
    }
    return this.makeError(
      rawMessage || `Error HTTP ${status} al consultar ${name}.`,
      'PROVIDER_ERROR',
      { httpStatus: status, retryable: false }
    );
  }

  private normalizeError(
    err: unknown,
    abortedByCaller?: boolean,
    timedOut?: boolean
  ): AIProviderError {
    if (timedOut) {
      return this.makeError(
        `Tiempo de espera agotado al conectar con ${this.options.displayName}.`,
        'PROVIDER_TIMEOUT',
        { retryable: true }
      );
    }
    if (abortedByCaller || (err instanceof Error && err.name === 'AbortError')) {
      return this.makeError('Generación detenida por el usuario.', 'ABORTED', {
        retryable: false,
      });
    }
    if (err && typeof err === 'object' && 'code' in err && 'providerKey' in err) {
      return err as AIProviderError;
    }
    const msg =
      err instanceof Error
        ? err.message
        : String(err || `Error de red en ${this.options.displayName}`);
    const lower = msg.toLowerCase();
    if (lower.includes('timeout') || lower.includes('timed out')) {
      return this.makeError(
        `Tiempo de espera agotado al conectar con ${this.options.displayName}.`,
        'PROVIDER_TIMEOUT',
        { retryable: true }
      );
    }
    return this.makeError(msg, 'PROVIDER_UNAVAILABLE', { retryable: true });
  }

  async generateText(input: AIProviderGenerateInput): Promise<AIProviderResult> {
    const apiKey = this.getApiKey();
    const endpoint = this.options.resolveEndpoint();
    const payload: Record<string, unknown> = {
      model: input.modelKey,
      messages: buildOpenAICompatibleMessages(input),
      max_tokens: input.maxOutputTokens || 4096,
    };

    const supportsJson = this.options.supportsJsonMode !== false;
    if (supportsJson && (input.jsonMode || input.responseSchema)) {
      payload.response_format = { type: 'json_object' };
    }

    const finalPayload = this.options.transformPayload
      ? this.options.transformPayload(payload, input)
      : payload;

    const { signal, timedOut, cleanup } = combineAbortAndTimeout(
      input.signal,
      this.options.timeoutMs || 60_000
    );

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...(this.options.extraHeaders ? this.options.extraHeaders() : {}),
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(finalPayload),
        signal,
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: { message?: string; code?: string };
        errors?: Array<{ message?: string; code?: string }>;
        choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };

      if (!res.ok) {
        const msg = data.error?.message || data.errors?.[0]?.message;
        const errCode = data.error?.code || data.errors?.[0]?.code;
        const retryAfterMs = this.parseRetryAfterMs(res.headers.get('retry-after'));
        throw this.classifyHttpError(res.status, msg, retryAfterMs, errCode);
      }

      return {
        text: String(data.choices?.[0]?.message?.content || ''),
        inputTokens: Number(data.usage?.prompt_tokens || 0),
        outputTokens: Number(data.usage?.completion_tokens || 0),
        finishReason: data.choices?.[0]?.finish_reason,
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
    const apiKey = this.getApiKey();
    const endpoint = this.options.resolveEndpoint();
    const payload: Record<string, unknown> = {
      model: input.modelKey,
      messages: buildOpenAICompatibleMessages(input),
      max_tokens: input.maxOutputTokens || 4096,
      stream: true,
    };

    if (this.options.includeStreamUsage !== false) {
      payload.stream_options = { include_usage: true };
    }

    const supportsJson = this.options.supportsJsonMode !== false;
    if (supportsJson && (input.jsonMode || input.responseSchema)) {
      payload.response_format = { type: 'json_object' };
    }

    const finalPayload = this.options.transformPayload
      ? this.options.transformPayload(payload, input)
      : payload;

    const { signal, timedOut, cleanup } = combineAbortAndTimeout(
      input.signal,
      this.options.timeoutMs || 60_000
    );

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...(this.options.extraHeaders ? this.options.extraHeaders() : {}),
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(finalPayload),
        signal,
      });

      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: { message?: string; code?: string };
          errors?: Array<{ message?: string; code?: string }>;
        };
        const msg = data.error?.message || data.errors?.[0]?.message;
        const errCode = data.error?.code || data.errors?.[0]?.code;
        const retryAfterMs = this.parseRetryAfterMs(res.headers.get('retry-after'));
        throw this.classifyHttpError(res.status, msg, retryAfterMs, errCode);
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
          if (jsonPart === '[DONE]') continue;
          try {
            const parsed = JSON.parse(jsonPart) as {
              choices?: Array<{ delta?: { content?: string }; finish_reason?: string }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number };
            };
            const delta = parsed.choices?.[0]?.delta?.content || '';
            if (delta) {
              fullText += delta;
              onDelta(delta);
            }
            if (parsed.choices?.[0]?.finish_reason) {
              finishReason = parsed.choices[0].finish_reason;
            }
            if (parsed.usage) {
              inputTokens = Number(parsed.usage.prompt_tokens || inputTokens);
              outputTokens = Number(parsed.usage.completion_tokens || outputTokens);
            }
          } catch {
            // skip malformed SSE frame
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
