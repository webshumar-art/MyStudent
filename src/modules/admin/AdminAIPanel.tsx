import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  BarChart3,
  Coins,
  Cpu,
  DollarSign,
  KeyRound,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';

type AdminAITab = 'config' | 'analytics' | 'budget' | 'tools';

interface ProviderRow {
  providerKey: string;
  displayName: string;
  enabled: boolean;
  priority: number;
  privacyNotice: string;
  keyConfigured: boolean;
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

interface BudgetRow {
  id: string;
  dailyBudgetUsd: number;
  monthlyBudgetUsd: number;
  autoBlockOnExceed: boolean;
  emergencyStop: boolean;
  retentionDays: number;
  alert50TriggeredAt: string | null;
  alert75TriggeredAt: string | null;
  alert90TriggeredAt: string | null;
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
  };
  byModel: Array<{
    modelKey: string;
    providerKey: string;
    requests: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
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
  } | null;
}

export function AdminAIPanel() {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<AdminAITab>('config');
  const [loading, setLoading] = useState(true);

  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [models, setModels] = useState<ModelRow[]>([]);
  const [operations, setOperations] = useState<OperationRow[]>([]);
  const [plans, setPlans] = useState<PlanLimitRow[]>([]);
  const [budget, setBudget] = useState<BudgetRow | null>(null);
  const [analytics, setAnalytics] = useState<AIAnalyticsData | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [aiUsers, setAiUsers] = useState<AIAdminUserRow[]>([]);
  const [adjustingUserId, setAdjustingUserId] = useState<string | null>(null);
  const [creditDeltaInput, setCreditDeltaInput] = useState('50');
  const [planSelectInput, setPlanSelectInput] = useState('FREE');
  const [savingBudget, setSavingBudget] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      const [cfg, an] = await Promise.all([
        apiFetch<{
          providers: ProviderRow[];
          models: ModelRow[];
          operations: OperationRow[];
          plans: PlanLimitRow[];
          budget: BudgetRow | null;
        }>('/api/ai/admin/config'),
        apiFetch<AIAnalyticsData>('/api/ai/admin/analytics'),
      ]);
      setProviders(cfg.providers);
      setModels(cfg.models);
      setOperations(cfg.operations);
      setPlans(cfg.plans);
      setBudget(cfg.budget);
      setAnalytics(an);
    } catch {
      showToast('No se pudo cargar el control de Inteligencia Artificial.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadAIUsers = useCallback(async (q = '') => {
    try {
      const res = await apiFetch<{ users: AIAdminUserRow[] }>(
        `/api/ai/admin/users?q=${encodeURIComponent(q)}`
      );
      setAiUsers(res.users);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadConfig();
    void loadAIUsers('');
  }, [loadConfig, loadAIUsers]);

  const patchProvider = async (providerKey: string, enabled: boolean) => {
    try {
      await apiFetch(`/api/ai/admin/providers/${providerKey}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      showToast('Proveedor actualizado.', 'success');
      void loadConfig();
    } catch {
      showToast('Error actualizando proveedor.', 'error');
    }
  };

  const patchModel = async (
    modelKey: string,
    patch: Partial<{ enabled: boolean; isDefault: boolean }>
  ) => {
    try {
      await apiFetch(`/api/ai/admin/models/${modelKey}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast('Modelo actualizado.', 'success');
      void loadConfig();
    } catch {
      showToast('Error actualizando modelo.', 'error');
    }
  };

  const patchOperation = async (
    operationKey: string,
    patch: Partial<Pick<OperationRow, 'enabled' | 'creditCost' | 'recommendedModelKey' | 'rateLimitPerMin'>>
  ) => {
    try {
      await apiFetch(`/api/ai/admin/operations/${operationKey}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast('Herramienta actualizada.', 'success');
      void loadConfig();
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
      void loadConfig();
    } catch {
      showToast('Error guardando límites del plan.', 'error');
    }
  };

  const saveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!budget) return;
    setSavingBudget(true);
    try {
      await apiFetch('/api/ai/admin/budget', {
        method: 'PATCH',
        body: JSON.stringify({
          dailyBudgetUsd: budget.dailyBudgetUsd,
          monthlyBudgetUsd: budget.monthlyBudgetUsd,
          autoBlockOnExceed: budget.autoBlockOnExceed,
          emergencyStop: budget.emergencyStop,
          retentionDays: budget.retentionDays,
        }),
      });
      showToast('Control de presupuesto guardado.', 'success');
      void loadConfig();
    } catch {
      showToast('No se pudo guardar el presupuesto.', 'error');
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
      void loadConfig();
    } catch {
      showToast('No se pudo cambiar el estado de emergencia.', 'error');
    }
  };

  const applyUserCreditAdjustment = async (userId: string) => {
    try {
      await apiFetch(`/api/ai/admin/users/${userId}/credits`, {
        method: 'POST',
        body: JSON.stringify({
          planKey: planSelectInput,
          creditDelta: Number(creditDeltaInput || 0),
          reason: 'Ajuste desde Centro de Control IA',
        }),
      });
      setAdjustingUserId(null);
      showToast('Plan y créditos actualizados.', 'success');
      void loadAIUsers(userSearch);
    } catch {
      showToast('No se pudo actualizar el usuario.', 'error');
    }
  };

  if (loading) {
    return <LoadingState rows={4} label="Cargando gestión de MyStudent AI..." />;
  }

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 text-xs">
          {[
            { id: 'config', label: 'Configuración', icon: <Settings className="w-3.5 h-3.5" /> },
            { id: 'analytics', label: 'Consumo y costes', icon: <BarChart3 className="w-3.5 h-3.5" /> },
            { id: 'budget', label: 'Presupuesto', icon: <DollarSign className="w-3.5 h-3.5" /> },
            { id: 'tools', label: 'Herramientas y usuarios', icon: <Wrench className="w-3.5 h-3.5" /> },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as AdminAITab)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                subTab === t.id
                  ? 'liquid-btn-primary text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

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

      {/* SUBTAB 1: CONFIGURACIÓN */}
      {subTab === 'config' && (
        <div className="space-y-6">
          {/* Providers (server env key status only - never input/display secrets) */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Proveedores conectados</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Las claves API se gestionan exclusivamente por variables de entorno en el servidor (`GEMINI_API_KEY`, `OPENAI_API_KEY`).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {providers.map((p) => (
                <div
                  key={p.providerKey}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{p.displayName}</p>
                    <p className="text-slate-500 mt-0.5">
                      Variable de entorno:{' '}
                      <span
                        className={
                          p.keyConfigured ? 'text-emerald-600 font-medium' : 'text-amber-600 font-medium'
                        }
                      >
                        {p.keyConfigured ? 'Configurada en servidor' : 'No configurada'}
                      </span>
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={p.enabled}
                      onChange={(e) => void patchProvider(p.providerKey, e.target.checked)}
                    />
                    <span>{p.enabled ? 'Activo' : 'Inactivo'}</span>
                  </label>
                </div>
              ))}
            </div>
          </section>

          {/* Models Matrix */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-600" />
              <span>Modelos y costes estimados</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-4">Modelo</th>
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
                      <td className="py-3 pr-4">{m.tier}</td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        ${m.inputCostPer1mUsd} / ${m.outputCostPer1mUsd}
                      </td>
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          onClick={() => void patchModel(m.modelKey, { isDefault: true, enabled: true })}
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
                            onChange={(e) => void patchModel(m.modelKey, { enabled: e.target.checked })}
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
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Coins className="w-4 h-4 text-emerald-600" />
                <span>Límites internos por nivel de acceso (sin cobro activo)</span>
              </h3>
            </div>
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

      {/* SUBTAB 2: CONSUMO Y COSTES */}
      {subTab === 'analytics' && analytics && (
        <div className="space-y-6">
          <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 px-4 py-3 text-xs text-blue-900 dark:text-blue-200">
            Privacidad: este panel muestra únicamente métricas técnicas y económicas agregadas. Nunca expone conversaciones ni documentos privados de los estudiantes.
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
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
              <p className="text-xs text-slate-500">Tokens este mes (In/Out)</p>
              <p className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {analytics.month.inputTokens.toLocaleString('es-ES')} /{' '}
                {analytics.month.outputTokens.toLocaleString('es-ES')}
              </p>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {analytics.month.creditsCharged} créditos consumidos
              </p>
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
                Top usuarios por consumo (métricas)
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {analytics.topUsers.length === 0 ? (
                  <p className="py-4 text-slate-400">Sin actividad registrada este mes.</p>
                ) : (
                  analytics.topUsers.map((u) => (
                    <div key={u.userId} className="py-2.5 flex items-center justify-between gap-2">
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
            </section>
          </div>
        </div>
      )}

      {/* SUBTAB 3: PRESUPUESTO */}
      {subTab === 'budget' && budget && (
        <form
          onSubmit={saveBudget}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 max-w-2xl"
        >
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              <span>Control de presupuesto y retención</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Protege contra picos de consumo con alertas automáticas al 50%, 75% y 90% y bloqueo opcional al exceder el límite.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Tope diario (USD)</span>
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
              <span className="font-medium text-slate-700 dark:text-slate-300">Tope mensual (USD)</span>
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

          <div className="space-y-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={budget.autoBlockOnExceed}
                onChange={(e) => setBudget({ ...budget, autoBlockOnExceed: e.target.checked })}
              />
              <span>Bloquear nuevas peticiones automáticamente si se alcanza el presupuesto diario o mensual</span>
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1">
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
            type="submit"
            disabled={savingBudget}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingBudget ? 'Guardando...' : 'Guardar presupuesto'}</span>
          </button>
        </form>
      )}

      {/* SUBTAB 4: HERRAMIENTAS Y USUARIOS */}
      {subTab === 'tools' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Coste en créditos y modelo por herramienta</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-4">Herramienta</th>
                    <th className="py-2 pr-4">Modelo asignado</th>
                    <th className="py-2 pr-4">Coste créditos</th>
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
                        <select
                          value={op.recommendedModelKey}
                          onChange={(e) =>
                            void patchOperation(op.operationKey, {
                              recommendedModelKey: e.target.value,
                            })
                          }
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                        >
                          {models.map((m) => (
                            <option key={m.modelKey} value={m.modelKey}>
                              {m.displayName}
                            </option>
                          ))}
                        </select>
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
                      <td className="py-3 pr-4 font-mono tabular-nums">{op.rateLimitPerMin}/min</td>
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
                <span>Saldos y nivel IA por estudiante</span>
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
              {aiUsers.map((u) => (
                <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">
                      {u.displayName} {u.username ? `(@${u.username})` : ''}
                    </p>
                    <p className="text-slate-400">
                      Plan: {u.aiBalance?.planKey || 'FREE'} · Créditos:{' '}
                      {u.aiBalance ? `${u.aiBalance.creditsRemaining}/${u.aiBalance.monthlyAllowance}` : '100/100'}
                    </p>
                  </div>

                  {adjustingUserId === u.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={planSelectInput}
                        onChange={(e) => setPlanSelectInput(e.target.value)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                      >
                        <option value="FREE">FREE</option>
                        <option value="PLUS">PLUS</option>
                        <option value="PRO">PRO</option>
                      </select>
                      <input
                        type="number"
                        value={creditDeltaInput}
                        onChange={(e) => setCreditDeltaInput(e.target.value)}
                        className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 tabular-nums"
                        title="Delta de créditos (+/-)"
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
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustingUserId(u.id);
                        setPlanSelectInput(u.aiBalance?.planKey || 'FREE');
                        setCreditDeltaInput('0');
                      }}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Ajustar plan / créditos
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
