import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Coins,
  Cpu,
  DollarSign,
  Download,
  GitBranch,
  History,
  KeyRound,
  Layers,
  Lock,
  Mic,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  Settings,
  ShieldAlert,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import { AdminVoicePanel } from './AdminVoicePanel.tsx';

type AdminAITab = 'infra' | 'queues' | 'analytics' | 'budget' | 'tools' | 'voice';

interface ProviderHealthSnapshot {
  providerKey: string;
  circuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  consecutiveFailures: number;
  totalRequests: number;
  totalFailures: number;
  totalFallbacks: number;
  avgLatencyMs: number;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  lastFailureAt: string | null;
  lastSuccessAt: string | null;
  openedAt: string | null;
  cooldownUntil: string | null;
}

interface ProviderRow {
  providerKey: string;
  displayName: string;
  enabled: boolean;
  priority: number;
  privacyNotice: string;
  keyConfigured: boolean;
  health?: ProviderHealthSnapshot | null;
}

interface OllamaConfigState {
  baseUrl: string;
  defaultModel: string;
  hasAuthToken: boolean;
  source: 'env' | 'database' | 'default';
  updatedAt?: string | null;
}

interface OllamaDiscoveredModel {
  name: string;
  model: string;
  size?: number;
  parameterSize?: string;
  family?: string;
}

interface ProviderTestResult {
  ok: boolean;
  providerKey: string;
  configured: boolean;
  latencyMs: number;
  modelTested?: string;
  detail?: string;
  error?: string;
}

interface ModelRow {
  modelKey: string;
  providerKey: string;
  displayName: string;
  tier: string;
  supportsVision: boolean;
  supportsPdf: boolean;
  supportsThinking: boolean;
  inputCostPer1mUsd: number;
  outputCostPer1mUsd: number;
  maxInputTokens?: number;
  maxOutputTokens?: number;
  isDefault: boolean;
  enabled: boolean;
  notes: string;
}

interface OperationRow {
  operationKey: string;
  displayName: string;
  description: string;
  enabled: boolean;
  creditCost: number;
  recommendedModelKey: string;
  fallbackModelKey: string;
  maxInputTokens: number;
  maxOutputTokens: number;
  rateLimitPerMin: number;
}

interface PlanLimitRow {
  planKey: string;
  displayName: string;
  monthlyCredits: number;
  dailyRequestLimit: number;
  perMinuteLimit: number;
  maxConcurrentRequests: number;
  maxFileBytes: number;
  maxFilesPerDay: number;
  enabled: boolean;
}

interface BudgetLimitPair {
  dailyUsd?: number | null;
  monthlyUsd?: number | null;
}

interface BudgetRow {
  id: string;
  dailyBudgetUsd: number;
  monthlyBudgetUsd: number;
  providerBudgetsJson?: Record<string, BudgetLimitPair> | null;
  operationBudgetsJson?: Record<string, BudgetLimitPair> | null;
  dynamicCreditPricingEnabled?: boolean;
  dynamicPricingCalibrated?: boolean;
  calibrationNote?: string;
  autoBlockOnExceed: boolean;
  emergencyStop: boolean;
  retentionDays: number;
  alert50TriggeredAt: string | null;
  alert75TriggeredAt: string | null;
  alert90TriggeredAt: string | null;
}

interface RouterEventRow {
  id: string;
  queueJobId: string | null;
  roomId: string | null;
  operationKey: string;
  eventType: string;
  fromProvider: string | null;
  fromModel: string | null;
  toProvider: string | null;
  toModel: string | null;
  attempt: number;
  reason: string;
  latencyMs: number;
  createdAt: string;
}

interface QueueJobRow {
  id: string;
  userId: string;
  roomId: string | null;
  operationKey: string;
  scope: string;
  status: string;
  priority: number;
  providerKey: string | null;
  modelKey: string | null;
  attempts: number;
  errorCode: string | null;
  queuedAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

interface QueueOverview {
  schemaReady: boolean;
  countsByStatus: Record<string, number>;
  recentJobs: QueueJobRow[];
}

interface AIAnalyticsData {
  budget: BudgetRow | null;
  today: {
    requests: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    creditsCharged: number;
  };
  month: {
    requests: number;
    errors: number;
    errorRatePercent: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    creditsCharged: number;
    avgLatencyMs?: number;
  };
  byProvider?: Array<{
    providerKey: string;
    requests: number;
    estimatedCostUsd: number;
    avgLatencyMs: number;
  }>;
  byModel: Array<{
    modelKey: string;
    providerKey: string;
    requests: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    avgLatencyMs?: number;
  }>;
  byOperation: Array<{
    operationKey: string;
    requests: number;
    creditsCharged: number;
    estimatedCostUsd: number;
    avgLatencyMs: number;
  }>;
  topUsers: Array<{
    userId: string;
    displayName: string;
    username: string | null;
    requests: number;
    creditsCharged: number;
    estimatedCostUsd: number;
  }>;
  dailyTrend?: Array<{
    day: string;
    requests: number;
    estimatedCostUsd: number;
    creditsCharged: number;
  }>;
}

interface AIAdminUserRow {
  id: string;
  displayName: string;
  username: string | null;
  email: string;
  role: string;
  aiBalance: {
    planKey: string;
    creditsRemaining: number;
    monthlyAllowance: number;
    creditsUsedCycle: number;
    temporaryLockUntil: string | null;
    lockReason?: string;
  } | null;
}

interface CreditLedgerRow {
  id: string;
  userId: string;
  delta: number;
  balanceAfter: number;
  txType: string;
  operationKey: string;
  referenceId: string | null;
  reason: string;
  createdAt: string;
  displayName: string;
  username: string | null;
}

const ACTIVE_QUEUE_STATUSES = new Set([
  'RECEIVED',
  'VALIDATING',
  'QUEUED',
  'PROCESSING',
  'RECOVERING',
]);

const CIRCUIT_BADGE_MAP: Record<string, string> = {
  CLOSED:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  HALF_OPEN:
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
  OPEN:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
};

const QUEUE_STATUS_BADGE: Record<string, string> = {
  RECEIVED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  VALIDATING: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
  QUEUED: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  PROCESSING: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  RECOVERING: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  COMPLETED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  FAILED: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
  CANCELLED: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  EXPIRED: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
};

export function AdminAIPanel() {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<AdminAITab>('infra');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [schemaReady, setSchemaReady] = useState(true);
  const [schemaMultiProviderReady, setSchemaMultiProviderReady] = useState(true);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [providerPriorities, setProviderPriorities] = useState<Record<string, number>>({});
  const [testingProviderKey, setTestingProviderKey] = useState<string | null>(null);
  const [providerTestResults, setProviderTestResults] = useState<Record<string, ProviderTestResult>>({});

  const [ollamaConfig, setOllamaConfig] = useState<OllamaConfigState>({
    baseUrl: '',
    defaultModel: 'llama3.2',
    hasAuthToken: false,
    source: 'default',
  });
  const [ollamaUrlInput, setOllamaUrlInput] = useState('');
  const [ollamaModelInput, setOllamaModelInput] = useState('llama3.2');
  const [ollamaTokenInput, setOllamaTokenInput] = useState('');
  const [savingOllama, setSavingOllama] = useState(false);
  const [discoveringOllama, setDiscoveringOllama] = useState(false);
  const [syncingOllama, setSyncingOllama] = useState(false);
  const [discoveredOllamaModels, setDiscoveredOllamaModels] = useState<OllamaDiscoveredModel[]>([]);

  const [models, setModels] = useState<ModelRow[]>([]);
  const [operations, setOperations] = useState<OperationRow[]>([]);
  const [plans, setPlans] = useState<PlanLimitRow[]>([]);
  const [budget, setBudget] = useState<BudgetRow | null>(null);
  const [confirmCalibration, setConfirmCalibration] = useState(false);
  const [analytics, setAnalytics] = useState<AIAnalyticsData | null>(null);
  const [routerEvents, setRouterEvents] = useState<RouterEventRow[]>([]);
  const [eventFilter, setEventFilter] = useState<string>('ALL');
  const [queueOverview, setQueueOverview] = useState<QueueOverview | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [aiUsers, setAiUsers] = useState<AIAdminUserRow[]>([]);
  const [adjustingUserId, setAdjustingUserId] = useState<string | null>(null);
  const [creditDeltaInput, setCreditDeltaInput] = useState('50');
  const [planSelectInput, setPlanSelectInput] = useState('FREE');
  const [lockHoursInput, setLockHoursInput] = useState('');
  const [lockReasonInput, setLockReasonInput] = useState('');

  const [ledgerRows, setLedgerRows] = useState<CreditLedgerRow[]>([]);
  const [ledgerUserFilter, setLedgerUserFilter] = useState('');
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [savingBudget, setSavingBudget] = useState(false);

  const loadInfrastructure = useCallback(async () => {
    try {
      const [infra, cfg] = await Promise.all([
        apiFetch<{
          schemaReady: boolean;
          schemaMultiProviderReady?: boolean;
          ollamaConfig?: OllamaConfigState;
          providers: ProviderRow[];
          models: ModelRow[];
          operations: OperationRow[];
          routerEvents: RouterEventRow[];
          queue: QueueOverview;
          analytics: AIAnalyticsData;
          budget: BudgetRow | null;
        }>('/api/ai/admin/infrastructure?eventLimit=80'),
        apiFetch<{
          plans: PlanLimitRow[];
        }>('/api/ai/admin/config'),
      ]);

      setSchemaReady(Boolean(infra.schemaReady));
      setSchemaMultiProviderReady(infra.schemaMultiProviderReady !== false);
      if (infra.ollamaConfig) {
        setOllamaConfig(infra.ollamaConfig);
        setOllamaUrlInput(infra.ollamaConfig.baseUrl || '');
        setOllamaModelInput(infra.ollamaConfig.defaultModel || 'llama3.2');
      }
      setProviders(infra.providers || []);
      const prioMap: Record<string, number> = {};
      for (const p of infra.providers || []) {
        prioMap[p.providerKey] = p.priority;
      }
      setProviderPriorities(prioMap);
      setModels(infra.models || []);
      setOperations(infra.operations || []);
      setRouterEvents(infra.routerEvents || []);
      setQueueOverview(infra.queue || null);
      setAnalytics(infra.analytics || null);
      setBudget(infra.budget || null);
      setConfirmCalibration(Boolean(infra.budget?.dynamicPricingCalibrated));
      setPlans(cfg.plans || []);
    } catch {
      showToast('No se pudo cargar el control de infraestructura IA.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  const loadAIUsers = useCallback(async (q = '') => {
    try {
      const res = await apiFetch<{ users: AIAdminUserRow[] }>(
        `/api/ai/admin/users?q=${encodeURIComponent(q)}`
      );
      setAiUsers(res.users || []);
    } catch {
      // non-fatal
    }
  }, []);

  const loadLedger = useCallback(
    async (userId?: string) => {
      setLoadingLedger(true);
      try {
        const qs = new URLSearchParams({ limit: '80' });
        if (userId && userId.trim()) qs.set('userId', userId.trim());
        const res = await apiFetch<{ transactions: CreditLedgerRow[] }>(
          `/api/ai/admin/ledger?${qs.toString()}`
        );
        setLedgerRows(res.transactions || []);
      } catch {
        showToast('No se pudo cargar el ledger de créditos.', 'error');
      } finally {
        setLoadingLedger(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadInfrastructure();
    void loadAIUsers('');
    void loadLedger('');
  }, [loadInfrastructure, loadAIUsers, loadLedger]);

  const filteredRouterEvents = useMemo(() => {
    if (eventFilter === 'ALL') return routerEvents;
    return routerEvents.filter((ev) => ev.eventType === eventFilter);
  }, [routerEvents, eventFilter]);

  const patchProvider = async (
    providerKey: string,
    patch: Partial<{ enabled: boolean; priority: number }>
  ) => {
    try {
      await apiFetch(`/api/ai/admin/providers/${providerKey}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast('Proveedor actualizado.', 'success');
      void loadInfrastructure();
    } catch {
      showToast('Error actualizando proveedor.', 'error');
    }
  };

  const resetCircuit = async (providerKey: string) => {
    try {
      await apiFetch(`/api/ai/admin/providers/${providerKey}/reset-circuit`, {
        method: 'POST',
      });
      showToast(`Circuit breaker de ${providerKey} reiniciado a CLOSED.`, 'success');
      void loadInfrastructure();
    } catch {
      showToast('No se pudo reiniciar el circuit breaker.', 'error');
    }
  };

  const testProvider = async (providerKey: string) => {
    setTestingProviderKey(providerKey);
    try {
      const res = await apiFetch<ProviderTestResult>(
        `/api/ai/admin/providers/${providerKey}/test`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setProviderTestResults((prev) => ({ ...prev, [providerKey]: res }));
      if (res.ok) {
        showToast(`${providerKey} OK (${res.latencyMs} ms).`, 'success');
      } else {
        showToast(res.error || `Fallo al probar ${providerKey}.`, 'error');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : `Error probando conexión con ${providerKey}.`,
        'error'
      );
    } finally {
      setTestingProviderKey(null);
    }
  };

  const saveOllamaSettings = async (clearAuthToken = false) => {
    setSavingOllama(true);
    try {
      const res = await apiFetch<{
        ollamaConfig?: OllamaConfigState;
        warning?: string;
      }>('/api/ai/admin/providers/ollama', {
        method: 'PATCH',
        body: JSON.stringify({
          ollamaConfig: {
            baseUrl: ollamaUrlInput.trim(),
            defaultModel: ollamaModelInput.trim() || 'llama3.2',
            ...(ollamaTokenInput.trim() ? { authToken: ollamaTokenInput.trim() } : {}),
            ...(clearAuthToken ? { clearAuthToken: true } : {}),
          },
        }),
      });
      if (res.ollamaConfig) {
        setOllamaConfig(res.ollamaConfig);
        setOllamaUrlInput(res.ollamaConfig.baseUrl || '');
        setOllamaModelInput(res.ollamaConfig.defaultModel || 'llama3.2');
      }
      setOllamaTokenInput('');
      showToast(
        res.warning || 'Configuración del servidor Ollama guardada.',
        res.warning ? 'info' : 'success'
      );
      void loadInfrastructure();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo guardar la configuración de Ollama.',
        'error'
      );
    } finally {
      setSavingOllama(false);
    }
  };

  const discoverOllama = async () => {
    setDiscoveringOllama(true);
    try {
      const res = await apiFetch<{ models: OllamaDiscoveredModel[] }>('/api/ai/admin/ollama/models');
      setDiscoveredOllamaModels(res.models || []);
      showToast(
        `Detectados ${(res.models || []).length} modelos en tu instancia Ollama.`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo consultar /api/tags en Ollama.',
        'error'
      );
    } finally {
      setDiscoveringOllama(false);
    }
  };

  const syncOllamaModels = async (modelNames?: string[]) => {
    setSyncingOllama(true);
    try {
      const res = await apiFetch<{ syncedCount: number }>('/api/ai/admin/ollama/sync-models', {
        method: 'POST',
        body: JSON.stringify(modelNames ? { modelNames } : {}),
      });
      showToast(
        `${res.syncedCount} modelos Ollama registrados en el catálogo de MyStudent.`,
        'success'
      );
      void loadInfrastructure();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudieron sincronizar los modelos de Ollama.',
        'error'
      );
    } finally {
      setSyncingOllama(false);
    }
  };

  const patchModel = async (
    modelKey: string,
    patch: Partial<{ enabled: boolean; isDefault: boolean; tier: string }>
  ) => {
    try {
      await apiFetch(`/api/ai/admin/models/${encodeURIComponent(modelKey)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast('Modelo actualizado.', 'success');
      void loadInfrastructure();
    } catch {
      showToast('Error actualizando modelo.', 'error');
    }
  };

  const patchOperation = async (
    operationKey: string,
    patch: Partial<
      Pick<
        OperationRow,
        | 'enabled'
        | 'creditCost'
        | 'recommendedModelKey'
        | 'fallbackModelKey'
        | 'rateLimitPerMin'
      >
    >
  ) => {
    try {
      await apiFetch(`/api/ai/admin/operations/${operationKey}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast('Herramienta actualizada.', 'success');
      void loadInfrastructure();
    } catch {
      showToast('Error actualizando herramienta.', 'error');
    }
  };

  const patchPlan = async (plan: PlanLimitRow) => {
    try {
      await apiFetch(`/api/ai/admin/plans/${plan.planKey}`, {
        method: 'PATCH',
        body: JSON.stringify(plan),
      });
      showToast(`Plan ${plan.planKey} guardado.`, 'success');
      void loadInfrastructure();
    } catch {
      showToast('Error guardando límites del plan.', 'error');
    }
  };

  const recoverStale = async () => {
    try {
      const res = await apiFetch<{ expiredJobs: number; releasedReservations: number }>(
        '/api/ai/admin/queue/recover-stale',
        {
          method: 'POST',
          body: JSON.stringify({ staleSeconds: 120 }),
        }
      );
      showToast(
        `Recuperación completada: ${res.expiredJobs} trabajos expirados y ${res.releasedReservations} reservas liberadas.`,
        'success'
      );
      void loadInfrastructure();
      void loadLedger(ledgerUserFilter);
    } catch {
      showToast('No se pudieron recuperar los trabajos bloqueados.', 'error');
    }
  };

  const cancelJob = async (jobId: string) => {
    try {
      await apiFetch(`/api/ai/admin/queue/${jobId}/cancel`, {
        method: 'POST',
      });
      showToast('Trabajo cancelado.', 'success');
      void loadInfrastructure();
    } catch {
      showToast('No se pudo cancelar el trabajo.', 'error');
    }
  };

  const saveBudget = async (e: React.FormEvent, resetAlerts = false) => {
    e.preventDefault();
    if (!budget) return;
    setSavingBudget(true);
    try {
      await apiFetch('/api/ai/admin/budget', {
        method: 'PATCH',
        body: JSON.stringify({
          dailyBudgetUsd: budget.dailyBudgetUsd,
          monthlyBudgetUsd: budget.monthlyBudgetUsd,
          providerBudgetsJson: budget.providerBudgetsJson || {},
          operationBudgetsJson: budget.operationBudgetsJson || {},
          autoBlockOnExceed: budget.autoBlockOnExceed,
          emergencyStop: budget.emergencyStop,
          retentionDays: budget.retentionDays,
          dynamicCreditPricingEnabled: Boolean(budget.dynamicCreditPricingEnabled),
          dynamicPricingCalibrated: Boolean(budget.dynamicPricingCalibrated || confirmCalibration),
          confirmCalibration,
          calibrationNote: budget.calibrationNote || '',
          resetAlerts,
        }),
      });
      showToast(
        resetAlerts ? 'Alertas reiniciadas y presupuesto guardado.' : 'Control de presupuesto guardado.',
        'success'
      );
      void loadInfrastructure();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo guardar el presupuesto.',
        'error'
      );
    } finally {
      setSavingBudget(false);
    }
  };

  const toggleEmergencyStop = async () => {
    if (!budget) return;
    try {
      await apiFetch('/api/ai/admin/budget', {
        method: 'PATCH',
        body: JSON.stringify({ emergencyStop: !budget.emergencyStop }),
      });
      showToast(
        !budget.emergencyStop
          ? 'Bloqueo de emergencia ACTIVADO en MyStudent AI.'
          : 'MyStudent AI reactivado.',
        'success'
      );
      void loadInfrastructure();
    } catch {
      showToast('No se pudo cambiar el estado de emergencia.', 'error');
    }
  };

  const applyUserCreditAdjustment = async (userId: string) => {
    try {
      const payload: Record<string, unknown> = {
        planKey: planSelectInput,
        creditDelta: Number(creditDeltaInput || 0),
        reason: 'Ajuste desde Centro de Control IA',
      };
      if (lockHoursInput.trim() !== '') {
        payload.lockHours = Number(lockHoursInput);
        if (lockReasonInput.trim()) payload.lockReason = lockReasonInput.trim();
      }
      await apiFetch(`/api/ai/admin/users/${userId}/credits`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAdjustingUserId(null);
      setLockHoursInput('');
      setLockReasonInput('');
      showToast('Plan y créditos actualizados.', 'success');
      void loadAIUsers(userSearch);
      void loadLedger(ledgerUserFilter);
    } catch {
      showToast('No se pudo actualizar el usuario.', 'error');
    }
  };

  const updateProviderCap = (providerKey: string, field: 'dailyUsd' | 'monthlyUsd', raw: string) => {
    if (!budget) return;
    const current = { ...(budget.providerBudgetsJson || {}) };
    const prevPair = { ...(current[providerKey] || {}) };
    const num = raw.trim() === '' ? null : Math.max(0.1, Number(raw));
    current[providerKey] = { ...prevPair, [field]: num };
    setBudget({ ...budget, providerBudgetsJson: current });
  };

  const updateOperationCap = (operationKey: string, field: 'dailyUsd' | 'monthlyUsd', raw: string) => {
    if (!budget) return;
    const current = { ...(budget.operationBudgetsJson || {}) };
    const prevPair = { ...(current[operationKey] || {}) };
    const num = raw.trim() === '' ? null : Math.max(0.1, Number(raw));
    current[operationKey] = { ...prevPair, [field]: num };
    setBudget({ ...budget, operationBudgetsJson: current });
  };

  if (loading) {
    return <LoadingState rows={4} label="Cargando gestión de MyStudent AI..." />;
  }

  return (
    <div className="space-y-6">
      {!schemaReady && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Migración V2 de infraestructura IA pendiente en PostgreSQL</p>
            <p className="mt-0.5">
              Las colas persistentes, eventos del router y métricas de circuit breaker en base de datos funcionan en modo degradado seguro hasta aplicar{' '}
              <code className="font-mono">supabase/migrations/202601010020_ai_gateway_queue_health_academic.sql</code>.
            </p>
          </div>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-5 border-b border-[var(--ms-border-subtle)] text-xs"
          role="tablist"
        >
          {[
            { id: 'infra', label: 'Proveedores y salud', icon: <Settings className="w-3.5 h-3.5" /> },
            { id: 'queues', label: 'Colas y router', icon: <Layers className="w-3.5 h-3.5" /> },
            { id: 'analytics', label: 'Consumo y latencia', icon: <BarChart3 className="w-3.5 h-3.5" /> },
            { id: 'budget', label: 'Presupuesto y calibración', icon: <DollarSign className="w-3.5 h-3.5" /> },
            { id: 'tools', label: 'Herramientas, créditos y ledger', icon: <Wrench className="w-3.5 h-3.5" /> },
            { id: 'voice', label: 'Voice Mode', icon: <Mic className="w-3.5 h-3.5" /> },
          ].map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(t.id as AdminAITab)}
                className={`relative inline-flex items-center gap-1.5 pb-2.5 pt-1 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[var(--ms-electric)]'
                    : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {active && (
                  <span className="pointer-events-none absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--ms-electric)]" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setRefreshing(true);
              void loadInfrastructure();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>

          {budget && (
            <button
              type="button"
              onClick={() => void toggleEmergencyStop()}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                budget.emergencyStop
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 hover:bg-red-100'
              }`}
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              <span>
                {budget.emergencyStop ? 'Reactivar MyStudent AI' : 'Parada de emergencia IA'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* SUBTAB 1: PROVEEDORES, SALUD, MODELOS Y PLANES */}
      {subTab === 'infra' && (
        <div className="space-y-6">
          {/* Providers + Health + Circuit Breaker */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Proveedores multi-cloud, prioridad, pruebas en vivo y salud</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Las claves API se leen exclusivamente en el servidor desde variables de entorno (Gemini, OpenAI, Groq, Cerebras, Anthropic, Mistral, Cloudflare y OpenRouter) y nunca se exponen al navegador.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
              {providers.map((p) => {
                const h = p.health;
                const circuitState = h?.circuitState || 'CLOSED';
                const testRes = providerTestResults[p.providerKey];
                const isTesting = testingProviderKey === p.providerKey;
                return (
                  <div
                    key={p.providerKey}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-sm text-slate-900 dark:text-white">
                            {p.displayName}
                          </p>
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                              CIRCUIT_BADGE_MAP[circuitState] || CIRCUIT_BADGE_MAP.CLOSED
                            }`}
                          >
                            {circuitState}
                          </span>
                        </div>
                        <p className="text-slate-500 mt-0.5">
                          Estado servidor:{' '}
                          <span
                            className={
                              p.keyConfigured
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : 'text-amber-600 dark:text-amber-400 font-medium'
                            }
                          >
                            {p.keyConfigured ? 'Configurado en servidor' : 'No configurado'}
                          </span>
                        </p>
                      </div>

                      <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={p.enabled}
                          onChange={(e) =>
                            void patchProvider(p.providerKey, { enabled: e.target.checked })
                          }
                        />
                        <span>{p.enabled ? 'Activo' : 'Inactivo'}</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 p-2.5 text-[11px]">
                      <div>
                        <span className="text-slate-400 block">Peticiones</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                          {h?.totalRequests ?? 0}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Fallos / Seg.</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                          {h?.totalFailures ?? 0} ({h?.consecutiveFailures ?? 0})
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Fallbacks</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                          {h?.totalFallbacks ?? 0}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Latencia</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                          {h?.avgLatencyMs ? `${Math.round(h.avgLatencyMs)} ms` : '—'}
                        </span>
                      </div>
                    </div>

                    {testRes && (
                      <div
                        className={`rounded-lg border px-2.5 py-2 text-[11px] flex items-start gap-2 ${
                          testRes.ok
                            ? 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-200'
                            : 'border-rose-200 dark:border-rose-900/50 bg-rose-50/60 dark:bg-rose-950/20 text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        {testRes.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="font-medium tabular-nums">
                            {testRes.ok ? `Conexión verificada · ${testRes.latencyMs} ms` : 'Prueba fallida'}
                            {testRes.modelTested ? ` (${testRes.modelTested})` : ''}
                          </p>
                          {(testRes.detail || testRes.error) && (
                            <p className="opacity-90 break-words">
                              {testRes.detail || testRes.error}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {(h?.lastErrorCode || h?.cooldownUntil) && (
                      <div className="rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/60 dark:bg-rose-950/20 px-2.5 py-2 text-[11px] text-rose-800 dark:text-rose-200">
                        {h.lastErrorCode && (
                          <p>
                            Último error: <span className="font-mono">{h.lastErrorCode}</span>
                            {h.lastErrorMessage ? ` — ${h.lastErrorMessage}` : ''}
                          </p>
                        )}
                        {h.cooldownUntil && (
                          <p>
                            Cooldown hasta: {new Date(h.cooldownUntil).toLocaleString('es-ES')}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">Prioridad:</span>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={providerPriorities[p.providerKey] ?? p.priority}
                          onChange={(e) =>
                            setProviderPriorities((prev) => ({
                              ...prev,
                              [p.providerKey]: Number(e.target.value),
                            }))
                          }
                          className="w-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void patchProvider(p.providerKey, {
                              priority: Number(providerPriorities[p.providerKey] ?? p.priority),
                            })
                          }
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Aplicar
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isTesting}
                          onClick={() => void testProvider(p.providerKey)}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 px-2.5 py-1 font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 disabled:opacity-50"
                        >
                          <PlugZap className="w-3 h-3" />
                          <span>{isTesting ? 'Probando...' : 'Probar'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void resetCircuit(p.providerKey)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Reiniciar circuit breaker"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Dedicated Ollama Server Config */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Servidor Ollama (Local / Remoto privado)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configura un servidor Ollama local o privado con token Bearer opcional almacenado solo en el servidor (nunca se devuelve al navegador).
                </p>
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                Origen activo: <span className="font-semibold text-slate-700 dark:text-slate-300">{ollamaConfig.source}</span>
                {!schemaMultiProviderReady && (
                  <span className="ml-2 text-amber-600 dark:text-amber-400">
                    (solo memoria hasta aplicar migración 0021)
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">URL base Ollama</span>
                <input
                  type="url"
                  value={ollamaUrlInput}
                  onChange={(e) => setOllamaUrlInput(e.target.value)}
                  placeholder="http://localhost:11434 o https://ollama.tudominio.com"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Modelo por defecto</span>
                <input
                  type="text"
                  value={ollamaModelInput}
                  onChange={(e) => setOllamaModelInput(e.target.value)}
                  placeholder="llama3.2"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Token Bearer opcional (solo escritura)
                </span>
                <input
                  type="password"
                  value={ollamaTokenInput}
                  onChange={(e) => setOllamaTokenInput(e.target.value)}
                  placeholder={
                    ollamaConfig.hasAuthToken
                      ? 'Token guardado en servidor (dejar vacío para mantener)'
                      : 'Opcional si tu proxy Ollama exige autenticación'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={savingOllama}
                  onClick={() => void saveOllamaSettings(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 px-3.5 py-2 font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingOllama ? 'Guardando...' : 'Guardar configuración Ollama'}</span>
                </button>

                {ollamaConfig.hasAuthToken && (
                  <button
                    type="button"
                    disabled={savingOllama}
                    onClick={() => void saveOllamaSettings(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 px-3 py-2 font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <span>Eliminar token guardado</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={testingProviderKey === 'ollama'}
                  onClick={() => void testProvider('ollama')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <PlugZap className="w-3.5 h-3.5 text-blue-600" />
                  <span>{testingProviderKey === 'ollama' ? 'Probando...' : 'Probar conexión'}</span>
                </button>

                <button
                  type="button"
                  disabled={discoveringOllama}
                  onClick={() => void discoverOllama()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${discoveringOllama ? 'animate-spin' : ''}`} />
                  <span>Descubrir modelos (/api/tags)</span>
                </button>
              </div>
            </div>

            {discoveredOllamaModels.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Modelos detectados en Ollama ({discoveredOllamaModels.length})
                  </p>
                  <button
                    type="button"
                    disabled={syncingOllama}
                    onClick={() => void syncOllamaModels()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{syncingOllama ? 'Registrando...' : 'Registrar todos en catálogo'}</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {discoveredOllamaModels.map((om) => (
                    <button
                      key={om.name}
                      type="button"
                      onClick={() => void syncOllamaModels([om.name])}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono hover:border-blue-400"
                      title="Registrar este modelo en el catálogo de MyStudent"
                    >
                      + {om.name}
                      {om.parameterSize ? ` (${om.parameterSize})` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Models Matrix */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-600" />
              <span>Matriz de modelos, capacidades y costes USD/1M</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-4">Modelo</th>
                    <th className="py-2 pr-4">Capacidades</th>
                    <th className="py-2 pr-4">Nivel</th>
                    <th className="py-2 pr-4">In/Out USD x1M</th>
                    <th className="py-2 pr-4">Por defecto</th>
                    <th className="py-2 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {models.map((m) => (
                    <tr key={m.modelKey}>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900 dark:text-white">{m.displayName}</p>
                        <p className="font-mono text-[11px] text-slate-400">
                          {m.providerKey} · {m.modelKey}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-1 text-[10px]">
                          {m.supportsVision && (
                            <span className="rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 px-1.5 py-0.5">
                              Visión
                            </span>
                          )}
                          {m.supportsPdf && (
                            <span className="rounded bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 px-1.5 py-0.5">
                              PDF nativo
                            </span>
                          )}
                          {m.supportsThinking && (
                            <span className="rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5">
                              Razonamiento
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <Select
                          value={m.tier}
                          onChange={(val) => void patchModel(m.modelKey, { tier: val })}
                          className="min-w-[130px]"
                          options={[
                            { value: 'ECONOMY', label: 'ECONOMY' },
                            { value: 'STANDARD', label: 'STANDARD' },
                            { value: 'ADVANCED', label: 'ADVANCED' },
                          ]}
                        />
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        ${m.inputCostPer1mUsd} / ${m.outputCostPer1mUsd}
                      </td>
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          onClick={() =>
                            void patchModel(m.modelKey, { isDefault: true, enabled: true })
                          }
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                            m.isDefault
                              ? 'bg-blue-600 text-white'
                              : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {m.isDefault ? 'Predeterminado' : 'Fijar defecto'}
                        </button>
                      </td>
                      <td className="py-3 text-right">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={m.enabled}
                            onChange={(e) =>
                              void patchModel(m.modelKey, { enabled: e.target.checked })
                            }
                          />
                          <span>{m.enabled ? 'Activo' : 'Pausado'}</span>
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Plan Quotas */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Coins className="w-4 h-4 text-emerald-600" />
              <span>Límites por nivel de acceso (créditos, concurrencia y archivos)</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map((pl) => (
                <div
                  key={pl.planKey}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">
                      {pl.displayName}
                    </span>
                    <span className="font-mono text-slate-400">{pl.planKey}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-slate-500">Créditos/mes</span>
                      <input
                        type="number"
                        value={pl.monthlyCredits}
                        onChange={(e) =>
                          setPlans((prev) =>
                            prev.map((x) =>
                              x.planKey === pl.planKey
                                ? { ...x, monthlyCredits: Number(e.target.value) }
                                : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Consultas/día</span>
                      <input
                        type="number"
                        value={pl.dailyRequestLimit}
                        onChange={(e) =>
                          setPlans((prev) =>
                            prev.map((x) =>
                              x.planKey === pl.planKey
                                ? { ...x, dailyRequestLimit: Number(e.target.value) }
                                : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Concurrencia máx.</span>
                      <input
                        type="number"
                        min={1}
                        value={pl.maxConcurrentRequests}
                        onChange={(e) =>
                          setPlans((prev) =>
                            prev.map((x) =>
                              x.planKey === pl.planKey
                                ? { ...x, maxConcurrentRequests: Number(e.target.value) }
                                : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Archivos/día</span>
                      <input
                        type="number"
                        min={1}
                        value={pl.maxFilesPerDay}
                        onChange={(e) =>
                          setPlans((prev) =>
                            prev.map((x) =>
                              x.planKey === pl.planKey
                                ? { ...x, maxFilesPerDay: Number(e.target.value) }
                                : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => void patchPlan(pl)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 py-1.5 text-xs font-medium text-white hover:opacity-90"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Guardar {pl.planKey}</span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB 2: COLAS INTELIGENTES Y EVENTOS DEL ROUTER */}
      {subTab === 'queues' && (
        <div className="space-y-6">
          {/* Smart Queues */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600" />
                  <span>Colas inteligentes y trabajos persistentes</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Aislamiento de Study Rooms frente a chats individuales, recuperación tras caídas y cancelación segura.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void recoverStale()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Recuperar colas bloqueadas</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                'RECEIVED',
                'VALIDATING',
                'QUEUED',
                'PROCESSING',
                'RECOVERING',
                'COMPLETED',
                'FAILED',
                'CANCELLED',
                'EXPIRED',
              ].map((st) => (
                <div
                  key={st}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-mono flex items-center gap-1.5 ${
                    QUEUE_STATUS_BADGE[st] || QUEUE_STATUS_BADGE.RECEIVED
                  }`}
                >
                  <span>{st}</span>
                  <span className="font-bold">{queueOverview?.countsByStatus?.[st] ?? 0}</span>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3">Trabajo</th>
                    <th className="py-2 pr-3">Ámbito</th>
                    <th className="py-2 pr-3">Operación</th>
                    <th className="py-2 pr-3">Proveedor / Modelo</th>
                    <th className="py-2 pr-3">Estado</th>
                    <th className="py-2 pr-3">Intentos</th>
                    <th className="py-2 pr-3">Encolado</th>
                    <th className="py-2 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {!queueOverview || queueOverview.recentJobs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-400">
                        Sin trabajos recientes en cola.
                      </td>
                    </tr>
                  ) : (
                    queueOverview.recentJobs.map((job) => (
                      <tr key={job.id}>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500">
                          {job.id.slice(0, 8)}…
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              job.scope === 'STUDY_ROOM'
                                ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {job.scope}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-800 dark:text-slate-200">
                          {job.operationKey}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500">
                          {job.providerKey || '—'} / {job.modelKey || '—'}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                              QUEUE_STATUS_BADGE[job.status] || QUEUE_STATUS_BADGE.RECEIVED
                            }`}
                          >
                            {job.status}
                          </span>
                          {job.errorCode && (
                            <span className="ml-1.5 font-mono text-[10px] text-rose-500">
                              {job.errorCode}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums">{job.attempts}</td>
                        <td className="py-2.5 pr-3 text-slate-400 whitespace-nowrap">
                          {new Date(job.queuedAt).toLocaleString('es-ES')}
                        </td>
                        <td className="py-2.5 text-right">
                          {ACTIVE_QUEUE_STATUSES.has(job.status) ? (
                            <button
                              type="button"
                              onClick={() => void cancelJob(job.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800 px-2 py-1 text-[11px] text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            >
                              <XCircle className="w-3 h-3" />
                              <span>Cancelar</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Router Events */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-emerald-600" />
                <span>Eventos recientes del router multi-proveedor</span>
              </h3>
              <Select
                value={eventFilter}
                onChange={setEventFilter}
                className="min-w-[180px]"
                options={[
                  { value: 'ALL', label: 'Todos los eventos' },
                  { value: 'SELECTED', label: 'SELECTED' },
                  { value: 'RETRY', label: 'RETRY' },
                  { value: 'FALLBACK', label: 'FALLBACK' },
                  { value: 'CIRCUIT_OPEN', label: 'CIRCUIT_OPEN' },
                  { value: 'CIRCUIT_HALF_OPEN', label: 'CIRCUIT_HALF_OPEN' },
                  { value: 'CIRCUIT_CLOSE', label: 'CIRCUIT_CLOSE' },
                  { value: 'MIDSTREAM_ABORT', label: 'MIDSTREAM_ABORT' },
                  { value: 'CANCELLED', label: 'CANCELLED' },
                ]}
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3">Fecha</th>
                    <th className="py-2 pr-3">Evento</th>
                    <th className="py-2 pr-3">Operación</th>
                    <th className="py-2 pr-3">Ruta / Cambio</th>
                    <th className="py-2 pr-3">Intento</th>
                    <th className="py-2 pr-3">Latencia</th>
                    <th className="py-2">Motivo técnico</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRouterEvents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        Sin eventos de router registrados para este filtro.
                      </td>
                    </tr>
                  ) : (
                    filteredRouterEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-2.5 pr-3 text-slate-400 whitespace-nowrap">
                          {new Date(ev.createdAt).toLocaleString('es-ES')}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] font-semibold">
                          {ev.eventType}
                        </td>
                        <td className="py-2.5 pr-3">{ev.operationKey}</td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {ev.fromProvider ? `${ev.fromProvider}/${ev.fromModel || '?'} → ` : ''}
                          {ev.toProvider ? `${ev.toProvider}/${ev.toModel || '?'}` : '—'}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums">{ev.attempt}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums">
                          {ev.latencyMs ? `${ev.latencyMs} ms` : '—'}
                        </td>
                        <td className="py-2.5 text-slate-500">{ev.reason || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB 3: CONSUMO, LATENCIA Y COSTES */}
      {subTab === 'analytics' && analytics && (
        <div className="space-y-6">
          <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 px-4 py-3 text-xs text-blue-900 dark:text-blue-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Privacidad: este panel muestra únicamente telemetría técnica y económica agregada. Nunca expone conversaciones, prompts, apuntes ni documentos privados de los estudiantes.
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500">Gasto estimado hoy</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                ${analytics.today.estimatedCostUsd.toFixed(4)}
              </p>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {analytics.today.requests} peticiones
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500">Gasto estimado mes</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                ${analytics.month.estimatedCostUsd.toFixed(4)}
              </p>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {analytics.month.requests} peticiones
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500">Tokens mes (In/Out)</p>
              <p className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {analytics.month.inputTokens.toLocaleString('es-ES')} /{' '}
                {analytics.month.outputTokens.toLocaleString('es-ES')}
              </p>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {analytics.month.creditsCharged} créditos consumidos
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500">Latencia media</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {analytics.month.avgLatencyMs ?? 0} ms
              </p>
              <p className="mt-1 text-xs text-slate-400">Media mensual</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500">Tasa de error</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {analytics.month.errorRatePercent}%
              </p>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {analytics.month.errors} errores este mes
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Desglose por proveedor (mes)
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {!analytics.byProvider || analytics.byProvider.length === 0 ? (
                  <p className="py-4 text-slate-400">Sin datos por proveedor este mes.</p>
                ) : (
                  analytics.byProvider.map((p) => (
                    <div key={p.providerKey} className="py-2.5 flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {p.providerKey}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {p.requests} req · ${Number(p.estimatedCostUsd).toFixed(4)} ·{' '}
                        {Math.round(Number(p.avgLatencyMs || 0))} ms
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Desglose por modelo (mes)
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {analytics.byModel.length === 0 ? (
                  <p className="py-4 text-slate-400">Sin modelos registrados este mes.</p>
                ) : (
                  analytics.byModel.map((m) => (
                    <div
                      key={`${m.providerKey}-${m.modelKey}`}
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="font-mono text-slate-800 dark:text-slate-200">
                        {m.providerKey}/{m.modelKey}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {m.requests} req · ${Number(m.estimatedCostUsd).toFixed(4)} ·{' '}
                        {Math.round(Number(m.avgLatencyMs || 0))} ms
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Uso por herramienta (mes)
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {analytics.byOperation.length === 0 ? (
                  <p className="py-4 text-slate-400">Sin operaciones registradas este mes.</p>
                ) : (
                  analytics.byOperation.map((op) => (
                    <div key={op.operationKey} className="py-2.5 flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {op.operationKey}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {op.requests} req · {op.creditsCharged} cr · ${Number(op.estimatedCostUsd).toFixed(4)} ·{' '}
                        {Math.round(op.avgLatencyMs)} ms
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Top usuarios por consumo y tendencia 14 días
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {analytics.topUsers.length === 0 ? (
                  <p className="py-4 text-slate-400">Sin actividad registrada este mes.</p>
                ) : (
                  analytics.topUsers.map((u) => (
                    <div key={u.userId} className="py-2 flex items-center justify-between gap-2">
                      <span>
                        {u.displayName} {u.username ? `(@${u.username})` : ''}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {u.requests} req · {u.creditsCharged} cr · ${Number(u.estimatedCostUsd).toFixed(4)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {analytics.dailyTrend && analytics.dailyTrend.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-[11px] font-semibold text-slate-500 mb-2">
                    Tendencia diaria reciente
                  </p>
                  <div className="space-y-1 max-h-40 overflow-y-auto text-[11px] font-mono">
                    {analytics.dailyTrend.map((d) => (
                      <div key={d.day} className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                        <span>{d.day}</span>
                        <span>
                          {d.requests} req · {d.creditsCharged} cr · ${Number(d.estimatedCostUsd).toFixed(4)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* SUBTAB 4: PRESUPUESTOS GRANULARES Y CALIBRACIÓN DINÁMICA */}
      {subTab === 'budget' && budget && (
        <form onSubmit={(e) => void saveBudget(e, false)} className="space-y-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                <span>Presupuesto global, alertas y retención</span>
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Control de gasto global con alertas al 50%, 75% y 90% y bloqueo automático opcional al superar topes diarios o mensuales.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Tope diario global (USD)</span>
                <input
                  type="number"
                  step="0.5"
                  min="0.1"
                  value={budget.dailyBudgetUsd}
                  onChange={(e) => setBudget({ ...budget, dailyBudgetUsd: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Tope mensual global (USD)</span>
                <input
                  type="number"
                  step="1"
                  min="0.5"
                  value={budget.monthlyBudgetUsd}
                  onChange={(e) => setBudget({ ...budget, monthlyBudgetUsd: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Retención docs (días)</span>
                <input
                  type="number"
                  min="7"
                  max="365"
                  value={budget.retentionDays}
                  onChange={(e) => setBudget({ ...budget, retentionDays: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 tabular-nums"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={budget.autoBlockOnExceed}
                onChange={(e) => setBudget({ ...budget, autoBlockOnExceed: e.target.checked })}
              />
              <span>Bloquear nuevas peticiones automáticamente si se supera el presupuesto global, de proveedor o de herramienta</span>
            </label>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <p className="font-semibold text-slate-700 dark:text-slate-200">
                  Estado de alertas mensuales (50% / 75% / 90%)
                </p>
                <p className="text-slate-500">
                  50%: {budget.alert50TriggeredAt ? new Date(budget.alert50TriggeredAt).toLocaleString('es-ES') : 'No alcanzada'} ·{' '}
                  75%: {budget.alert75TriggeredAt ? new Date(budget.alert75TriggeredAt).toLocaleString('es-ES') : 'No alcanzada'} ·{' '}
                  90%: {budget.alert90TriggeredAt ? new Date(budget.alert90TriggeredAt).toLocaleString('es-ES') : 'No alcanzada'}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => void saveBudget(e, true)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Reiniciar alertas
              </button>
            </div>
          </section>

          {/* Granular Budgets */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Topes granulares por proveedor (USD)
              </h4>
              <p className="text-slate-500">Deja vacío si no quieres límite específico para ese proveedor.</p>
              {providers.map((p) => {
                const pair = budget.providerBudgetsJson?.[p.providerKey] || {};
                return (
                  <div
                    key={p.providerKey}
                    className="grid grid-cols-3 items-center gap-2 py-2 border-b border-slate-100 dark:border-slate-800 last:border-0"
                  >
                    <span className="font-medium">{p.displayName}</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0.1"
                      placeholder="Diario USD"
                      value={pair.dailyUsd ?? ''}
                      onChange={(e) => updateProviderCap(p.providerKey, 'dailyUsd', e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
                    />
                    <input
                      type="number"
                      step="1"
                      min="0.5"
                      placeholder="Mensual USD"
                      value={pair.monthlyUsd ?? ''}
                      onChange={(e) => updateProviderCap(p.providerKey, 'monthlyUsd', e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
                    />
                  </div>
                );
              })}
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Topes granulares por herramienta (USD)
              </h4>
              <p className="text-slate-500">Control opcional de gasto diario/mensual por operación de IA.</p>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {operations.map((op) => {
                  const pair = budget.operationBudgetsJson?.[op.operationKey] || {};
                  return (
                    <div key={op.operationKey} className="grid grid-cols-3 items-center gap-2 py-2">
                      <span className="font-mono text-[11px] truncate" title={op.displayName}>
                        {op.operationKey}
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        min="0.1"
                        placeholder="Diario USD"
                        value={pair.dailyUsd ?? ''}
                        onChange={(e) => updateOperationCap(op.operationKey, 'dailyUsd', e.target.value)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 tabular-nums"
                      />
                      <input
                        type="number"
                        step="1"
                        min="0.5"
                        placeholder="Mensual USD"
                        value={pair.monthlyUsd ?? ''}
                        onChange={(e) => updateOperationCap(op.operationKey, 'monthlyUsd', e.target.value)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 tabular-nums"
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Dynamic Pricing Calibration Guard */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-600" />
              <span>Calibración de precios dinámicos por coste real</span>
            </h4>
            <p className="text-slate-500">
              Por seguridad económica, los créditos dinámicos ajustados por tokens/coste real permanecen desactivados hasta completar y confirmar una calibración oficial frente a tus tarifas reales.
            </p>
            <div className="space-y-2.5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmCalibration}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setConfirmCalibration(checked);
                    setBudget({
                      ...budget,
                      dynamicPricingCalibrated: checked,
                      ...(checked ? {} : { dynamicCreditPricingEnabled: false }),
                    });
                  }}
                />
                <span>Confirmo que las tarifas por modelo y los factores de calibración han sido verificados</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(budget.dynamicCreditPricingEnabled)}
                  disabled={!confirmCalibration && !budget.dynamicPricingCalibrated}
                  onChange={(e) =>
                    setBudget({ ...budget, dynamicCreditPricingEnabled: e.target.checked })
                  }
                />
                <span className={!confirmCalibration && !budget.dynamicPricingCalibrated ? 'text-slate-400' : ''}>
                  Activar ajuste dinámico de créditos por coste real en liquidación
                </span>
              </label>

              <input
                type="text"
                value={budget.calibrationNote || ''}
                onChange={(e) => setBudget({ ...budget, calibrationNote: e.target.value })}
                placeholder="Nota de calibración (ej. Revisión tarifas abril 2026)"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>

            <button
              type="submit"
              disabled={savingBudget}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingBudget ? 'Guardando...' : 'Guardar presupuesto y calibración'}</span>
            </button>
          </section>
        </form>
      )}

      {/* SUBTAB 5: HERRAMIENTAS, USUARIOS Y LEDGER */}
      {subTab === 'tools' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Herramientas IA: modelo principal, ruta de fallback y créditos</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-4">Herramienta</th>
                    <th className="py-2 pr-4">Modelo principal</th>
                    <th className="py-2 pr-4">Modelo fallback</th>
                    <th className="py-2 pr-4">Créditos</th>
                    <th className="py-2 pr-4">Límite/min</th>
                    <th className="py-2 text-right">Activa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {operations.map((op) => (
                    <tr key={op.operationKey}>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900 dark:text-white">{op.displayName}</p>
                        <p className="text-[11px] text-slate-400">{op.description}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <Select
                          value={op.recommendedModelKey}
                          onChange={(val) =>
                            void patchOperation(op.operationKey, {
                              recommendedModelKey: val,
                            })
                          }
                          className="min-w-[200px]"
                          options={models.map((m) => ({
                            value: m.modelKey,
                            label: `${m.displayName} (${m.providerKey})`,
                          }))}
                        />
                      </td>
                      <td className="py-3 pr-4">
                        <Select
                          value={op.fallbackModelKey}
                          onChange={(val) =>
                            void patchOperation(op.operationKey, {
                              fallbackModelKey: val,
                            })
                          }
                          className="min-w-[200px]"
                          options={models.map((m) => ({
                            value: m.modelKey,
                            label: `${m.displayName} (${m.providerKey})`,
                          }))}
                        />
                      </td>
                      <td className="py-3 pr-4">
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={op.creditCost}
                          onChange={(e) =>
                            void patchOperation(op.operationKey, {
                              creditCost: Number(e.target.value),
                            })
                          }
                          className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 tabular-nums"
                        />
                      </td>
                      <td className="py-3 pr-4">
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={op.rateLimitPerMin}
                          onChange={(e) =>
                            void patchOperation(op.operationKey, {
                              rateLimitPerMin: Number(e.target.value),
                            })
                          }
                          className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 tabular-nums"
                        />
                      </td>
                      <td className="py-3 text-right">
                        <input
                          type="checkbox"
                          checked={op.enabled}
                          onChange={(e) =>
                            void patchOperation(op.operationKey, { enabled: e.target.checked })
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600" />
                <span>Saldos, nivel IA y bloqueos por estudiante</span>
              </h3>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void loadAIUsers(userSearch);
                    }}
                    placeholder="Buscar estudiante..."
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadAIUsers(userSearch)}
                  className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                >
                  Buscar
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {aiUsers.map((u) => {
                const locked =
                  u.aiBalance?.temporaryLockUntil &&
                  new Date(u.aiBalance.temporaryLockUntil).getTime() > Date.now();
                return (
                  <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900 dark:text-white">
                        {u.displayName} {u.username ? `(@${u.username})` : ''}
                        {locked && (
                          <span className="ml-2 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 px-1.5 py-0.5 text-[10px]">
                            Bloqueado hasta {new Date(u.aiBalance!.temporaryLockUntil!).toLocaleString('es-ES')}
                          </span>
                        )}
                      </p>
                      <p className="text-slate-400">
                        Plan: {u.aiBalance?.planKey || 'FREE'} · Créditos:{' '}
                        {u.aiBalance
                          ? `${u.aiBalance.creditsRemaining}/${u.aiBalance.monthlyAllowance}`
                          : '100/100'}
                      </p>
                    </div>

                    {adjustingUserId === u.id ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Select
                          value={planSelectInput}
                          onChange={setPlanSelectInput}
                          className="min-w-[100px]"
                          options={[
                            { value: 'FREE', label: 'FREE' },
                            { value: 'PLUS', label: 'PLUS' },
                            { value: 'PRO', label: 'PRO' },
                          ]}
                        />
                        <input
                          type="number"
                          value={creditDeltaInput}
                          onChange={(e) => setCreditDeltaInput(e.target.value)}
                          className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 tabular-nums"
                          title="Delta de créditos (+/-)"
                          placeholder="+/- cr"
                        />
                        <input
                          type="number"
                          min={0}
                          value={lockHoursInput}
                          onChange={(e) => setLockHoursInput(e.target.value)}
                          className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 tabular-nums"
                          placeholder="Bloqueo h (0=off)"
                          title="Horas de bloqueo temporal (0 desbloquea)"
                        />
                        <input
                          type="text"
                          value={lockReasonInput}
                          onChange={(e) => setLockReasonInput(e.target.value)}
                          className="w-36 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                          placeholder="Motivo bloqueo"
                        />
                        <button
                          type="button"
                          onClick={() => void applyUserCreditAdjustment(u.id)}
                          className="rounded-lg bg-blue-600 px-2.5 py-1 text-white font-medium"
                        >
                          Aplicar
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdjustingUserId(null)}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setLedgerUserFilter(u.id);
                            void loadLedger(u.id);
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Ver ledger
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustingUserId(u.id);
                            setPlanSelectInput(u.aiBalance?.planKey || 'FREE');
                            setCreditDeltaInput('0');
                            setLockHoursInput('');
                            setLockReasonInput('');
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Ajustar plan / créditos
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Auditable Credit Ledger */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-600" />
                <span>Ledger auditable de créditos IA</span>
              </h3>
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="text"
                  value={ledgerUserFilter}
                  onChange={(e) => setLedgerUserFilter(e.target.value)}
                  placeholder="Filtrar por UUID usuario..."
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => void loadLedger(ledgerUserFilter)}
                  className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-white font-medium"
                >
                  {loadingLedger ? 'Cargando...' : 'Filtrar'}
                </button>
                {ledgerUserFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setLedgerUserFilter('');
                      void loadLedger('');
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5"
                  >
                    Ver todos
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3">Fecha</th>
                    <th className="py-2 pr-3">Usuario</th>
                    <th className="py-2 pr-3">Tipo</th>
                    <th className="py-2 pr-3">Operación</th>
                    <th className="py-2 pr-3">Delta</th>
                    <th className="py-2 pr-3">Saldo tras mov.</th>
                    <th className="py-2">Motivo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ledgerRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        Sin movimientos en el ledger de créditos.
                      </td>
                    </tr>
                  ) : (
                    ledgerRows.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2.5 pr-3 text-slate-400 whitespace-nowrap">
                          {new Date(tx.createdAt).toLocaleString('es-ES')}
                        </td>
                        <td className="py-2.5 pr-3">
                          {tx.displayName} {tx.username ? `(@${tx.username})` : ''}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] font-semibold">
                          {tx.txType}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]">{tx.operationKey}</td>
                        <td
                          className={`py-2.5 pr-3 font-mono font-semibold tabular-nums ${
                            tx.delta >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {tx.delta >= 0 ? `+${tx.delta}` : tx.delta}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums">{tx.balanceAfter}</td>
                        <td className="py-2.5 text-slate-500">{tx.reason}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {subTab === 'voice' && <AdminVoicePanel />}
    </div>
  );
}
