import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Cookie,
  Download,
  ExternalLink,
  FileCheck,
  FileText,
  HeartHandshake,
  HelpCircle,
  History,
  Lock,
  RotateCcw,
  Scale,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { LegalDocModal } from './LegalDocModal.tsx';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  type CookieConsentState,
  getLocalCookieConsent,
} from '../../components/legal/CookieConsentBanner.tsx';

interface LegalDocListItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  audience: string;
  summary: string;
  versionsCount: number;
  currentVersion: {
    id: string;
    versionLabel: string;
    status: string;
    changeSummary: string;
    pendingLegalFields: string[];
    isCompleteForFinal: boolean;
    publishedAt: string | null;
  } | null;
}

interface CoexistencePolicyItem {
  id: string;
  slug: string;
  title: string;
  topic: string;
  ruleSummary: string;
  detailedRules: string;
  minorProtectionNote: string;
}

interface PrivacyStatusPayload {
  ageInfo: {
    birthDate: string | null;
    ageTier: 'UNDER_14' | 'TEEN_14_17' | 'ADULT' | 'UNDECLARED';
    under14AccessLocked: boolean;
    under14RegistrationEnabled: boolean;
  };
  schoolName: string;
  privacySettings: {
    showBioPublicly: boolean;
    showCoursePublicly: boolean;
    showSchoolPublicly: boolean;
    allowFriendRequestsFrom: 'ANYONE' | 'FRIENDS_ONLY' | 'NO_ONE';
    allowDirectMessagesFrom: 'ANYONE' | 'FRIENDS_ONLY' | 'NO_ONE';
    highPrivacyMode: boolean;
  };
  acceptances: Array<{
    id: string;
    documentSlug: string;
    versionLabel: string;
    acceptedAt: string;
  }>;
  guardianAuthorizations: Array<{
    id: string;
    guardianFullName: string;
    guardianEmail: string;
    relationship: string;
    verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'WITHDRAWN';
    createdAt: string;
  }>;
  privacyRequests: Array<{
    id: string;
    requestType: string;
    status: string;
    description: string;
    resolutionNote: string;
    createdAt: string;
  }>;
  accountDeletionRequests: Array<{
    id: string;
    status: 'REQUESTED' | 'GRACE_PERIOD' | 'COMPLETED' | 'CANCELLED';
    reason: string;
    scheduledPurgeAt: string | null;
    createdAt: string;
  }>;
  moderationAppeals: Array<{
    id: string;
    reason: string;
    status: 'PENDING' | 'UNDER_REVIEW' | 'UPHELD' | 'OVERTURNED';
    resolutionNote: string;
    createdAt: string;
  }>;
  myModerationActions: Array<{
    id: string;
    actionType: string;
    reason: string;
    createdAt: string;
  }>;
}

export function LegalCenterView() {
  const { profile, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'docs' | 'privacy' | 'arco' | 'coexistence' | 'cookies'>('docs');
  const [loading, setLoading] = useState(true);

  // Docs tab state
  const [documents, setDocuments] = useState<LegalDocListItem[]>([]);
  const [docSearch, setDocSearch] = useState('');
  const [docCategory, setDocCategory] = useState('ALL');
  const [modalSlug, setModalSlug] = useState<string | null>(null);
  const [draftBanner, setDraftBanner] = useState<string | null>(null);

  // Status & Privacy state
  const [statusData, setStatusData] = useState<PrivacyStatusPayload | null>(null);
  const [birthDateInput, setBirthDateInput] = useState('');
  const [savingAge, setSavingAge] = useState(false);
  const [privacySettings, setPrivacySettings] = useState({
    showBioPublicly: true,
    showCoursePublicly: false,
    showSchoolPublicly: false,
    allowFriendRequestsFrom: 'ANYONE' as const,
    allowDirectMessagesFrom: 'FRIENDS_ONLY' as const,
    highPrivacyMode: false,
  });
  const [schoolNameInput, setSchoolNameInput] = useState('');
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  // Guardian form
  const [guardianName, setGuardianName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [guardianRel, setGuardianRel] = useState('MADRE_PADRE_TUTOR');
  const [submittingGuardian, setSubmittingGuardian] = useState(false);

  // ARCO+ state
  const [arcoType, setArcoType] = useState('ACCESS');
  const [arcoDetails, setArcoDetails] = useState('');
  const [submittingArco, setSubmittingArco] = useState(false);
  const [exportingData, setExportingData] = useState(false);

  // Structured Deletion
  const [deletionPhrase, setDeletionPhrase] = useState('');
  const [deletionReason, setDeletionReason] = useState('');
  const [submittingDeletion, setSubmittingDeletion] = useState(false);

  // Coexistence & Appeals state
  const [policies, setPolicies] = useState<CoexistencePolicyItem[]>([]);
  const [appealReason, setAppealReason] = useState('');
  const [appealActionId, setAppealActionId] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);

  // Cookies state
  const [cookieConsent, setCookieConsent] = useState<CookieConsentState | null>(() => getLocalCookieConsent());

  const loadAll = async () => {
    try {
      setLoading(true);
      const [docsRes, statusRes, coexRes] = await Promise.all([
        apiFetch<{ documents: LegalDocListItem[]; draftBanner?: string | null }>('/api/legal/documents'),
        apiFetch<PrivacyStatusPayload>('/api/legal/my-status'),
        apiFetch<{ policies: CoexistencePolicyItem[] }>('/api/legal/coexistence'),
      ]);

      setDocuments(docsRes.documents);
      setDraftBanner(docsRes.draftBanner || null);
      setStatusData(statusRes);
      setPolicies(coexRes.policies);

      if (statusRes.ageInfo.birthDate) {
        setBirthDateInput(statusRes.ageInfo.birthDate);
      }
      setSchoolNameInput(statusRes.schoolName || '');
      setPrivacySettings(statusRes.privacySettings as any);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al cargar el Centro Legal.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveAge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!birthDateInput) return;
    setSavingAge(true);
    try {
      const res = await apiFetch<{
        ageInfo: PrivacyStatusPayload['ageInfo'];
        privacySettings: PrivacyStatusPayload['privacySettings'];
      }>('/api/legal/age-info', {
        method: 'PATCH',
        body: JSON.stringify({ birthDate: birthDateInput }),
      });
      showToast('Información de edad actualizada.', 'success');
      if (statusData) {
        setStatusData({ ...statusData, ageInfo: res.ageInfo, privacySettings: res.privacySettings });
      }
      await refreshProfile();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la fecha de nacimiento.', 'error');
    } finally {
      setSavingAge(false);
    }
  };

  const handleSavePrivacySettings = async () => {
    setSavingPrivacy(true);
    try {
      await apiFetch('/api/legal/privacy-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          schoolName: schoolNameInput,
          privacySettings,
        }),
      });
      showToast('Ajustes de privacidad guardados.', 'success');
      await refreshProfile();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar privacidad.', 'error');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleSubmitGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingGuardian(true);
    try {
      await apiFetch('/api/legal/guardian-authorizations', {
        method: 'POST',
        body: JSON.stringify({
          guardianFullName: guardianName,
          guardianEmail,
          relationship: guardianRel,
          allowCommunity: true,
        }),
      });
      showToast('Solicitud de autorización parental registrada para revisión.', 'success');
      setGuardianName('');
      setGuardianEmail('');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al registrar tutor.', 'error');
    } finally {
      setSubmittingGuardian(false);
    }
  };

  const handleWithdrawGuardian = async (id: string) => {
    try {
      await apiFetch(`/api/legal/guardian-authorizations/${id}/withdraw`, { method: 'POST' });
      showToast('Autorización parental retirada.', 'info');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo retirar.', 'error');
    }
  };

  const handleSubmitArco = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingArco(true);
    try {
      const res = await apiFetch<{ supportTicketId: string }>('/api/legal/privacy-requests', {
        method: 'POST',
        body: JSON.stringify({
          requestType: arcoType,
          description: arcoDetails,
        }),
      });
      showToast(`Solicitud ARCO+ registrada y vinculada a Soporte (#${res.supportTicketId.slice(0, 8)}).`, 'success');
      setArcoDetails('');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al enviar solicitud ARCO+.', 'error');
    } finally {
      setSubmittingArco(false);
    }
  };

  const handleExportData = async () => {
    setExportingData(true);
    try {
      const token = await getAuthToken();
      const resp = await fetch('/api/auth/export-data', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('No se pudo generar la exportación.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mystudent-datos-${profile?.username || 'estudiante'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Copia de datos personales descargada en JSON.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error en exportación.', 'error');
    } finally {
      setExportingData(false);
    }
  };

  const handleRequestStructuredDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deletionPhrase.trim().toUpperCase() !== 'ELIMINAR') {
      showToast('Escribe ELIMINAR para confirmar la solicitud.', 'error');
      return;
    }
    setSubmittingDeletion(true);
    try {
      await apiFetch('/api/legal/account-deletion', {
        method: 'POST',
        body: JSON.stringify({
          confirmationPhrase: 'ELIMINAR',
          reason: deletionReason,
        }),
      });
      showToast('Solicitud de baja programada con periodo de gracia de 14 días.', 'info');
      setDeletionPhrase('');
      setDeletionReason('');
      loadAll();
      await refreshProfile();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo programar la baja.', 'error');
    } finally {
      setSubmittingDeletion(false);
    }
  };

  const handleCancelDeletion = async (id: string) => {
    try {
      await apiFetch(`/api/legal/account-deletion/${id}`, { method: 'DELETE' });
      showToast('Solicitud de baja cancelada. Tu cuenta continúa activa.', 'success');
      loadAll();
      await refreshProfile();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cancelar la baja.', 'error');
    }
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingAppeal(true);
    try {
      await apiFetch('/api/legal/appeals', {
        method: 'POST',
        body: JSON.stringify({
          reason: appealReason,
          moderationActionId: appealActionId || undefined,
        }),
      });
      showToast('Apelación enviada para revisión humana por el equipo.', 'success');
      setAppealReason('');
      setAppealActionId('');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al registrar apelación.', 'error');
    } finally {
      setSubmittingAppeal(false);
    }
  };

  const handleUpdateCookies = async (analytics: boolean, preferences: boolean) => {
    const clientConsentId = cookieConsent?.clientConsentId || `c-${Math.random().toString(36).substring(2, 12)}`;
    const next: CookieConsentState = {
      necessary: true,
      analytics,
      preferences,
      clientConsentId,
      policyVersion: '0.1-borrador',
    };
    try {
      localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(next));
      setCookieConsent(next);
      window.dispatchEvent(new CustomEvent('mystudent:cookie-consent-updated', { detail: next }));
      await apiFetch('/api/legal/cookies', {
        method: 'POST',
        body: JSON.stringify(next),
      });
      showToast('Preferencias de cookies guardadas.', 'success');
    } catch (err) {
      showToast('Preferencia guardada localmente.', 'info');
    }
  };

  const filteredDocs = documents.filter((d) => {
    if (docCategory !== 'ALL' && d.category !== docCategory) return false;
    if (docSearch) {
      const hay = `${d.title} ${d.summary} ${d.category}`.toLowerCase();
      if (!hay.includes(docSearch.toLowerCase())) return false;
    }
    return true;
  });

  return (
    <div className="space-y-8">
      {/* Hero Header */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/80 px-3 py-1 text-xs font-mono font-medium text-blue-700 dark:text-blue-300">
              <Scale className="w-3.5 h-3.5" />
              <span>CENTRO LEGAL, PRIVACIDAD Y CONVIVENCIA</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Privacidad, Normas y Cumplimiento
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Consulta los 18 documentos oficiales de la plataforma, configura tus controles de
              privacidad por defecto, ejerce tus derechos ARCO+ con soporte integrado y conoce las
              normas de convivencia y garantías para menores.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportData}
              disabled={exportingData}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 transition-colors disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>{exportingData ? 'Exportando...' : 'Descargar mis datos (JSON)'}</span>
            </button>
          </div>
        </div>

        {/* Draft Notice if placeholders pending */}
        {draftBanner && (
          <div className="rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
            <div className="space-y-0.5 leading-relaxed">
              <span className="font-bold uppercase tracking-wider text-[11px] text-amber-800 dark:text-amber-300">
                Aviso de transparencia legal:
              </span>{' '}
              <span>{draftBanner}</span>
            </div>
          </div>
        )}

        {/* Tab switcher */}
        <div className="flex items-center gap-1 overflow-x-auto pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('docs')}
            className={`rounded-xl px-4 py-2 font-medium transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'docs'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Documentos legales ({documents.length || 18})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`rounded-xl px-4 py-2 font-medium transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'privacy'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Privacidad, edad y tutores</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('arco')}
            className={`rounded-xl px-4 py-2 font-medium transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'arco'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Derechos ARCO+ y cuenta</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('coexistence')}
            className={`rounded-xl px-4 py-2 font-medium transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'coexistence'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <HeartHandshake className="w-4 h-4" />
            <span>Convivencia y apelaciones</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cookies')}
            className={`rounded-xl px-4 py-2 font-medium transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'cookies'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Cookie className="w-4 h-4" />
            <span>Cookies</span>
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* TAB 1: DOCUMENTOS LEGALES (18) */}
      {/* ============================================================== */}
      {activeTab === 'docs' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={docSearch}
                onChange={(e) => setDocSearch(e.target.value)}
                placeholder="Buscar documento por título o materia..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDocs.map((doc) => (
              <div
                key={doc.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between space-y-4 shadow-sm hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="rounded-md bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 text-blue-700 dark:text-blue-300">
                      {doc.category}
                    </span>
                    <span className="text-slate-400">
                      v{doc.currentVersion?.versionLabel || '0.1'} ({doc.currentVersion?.status || 'DRAFT'})
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
                    {doc.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-3 leading-relaxed">
                    {doc.summary}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-slate-400 font-mono">
                    {doc.versionsCount} versión(es)
                  </span>
                  <button
                    type="button"
                    onClick={() => setModalSlug(doc.slug)}
                    className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-500"
                  >
                    <span>Leer documento</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: PRIVACIDAD, EDAD Y TUTORES */}
      {/* ============================================================== */}
      {activeTab === 'privacy' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Column 1 & 2: Privacy controls */}
          <div className="lg:col-span-2 space-y-6">
            {/* Age Tier Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Tramo de edad y protección del estudiante
                </h3>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Clasificación actual:
                  </span>
                  <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                    {statusData?.ageInfo.ageTier === 'UNDER_14'
                      ? 'MENOR DE 14 AÑOS (UNDER_14)'
                      : statusData?.ageInfo.ageTier === 'TEEN_14_17'
                      ? 'ADOLESCENTE 14–17 AÑOS (TEEN_14_17)'
                      : statusData?.ageInfo.ageTier === 'ADULT'
                      ? 'MAYOR DE EDAD (ADULT)'
                      : 'NO DECLARADO (UNDECLARED)'}
                  </span>
                </div>
                {statusData?.ageInfo.under14AccessLocked && (
                  <p className="text-amber-700 dark:text-amber-400 text-[11px] pt-1">
                    Cuenta sujeta a autorización parental verificada para funciones comunitarias.
                  </p>
                )}
                {!statusData?.ageInfo.under14RegistrationEnabled && (
                  <p className="text-slate-500 text-[11px]">
                    El registro de menores de 14 años está desactivado de forma predeterminada hasta
                    la validación jurídica y técnica del procedimiento correspondiente.
                  </p>
                )}
              </div>

              <form onSubmit={handleSaveAge} className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 text-xs">
                <div className="flex-1 space-y-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    Fecha de nacimiento (privada, solo para calcular tramo legal):
                  </label>
                  <input
                    type="date"
                    value={birthDateInput}
                    onChange={(e) => setBirthDateInput(e.target.value)}
                    max={new Date().toISOString().slice(0, 10)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingAge}
                  className="rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold px-4 py-2 disabled:opacity-60 transition-colors shrink-0"
                >
                  {savingAge ? 'Guardando...' : 'Actualizar fecha'}
                </button>
              </form>
            </div>

            {/* Granular Privacy Toggles */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-blue-600" />
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Ajustes de visibilidad y contacto
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleSavePrivacySettings}
                  disabled={savingPrivacy}
                  className="rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold px-4 py-1.5 text-xs disabled:opacity-60"
                >
                  {savingPrivacy ? 'Guardando...' : 'Guardar ajustes'}
                </button>
              </div>

              <div className="space-y-4 text-xs">
                {/* High Privacy Mode */}
                <div className="rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30 p-4 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="font-bold text-blue-950 dark:text-blue-200">
                      Modo de Alta Privacidad (Recomendado para menores)
                    </p>
                    <p className="text-blue-900/70 dark:text-blue-300 text-[11px] leading-relaxed">
                      Oculta automáticamente bio y curso a personas fuera de tus clases, y restringe
                      solicitudes de contacto exclusivamente a tu entorno escolar.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={privacySettings.highPrivacyMode}
                    onChange={(e) =>
                      setPrivacySettings({ ...privacySettings, highPrivacyMode: e.target.checked })
                    }
                    className="mt-1 h-4 w-4 rounded text-blue-600 border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                </div>

                {/* School Name */}
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    Centro educativo (privado por defecto):
                  </label>
                  <input
                    type="text"
                    value={schoolNameInput}
                    onChange={(e) => setSchoolNameInput(e.target.value)}
                    placeholder="IES / Colegio / Instituto..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-slate-900 dark:text-white"
                  />
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      id="showSchoolPublicly"
                      checked={privacySettings.showSchoolPublicly}
                      onChange={(e) =>
                        setPrivacySettings({
                          ...privacySettings,
                          showSchoolPublicly: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded text-blue-600"
                    />
                    <label htmlFor="showSchoolPublicly" className="text-[11px] text-slate-500">
                      Mostrar el nombre del centro en mi perfil público (no recomendado para menores)
                    </label>
                  </div>
                </div>

                {/* Friend requests policy */}
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    ¿Quién puede enviarte solicitudes de amistad?
                  </label>
                  <select
                    value={privacySettings.allowFriendRequestsFrom}
                    onChange={(e) =>
                      setPrivacySettings({
                        ...privacySettings,
                        allowFriendRequestsFrom: e.target.value as any,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-white"
                  >
                    <option value="ANYONE">Cualquier estudiante registrado</option>
                    <option value="CLASSES_AND_GROUPS">Solo compañeros de mis clases y grupos</option>
                    <option value="NOBODY">Nadie (bloqueo total de solicitudes entrantes)</option>
                  </select>
                </div>

                {/* DMs policy */}
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    ¿Quién puede enviarte mensajes directos?
                  </label>
                  <select
                    value={privacySettings.allowDirectMessagesFrom}
                    onChange={(e) =>
                      setPrivacySettings({
                        ...privacySettings,
                        allowDirectMessagesFrom: e.target.value as any,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-white"
                  >
                    <option value="FRIENDS_ONLY">Solo mis amigos aceptados</option>
                    <option value="CLASSES_AND_GROUPS">Compañeros de mis clases y grupos</option>
                    <option value="NOBODY">Nadie (cerrar mensajes directos privados)</option>
                  </select>
                </div>

                {/* Bio and Course toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <label className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={privacySettings.showBioPublicly}
                      onChange={(e) =>
                        setPrivacySettings({
                          ...privacySettings,
                          showBioPublicly: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded text-blue-600"
                    />
                    <span className="text-[11px] text-slate-700 dark:text-slate-300">
                      Mostrar biografía en perfil público
                    </span>
                  </label>

                  <label className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={privacySettings.showCoursePublicly}
                      onChange={(e) =>
                        setPrivacySettings({
                          ...privacySettings,
                          showCoursePublicly: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded text-blue-600"
                    />
                    <span className="text-[11px] text-slate-700 dark:text-slate-300">
                      Mostrar curso escolar en perfil público
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Column 3: Guardian Authorizations Card */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Autorización parental (Tutores)
                </h3>
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                Vincula a tu padre, madre o tutor legal. Nunca solicitamos documentos de identidad
                ni reconocimiento por cámara; la verificación se canaliza de forma no invasiva y
                revisada por administración.
              </p>

              {/* Existing authorizations list */}
              {statusData?.guardianAuthorizations &&
                statusData.guardianAuthorizations.length > 0 && (
                  <div className="space-y-2 text-xs">
                    <p className="font-semibold text-slate-700 dark:text-slate-300 text-[11px]">
                      Tutor(es) registrados:
                    </p>
                    {statusData.guardianAuthorizations.map((g) => (
                      <div
                        key={g.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {g.guardianFullName}
                          </span>
                          <span className="text-[10px] font-mono uppercase text-blue-600">
                            {g.verificationStatus}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">{g.guardianEmail}</p>
                        {g.verificationStatus !== 'WITHDRAWN' && (
                          <button
                            type="button"
                            onClick={() => handleWithdrawGuardian(g.id)}
                            className="text-[10px] text-red-600 hover:underline pt-1"
                          >
                            Retirar autorización
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

              {/* Add guardian form */}
              <form onSubmit={handleSubmitGuardian} className="space-y-3 pt-2 text-xs">
                <p className="font-semibold text-slate-700 dark:text-slate-300 text-[11px]">
                  Registrar nuevo tutor legal:
                </p>
                <input
                  type="text"
                  required
                  placeholder="Nombre y apellidos del tutor..."
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-white"
                />
                <input
                  type="email"
                  required
                  placeholder="Correo electrónico del tutor..."
                  value={guardianEmail}
                  onChange={(e) => setGuardianEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-white"
                />
                <select
                  value={guardianRel}
                  onChange={(e) => setGuardianRel(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-white"
                >
                  <option value="MADRE_PADRE_TUTOR">Madre / Padre / Tutor Legal</option>
                  <option value="REPRESENTANTE_LEGAL">Representante Legal</option>
                </select>
                <button
                  type="submit"
                  disabled={submittingGuardian}
                  className="w-full rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white font-semibold py-2 transition-colors disabled:opacity-60"
                >
                  {submittingGuardian ? 'Registrando...' : 'Solicitar autorización'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: DERECHOS ARCO+ Y ELIMINACIÓN DE CUENTA */}
      {/* ============================================================== */}
      {activeTab === 'arco' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* ARCO+ Request Form */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Ejercicio oficial de Derechos de Privacidad (ARCO+)
              </h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Presenta una solicitud tipificada conforme al RGPD. Se genera automáticamente un
              ticket enlazado en Soporte para verificar tu identidad y registrar la resolución
              dentro de los plazos legales.
            </p>

            <form onSubmit={handleSubmitArco} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-medium text-slate-700 dark:text-slate-300">
                  Tipo de derecho que deseas ejercer:
                </label>
                <select
                  value={arcoType}
                  onChange={(e) => setArcoType(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-white"
                >
                  <option value="ACCESS">Acceso (consultar datos conservados)</option>
                  <option value="RECTIFICATION">Rectificación (corregir datos erróneos)</option>
                  <option value="ERASURE">Supresión / Cancelación (derecho al olvido)</option>
                  <option value="RESTRICTION">Limitación del tratamiento</option>
                  <option value="OBJECTION">Oposición al tratamiento</option>
                  <option value="PORTABILITY">Portabilidad de datos</option>
                  <option value="CONSENT_WITHDRAWAL">Retirada de consentimiento previo</option>
                  <option value="COMPLAINT">Reclamación de privacidad</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-medium text-slate-700 dark:text-slate-300">
                  Detalle y alcance de tu solicitud:
                </label>
                <textarea
                  rows={4}
                  required
                  value={arcoDetails}
                  onChange={(e) => setArcoDetails(e.target.value)}
                  placeholder="Indica con claridad qué datos o tratamiento deseas modificar, limitar o suprimir..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={submittingArco}
                className="w-full rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingArco ? 'Enviando solicitud...' : 'Registrar solicitud ARCO+'}</span>
              </button>
            </form>

            {/* List of past ARCO+ requests */}
            {statusData?.privacyRequests && statusData.privacyRequests.length > 0 && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                <p className="font-semibold text-slate-700 dark:text-slate-300 text-[11px]">
                  Tus solicitudes registradas:
                </p>
                <div className="space-y-2">
                  {statusData.privacyRequests.map((pr) => (
                    <div
                      key={pr.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950 space-y-1"
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-bold text-blue-600">{pr.requestType}</span>
                        <span className="uppercase text-slate-500">{pr.status}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 text-[11px] line-clamp-2">
                        {pr.description}
                      </p>
                      {pr.resolutionNote && (
                        <p className="text-[11px] text-emerald-600 pt-1 border-t border-slate-200/60 dark:border-slate-800/60">
                          <strong>Resolución:</strong> {pr.resolutionNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Structured Account Deletion & Grace Period */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-red-600" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Baja estructurada y eliminación de cuenta
              </h3>
            </div>

            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-1.5 leading-relaxed">
              <p className="font-semibold">Transparencia sobre la supresión de datos:</p>
              <p>
                Al solicitar la baja se programará un periodo de gracia de 14 días durante el cual
                puedes cancelar la eliminación. Al término, se purgan tus asignaturas, tareas, notas,
                mensajes y datos personales. Los registros estrictamente necesarios por deber legal
                o auditoría de seguridad se conservan bloqueados de forma limitada conforme a la ley.
              </p>
            </div>

            {/* Active deletion request banner */}
            {statusData?.accountDeletionRequests?.find(
              (r) => r.status === 'REQUESTED' || r.status === 'GRACE_PERIOD'
            ) ? (
              <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 text-xs space-y-3">
                <div className="flex items-center gap-2 font-bold text-red-700 dark:text-red-400">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Solicitud de baja en periodo de gracia activa</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Tu cuenta está programada para eliminación definitiva. Si cambias de opinión,
                  puedes cancelar la solicitud antes de que expire el plazo.
                </p>
                {(() => {
                  const activeReq = statusData.accountDeletionRequests.find(
                    (r) => r.status === 'REQUESTED' || r.status === 'GRACE_PERIOD'
                  );
                  return activeReq ? (
                    <button
                      type="button"
                      onClick={() => handleCancelDeletion(activeReq.id)}
                      className="rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold px-4 py-2 hover:opacity-90"
                    >
                      Cancelar solicitud de eliminación y conservar mi cuenta
                    </button>
                  ) : null;
                })()}
              </div>
            ) : (
              <form onSubmit={handleRequestStructuredDeletion} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    Motivo de la baja (opcional):
                  </label>
                  <textarea
                    rows={2}
                    value={deletionReason}
                    onChange={(e) => setDeletionReason(e.target.value)}
                    placeholder="Cuéntanos brevemente el motivo..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    Escribe <strong className="text-red-600 font-mono">ELIMINAR</strong> para
                    confirmar:
                  </label>
                  <input
                    type="text"
                    required
                    value={deletionPhrase}
                    onChange={(e) => setDeletionPhrase(e.target.value)}
                    placeholder="ELIMINAR"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 font-mono uppercase text-slate-900 dark:text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingDeletion || deletionPhrase.trim().toUpperCase() !== 'ELIMINAR'}
                  className="w-full rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold py-2.5 transition-colors disabled:opacity-60"
                >
                  {submittingDeletion ? 'Programando baja...' : 'Programar baja con periodo de gracia'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 4: CONVIVENCIA, SANCIONES Y APELACIONES */}
      {/* ============================================================== */}
      {activeTab === 'coexistence' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Rules list */}
          <div className="lg:col-span-2 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center gap-2">
                <HeartHandshake className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  14 Normas Oficiales de Convivencia Escolar y Digital
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {policies.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/50 dark:bg-slate-950/50 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="font-bold text-blue-600">{p.topic}</span>
                    </div>
                    <p className="font-semibold text-slate-900 dark:text-white leading-snug">
                      {p.title}
                    </p>
                    <p className="text-slate-500 leading-relaxed text-[11px]">{p.ruleSummary}</p>
                    {p.minorProtectionNote && (
                      <p className="text-[10px] text-indigo-600 dark:text-indigo-400 pt-1 border-t border-slate-200/50 dark:border-slate-800/50">
                        {p.minorProtectionNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Sanciones graduadas y Apelaciones */}
          <div className="space-y-6">
            {/* 5-Level Scale Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Escala de sanciones en 5 niveles:
              </h4>
              <div className="space-y-2">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                  <span className="font-bold text-slate-900 dark:text-white">1. Advertencia:</span>{' '}
                  <span className="text-slate-500">Aviso educativo informativo sin bloqueo.</span>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                  <span className="font-bold text-slate-900 dark:text-white">2. Retirada de contenido:</span>{' '}
                  <span className="text-slate-500">Borrado de publicaciones o mensajes que violan normas.</span>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                  <span className="font-bold text-slate-900 dark:text-white">3. Restricción temporal:</span>{' '}
                  <span className="text-slate-500">Pausa temporal en interacción social ante reincidencia.</span>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                  <span className="font-bold text-slate-900 dark:text-white">4. Suspensión temporal:</span>{' '}
                  <span className="text-slate-500">Bloqueo de acceso con fecha límite determinada.</span>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                  <span className="font-bold text-red-600">5. Bloqueo permanente:</span>{' '}
                  <span className="text-slate-500">Casos graves, riesgo para menores o fraude crítico.</span>
                </div>
              </div>
            </div>

            {/* Appeal Form */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Presentar apelación motivada:
              </h4>
              <p className="text-slate-500 leading-relaxed text-[11px]">
                Tienes derecho a explicación humana y a solicitar la revisión de cualquier sanción
                aplicada a tu cuenta.
              </p>

              <form onSubmit={handleSubmitAppeal} className="space-y-3">
                <textarea
                  rows={3}
                  required
                  value={appealReason}
                  onChange={(e) => setAppealReason(e.target.value)}
                  placeholder="Explica detalladamente por qué consideras que la medida debe revisarse..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-slate-900 dark:text-white placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  disabled={submittingAppeal || appealReason.trim().length < 15}
                  className="w-full rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2 disabled:opacity-60"
                >
                  {submittingAppeal ? 'Enviando...' : 'Enviar apelación'}
                </button>
              </form>

              {/* Past appeals */}
              {statusData?.moderationAppeals && statusData.moderationAppeals.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <p className="font-semibold text-slate-700 dark:text-slate-300 text-[11px]">
                    Tus apelaciones:
                  </p>
                  {statusData.moderationAppeals.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50 dark:bg-slate-950 space-y-1"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="uppercase text-blue-600 font-bold">{a.status}</span>
                        <span className="text-slate-400">
                          {new Date(a.createdAt).toLocaleDateString('es-ES')}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 line-clamp-2">{a.reason}</p>
                      {a.resolutionNote && (
                        <p className="text-emerald-600 font-semibold pt-1">
                          Resolución: {a.resolutionNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 5: GESTIÓN DE COOKIES */}
      {/* ============================================================== */}
      {activeTab === 'cookies' && (
        <div className="max-w-2xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 text-xs">
          <div className="flex items-center gap-2">
            <Cookie className="w-5 h-5 text-blue-600" />
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Gestión directa de cookies y almacenamiento local
              </h3>
              <p className="text-slate-500 text-[11px]">
                Configuración vinculada a este navegador y guardada en servidor.
              </p>
            </div>
          </div>

          <div className="space-y-3.5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50 dark:bg-slate-950 flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Estrictamente necesarias (Obligatorias)
                </span>
                <p className="text-slate-500 text-[11px]">
                  Sesión autenticada en Supabase, protección contra falsificación de peticiones y
                  registro del consentimiento.
                </p>
              </div>
              <input type="checkbox" checked disabled className="mt-1 h-4 w-4 opacity-60" />
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-white dark:bg-slate-900 flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Preferencias de interfaz
                </span>
                <p className="text-slate-500 text-[11px]">
                  Modo oscuro/claro e idioma de navegación.
                </p>
              </div>
              <input
                type="checkbox"
                checked={cookieConsent?.preferences ?? true}
                onChange={(e) =>
                  handleUpdateCookies(cookieConsent?.analytics ?? false, e.target.checked)
                }
                className="mt-1 h-4 w-4 rounded text-blue-600 cursor-pointer"
              />
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-white dark:bg-slate-900 flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Analítica de rendimiento opcional (@vercel/analytics / speed-insights)
                </span>
                <p className="text-slate-500 text-[11px]">
                  Métricas de latencia y tráfico técnico general sin identificadores personales.{' '}
                  <strong>Permanece bloqueada hasta que la activas aquí</strong>.
                </p>
              </div>
              <input
                type="checkbox"
                checked={cookieConsent?.analytics ?? false}
                onChange={(e) =>
                  handleUpdateCookies(e.target.checked, cookieConsent?.preferences ?? true)
                }
                className="mt-1 h-4 w-4 rounded text-blue-600 cursor-pointer"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono text-[10px] text-slate-400 space-y-0.5">
            <p>ID de consentimiento del cliente: {cookieConsent?.clientConsentId || 'No asignado'}</p>
            <p>Versión de política aplicada: {cookieConsent?.policyVersion || '0.1-borrador'}</p>
          </div>
        </div>
      )}

      {/* Reader Modal */}
      {modalSlug && (
        <LegalDocModal slug={modalSlug} onClose={() => setModalSlug(null)} />
      )}
    </div>
  );
}
