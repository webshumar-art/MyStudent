import type { AIProviderError, AIProviderGenerateInput, AIProviderResult } from '../types.ts';
import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.ts';
import {
  getGroqConfig,
  GROQ_ACTIVE_MODELS,
  resolveGroqModelKey,
} from './groqConfig.ts';

export class GroqProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerKey: 'groq',
      displayName: 'Groq',
      envKeyName: 'GROQ_API_KEY',
      resolveApiKey: () => getGroqConfig().apiKey,
      isConfiguredFn: () => Boolean(getGroqConfig().apiKey),
      resolveEndpoint: () => getGroqConfig().endpoint,
      timeoutMs: getGroqConfig().timeoutMs,
      includeStreamUsage: true,
      supportsJsonMode: true,
      transformPayload: (payload, input) => {
        const resolvedModel = resolveGroqModelKey(input.modelKey);
        const next: Record<string, unknown> = {
          ...payload,
          model: resolvedModel,
        };
        if (resolvedModel.startsWith('openai/gpt-oss-')) {
          next.reasoning_effort =
            input.jsonMode || input.responseSchema ? 'low' : input.thinkingEffort || 'low';
        }
        return next;
      },
    });
  }

  private getSafeFallbackModel(failedModel: string): string | null {
    const cfg = getGroqConfig();
    const candidates = [cfg.defaultModel, cfg.fastModel, GROQ_ACTIVE_MODELS.fast];
    for (const candidate of candidates) {
      if (candidate && candidate !== failedModel) return candidate;
    }
    return null;
  }

  override async generateText(input: AIProviderGenerateInput): Promise<AIProviderResult> {
    const normalizedInput: AIProviderGenerateInput = {
      ...input,
      modelKey: resolveGroqModelKey(input.modelKey),
    };
    try {
      return await super.generateText(normalizedInput);
    } catch (err) {
      const code = (err as AIProviderError)?.code;
      if (code === 'MODEL_UNAVAILABLE') {
        const fallbackModel = this.getSafeFallbackModel(normalizedInput.modelKey);
        if (fallbackModel) {
          return super.generateText({
            ...normalizedInput,
            modelKey: fallbackModel,
          });
        }
      }
      throw err;
    }
  }

  override async generateStream(
    input: AIProviderGenerateInput,
    onDelta: (delta: string) => void
  ): Promise<AIProviderResult> {
    const normalizedInput: AIProviderGenerateInput = {
      ...input,
      modelKey: resolveGroqModelKey(input.modelKey),
    };
    let emitted = false;
    const trackedOnDelta = (delta: string) => {
      if (delta) emitted = true;
      onDelta(delta);
    };
    try {
      return await super.generateStream(normalizedInput, trackedOnDelta);
    } catch (err) {
      const code = (err as AIProviderError)?.code;
      if (!emitted && code === 'MODEL_UNAVAILABLE') {
        const fallbackModel = this.getSafeFallbackModel(normalizedInput.modelKey);
        if (fallbackModel) {
          return super.generateStream(
            {
              ...normalizedInput,
              modelKey: fallbackModel,
            },
            trackedOnDelta
          );
        }
      }
      throw err;
    }
  }
}

export async function discoverGroqModels(): Promise<Array<{ id: string; ownedBy: string }>> {
  const cfg = getGroqConfig();
  if (!cfg.apiKey) {
    throw new Error('GROQ_API_KEY no está configurada en el servidor.');
  }
  const res = await fetch(cfg.modelsEndpoint, {
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
    },
  });
  if (!res.ok) {
    throw new Error(`Error consultando modelos de Groq (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as {
    data?: Array<{ id?: string; owned_by?: string; active?: boolean }>;
  };
  return (data.data || [])
    .filter((m) => m.id && m.active !== false && !m.id.startsWith('whisper-'))
    .map((m) => ({ id: String(m.id), ownedBy: String(m.owned_by || 'groq') }));
}
