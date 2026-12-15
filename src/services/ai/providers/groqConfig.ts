export const GROQ_CHAT_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_MODELS_ENDPOINT = 'https://api.groq.com/openai/v1/models';

export const GROQ_ACTIVE_MODELS = {
  fast: 'openai/gpt-oss-20b',
  versatile: 'openai/gpt-oss-120b',
  stt: 'whisper-large-v3-turbo',
} as const;

export const GROQ_RETIRED_MODEL_ALIASES: Record<string, string> = {
  'llama-3.1-8b-instant': GROQ_ACTIVE_MODELS.fast,
  'llama3-8b-8192': GROQ_ACTIVE_MODELS.fast,
  'gemma2-9b-it': GROQ_ACTIVE_MODELS.fast,
  'gemma-7b-it': GROQ_ACTIVE_MODELS.fast,
  'llama-3.2-11b-text-preview': GROQ_ACTIVE_MODELS.fast,
  'llama-3.2-3b-preview': GROQ_ACTIVE_MODELS.fast,
  'llama-3.2-1b-preview': GROQ_ACTIVE_MODELS.fast,
  'llama-3.3-70b-versatile': GROQ_ACTIVE_MODELS.versatile,
  'llama-3.1-70b-versatile': GROQ_ACTIVE_MODELS.versatile,
  'llama3-70b-8192': GROQ_ACTIVE_MODELS.versatile,
  'llama-3.2-90b-text-preview': GROQ_ACTIVE_MODELS.versatile,
  'mixtral-8x7b-32768': GROQ_ACTIVE_MODELS.versatile,
};

export interface GroqConfig {
  apiKey: string;
  endpoint: string;
  modelsEndpoint: string;
  fastModel: string;
  versatileModel: string;
  defaultModel: string;
  timeoutMs: number;
}

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().replace(/^['"]|['"]$/g, '').trim();
}

export function isRetiredGroqModel(modelKey: string): boolean {
  return Boolean(GROQ_RETIRED_MODEL_ALIASES[modelKey.trim().toLowerCase()]);
}

export function resolveGroqModelKey(requestedModel?: string | null): string {
  const envDefault = cleanEnvValue(process.env.GROQ_MODEL);
  const envFast = cleanEnvValue(process.env.GROQ_FAST_MODEL) || GROQ_ACTIVE_MODELS.fast;
  const envSmart = cleanEnvValue(process.env.GROQ_SMART_MODEL) || GROQ_ACTIVE_MODELS.versatile;

  const raw = cleanEnvValue(requestedModel || '') || envDefault || envFast;
  const lower = raw.toLowerCase();

  if (GROQ_RETIRED_MODEL_ALIASES[lower]) {
    const mapped = GROQ_RETIRED_MODEL_ALIASES[lower];
    if (mapped === GROQ_ACTIVE_MODELS.versatile) return envSmart;
    return envDefault || envFast;
  }

  return raw;
}

export function getGroqConfig(): GroqConfig {
  const fastModel = resolveGroqModelKey(cleanEnvValue(process.env.GROQ_FAST_MODEL) || GROQ_ACTIVE_MODELS.fast);
  const versatileModel = resolveGroqModelKey(
    cleanEnvValue(process.env.GROQ_SMART_MODEL) || GROQ_ACTIVE_MODELS.versatile
  );
  const defaultModel = resolveGroqModelKey(cleanEnvValue(process.env.GROQ_MODEL) || fastModel);
  const baseUrl = cleanEnvValue(process.env.GROQ_BASE_URL).replace(/\/+$/, '');
  const parsedTimeout = Number(process.env.GROQ_TIMEOUT_MS || 45_000);

  return {
    apiKey: cleanEnvValue(process.env.GROQ_API_KEY),
    endpoint: baseUrl ? `${baseUrl}/openai/v1/chat/completions` : GROQ_CHAT_ENDPOINT,
    modelsEndpoint: baseUrl ? `${baseUrl}/openai/v1/models` : GROQ_MODELS_ENDPOINT,
    fastModel,
    versatileModel,
    defaultModel,
    timeoutMs: Number.isFinite(parsedTimeout) && parsedTimeout >= 5_000 ? parsedTimeout : 45_000,
  };
}

export function isGroqModelError(status: number, errorCode?: string, message?: string): boolean {
  const codeLower = (errorCode || '').toLowerCase();
  const msgLower = (message || '').toLowerCase();
  if (status === 404) return true;
  if (codeLower === 'model_not_found' || codeLower === 'model_decommissioned') return true;
  return (
    msgLower.includes('does not exist') ||
    msgLower.includes('model_not_found') ||
    msgLower.includes('decommissioned') ||
    msgLower.includes('unknown model') ||
    msgLower.includes('model not found')
  );
}
