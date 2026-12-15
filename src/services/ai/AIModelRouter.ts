import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { aiModelConfig, aiOperationConfig, aiProviderConfig } from '../../db/schema.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';
import { canUseProvider, getAllProviderHealthSnapshots } from './AIHealthMonitor.ts';
import { AnthropicProvider } from './providers/AnthropicProvider.ts';
import { CerebrasProvider } from './providers/CerebrasProvider.ts';
import { CloudflareProvider } from './providers/CloudflareProvider.ts';
import { GeminiProvider } from './providers/GeminiProvider.ts';
import { GroqProvider } from './providers/GroqProvider.ts';
import {
  getGroqConfig,
  GROQ_ACTIVE_MODELS,
  GROQ_RETIRED_MODEL_ALIASES,
  isRetiredGroqModel,
  resolveGroqModelKey,
} from './providers/groqConfig.ts';
import { MistralProvider } from './providers/MistralProvider.ts';
import {
  ensureOllamaConfigLoaded,
  getSanitizedOllamaConfig,
  OllamaProvider,
  testOllamaConnection,
} from './providers/OllamaProvider.ts';
import { OpenAIProvider } from './providers/OpenAIProvider.ts';
import { OpenRouterProvider } from './providers/OpenRouterProvider.ts';
import {
  ALL_AI_PROVIDER_KEYS,
  type AICircuitState,
  type AIOperationKey,
  type AIProviderAdapter,
  type AIProviderKey,
  type AIProviderTestResult,
  type ResolvedDocumentInput,
} from './types.ts';

const geminiProvider = new GeminiProvider();
const openaiProvider = new OpenAIProvider();
const groqProvider = new GroqProvider();
const cerebrasProvider = new CerebrasProvider();
const anthropicProvider = new AnthropicProvider();
const mistralProvider = new MistralProvider();
const cloudflareProvider = new CloudflareProvider();
const openrouterProvider = new OpenRouterProvider();
const ollamaProvider = new OllamaProvider();

const adapters: Record<AIProviderKey, AIProviderAdapter> = {
  gemini: geminiProvider,
  openai: openaiProvider,
  groq: groqProvider,
  cerebras: cerebrasProvider,
  anthropic: anthropicProvider,
  mistral: mistralProvider,
  cloudflare: cloudflareProvider,
  openrouter: openrouterProvider,
  ollama: ollamaProvider,
};

export interface RoutedModelSelection {
  adapter: AIProviderAdapter;
  providerKey: AIProviderKey;
  model: typeof aiModelConfig.$inferSelect;
  operation: typeof aiOperationConfig.$inferSelect;
  circuitState?: AICircuitState;
  matchReason?: string;
}

const PROVIDER_SEED_CATALOG: Array<{
  providerKey: AIProviderKey;
  displayName: string;
  enabled: boolean;
  priority: number;
  privacyNotice: string;
}> = [
  {
    providerKey: 'gemini',
    displayName: 'Google Gemini',
    enabled: true,
    priority: 1,
    privacyNotice: 'Solo se envía el contexto estrictamente necesario para la consulta.',
  },
  {
    providerKey: 'openai',
    displayName: 'OpenAI',
    enabled: true,
    priority: 2,
    privacyNotice: 'Proveedor secundario/fallback activado cuando OPENAI_API_KEY está configurada.',
  },
  {
    providerKey: 'groq',
    displayName: 'Groq',
    enabled: true,
    priority: 3,
    privacyNotice: 'Inferencia ultrarrápida OpenAI-compatible mediante GROQ_API_KEY.',
  },
  {
    providerKey: 'cerebras',
    displayName: 'Cerebras',
    enabled: true,
    priority: 4,
    privacyNotice: 'Inferencia de alta velocidad mediante CEREBRAS_API_KEY.',
  },
  {
    providerKey: 'anthropic',
    displayName: 'Anthropic Claude',
    enabled: true,
    priority: 5,
    privacyNotice: 'Modelos Claude nativos mediante ANTHROPIC_API_KEY.',
  },
  {
    providerKey: 'mistral',
    displayName: 'Mistral AI',
    enabled: true,
    priority: 6,
    privacyNotice: 'Modelos europeos Mistral mediante MISTRAL_API_KEY.',
  },
  {
    providerKey: 'cloudflare',
    displayName: 'Cloudflare Workers AI',
    enabled: true,
    priority: 7,
    privacyNotice: 'Inferencia edge mediante CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID.',
  },
  {
    providerKey: 'openrouter',
    displayName: 'OpenRouter',
    enabled: true,
    priority: 8,
    privacyNotice: 'Enrutador unificado multimodelo mediante OPENROUTER_API_KEY.',
  },
  {
    providerKey: 'ollama',
    displayName: 'Ollama (Local / Remoto)',
    enabled: true,
    priority: 9,
    privacyNotice: 'Servidor propio o local Ollama sin envío a terceros comerciales.',
  },
];

// Existing OpenAI models with verified rates + multi-provider baseline models ($0 unverified/local until Admin updates rates)
const MULTI_PROVIDER_FALLBACK_MODELS: Array<typeof aiModelConfig.$inferInsert> = [
  {
    modelKey: 'gpt-4.1-mini',
    providerKey: 'openai',
    displayName: 'GPT-4.1 Mini',
    tier: 'STANDARD',
    supportsVision: true,
    supportsPdf: false,
    supportsThinking: false,
    inputCostPer1mUsd: 0.4,
    outputCostPer1mUsd: 1.6,
    maxInputTokens: 1000000,
    maxOutputTokens: 16384,
    isDefault: false,
    enabled: true,
    notes: 'Fallback rápido multimodal OpenAI (texto/imagen/JSON)',
  },
  {
    modelKey: 'gpt-4.1-nano',
    providerKey: 'openai',
    displayName: 'GPT-4.1 Nano',
    tier: 'ECONOMY',
    supportsVision: true,
    supportsPdf: false,
    supportsThinking: false,
    inputCostPer1mUsd: 0.1,
    outputCostPer1mUsd: 0.4,
    maxInputTokens: 1000000,
    maxOutputTokens: 8192,
    isDefault: false,
    enabled: true,
    notes: 'Modelo económico de baja latencia OpenAI',
  },
  {
    modelKey: 'gpt-4o-mini',
    providerKey: 'openai',
    displayName: 'GPT-4o Mini',
    tier: 'ECONOMY',
    supportsVision: true,
    supportsPdf: false,
    supportsThinking: false,
    inputCostPer1mUsd: 0.15,
    outputCostPer1mUsd: 0.6,
    maxInputTokens: 128000,
    maxOutputTokens: 16384,
    isDefault: false,
    enabled: true,
    notes: 'Modelo compacto multimodal OpenAI',
  },
  {
    modelKey: GROQ_ACTIVE_MODELS.versatile,
    providerKey: 'groq',
    displayName: 'GPT-OSS 120B (Groq)',
    tier: 'STANDARD',
    supportsVision: false,
    supportsPdf: false,
    supportsThinking: true,
    inputCostPer1mUsd: 0.15,
    outputCostPer1mUsd: 0.75,
    maxInputTokens: 131072,
    maxOutputTokens: 32768,
    isDefault: false,
    enabled: true,
    notes: 'Modelo de producción activo en Groq (reemplazo oficial de llama-3.3-70b-versatile)',
  },
  {
    modelKey: GROQ_ACTIVE_MODELS.fast,
    providerKey: 'groq',
    displayName: 'GPT-OSS 20B (Groq)',
    tier: 'ECONOMY',
    supportsVision: false,
    supportsPdf: false,
    supportsThinking: true,
    inputCostPer1mUsd: 0.1,
    outputCostPer1mUsd: 0.5,
    maxInputTokens: 131072,
    maxOutputTokens: 16384,
    isDefault: false,
    enabled: true,
    notes: 'Modelo rápido de producción activo en Groq (reemplazo oficial de llama-3.1-8b-instant)',
  },
  {
    modelKey: 'llama-3.3-70b',
    providerKey: 'cerebras',
    displayName: 'Llama 3.3 70B (Cerebras)',
    tier: 'STANDARD',
    supportsVision: false,
    supportsPdf: false,
    supportsThinking: false,
    inputCostPer1mUsd: 0,
    outputCostPer1mUsd: 0,
    maxInputTokens: 128000,
    maxOutputTokens: 8192,
    isDefault: false,
    enabled: true,
    notes: 'Tarifa pendiente de calibración manual en Admin (Cerebras)',
  },
  {
    modelKey: 'claude-3-5-haiku-latest',
    providerKey: 'anthropic',
    displayName: 'Claude 3.5 Haiku',
    tier: 'ECONOMY',
    supportsVision: true,
    supportsPdf: false,
    supportsThinking: false,
    inputCostPer1mUsd: 0,
    outputCostPer1mUsd: 0,
    maxInputTokens: 200000,
    maxOutputTokens: 8192,
    isDefault: false,
    enabled: true,
    notes: 'Tarifa pendiente de calibración manual en Admin (Anthropic)',
  },
  {
    modelKey: 'claude-3-7-sonnet-latest',
    providerKey: 'anthropic',
    displayName: 'Claude 3.7 Sonnet',
    tier: 'ADVANCED',
    supportsVision: true,
    supportsPdf: false,
    supportsThinking: true,
    inputCostPer1mUsd: 0,
    outputCostPer1mUsd: 0,
    maxInputTokens: 200000,
    maxOutputTokens: 16384,
    isDefault: false,
    enabled: true,
    notes: 'Tarifa pendiente de calibración manual en Admin (Anthropic)',
  },
  {
    modelKey: 'mistral-small-latest',
    providerKey: 'mistral',
    displayName: 'Mistral Small Latest',
    tier: 'ECONOMY',
    supportsVision: false,
    supportsPdf: false,
    supportsThinking: false,
    inputCostPer1mUsd: 0,
    outputCostPer1mUsd: 0,
    maxInputTokens: 128000,
    maxOutputTokens: 8192,
    isDefault: false,
    enabled: true,
    notes: 'Tarifa pendiente de calibración manual en Admin (Mistral)',
  },
  {
    modelKey: 'mistral-large-latest',
    providerKey: 'mistral',
    displayName: 'Mistral Large Latest',
    tier: 'ADVANCED',
    supportsVision: false,
    supportsPdf: false,
    supportsThinking: false,
    inputCostPer1mUsd: 0,
    outputCostPer1mUsd: 0,
    maxInputTokens: 128000,
    maxOutputTokens: 8192,
    isDefault: false,
    enabled: true,
    notes: 'Tarifa pendiente de calibración manual en Admin (Mistral)',
  },
  {
    modelKey: '@cf/meta/llama-3.1-8b-instruct',
    providerKey: 'cloudflare',
    displayName: 'Llama 3.1 8B Instruct (Workers AI)',
    tier: 'ECONOMY',
    supportsVision: false,
    supportsPdf: false,
    supportsThinking: false,
    inputCostPer1mUsd: 0,
    outputCostPer1mUsd: 0,
    maxInputTokens: 32000,
    maxOutputTokens: 4096,
    isDefault: false,
    enabled: true,
    notes: 'Tarifa pendiente de calibración manual en Admin (Cloudflare)',
  },
  {
    modelKey: 'openrouter/auto',
    providerKey: 'openrouter',
    displayName: 'OpenRouter Auto',
    tier: 'STANDARD',
    supportsVision: true,
    supportsPdf: false,
    supportsThinking: false,
    inputCostPer1mUsd: 0,
    outputCostPer1mUsd: 0,
    maxInputTokens: 128000,
    maxOutputTokens: 8192,
    isDefault: false,
    enabled: true,
    notes: 'Enrutado dinámico OpenRouter (calibrar coste en Admin)',
  },
  {
    modelKey: 'llama3.2',
    providerKey: 'ollama',
    displayName: 'Llama 3.2 (Ollama)',
    tier: 'ECONOMY',
    supportsVision: false,
    supportsPdf: false,
    supportsThinking: false,
    inputCostPer1mUsd: 0,
    outputCostPer1mUsd: 0,
    maxInputTokens: 64000,
    maxOutputTokens: 4096,
    isDefault: false,
    enabled: true,
    notes: 'Modelo local/remoto Ollama ($0 API externa)',
  },
];

let fallbackSeedChecked = false;

export async function ensureFallbackProvidersAndModelsSeeded() {
  if (fallbackSeedChecked) return;
  fallbackSeedChecked = true;
  try {
    await db
      .insert(aiProviderConfig)
      .values(PROVIDER_SEED_CATALOG)
      .onConflictDoNothing();

    await db.insert(aiModelConfig).values(MULTI_PROVIDER_FALLBACK_MODELS).onConflictDoNothing();

    const retiredGroqKeys = Object.keys(GROQ_RETIRED_MODEL_ALIASES);
    if (retiredGroqKeys.length > 0) {
      await db
        .update(aiModelConfig)
        .set({
          enabled: false,
          isDefault: false,
          notes: 'Modelo retirado por Groq el 16/08/2026; migrado automáticamente a openai/gpt-oss-*',
          updatedAt: new Date(),
        })
        .where(inArray(aiModelConfig.modelKey, retiredGroqKeys));

      for (const [legacyKey, activeKey] of Object.entries(GROQ_RETIRED_MODEL_ALIASES)) {
        await db
          .update(aiOperationConfig)
          .set({ recommendedModelKey: activeKey, updatedAt: new Date() })
          .where(eq(aiOperationConfig.recommendedModelKey, legacyKey));
        await db
          .update(aiOperationConfig)
          .set({ fallbackModelKey: activeKey, updatedAt: new Date() })
          .where(eq(aiOperationConfig.fallbackModelKey, legacyKey));
      }
    }

    await db
      .insert(aiOperationConfig)
      .values({
        operationKey: 'voice_turn',
        displayName: 'MyStudent Voice Mode (Turno de voz)',
        description: 'Conversación por voz en tiempo real y fallback STT/TTS contextual',
        enabled: true,
        creditCost: 1,
        recommendedModelKey: 'gemini-4-hydrogen',
        fallbackModelKey: GROQ_ACTIVE_MODELS.fast,
        maxInputTokens: 12000,
        maxOutputTokens: 2048,
        rateLimitPerMin: 25,
      })
      .onConflictDoNothing();
  } catch {
    // non-fatal if DB offline or read-only
  }
}

export function getProviderKeyPresence(): Record<AIProviderKey, boolean> {
  return {
    gemini: geminiProvider.isConfigured(),
    openai: openaiProvider.isConfigured(),
    groq: groqProvider.isConfigured(),
    cerebras: cerebrasProvider.isConfigured(),
    anthropic: anthropicProvider.isConfigured(),
    mistral: mistralProvider.isConfigured(),
    cloudflare: cloudflareProvider.isConfigured(),
    openrouter: openrouterProvider.isConfigured(),
    ollama: ollamaProvider.isConfigured(),
  };
}

export function getAdapterForProvider(providerKey: AIProviderKey): AIProviderAdapter {
  return adapters[providerKey];
}

async function selectSafeProviders() {
  return db
    .select({
      providerKey: aiProviderConfig.providerKey,
      displayName: aiProviderConfig.displayName,
      enabled: aiProviderConfig.enabled,
      priority: aiProviderConfig.priority,
      privacyNotice: aiProviderConfig.privacyNotice,
      updatedAt: aiProviderConfig.updatedAt,
    })
    .from(aiProviderConfig)
    .orderBy(asc(aiProviderConfig.priority));
}

export async function resolveModelCandidates(params: {
  operationKey: AIOperationKey;
  documents?: ResolvedDocumentInput[];
  allowedModelTiers?: string[];
}): Promise<{
  operation: typeof aiOperationConfig.$inferSelect;
  candidates: RoutedModelSelection[];
}> {
  const schemaStatus = await getSmartStudySchemaStatus();
  await Promise.all([
    ensureFallbackProvidersAndModelsSeeded(),
    ensureOllamaConfigLoaded(schemaStatus.aiMultiProviderConfig),
  ]);

  const [providers, models, operations] = await Promise.all([
    selectSafeProviders(),
    db.select().from(aiModelConfig),
    db.select().from(aiOperationConfig),
  ]);

  const op = operations.find((o) => o.operationKey === params.operationKey);
  if (!op) {
    throw new Error(`Operación de IA desconocida: ${params.operationKey}`);
  }
  if (!op.enabled) {
    const err = new Error(
      `La herramienta "${op.displayName}" está deshabilitada temporalmente por administración.`
    ) as Error & { code?: string };
    err.code = 'OPERATION_DISABLED';
    throw err;
  }

  const providerMap = new Map(providers.map((p) => [p.providerKey, p]));
  const modelMap = new Map(models.map((m) => [m.modelKey, m]));
  const keyPresence = getProviderKeyPresence();
  const allowedTiers =
    params.allowedModelTiers && params.allowedModelTiers.length > 0
      ? new Set(params.allowedModelTiers.map((t) => String(t).toUpperCase()))
      : null;

  const docs = params.documents || [];
  const needsPdf = Boolean(docs.some((d) => d.mimeType === 'application/pdf'));
  const allPdfsHaveExtractedText =
    !needsPdf ||
    docs
      .filter((d) => d.mimeType === 'application/pdf')
      .every((d) => (d.extractedText || '').trim().length > 0);
  const needsVision = Boolean(docs.some((d) => d.mimeType.startsWith('image/')));

  const circuitEntries = await Promise.all(
    ALL_AI_PROVIDER_KEYS.map(async (pk) => [pk, await canUseProvider(pk)] as const)
  );
  const circuitChecks = Object.fromEntries(circuitEntries) as Record<
    AIProviderKey,
    { allowed: boolean; circuitState: AICircuitState }
  >;

  // Sort enabled models by provider priority ascending, then isDefault desc
  const orderedEnabledModels = [...models]
    .filter((m) => m.enabled)
    .sort((a, b) => {
      const pA = providerMap.get(a.providerKey)?.priority ?? 99;
      const pB = providerMap.get(b.providerKey)?.priority ?? 99;
      if (pA !== pB) return pA - pB;
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return a.inputCostPer1mUsd - b.inputCostPer1mUsd;
    });

  const orderedKeysRaw: string[] = [
    op.recommendedModelKey,
    op.fallbackModelKey,
    ...orderedEnabledModels.filter((m) => m.isDefault).map((m) => m.modelKey),
    ...orderedEnabledModels.map((m) => m.modelKey),
  ];

  // Deduplicate keeping priority order
  const uniqueCandidateKeys: string[] = [];
  const seenKeys = new Set<string>();
  for (const key of orderedKeysRaw) {
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    uniqueCandidateKeys.push(key);
  }

  const candidates: RoutedModelSelection[] = [];
  const addedModels = new Set<string>();

  const tryCollect = (options: {
    enforceTier: boolean;
    enforcePdfFlag: boolean;
    allowHalfOpen: boolean;
    reasonTag: string;
  }) => {
    for (const ck of uniqueCandidateKeys) {
      if (addedModels.has(ck)) continue;
      const m = modelMap.get(ck);
      if (!m || !m.enabled) continue;
      const tierUpper = String(m.tier || 'STANDARD').toUpperCase();
      if (options.enforceTier && allowedTiers && !allowedTiers.has(tierUpper)) continue;
      if (!options.enforceTier && allowedTiers && tierUpper === 'ADVANCED') continue;

      const prov = providerMap.get(m.providerKey);
      if (!prov || !prov.enabled) continue;

      const pk = m.providerKey as AIProviderKey;
      if (pk === 'groq' && isRetiredGroqModel(m.modelKey)) continue;
      const adapter = adapters[pk];
      if (!adapter || !keyPresence[pk]) continue;

      const health = circuitChecks[pk];
      if (!health?.allowed) continue;
      if (!options.allowHalfOpen && health.circuitState === 'HALF_OPEN') continue;

      if (needsVision && !m.supportsVision) continue;
      if (options.enforcePdfFlag && needsPdf && !m.supportsPdf) continue;

      addedModels.add(ck);
      candidates.push({
        adapter,
        providerKey: pk,
        model: m,
        operation: op,
        circuitState: health.circuitState,
        matchReason: options.reasonTag,
      });
    }
  };

  // Pass 1: Strict tier + strict capability + CLOSED circuit
  tryCollect({
    enforceTier: true,
    enforcePdfFlag: true,
    allowHalfOpen: false,
    reasonTag: 'PRIMARY_CAPABILITY_MATCH',
  });

  // Pass 2: Strict tier + extracted-text PDF fallback + CLOSED circuit
  if (allPdfsHaveExtractedText) {
    tryCollect({
      enforceTier: true,
      enforcePdfFlag: false,
      allowHalfOpen: false,
      reasonTag: 'EXTRACTED_TEXT_FALLBACK',
    });
  }

  // Pass 3: Allow HALF_OPEN provider probes if CLOSED providers exhausted
  tryCollect({
    enforceTier: true,
    enforcePdfFlag: !allPdfsHaveExtractedText,
    allowHalfOpen: true,
    reasonTag: 'HALF_OPEN_PROBE',
  });

  // Pass 4: Safety tier relaxation (non-ADVANCED models only)
  if (candidates.length === 0 && allowedTiers) {
    tryCollect({
      enforceTier: false,
      enforcePdfFlag: !allPdfsHaveExtractedText,
      allowHalfOpen: true,
      reasonTag: 'SAFE_TIER_FALLBACK',
    });
  }

  if (candidates.length === 0) {
    const anyConfigured = ALL_AI_PROVIDER_KEYS.some((pk) => keyPresence[pk]);
    const anyCircuitOpen = ALL_AI_PROVIDER_KEYS.some(
      (pk) => keyPresence[pk] && !circuitChecks[pk]?.allowed
    );
    const msg = !anyConfigured
      ? 'No hay ningún proveedor de IA configurado en el servidor.'
      : anyCircuitOpen
      ? 'Los proveedores de IA activos están en pausa temporal de recuperación tras incidencias recientes. Reinténtalo en unos segundos.'
      : 'No hay ningún proveedor/modelo de IA activo compatible con esta solicitud.';
    const err = new Error(msg) as Error & { code?: string };
    err.code = anyCircuitOpen && anyConfigured ? 'AI_CIRCUITS_OPEN' : 'NO_ACTIVE_AI_PROVIDER';
    throw err;
  }

  return { operation: op, candidates };
}

export async function resolveModelForOperation(params: {
  operationKey: AIOperationKey;
  documents?: ResolvedDocumentInput[];
  allowedModelTiers?: string[];
}): Promise<RoutedModelSelection> {
  const { candidates } = await resolveModelCandidates(params);
  return candidates[0];
}

export async function getAllAIOperationsAndModels() {
  const schemaStatus = await getSmartStudySchemaStatus();
  await Promise.all([
    ensureFallbackProvidersAndModelsSeeded(),
    ensureOllamaConfigLoaded(schemaStatus.aiMultiProviderConfig),
  ]);

  const [providers, models, operations, healthSnapshots] = await Promise.all([
    selectSafeProviders(),
    db.select().from(aiModelConfig),
    db.select().from(aiOperationConfig),
    getAllProviderHealthSnapshots(),
  ]);
  const keyPresence = getProviderKeyPresence();
  const healthMap = new Map(healthSnapshots.map((h) => [h.providerKey, h]));
  return {
    providers: providers.map((p) => ({
      ...p,
      keyConfigured: keyPresence[p.providerKey as AIProviderKey] || false,
      health: healthMap.get(p.providerKey as AIProviderKey) || null,
    })),
    models,
    operations,
    ollamaConfig: getSanitizedOllamaConfig(),
    schemaMultiProviderReady: schemaStatus.aiMultiProviderConfig,
  };
}

const DEFAULT_TEST_MODELS: Record<AIProviderKey, string> = {
  gemini: 'gemini-4-hydrogen',
  openai: 'gpt-4.1-mini',
  groq: GROQ_ACTIVE_MODELS.fast,
  cerebras: 'llama-3.3-70b',
  anthropic: 'claude-3-5-haiku-latest',
  mistral: 'mistral-small-latest',
  cloudflare: '@cf/meta/llama-3.1-8b-instruct',
  openrouter: 'openrouter/auto',
  ollama: 'llama3.2',
};

export async function testAIProviderConnection(
  providerKey: AIProviderKey,
  explicitModelKey?: string
): Promise<AIProviderTestResult> {
  const schemaStatus = await getSmartStudySchemaStatus();
  await ensureOllamaConfigLoaded(schemaStatus.aiMultiProviderConfig);

  if (providerKey === 'ollama') {
    return testOllamaConnection();
  }

  const adapter = adapters[providerKey];
  if (!adapter || !adapter.isConfigured()) {
    return {
      ok: false,
      providerKey,
      configured: false,
      latencyMs: 0,
      error: `El proveedor ${providerKey} no tiene credenciales configuradas en el servidor.`,
    };
  }

  let modelToTest = explicitModelKey?.trim() || '';
  if (!modelToTest) {
    try {
      const providerModels = await db
        .select()
        .from(aiModelConfig)
        .where(eq(aiModelConfig.providerKey, providerKey));
      const nonRetired = providerModels.filter(
        (m) => providerKey !== 'groq' || !isRetiredGroqModel(m.modelKey)
      );
      const preferred =
        nonRetired.find((m) => m.enabled && m.isDefault) ||
        nonRetired.find((m) => m.enabled) ||
        nonRetired[0] ||
        providerModels[0];
      if (preferred?.modelKey) {
        modelToTest = preferred.modelKey;
      }
    } catch {
      // fallback to default constant
    }
  }
  if (providerKey === 'groq') {
    modelToTest = resolveGroqModelKey(modelToTest || getGroqConfig().defaultModel);
  }
  if (!modelToTest) {
    modelToTest = DEFAULT_TEST_MODELS[providerKey];
  }

  const start = Date.now();
  try {
    const result = await adapter.generateText({
      modelKey: modelToTest,
      systemInstruction: 'Eres un verificador de conectividad. Responde solo OK.',
      prompt: 'OK',
      maxOutputTokens: 16,
    });
    const latencyMs = Date.now() - start;
    return {
      ok: true,
      providerKey,
      configured: true,
      latencyMs,
      modelTested: modelToTest,
      detail: `Respuesta válida recibida (${result.outputTokens} tokens de salida).`,
    };
  } catch (err) {
    return {
      ok: false,
      providerKey,
      configured: true,
      latencyMs: Date.now() - start,
      modelTested: modelToTest,
      error: err instanceof Error ? err.message : 'Error al probar el proveedor.',
    };
  }
}

export async function getBudgetSettingsRow() {
  const [row] = await db
    .select({
      providerKey: aiProviderConfig.providerKey,
      displayName: aiProviderConfig.displayName,
      enabled: aiProviderConfig.enabled,
      priority: aiProviderConfig.priority,
      privacyNotice: aiProviderConfig.privacyNotice,
      updatedAt: aiProviderConfig.updatedAt,
    })
    .from(aiProviderConfig)
    .where(eq(aiProviderConfig.providerKey, 'gemini'))
    .limit(1);
  return row;
}
