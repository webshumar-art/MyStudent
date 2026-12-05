import { GoogleGenAI, ThinkingLevel, type Content, type Part } from '@google/genai';
import type {
  AIProviderAdapter,
  AIProviderError,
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

function makeGeminiError(
  message: string,
  code: string,
  options: { httpStatus?: number; retryable?: boolean } = {}
): AIProviderError {
  const err = new Error(message) as AIProviderError;
  err.code = code;
  err.httpStatus = options.httpStatus;
  err.retryable = Boolean(options.retryable);
  err.providerKey = 'gemini';
  return err;
}

function getClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw makeGeminiError(
      'El servicio Gemini no está configurado en el servidor (falta GEMINI_API_KEY).',
      'PROVIDER_NOT_CONFIGURED',
      { retryable: false }
    );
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

function normalizeGeminiError(error: unknown, abortedByCaller?: boolean): AIProviderError {
  if (abortedByCaller) {
    return makeGeminiError('Generación detenida por el usuario.', 'ABORTED', { retryable: false });
  }
  if (error && typeof error === 'object' && 'providerKey' in error && 'code' in error) {
    return error as AIProviderError;
  }

  const rawMessage = error instanceof Error ? error.message : String(error || 'Error Gemini');
  const lower = rawMessage.toLowerCase();

  if (error instanceof Error && (error.name === 'AbortError' || lower.includes('abort'))) {
    return makeGeminiError('Generación detenida por el usuario.', 'ABORTED', { retryable: false });
  }

  if (lower.includes('429') || lower.includes('rate') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return makeGeminiError(
      'El proveedor de IA ha alcanzado su límite temporal de peticiones. Inténtalo de nuevo en unos segundos.',
      'PROVIDER_RATE_LIMIT',
      { httpStatus: 429, retryable: true }
    );
  }

  if (lower.includes('api key') || lower.includes('401') || lower.includes('403') || lower.includes('permission_denied')) {
    return makeGeminiError(
      'La credencial del proveedor Gemini no es válida o no tiene permisos para este modelo.',
      'PROVIDER_AUTH_ERROR',
      { httpStatus: 403, retryable: false }
    );
  }

  if (lower.includes('billing') || lower.includes('tier') || lower.includes('paid')) {
    return makeGeminiError(
      'El modelo seleccionado requiere facturación activa en el proveedor.',
      'MODEL_REQUIRES_BILLING',
      { retryable: false }
    );
  }

  if (lower.includes('503') || lower.includes('502') || lower.includes('500') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return makeGeminiError(
      'El servicio de Gemini está saturado o no disponible temporalmente.',
      'PROVIDER_UNAVAILABLE',
      { httpStatus: 503, retryable: true }
    );
  }

  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('deadline')) {
    return makeGeminiError(
      'Tiempo de espera agotado al consultar Gemini.',
      'PROVIDER_TIMEOUT',
      { httpStatus: 504, retryable: true }
    );
  }

  if (lower.includes('404') || lower.includes('not_found') || lower.includes('not found')) {
    return makeGeminiError(
      'El modelo solicitado no está disponible en este momento.',
      'MODEL_UNAVAILABLE',
      { httpStatus: 404, retryable: false }
    );
  }

  return makeGeminiError(
    rawMessage || 'No se pudo completar la generación con Gemini.',
    'PROVIDER_ERROR',
    { retryable: false }
  );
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
      throw normalizeGeminiError(err, input.signal?.aborted);
    }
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
      throw normalizeGeminiError(err, input.signal?.aborted);
    }
  }
}
