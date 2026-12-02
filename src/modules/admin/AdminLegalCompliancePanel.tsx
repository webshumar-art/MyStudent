import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building,
  CheckCircle2,
  Clock,
  Edit,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  GitCompare,
  History,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';

interface PlaceholdersConfig {
  controllerIdentity: string | null;
  taxIdentificationNumber: string | null;
  registeredAddress: string | null;
  contactEmail: string | null;
  dpoContact: string | null;
  registryDetails: string | null;
  supervisoryAuthority: string | null;
  hostingProviders: any[];
  serverLocations: any[];
  retentionSchedules: any[];
  legalBasesSummary: any[];
  notes: string | null;
  isFullyConfigured: boolean;
  lastReviewedAt: string | null;
}

interface LegalDocSummary {
  id: string;
  slug: string;
  title: string;
  category: string;
  audience: string;
  requiresExplicitAcceptance: boolean;
  minAgeRequired: number;
  currentVersionNumber: string;
  currentStatus: string;
  effectiveDate: string | null;
  pendingFieldsCount: number;
}

interface GuardianAuthRow {
  id: string;
  studentId: string;
  studentUsername: string;
  studentDisplayName: string;
  studentAge: number;
  guardianName: string;
  guardianEmail: string;
  guardianIdNumber?: string | null;
  documentUrl?: string | null;
  adminReviewNotes?: string | null;
  relationship: string;
  status: 'PENDING' | 'VERIFIED' | 'REVOKED' | 'EXPIRED' | 'REJECTED' | 'INFO_REQUIRED';
  verificationMethod: string;
  verifiedAt: string | null;
  createdAt: string;
}

interface PrivacyRequestRow {
  id: string;
  userId: string;
  userEmail: string;
  userDisplayName: string;
  requestType: string;
  details: string;
  identityVerified: boolean;
  status: 'RECEIVED' | 'IDENTITY_VERIFYING' | 'PROCESSING' | 'COMPLETED' | 'REJECTED';
  ticketId: string | null;
  resolutionNotes: string | null;
  createdAt: string;
}

interface ModerationAppealRow {
  id: string;
  userId: string;
  userDisplayName: string;
  actionId: string;
  actionType: string;
  originalReason: string;
  appealReason: string;
  status: 'PENDING' | 'IN_REVIEW' | 'APPROVED_RESTORED' | 'REDUCED' | 'REJECTED_MAINTAINED';
  resolutionNotes: string | null;
  createdAt: string;
}

export function AdminLegalCompliancePanel() {
  const { showToast } = useToast();
  const [activeSubTab, setActiveSubTab] = useState<
    'placeholders' | 'documents' | 'guardians' | 'arco' | 'appeals'
  >('placeholders');
  const [loading, setLoading] = useState(true);

  // Placeholders
  const [placeholders, setPlaceholders] = useState<PlaceholdersConfig | null>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [editController, setEditController] = useState('');
  const [editNif, setEditNif] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editDpo, setEditDpo] = useState('');
  const [editRegistry, setEditRegistry] = useState('');
  const [editAuthority, setEditAuthority] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingPlaceholders, setSavingPlaceholders] = useState(false);

  // Documents
  const [docs, setDocs] = useState<LegalDocSummary[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<LegalDocSummary | null>(null);
  const [docVersions, setDocVersions] = useState<any[]>([]);
  const [docVersionsLoading, setDocVersionsLoading] = useState(false);

  // Diff comparison modal
  const [diffModalOpen, setDiffModalOpen] = useState(false);
  const [diffVersionAId, setDiffVersionAId] = useState<string>('');
  const [diffVersionBId, setDiffVersionBId] = useState<string>('');

  // Rich Legal Editor modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorVersionId, setEditorVersionId] = useState<string | null>(null);
  const [editorLabel, setEditorLabel] = useState('');
  const [editorContent, setEditorContent] = useState('');
  const [editorSummary, setEditorSummary] = useState('');
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('edit');
  const [editorDirty, setEditorDirty] = useState(false);
  const [savingEditor, setSavingEditor] = useState(false);

  // Guardians
  const [guardians, setGuardians] = useState<GuardianAuthRow[]>([]);
  const [guardiansLoading, setGuardiansLoading] = useState(false);
  const [under14Allowed, setUnder14Allowed] = useState(false);
  const [guardianFilter, setGuardianFilter] = useState<'ALL' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'INFO_REQUIRED'>('ALL');
  const [reviewingGuardian, setReviewingGuardian] = useState<GuardianAuthRow | null>(null);
  const [guardianReviewNotes, setGuardianReviewNotes] = useState('');
  const [submittingGuardianReview, setSubmittingGuardianReview] = useState(false);

  // ARCO+ Requests
  const [arcoRequests, setArcoRequests] = useState<PrivacyRequestRow[]>([]);
  const [arcoLoading, setArcoLoading] = useState(false);
  const [selectedArco, setSelectedArco] = useState<PrivacyRequestRow | null>(null);
  const [arcoNextStatus, setArcoNextStatus] = useState<string>('PROCESSING');
  const [arcoNotes, setArcoNotes] = useState('');
  const [updatingArco, setUpdatingArco] = useState(false);

  // Appeals
  const [appeals, setAppeals] = useState<ModerationAppealRow[]>([]);
  const [appealsLoading, setAppealsLoading] = useState(false);
  const [selectedAppeal, setSelectedAppeal] = useState<ModerationAppealRow | null>(null);
  const [appealNextStatus, setAppealNextStatus] = useState<string>('APPROVED_RESTORED');
  const [appealResolutionNote, setAppealResolutionNote] = useState('');
  const [updatingAppeal, setUpdatingAppeal] = useState(false);

  const loadPlaceholdersAndDocs = useCallback(async () => {
    setLoading(true);
    try {
      const [phRes, docRes, pubRes] = await Promise.all([
        apiFetch<{ placeholders: PlaceholdersConfig; missingFields: string[] }>('/api/legal/admin/placeholders'),
        apiFetch<{ documents: LegalDocSummary[] }>('/api/legal/documents'),
        apiFetch<{ under14RegistrationEnabled: boolean }>('/api/legal/public-config'),
      ]);
      setPlaceholders(phRes.placeholders);
      setMissingFields(phRes.missingFields || []);
      setDocs(docRes.documents || []);
      setUnder14Allowed(Boolean(pubRes.under14RegistrationEnabled));

      if (phRes.placeholders) {
        setEditController(phRes.placeholders.controllerIdentity || '');
        setEditNif(phRes.placeholders.taxIdentificationNumber || '');
        setEditAddress(phRes.placeholders.registeredAddress || '');
        setEditEmail(phRes.placeholders.contactEmail || '');
        setEditDpo(phRes.placeholders.dpoContact || '');
        setEditRegistry(phRes.placeholders.registryDetails || '');
        setEditAuthority(phRes.placeholders.supervisoryAuthority || 'Agencia Española de Protección de Datos (AEPD)');
        setEditNotes(phRes.placeholders.notes || '');
      }
    } catch {
      showToast('Error al cargar panel de cumplimiento legal.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadDocVersions = useCallback(async (docId: string) => {
    setDocVersionsLoading(true);
    try {
      const res = await apiFetch<{ versions: any[] }>(`/api/legal/admin/documents/${docId}/versions`);
      const vList = res.versions || [];
      setDocVersions(vList);
      if (vList.length >= 2) {
        setDiffVersionAId(vList[1].id);
        setDiffVersionBId(vList[0].id);
      } else if (vList.length === 1) {
        setDiffVersionAId(vList[0].id);
        setDiffVersionBId(vList[0].id);
      }
    } catch {
      showToast('Error al cargar historial de versiones del documento.', 'error');
    } finally {
      setDocVersionsLoading(false);
    }
  }, [showToast]);

  const loadGuardians = useCallback(async () => {
    setGuardiansLoading(true);
    try {
      const qs = guardianFilter !== 'ALL' ? `?status=${guardianFilter}` : '';
      const res = await apiFetch<{ authorizations: GuardianAuthRow[] }>(`/api/legal/guardian-authorizations${qs}`);
      setGuardians(res.authorizations || []);
    } catch {
      showToast('Error al cargar autorizaciones parentales.', 'error');
    } finally {
      setGuardiansLoading(false);
    }
  }, [guardianFilter, showToast]);

  const loadArcoRequests = useCallback(async () => {
    setArcoLoading(true);
    try {
      const res = await apiFetch<{ requests: PrivacyRequestRow[] }>('/api/legal/privacy-requests');
      setArcoRequests(res.requests || []);
    } catch {
      showToast('Error al cargar solicitudes ARCO+.', 'error');
    } finally {
      setArcoLoading(false);
    }
  }, [showToast]);

  const loadAppeals = useCallback(async () => {
    setAppealsLoading(true);
    try {
      const res = await apiFetch<{ appeals: ModerationAppealRow[] }>('/api/legal/appeals');
      setAppeals(res.appeals || []);
    } catch {
      showToast('Error al cargar apelaciones de moderación.', 'error');
    } finally {
      setAppealsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadPlaceholdersAndDocs();
  }, [loadPlaceholdersAndDocs]);

  useEffect(() => {
    if (activeSubTab === 'guardians') void loadGuardians();
    if (activeSubTab === 'arco') void loadArcoRequests();
    if (activeSubTab === 'appeals') void loadAppeals();
  }, [activeSubTab, loadGuardians, loadArcoRequests, loadAppeals]);

  const handleSavePlaceholders = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPlaceholders(true);
    try {
      await apiFetch('/api/legal/admin/placeholders', {
        method: 'PUT',
        body: JSON.stringify({
          controllerIdentity: editController.trim() || null,
          taxIdentificationNumber: editNif.trim() || null,
          registeredAddress: editAddress.trim() || null,
          contactEmail: editEmail.trim() || null,
          dpoContact: editDpo.trim() || null,
          registryDetails: editRegistry.trim() || null,
          supervisoryAuthority: editAuthority.trim() || null,
          notes: editNotes.trim() || null,
        }),
      });
      showToast('Configuración de datos legales actualizada.', 'success');
      void loadPlaceholdersAndDocs();
    } catch {
      showToast('No se pudo guardar la configuración legal.', 'error');
    } finally {
      setSavingPlaceholders(false);
    }
  };

  const handleDocStatusChange = async (versionId: string, nextStatus: string) => {
    try {
      await apiFetch(`/api/legal/admin/versions/${versionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(`Estado de versión actualizado a ${nextStatus}.`, 'success');
      if (selectedDoc) {
        void loadDocVersions(selectedDoc.id);
      }
      void loadPlaceholdersAndDocs();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al actualizar versión.', 'error');
    }
  };

  const handleUpdateArco = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedArco) return;
    setUpdatingArco(true);
    try {
      await apiFetch(`/api/legal/admin/privacy-requests/${selectedArco.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: arcoNextStatus,
          resolutionNotes: arcoNotes.trim(),
        }),
      });
      showToast('Solicitud ARCO+ actualizada.', 'success');
      setSelectedArco(null);
      void loadArcoRequests();
    } catch {
      showToast('No se pudo actualizar la solicitud ARCO+.', 'error');
    } finally {
      setUpdatingArco(false);
    }
  };

  const handleUpdateAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAppeal) return;
    setUpdatingAppeal(true);
    try {
      await apiFetch(`/api/legal/admin/appeals/${selectedAppeal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: appealNextStatus,
          resolutionNotes: appealResolutionNote.trim(),
        }),
      });
      showToast('Apelación resuelta y notificada.', 'success');
      setSelectedAppeal(null);
      void loadAppeals();
    } catch {
      showToast('No se pudo resolver la apelación.', 'error');
    } finally {
      setUpdatingAppeal(false);
    }
  };

  const handleGuardianAction = async (authId: string, status: 'VERIFIED' | 'REVOKED') => {
    try {
      await apiFetch(`/api/legal/admin/guardian-authorizations/${authId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          notes: `Acción administrativa ejecutada desde Centro de Control: ${status}`,
        }),
      });
      showToast(`Autorización ${status.toLowerCase()} correctamente.`, 'success');
      void loadGuardians();
    } catch {
      showToast('No se pudo actualizar la autorización.', 'error');
    }
  };

  const handleRevertVersion = async (versionId: string, versionNumber: string) => {
    if (!selectedDoc) return;
    if (!window.confirm(`¿Crear un nuevo borrador restaurando el contenido de la versión ${versionNumber}?`)) {
      return;
    }
    try {
      await apiFetch(`/api/legal/admin/documents/${selectedDoc.id}/revert`, {
        method: 'POST',
        body: JSON.stringify({
          versionId,
          changeSummary: `Restaurado a partir de versión ${versionNumber}`,
        }),
      });
      showToast(`Nuevo borrador creado a partir de versión ${versionNumber}.`, 'success');
      void loadDocVersions(selectedDoc.id);
      void loadPlaceholdersAndDocs();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al restaurar versión.', 'error');
    }
  };

  const handleOpenEditor = (v: any) => {
    setEditorVersionId(v.id);
    setEditorLabel(`Versión ${v.versionNumber} — ${selectedDoc?.title || ''}`);
    setEditorContent(v.contentMarkdown || '');
    setEditorSummary(v.changeSummary || '');
    setEditorDirty(false);
    setEditorTab('edit');
    setEditorOpen(true);
  };

  const handleCloseEditor = () => {
    if (editorDirty && !window.confirm('Hay cambios sin guardar en el texto normativo. ¿Seguro que deseas salir?')) {
      return;
    }
    setEditorOpen(false);
    setEditorDirty(false);
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editorVersionId) return;
    setSavingEditor(true);
    try {
      await apiFetch(`/api/legal/admin/versions/${editorVersionId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          contentMarkdown: editorContent,
          changeSummary: editorSummary.trim() || undefined,
        }),
      });
      showToast('Contenido normativo guardado con éxito.', 'success');
      setEditorDirty(false);
      setEditorOpen(false);
      if (selectedDoc) void loadDocVersions(selectedDoc.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar versión.', 'error');
    } finally {
      setSavingEditor(false);
    }
  };

  const handleOpenGuardianReview = (g: GuardianAuthRow) => {
    setReviewingGuardian(g);
    setGuardianReviewNotes(g.adminReviewNotes || '');
  };

  const handleReviewGuardianSubmit = async (status: 'VERIFIED' | 'REJECTED' | 'INFO_REQUIRED') => {
    if (!reviewingGuardian) return;
    setSubmittingGuardianReview(true);
    try {
      await apiFetch(`/api/legal/admin/guardian-authorizations/${reviewingGuardian.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          adminReviewNotes: guardianReviewNotes.trim() || undefined,
        }),
      });
      showToast(`Expediente de autorización resuelto: ${status}`, 'success');
      setReviewingGuardian(null);
      void loadGuardians();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al tramitar autorización.', 'error');
    } finally {
      setSubmittingGuardianReview(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Subnav header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-600 dark:text-purple-400">
            <Scale className="w-4 h-4" />
            <span>Cumplimiento Legal, RGPD & Protección de Menores</span>
          </div>
          <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            Centro de Cumplimiento Normativo de MyStudent
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Supervisa los 18 documentos legales, datos societarios sin invención, autorizaciones de tutores, derechos
            ARCO+ y apelaciones de moderación.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveSubTab('placeholders')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeSubTab === 'placeholders'
                ? 'bg-purple-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            Datos societarios & Placeholders
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('documents')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeSubTab === 'documents'
                ? 'bg-purple-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            Documentos (18)
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('guardians')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeSubTab === 'guardians'
                ? 'bg-purple-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            Tutores & Menores
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('arco')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeSubTab === 'arco'
                ? 'bg-purple-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            Derechos ARCO+
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('appeals')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeSubTab === 'appeals'
                ? 'bg-purple-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            Apelaciones
          </button>
        </div>
      </div>

      {activeSubTab === 'placeholders' && (
        <div className="space-y-6">
          {/* Legal honesty notice */}
          <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-sm">
                  REGLA DE INTEGRIDAD: NUNCA SE DEBEN INVENTAR DATOS JURÍDICOS NI SOCIETARIOS
                </h4>
                <p className="mt-1 leading-relaxed text-[11px]">
                  Todos los textos legales iniciales han sido registrados con el estado obligatorio{' '}
                  <span className="font-mono font-bold">DRAFT (BORRADOR PENDIENTE DE REVISIÓN LEGAL)</span>. Ningún
                  NIF, CIF, denominación social, domicilio mercantil o identidad de Delegado de Protección de Datos
                  (DPO) ha sido inventado. Completa únicamente los campos que correspondan a la personería jurídica real
                  de la entidad titular.
                </p>
              </div>
            </div>
          </div>

          {/* Pending checklist */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
              <ShieldCheck className="w-4 h-4 text-purple-600" />
              <span>Lista de verificación de campos jurídicos pendientes</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {missingFields.length === 0
                ? 'Todos los campos identificativos han sido provistos oficialmente.'
                : `Quedan ${missingFields.length} elementos esenciales sin asignar. El sistema mantiene los textos como borrador no publicado.`}
            </p>

            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              {[
                { key: 'controllerIdentity', label: 'Razón Social / Titular' },
                { key: 'taxIdentificationNumber', label: 'NIF / CIF Oficial' },
                { key: 'registeredAddress', label: 'Sede Social / Domicilio' },
                { key: 'contactEmail', label: 'Email Legal de Contacto' },
                { key: 'dpoContact', label: 'Email / Datos del DPO' },
                { key: 'registryDetails', label: 'Registro Mercantil / Folio' },
                { key: 'supervisoryAuthority', label: 'Autoridad de Control' },
                { key: 'hostingProviders', label: 'Proveedores de Alojamiento' },
              ].map((item) => {
                const isMissing = missingFields.includes(item.key);
                return (
                  <div
                    key={item.key}
                    className={`flex items-center gap-2 rounded-lg border p-2.5 ${
                      isMissing
                        ? 'border-amber-200 bg-amber-50/50 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300'
                        : 'border-emerald-200 bg-emerald-50/50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-300'
                    }`}
                  >
                    {isMissing ? (
                      <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    )}
                    <span className="font-medium truncate">{item.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Form */}
          <form
            onSubmit={handleSavePlaceholders}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4"
          >
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
              Configuración de Identidad y Contacto Legal Oficial
            </h3>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Razón Social / Denominación Legal:
                </label>
                <input
                  type="text"
                  value={editController}
                  onChange={(e) => setEditController(e.target.value)}
                  placeholder="Ej: MyStudent Plataforma Educativa S.L. (pendiente)"
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  NIF / CIF:
                </label>
                <input
                  type="text"
                  value={editNif}
                  onChange={(e) => setEditNif(e.target.value)}
                  placeholder="Ej: B-12345678 (pendiente de constitución)"
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Domicilio Social:
                </label>
                <input
                  type="text"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  placeholder="Calle / Sede oficial..."
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email de Notificaciones Legales:
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="legal@mystudent.es"
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Canal / Delegado de Protección de Datos (DPO):
                </label>
                <input
                  type="text"
                  value={editDpo}
                  onChange={(e) => setEditDpo(e.target.value)}
                  placeholder="dpo@mystudent.es / Pendiente de designación formal"
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Autoridad de Control Competente:
                </label>
                <input
                  type="text"
                  value={editAuthority}
                  onChange={(e) => setEditAuthority(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Notas y observaciones de revisión letrada:
              </label>
              <textarea
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                rows={2}
                placeholder="Observaciones de los letrados o asesores de privacidad..."
                className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingPlaceholders}
                className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-50"
              >
                <FileCheck2 className="w-4 h-4" />
                <span>{savingPlaceholders ? 'Guardando...' : 'Guardar datos societarios'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {activeSubTab === 'documents' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                Catálogo de los 18 Documentos Normativos
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Estados disponibles: DRAFT, PENDING_REVIEW, APPROVED_FOR_PUBLICATION, PUBLISHED.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadPlaceholdersAndDocs()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refrescar</span>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {docs.map((doc) => (
              <div
                key={doc.id}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold uppercase tracking-wider text-purple-600 dark:text-purple-400">
                      {doc.category}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                        doc.currentStatus === 'PUBLISHED'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : doc.currentStatus === 'APPROVED_FOR_PUBLICATION'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}
                    >
                      {doc.currentStatus}
                    </span>
                  </div>

                  <h4 className="mt-1 font-semibold text-slate-900 dark:text-white text-sm">
                    {doc.title}
                  </h4>

                  <div className="mt-2 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <div>Público: {doc.audience}</div>
                    <div>Versión actual: v{doc.currentVersionNumber}</div>
                    {doc.requiresExplicitAcceptance && (
                      <div className="text-amber-600 dark:text-amber-400 font-medium text-[11px]">
                        Requiere aceptación expresa en registro
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    Edad mín: {doc.minAgeRequired} años
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDoc(doc);
                      void loadDocVersions(doc.id);
                    }}
                    className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 dark:bg-purple-600 dark:hover:bg-purple-700"
                  >
                    <History className="w-3 h-3" />
                    <span>Versiones</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Versions modal */}
          {selectedDoc && (
            <Modal
              open={true}
              onClose={() => setSelectedDoc(null)}
              title={`Historial de versiones: ${selectedDoc.title}`}
            >
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <p className="font-medium text-[11px] max-w-md">
                    Regla de Inmutabilidad: Las versiones con estado PUBLISHED o con aceptaciones de usuarios quedan
                    protegidas contra edición en línea mediante un disparador de base de datos.
                  </p>
                  {docVersions.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => setDiffModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-purple-300 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300"
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                      <span>Comparar versiones (Diff)</span>
                    </button>
                  )}
                </div>

                {docVersionsLoading ? (
                  <LoadingState label="Cargando versiones..." />
                ) : (
                  <div className="space-y-3">
                    {docVersions.map((v) => (
                      <div
                        key={v.id}
                        className="rounded-lg border border-slate-200 p-3 dark:border-slate-700 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">
                            Versión {v.versionNumber}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {v.status}
                          </span>
                        </div>

                        <p className="text-slate-600 dark:text-slate-300">
                          {v.changeSummary || 'Versión inicial'}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-[11px] text-slate-400">
                            Creado: {new Date(v.createdAt).toLocaleDateString()}
                          </span>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEditor(v)}
                              className="rounded px-2 py-1 text-[11px] font-medium text-purple-600 hover:bg-purple-50 dark:text-purple-400 inline-flex items-center gap-1"
                              title="Editar contenido normativo"
                            >
                              <Edit className="w-3 h-3" />
                              <span>Editar</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleRevertVersion(v.id, v.versionNumber)}
                              className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                              title="Crear un nuevo borrador restaurando esta versión"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Restaurar</span>
                            </button>

                            {v.status === 'DRAFT' && (
                              <button
                                type="button"
                                onClick={() => void handleDocStatusChange(v.id, 'PENDING_REVIEW')}
                                className="rounded px-2 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400"
                              >
                                Pasar a Revisión
                              </button>
                            )}

                            {v.status === 'PENDING_REVIEW' && (
                              <button
                                type="button"
                                onClick={() => void handleDocStatusChange(v.id, 'APPROVED_FOR_PUBLICATION')}
                                className="rounded px-2 py-1 text-[11px] font-medium text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400"
                              >
                                Aprobar publicación
                              </button>
                            )}

                            {v.status === 'APPROVED_FOR_PUBLICATION' && (
                              <button
                                type="button"
                                onClick={() => void handleDocStatusChange(v.id, 'PUBLISHED')}
                                className="rounded bg-purple-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-purple-700"
                              >
                                Publicar oficialmente
                              </button>
                            )}

                            {v.status === 'PUBLISHED' && (
                              <span className="text-[11px] font-medium text-emerald-600 flex items-center gap-1">
                                <Lock className="w-3 h-3" />
                                <span>Publicado (Oficial)</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Modal>
          )}

          {/* Diff Modal */}
          {diffModalOpen && (
            <Modal
              open={true}
              onClose={() => setDiffModalOpen(false)}
              title={`Comparación de Versiones: ${selectedDoc?.title || ''}`}
            >
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Versión Original (A):
                    </label>
                    <select
                      value={diffVersionAId}
                      onChange={(e) => setDiffVersionAId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {docVersions.map((v) => (
                        <option key={v.id} value={v.id}>
                          v{v.versionNumber} ({v.status}) — {new Date(v.createdAt).toLocaleDateString()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Versión Comparada (B):
                    </label>
                    <select
                      value={diffVersionBId}
                      onChange={(e) => setDiffVersionBId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {docVersions.map((v) => (
                        <option key={v.id} value={v.id}>
                          v{v.versionNumber} ({v.status}) — {new Date(v.createdAt).toLocaleDateString()}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {(() => {
                  const vA = docVersions.find((v) => v.id === diffVersionAId) || docVersions[0];
                  const vB = docVersions.find((v) => v.id === diffVersionBId) || docVersions[1] || vA;
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="rounded-lg border border-slate-200 p-3 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/40">
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200 dark:border-slate-700">
                          <span className="font-bold text-slate-900 dark:text-white">
                            v{vA?.versionNumber} ({vA?.status})
                          </span>
                          <span className="text-[11px] text-slate-500">{vA?.changeSummary || 'Sin resumen'}</span>
                        </div>
                        <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed">
                          {vA?.contentMarkdown || '(Sin contenido)'}
                        </pre>
                      </div>
                      <div className="rounded-lg border border-purple-200 p-3 bg-purple-50/30 dark:border-purple-800 dark:bg-purple-950/20">
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-purple-200 dark:border-purple-800">
                          <span className="font-bold text-purple-900 dark:text-purple-300">
                            v{vB?.versionNumber} ({vB?.status})
                          </span>
                          <span className="text-[11px] text-slate-500">{vB?.changeSummary || 'Sin resumen'}</span>
                        </div>
                        <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed">
                          {vB?.contentMarkdown || '(Sin contenido)'}
                        </pre>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setDiffModalOpen(false)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cerrar comparador
                  </button>
                </div>
              </div>
            </Modal>
          )}

          {/* Rich Legal Editor Modal */}
          {editorOpen && (
            <Modal
              open={true}
              onClose={handleCloseEditor}
              title={`Editor Normativo: ${editorLabel}`}
            >
              <form onSubmit={handleSaveEditor} className="space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditorTab('edit')}
                      className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                        editorTab === 'edit'
                          ? 'bg-purple-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      Editar Markdown
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorTab('preview')}
                      className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                        editorTab === 'preview'
                          ? 'bg-purple-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      Vista Previa
                    </button>
                  </div>
                  {editorDirty && (
                    <span className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>Cambios no guardados</span>
                    </span>
                  )}
                </div>

                {editorTab === 'edit' ? (
                  <div>
                    <textarea
                      value={editorContent}
                      onChange={(e) => {
                        setEditorContent(e.target.value);
                        setEditorDirty(true);
                      }}
                      rows={16}
                      placeholder="# Título del documento legal..."
                      className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs text-slate-900 leading-relaxed dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                ) : (
                  <div className="max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/50">
                    <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                      {editorContent || '(Documento vacío)'}
                    </pre>
                  </div>
                )}

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Resumen de los cambios normativos:
                  </label>
                  <input
                    type="text"
                    value={editorSummary}
                    onChange={(e) => {
                      setEditorSummary(e.target.value);
                      setEditorDirty(true);
                    }}
                    placeholder="Ej: Adaptación a nueva circular de la AEPD sobre tratamiento de datos de menores..."
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={handleCloseEditor}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingEditor || !editorDirty}
                    className="rounded-lg bg-purple-600 px-4 py-1.5 font-semibold text-white hover:bg-purple-700 disabled:opacity-50"
                  >
                    {savingEditor ? 'Guardando...' : 'Guardar versión'}
                  </button>
                </div>
              </form>
            </Modal>
          )}
        </div>
      )}

      {activeSubTab === 'guardians' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-300">
            <div className="flex items-start gap-2">
              <Shield className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
              <div>
                <h4 className="font-bold">Política de Registro &lt;14 años (LOPDGDD art. 7)</h4>
                <p className="mt-1 leading-relaxed text-[11px]">
                  Estado actual del registro para menores de 14 años:{' '}
                  <span className="font-bold underline">
                    {under14Allowed ? 'HABILITADO' : 'DESHABILITADO POR DEFECTO'}
                  </span>
                  . Por mandato legal estricto, el acceso para menores de 14 años se mantiene bloqueado hasta que
                  un tutor legal verifique el consentimiento. Toda aprobación desbloquea inmediatamente la cuenta del alumno.
                </p>
              </div>
            </div>
          </div>

          {/* Status filters */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'PENDING', 'VERIFIED', 'INFO_REQUIRED', 'REJECTED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setGuardianFilter(st)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    guardianFilter === st
                      ? 'bg-purple-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {st === 'ALL'
                    ? 'Todas'
                    : st === 'PENDING'
                    ? 'Pendientes'
                    : st === 'VERIFIED'
                    ? 'Verificadas'
                    : st === 'INFO_REQUIRED'
                    ? 'Info Requerida'
                    : 'Rechazadas'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void loadGuardians()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refrescar</span>
            </button>
          </div>

          {guardiansLoading ? (
            <LoadingState label="Cargando autorizaciones parentales..." />
          ) : guardians.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
              <Users className="mx-auto w-8 h-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                No hay solicitudes de autorización parental con el filtro seleccionado.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">Estudiante</th>
                    <th className="px-4 py-3">Edad</th>
                    <th className="px-4 py-3">Tutor / Relación</th>
                    <th className="px-4 py-3">Email Tutor</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {guardians.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{g.studentDisplayName}</div>
                        <div className="text-[11px] text-slate-500">@{g.studentUsername}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                          g.studentAge < 14
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}>
                          {g.studentAge} años
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200">{g.guardianName}</div>
                        <div className="text-[11px] text-slate-500">{g.relationship}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">{g.guardianEmail}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                            g.status === 'VERIFIED'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : g.status === 'PENDING'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                              : g.status === 'INFO_REQUIRED'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                          }`}
                        >
                          {g.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {new Date(g.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenGuardianReview(g)}
                          className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 dark:bg-purple-600 dark:hover:bg-purple-700"
                        >
                          Revisar expediente
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Guardian Authorization Review Modal */}
          {reviewingGuardian && (
            <Modal
              open={true}
              onClose={() => setReviewingGuardian(null)}
              title="Expediente de Autorización de Menor (<14 años)"
            >
              <div className="space-y-4 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900/60 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[11px] text-slate-500">Estudiante menor:</span>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {reviewingGuardian.studentDisplayName} (@{reviewingGuardian.studentUsername})
                      </div>
                      <div className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                        Edad: {reviewingGuardian.studentAge} años (&lt;14 años — Sujeto a patria potestad)
                      </div>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500">Tutor Legal Declarante:</span>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {reviewingGuardian.guardianName} ({reviewingGuardian.relationship})
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                        {reviewingGuardian.guardianEmail}
                      </div>
                      {reviewingGuardian.guardianIdNumber && (
                        <div className="text-[11px] text-slate-500">
                          DNI/NIE acreditado: {reviewingGuardian.guardianIdNumber}
                        </div>
                      )}
                    </div>
                  </div>

                  {reviewingGuardian.documentUrl && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">
                        Documentación acreditativa adjunta:
                      </span>
                      <a
                        href={reviewingGuardian.documentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-purple-600 hover:underline dark:text-purple-400 font-medium"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Ver documento</span>
                      </a>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Dictamen / Notas del Revisor Letrado:
                  </label>
                  <textarea
                    value={guardianReviewNotes}
                    onChange={(e) => setGuardianReviewNotes(e.target.value)}
                    rows={3}
                    placeholder="Indica el fundamento de la decisión, requerimiento de documentación adicional o motivo de denegación..."
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setReviewingGuardian(null)}
                    disabled={submittingGuardianReview}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={submittingGuardianReview}
                      onClick={() => void handleReviewGuardianSubmit('REJECTED')}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50 inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rechazar</span>
                    </button>

                    <button
                      type="button"
                      disabled={submittingGuardianReview}
                      onClick={() => void handleReviewGuardianSubmit('INFO_REQUIRED')}
                      className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 disabled:opacity-50 inline-flex items-center gap-1"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Requerir Info</span>
                    </button>

                    <button
                      type="button"
                      disabled={submittingGuardianReview}
                      onClick={() => void handleReviewGuardianSubmit('VERIFIED')}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Aprobar y Desbloquear Menor</span>
                    </button>
                  </div>
                </div>
              </div>
            </Modal>
          )}
        </div>
      )}

      {activeSubTab === 'arco' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                Bandeja de Solicitudes de Derechos ARCO+ (RGPD Arts. 15–22)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Acceso, Rectificación, Supresión (Olvido), Limitación, Oposición, Portabilidad y Retirada de
                consentimiento.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadArcoRequests()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refrescar</span>
            </button>
          </div>

          {arcoLoading ? (
            <LoadingState label="Cargando solicitudes ARCO+..." />
          ) : arcoRequests.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
              <ShieldCheck className="mx-auto w-8 h-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                No hay solicitudes de derechos de privacidad pendientes de tramitación.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {arcoRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-purple-100 px-2 py-0.5 font-mono text-xs font-bold text-purple-800 dark:bg-purple-950/40 dark:text-purple-300">
                        {req.requestType}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white text-sm">
                        {req.userDisplayName} ({req.userEmail})
                      </span>
                    </div>

                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        req.status === 'COMPLETED'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : req.status === 'REJECTED'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-lg">
                    {req.details}
                  </p>

                  {req.resolutionNotes && (
                    <div className="mt-2 text-xs text-slate-500 italic">
                      Resolución: {req.resolutionNotes}
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                    <span className="text-[11px] text-slate-400">
                      Fecha: {new Date(req.createdAt).toLocaleString()}
                      {req.ticketId && ` · Ticket ID: ${req.ticketId.slice(0, 8)}...`}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedArco(req);
                        setArcoNextStatus(req.status === 'RECEIVED' ? 'PROCESSING' : req.status);
                        setArcoNotes(req.resolutionNotes || '');
                      }}
                      className="liquid-btn-primary rounded-lg px-3 py-1.5 text-[11px] font-medium"
                    >
                      Gestionar resolución
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ARCO Modal */}
          {selectedArco && (
            <Modal
              open={true}
              onClose={() => setSelectedArco(null)}
              title={`Tramitar Solicitud: ${selectedArco.requestType}`}
            >
              <form onSubmit={handleUpdateArco} className="space-y-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nuevo Estado de la Solicitud
                  </label>
                  <select
                    value={arcoNextStatus}
                    onChange={(e) => setArcoNextStatus(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="IDENTITY_VERIFYING">IDENTITY_VERIFYING (Verificando identidad)</option>
                    <option value="PROCESSING">PROCESSING (En trámite técnico)</option>
                    <option value="COMPLETED">COMPLETED (Resuelto favorablemente)</option>
                    <option value="REJECTED">REJECTED (Rechazado fundamentado)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Notas de Resolución / Fundamento Jurídico:
                  </label>
                  <textarea
                    value={arcoNotes}
                    onChange={(e) => setArcoNotes(e.target.value)}
                    rows={4}
                    required
                    placeholder="Detalla los pasos seguidos, datos entregados o motivos de la decisión..."
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSelectedArco(null)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={updatingArco}
                    className="liquid-btn-primary rounded-lg px-4 py-1.5 font-semibold disabled:opacity-50"
                  >
                    {updatingArco ? 'Actualizando...' : 'Guardar resolución'}
                  </button>
                </div>
              </form>
            </Modal>
          )}
        </div>
      )}

      {activeSubTab === 'appeals' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                Tribunal de Apelaciones de Sanciones & Moderación
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Garantiza el derecho de defensa de los usuarios ante avisos, suspensiones o retirada de contenidos.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadAppeals()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refrescar</span>
            </button>
          </div>

          {appealsLoading ? (
            <LoadingState label="Cargando apelaciones..." />
          ) : appeals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
              <Scale className="mx-auto w-8 h-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                No hay apelaciones de sanciones pendientes de revisión.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {appeals.map((app) => (
                <div
                  key={app.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white text-sm">
                      {app.userDisplayName}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        app.status === 'APPROVED_RESTORED'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : app.status === 'REJECTED_MAINTAINED'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}
                    >
                      {app.status}
                    </span>
                  </div>

                  <div className="mt-2 grid gap-2 sm:grid-cols-2 text-xs">
                    <div className="rounded-lg bg-rose-50 p-2.5 text-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
                      <span className="font-semibold">Sanción aplicada: </span>
                      {app.actionType} — {app.originalReason}
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5 text-slate-800 dark:bg-slate-800/40 dark:text-slate-200">
                      <span className="font-semibold">Alegato del estudiante: </span>
                      {app.appealReason}
                    </div>
                  </div>

                  {app.resolutionNotes && (
                    <p className="mt-2 text-xs italic text-slate-500">
                      Resolución: {app.resolutionNotes}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                    <span className="text-[11px] text-slate-400">
                      Presentada el: {new Date(app.createdAt).toLocaleString()}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAppeal(app);
                        setAppealNextStatus('APPROVED_RESTORED');
                        setAppealResolutionNote('');
                      }}
                      className="liquid-btn-primary rounded-lg px-3 py-1.5 text-[11px] font-medium"
                    >
                      Dictaminar apelación
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Appeal Modal */}
          {selectedAppeal && (
            <Modal
              open={true}
              onClose={() => setSelectedAppeal(null)}
              title="Dictaminar Apelación de Sanción"
            >
              <form onSubmit={handleUpdateAppeal} className="space-y-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Resolución del Tribunal de Moderación
                  </label>
                  <select
                    value={appealNextStatus}
                    onChange={(e) => setAppealNextStatus(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="APPROVED_RESTORED">APPROVED_RESTORED (Estimada: revocar sanción y restaurar)</option>
                    <option value="REDUCED">REDUCED (Estimada parcial: rebajar nivel de sanción)</option>
                    <option value="REJECTED_MAINTAINED">REJECTED_MAINTAINED (Desestimada: mantener sanción)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Motivación de la resolución
                  </label>
                  <textarea
                    value={appealResolutionNote}
                    onChange={(e) => setAppealResolutionNote(e.target.value)}
                    rows={4}
                    required
                    placeholder="Fundamenta la decisión conforme a las Normas de Convivencia y el Principio de Graduación..."
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSelectedAppeal(null)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={updatingAppeal}
                    className="liquid-btn-primary rounded-lg px-4 py-1.5 font-semibold disabled:opacity-50"
                  >
                    {updatingAppeal ? 'Dictaminando...' : 'Emitir dictamen'}
                  </button>
                </div>
              </form>
            </Modal>
          )}
        </div>
      )}
    </div>
  );
}
