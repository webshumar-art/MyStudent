import { GoogleGenAI, ThinkingLevel, type Content, type Part } from '@google/genai';
import type {
  AIProviderAdapter,
  AIProviderGenerateInput,
  AIProviderResult,
  ThinkingEffort,
} from '../types.ts';

function isGemini4Model(modelKey: string): boolean {
  return modelKey.startsWith('gemini-4');
}

function mapThinkingLevel(effort?: ThinkingEffort): ThinkingLevel {
  switch (effort) {
    case 'high':
      return ThinkingLevel.HIGH;
    case 'medium':
      return ThinkingLevel.MEDIUM;
    case 'low':
    default:
      return ThinkingLevel.LOW;
  }
}

function getClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error(
      'El servicio Gemini no está configurado en el servidor (falta GEMINI_API_KEY).'
    ) as Error & { code?: string };
    err.code = 'PROVIDER_NOT_CONFIGURED';
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildContents(input: AIProviderGenerateInput): Content[] {
  const contents: Content[] = [];

  if (input.history && input.history.length > 0) {
    for (const item of input.history) {
      if (!item.content.trim()) continue;
      contents.push({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.content }],
      });
    }
  }

  const userParts: Part[] = [];

  if (input.documents && input.documents.length > 0) {
    for (const doc of input.documents) {
      if (
        doc.dataBase64 &&
        (doc.mimeType === 'application/pdf' || doc.mimeType.startsWith('image/'))
      ) {
        userParts.push({
          inlineData: {
            mimeType: doc.mimeType,
            data: doc.dataBase64,
          },
        });
        userParts.push({
          text: `[Archivo adjunto: ${doc.fileName} (${doc.mimeType})]`,
        });
      } else if (doc.extractedText.trim()) {
        userParts.push({
          text: `[Contenido extraído de ${doc.fileName}]\n${doc.extractedText.slice(0, 45000)}`,
        });
      }
    }
  }

  userParts.push({ text: input.prompt });

  contents.push({
    role: 'user',
    parts: userParts,
  });

  return contents;
}

function buildConfig(input: AIProviderGenerateInput): Record<string, unknown> {
  const config: Record<string, unknown> = {
    systemInstruction: input.systemInstruction,
  };

  if (input.maxOutputTokens && input.maxOutputTokens > 0) {
    config.maxOutputTokens = input.maxOutputTokens;
  }

  if (input.jsonMode || input.responseSchema) {
    config.responseMimeType = 'application/json';
    if (input.responseSchema) {
      config.responseSchema = input.responseSchema;
    }
  }

  // Gemini 4 models require thinkingLevel instead of deprecated thinkingBudget / temperature / topP
  if (isGemini4Model(input.modelKey) && input.supportsThinking !== false) {
    config.thinkingConfig = {
      thinkingLevel: mapThinkingLevel(input.thinkingEffort),
    };
  }

  if (input.signal) {
    config.abortSignal = input.signal;
  }

  return config;
}

function normalizeGeminiError(error: unknown): Error & { code?: string; retryable?: boolean } {
  const rawMessage = error instanceof Error ? error.message : String(error || 'Error Gemini');
  const lower = rawMessage.toLowerCase();

  if (
    error instanceof Error &&
    (error.name === 'AbortError' || lower.includes('abort'))
  ) {
    const e = new Error('Generación detenida por el usuario.') as Error & {
      code?: string;
      retryable?: boolean;
    };
    e.code = 'ABORTED';
    e.retryable = false;
    return e;
  }

  if (lower.includes('429') || lower.includes('rate') || lower.includes('quota')) {
    const e = new Error(
      'El proveedor de IA ha alcanzado su límite temporal de peticiones. Inténtalo de nuevo en unos segundos.'
    ) as Error & { code?: string; retryable?: boolean };
    e.code = 'PROVIDER_RATE_LIMIT';
    e.retryable = true;
    return e;
  }

  if (lower.includes('api key') || lower.includes('401') || lower.includes('403')) {
    const e = new Error(
      'La credencial del proveedor Gemini no es válida o no tiene permisos para este modelo.'
    ) as Error & { code?: string; retryable?: boolean };
    e.code = 'PROVIDER_AUTH_ERROR';
    e.retryable = false;
    return e;
  }

  if (lower.includes('billing') || lower.includes('tier') || lower.includes('paid')) {
    const e = new Error(
      'El modelo seleccionado requiere facturación activa en el proveedor.'
    ) as Error & { code?: string; retryable?: boolean };
    e.code = 'MODEL_REQUIRES_BILLING';
    e.retryable = false;
    return e;
  }

  const e = new Error(rawMessage || 'No se pudo completar la generación con Gemini.') as Error & {
    code?: string;
    retryable?: boolean;
  };
  e.code = 'PROVIDER_ERROR';
  e.retryable = lower.includes('503') || lower.includes('timeout') || lower.includes('unavailable');
  return e;
}

export class GeminiProvider implements AIProviderAdapter {
  readonly providerKey = 'gemini' as const;

  isConfigured(): boolean {
    return Boolean((process.env.GEMINI_API_KEY || '').trim());
  }

  async generateText(input: AIProviderGenerateInput): Promise<AIProviderResult> {
    const ai = getClient();
    const contents = buildContents(input);
    const config = buildConfig(input);

    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: input.modelKey,
          contents,
          config: config as never,
        });

        const text = response.text || '';
        const usage = response.usageMetadata;
        return {
          text,
          inputTokens: Number(usage?.promptTokenCount || 0),
          outputTokens: Number(usage?.candidatesTokenCount || 0),
          finishReason: response.candidates?.[0]?.finishReason,
        };
      } catch (err) {
        const normalized = normalizeGeminiError(err);
        lastErr = normalized;
        if (!normalized.retryable || input.signal?.aborted || attempt === 1) {
          throw normalized;
        }
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
    throw lastErr || new Error('Error desconocido en Gemini.');
  }

  async generateStream(
    input: AIProviderGenerateInput,
    onDelta: (delta: string) => void
  ): Promise<AIProviderResult> {
    const ai = getClient();
    const contents = buildContents(input);
    const config = buildConfig(input);

    try {
      const stream = await ai.models.generateContentStream({
        model: input.modelKey,
        contents,
        config: config as never,
      });

      let fullText = '';
      let inputTokens = 0;
      let outputTokens = 0;
      let finishReason: string | undefined;

      for await (const chunk of stream) {
        if (input.signal?.aborted) {
          break;
        }
        const delta = chunk.text || '';
        if (delta) {
          fullText += delta;
          onDelta(delta);
        }
        if (chunk.usageMetadata) {
          inputTokens = Number(chunk.usageMetadata.promptTokenCount || inputTokens);
          outputTokens = Number(chunk.usageMetadata.candidatesTokenCount || outputTokens);
        }
        if (chunk.candidates?.[0]?.finishReason) {
          finishReason = chunk.candidates[0].finishReason;
        }
      }

      return {
        text: fullText,
        inputTokens,
        outputTokens,
        finishReason,
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  }
}
