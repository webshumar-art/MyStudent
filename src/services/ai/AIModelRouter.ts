import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { aiModelConfig, aiOperationConfig, aiProviderConfig } from '../../db/schema.ts';
import { GeminiProvider } from './providers/GeminiProvider.ts';
import { OpenAIProvider } from './providers/OpenAIProvider.ts';
import type {
  AIOperationKey,
  AIProviderAdapter,
  AIProviderKey,
  ResolvedDocumentInput,
} from './types.ts';

const geminiProvider = new GeminiProvider();
const openaiProvider = new OpenAIProvider();

const adapters: Record<AIProviderKey, AIProviderAdapter> = {
  gemini: geminiProvider,
  openai: openaiProvider,
};

export interface RoutedModelSelection {
  adapter: AIProviderAdapter;
  providerKey: AIProviderKey;
  model: typeof aiModelConfig.$inferSelect;
  operation: typeof aiOperationConfig.$inferSelect;
}

export function getProviderKeyPresence(): Record<AIProviderKey, boolean> {
  return {
    gemini: geminiProvider.isConfigured(),
    openai: openaiProvider.isConfigured(),
  };
}

export async function resolveModelForOperation(params: {
  operationKey: AIOperationKey;
  documents?: ResolvedDocumentInput[];
  allowedModelTiers?: string[];
}): Promise<RoutedModelSelection> {
  const [providers, models, operations] = await Promise.all([
    db.select().from(aiProviderConfig),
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

  const needsPdf = Boolean(params.documents?.some((d) => d.mimeType === 'application/pdf'));
  const needsVision = Boolean(params.documents?.some((d) => d.mimeType.startsWith('image/')));

  const isUsable = (modelKey: string | undefined | null, enforceTier = true): boolean => {
    if (!modelKey) return false;
    const m = modelMap.get(modelKey);
    if (!m || !m.enabled) return false;
    if (enforceTier && allowedTiers && !allowedTiers.has(String(m.tier || 'STANDARD').toUpperCase())) {
      return false;
    }
    const prov = providerMap.get(m.providerKey);
    if (!prov || !prov.enabled) return false;
    const pk = m.providerKey as AIProviderKey;
    if (!keyPresence[pk]) return false;
    if (needsPdf && !m.supportsPdf) return false;
    if (needsVision && !m.supportsVision) return false;
    return true;
  };

  // Priority order: recommended -> fallback -> default active -> any active compatible
  const candidateKeys: string[] = [
    op.recommendedModelKey,
    op.fallbackModelKey,
    ...models.filter((m) => m.isDefault && m.enabled).map((m) => m.modelKey),
    ...models.filter((m) => m.enabled).map((m) => m.modelKey),
  ];

  let chosenKey: string | undefined;
  for (const ck of candidateKeys) {
    if (isUsable(ck, true)) {
      chosenKey = ck;
      break;
    }
  }

  // Secondary pass without strict PDF requirement (for TXT/image/fallback) while respecting tier gating
  if (!chosenKey) {
    for (const ck of candidateKeys) {
      const m = modelMap.get(ck);
      if (!m || !m.enabled) continue;
      if (allowedTiers && !allowedTiers.has(String(m.tier || 'STANDARD').toUpperCase())) continue;
      const prov = providerMap.get(m.providerKey);
      if (!prov || !prov.enabled) continue;
      if (!keyPresence[m.providerKey as AIProviderKey]) continue;
      if (needsVision && !m.supportsVision) continue;
      chosenKey = ck;
      break;
    }
  }

  // Final safety fallback to non-ADVANCED models only if tier list yielded nothing
  if (!chosenKey && allowedTiers) {
    for (const ck of candidateKeys) {
      const m = modelMap.get(ck);
      if (!m || !m.enabled || String(m.tier).toUpperCase() === 'ADVANCED') continue;
      const prov = providerMap.get(m.providerKey);
      if (!prov || !prov.enabled) continue;
      if (!keyPresence[m.providerKey as AIProviderKey]) continue;
      if (needsVision && !m.supportsVision) continue;
      chosenKey = ck;
      break;
    }
  }

  if (!chosenKey) {
    const err = new Error(
      'No hay ningún proveedor/modelo de IA activo y configurado en el servidor en este momento.'
    ) as Error & { code?: string };
    err.code = 'NO_ACTIVE_AI_PROVIDER';
    throw err;
  }

  const chosenModel = modelMap.get(chosenKey)!;
  const pk = chosenModel.providerKey as AIProviderKey;

  return {
    adapter: adapters[pk],
    providerKey: pk,
    model: chosenModel,
    operation: op,
  };
}

export async function getAllAIOperationsAndModels() {
  const [providers, models, operations] = await Promise.all([
    db.select().from(aiProviderConfig),
    db.select().from(aiModelConfig),
    db.select().from(aiOperationConfig),
  ]);
  const keyPresence = getProviderKeyPresence();
  return {
    providers: providers.map((p) => ({
      ...p,
      keyConfigured: keyPresence[p.providerKey as AIProviderKey] || false,
    })),
    models,
    operations,
  };
}

export async function getBudgetSettingsRow() {
  const [row] = await db
    .select()
    .from(aiProviderConfig)
    .where(eq(aiProviderConfig.providerKey, 'gemini'))
    .limit(1);
  return row;
}
