import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Link2,
  Loader2,
  Music2,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  Youtube,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import {
  clearGoogleWorkspaceSession,
  connectExternalOAuthPopup,
  ensureGoogleWorkspaceToken,
  getGoogleWorkspaceToken,
  openGoogleDrivePicker,
  signInWithGoogleWorkspace,
  subscribeGoogleWorkspaceSession,
} from '../../lib/googleWorkspaceAuth.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import type {
  ClassroomCourseMappingItem,
  ConnectProvider,
  ConnectStatusResponse,
  GoogleDriveFileItem,
  ImportedMediaItem,
  RemoteCanvaDesign,
  RemoteSpotifyPlaylist,
  UserConnectionItem,
} from './types.ts';

interface SubjectOption {
  id: string;
  name: string;
  color: string;
}

interface IntegrationsPanelProps {
  subjects?: SubjectOption[];
  onImportedMedia?: (media: ImportedMediaItem) => void;
  onPlaylistsChanged?: () => void;
  compact?: boolean;
}

const PROVIDER_META: Array<{
  provider: ConnectProvider;
  title: string;
  subtitle: string;
  kind: 'google' | 'oauth' | 'link';
}> = [
  {
    provider: 'google_drive',
    title: 'Google Drive',
    subtitle: 'Importa PDFs, presentaciones, apuntes y documentos desde tu unidad con selector oficial.',
    kind: 'google',
  },
  {
    provider: 'google_docs',
    title: 'Google Docs',
    subtitle: 'Lee documentos de estudio de solo lectura para resumirlos o generar flashcards y exámenes.',
    kind: 'google',
  },
  {
    provider: 'google_classroom',
    title: 'Google Classroom',
    subtitle: 'Sincroniza tus asignaturas, tareas próximas, materiales de clase y anuncios.',
    kind: 'google',
  },
  {
    provider: 'spotify',
    title: 'Spotify',
    subtitle: 'Importa listas propias, colaborativas o públicas a Mis listas para planificar sesiones.',
    kind: 'oauth',
  },
  {
    provider: 'canva',
    title: 'Canva',
    subtitle: 'Conecta Canva para leer diseños autorizados o importa exportaciones PDF/PPTX.',
    kind: 'oauth',
  },
  {
    provider: 'youtube',
    title: 'YouTube',
    subtitle: 'Analiza metadatos, transcripciones autorizadas y capítulos de estudio sin descargas.',
    kind: 'link',
  },
];

function ProviderIcon({ provider }: { provider: ConnectProvider }) {
  switch (provider) {
    case 'google_drive':
      return <FolderOpen className="w-5 h-5 text-blue-600 dark:text-blue-400" />;
    case 'google_docs':
      return <FileText className="w-5 h-5 text-sky-600 dark:text-sky-400" />;
    case 'google_classroom':
      return <GraduationCap className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />;
    case 'spotify':
      return <Music2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />;
    case 'canva':
      return <Palette className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />;
    case 'youtube':
      return <Youtube className="w-5 h-5 text-rose-600 dark:text-rose-400" />;
  }
}

export function GoogleOfficialSignInButton({
  onClick,
  disabled,
  loading,
  label = 'Continuar con Google',
}: {
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className="inline-flex items-center justify-center gap-2.5 rounded-full border border-[#747775] bg-white dark:bg-[#131314] dark:border-[#8e918f] px-4 py-2 min-h-[40px] text-xs font-medium text-[#1f1f1f] dark:text-[#e3e3e3] shadow-xs hover:bg-[#f7f8f8] dark:hover:bg-[#1f2020] transition-colors disabled:opacity-50 whitespace-nowrap"
    >
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
      ) : (
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
}

export function IntegrationsPanel({
  subjects: externalSubjects,
  onImportedMedia,
  onPlaylistsChanged,
  compact = false,
}: IntegrationsPanelProps) {
  const { showToast } = useToast();

  const [statusData, setStatusData] = useState<ConnectStatusResponse | null>(null);
  const [subjects, setSubjects] = useState<SubjectOption[]>(externalSubjects || []);
  const [loading, setLoading] = useState(true);
  const [busyProvider, setBusyProvider] = useState<ConnectProvider | 'google_all' | null>(null);
  const [verifyingProvider, setVerifyingProvider] = useState<ConnectProvider | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState<ConnectProvider | null>(null);
  const [hasLiveGoogleToken, setHasLiveGoogleToken] = useState<boolean>(() =>
    Boolean(getGoogleWorkspaceToken())
  );

  // Active workspace tool drawer tab
  const [activeTool, setActiveTool] = useState<'none' | 'drive' | 'docs' | 'classroom' | 'spotify' | 'canva'>('none');

  // Google Drive / Docs state
  const [driveQuery, setDriveQuery] = useState('');
  const [driveFiles, setDriveFiles] = useState<GoogleDriveFileItem[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [importingFileId, setImportingFileId] = useState<string | null>(null);
  const [docUrlOrId, setDocUrlOrId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');

  // Google Classroom state
  const [courses, setCourses] = useState<ClassroomCourseMappingItem[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [syncingCourseId, setSyncingCourseId] = useState<string | null>(null);

  // Spotify quick import state
  const [remotePlaylists, setRemotePlaylists] = useState<RemoteSpotifyPlaylist[]>([]);
  const [loadingRemoteSpotify, setLoadingRemoteSpotify] = useState(false);
  const [spotifyLinkInput, setSpotifyLinkInput] = useState('');
  const [spotifyCategory, setSpotifyCategory] = useState('estudio');
  const [importingPlaylistId, setImportingPlaylistId] = useState<string | null>(null);

  // Canva designs state
  const [remoteCanvaDesigns, setRemoteCanvaDesigns] = useState<RemoteCanvaDesign[]>([]);
  const [loadingCanvaDesigns, setLoadingCanvaDesigns] = useState(false);
  const [canvaLinkInput, setCanvaLinkInput] = useState('');
  const [importingCanvaId, setImportingCanvaId] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const data = await apiFetch<ConnectStatusResponse>('/api/connect/status');
      setStatusData(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo consultar el estado de conexiones.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    setHasLiveGoogleToken(Boolean(getGoogleWorkspaceToken()));
    return subscribeGoogleWorkspaceSession(() => {
      setHasLiveGoogleToken(Boolean(getGoogleWorkspaceToken()));
    });
  }, []);

  useEffect(() => {
    void loadStatus();
    if (!externalSubjects) {
      void apiFetch<{ subjects: SubjectOption[] }>('/api/academic/subjects')
        .then((res) => setSubjects(res.subjects || []))
        .catch(() => {});
    }
  }, [loadStatus, externalSubjects]);

  useEffect(() => {
    if (externalSubjects) setSubjects(externalSubjects);
  }, [externalSubjects]);

  const getConnection = (provider: ConnectProvider): UserConnectionItem | undefined =>
    statusData?.connections.find((c) => c.provider === provider);

  const handleVerifyConnection = async (provider: ConnectProvider) => {
    setVerifyingProvider(provider);
    try {
      const liveToken = provider.startsWith('google_') ? getGoogleWorkspaceToken() : null;
      const res = await apiFetch<{
        ok: boolean;
        message: string;
        connections: UserConnectionItem[];
      }>(`/api/connect/verify/${provider}`, {
        method: 'POST',
        headers: liveToken ? { 'x-google-access-token': liveToken } : undefined,
        body: JSON.stringify({}),
      });
      if (Array.isArray(res.connections)) {
        setStatusData((prev) => (prev ? { ...prev, connections: res.connections } : prev));
      } else {
        await loadStatus();
      }
      showToast(res.message || (res.ok ? 'Conexión verificada.' : 'Requiere atención.'), res.ok ? 'success' : 'error');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo comprobar la conexión.', 'error');
    } finally {
      setVerifyingProvider(null);
    }
  };

  const handleConnectGoogle = async () => {
    setBusyProvider('google_all');
    try {
      const res = await signInWithGoogleWorkspace();
      setHasLiveGoogleToken(true);
      await loadStatus();
      showToast(`Google Workspace conectado (${res.email || res.displayName}).`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo conectar con Google.', 'error');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleConnectPopupOAuth = async (provider: 'spotify' | 'canva') => {
    setBusyProvider(provider);
    try {
      const res = await connectExternalOAuthPopup(provider);
      await loadStatus();
      if (res.success) {
        showToast(`${provider === 'spotify' ? 'Spotify' : 'Canva'} conectado correctamente.`, 'success');
      } else {
        showToast(res.error || 'No se completó la conexión.', 'error');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al iniciar autorización.', 'error');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!confirmDisconnect) return;
    const target = confirmDisconnect;
    setConfirmDisconnect(null);
    setBusyProvider(target);
    try {
      await apiFetch('/api/connect/disconnect', {
        method: 'POST',
        body: JSON.stringify({ provider: target }),
      });
      if (target.startsWith('google_')) {
        await clearGoogleWorkspaceSession();
        setHasLiveGoogleToken(false);
      }
      await loadStatus();
      showToast('Conexión revocada y desconectada.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo desconectar la cuenta.', 'error');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleLoadDriveFiles = async () => {
    setLoadingDrive(true);
    try {
      const token = await ensureGoogleWorkspaceToken();
      setHasLiveGoogleToken(true);
      const q = driveQuery.trim() ? `?q=${encodeURIComponent(driveQuery.trim())}` : '';
      const res = await apiFetch<{ files: GoogleDriveFileItem[] }>(`/api/connect/google/drive/files${q}`, {
        headers: { 'x-google-access-token': token },
      });
      setDriveFiles(res.files || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron listar archivos de Drive.', 'error');
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleOpenPicker = async () => {
    setLoadingDrive(true);
    try {
      const token = await ensureGoogleWorkspaceToken();
      setHasLiveGoogleToken(true);
      const picked = await openGoogleDrivePicker({
        accessToken: token,
        apiKey: statusData?.googleWorkspaceClient.apiKey,
        appId: statusData?.googleWorkspaceClient.appId,
      });
      if (picked.length === 0) return;

      for (const file of picked) {
        setImportingFileId(file.id);
        const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/google/drive/import', {
          method: 'POST',
          headers: { 'x-google-access-token': token },
          body: JSON.stringify({
            fileId: file.id,
            subjectId: selectedSubjectId || null,
          }),
        });
        onImportedMedia?.(res.media);
        showToast(`Importado desde Drive: ${res.media.title}`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo completar Google Picker.', 'error');
    } finally {
      setImportingFileId(null);
      setLoadingDrive(false);
    }
  };

  const handleImportDriveFile = async (fileId: string) => {
    setImportingFileId(fileId);
    try {
      const token = await ensureGoogleWorkspaceToken();
      setHasLiveGoogleToken(true);
      const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/google/drive/import', {
        method: 'POST',
        headers: { 'x-google-access-token': token },
        body: JSON.stringify({
          fileId,
          subjectId: selectedSubjectId || null,
        }),
      });
      onImportedMedia?.(res.media);
      showToast(`"${res.media.title}" listo para analizar con MyStudent AI.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo importar el archivo.', 'error');
    } finally {
      setImportingFileId(null);
    }
  };

  const handleImportGoogleDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docUrlOrId.trim()) return;
    setImportingFileId('gdoc');
    try {
      const token = await ensureGoogleWorkspaceToken();
      setHasLiveGoogleToken(true);
      const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/google/docs/import', {
        method: 'POST',
        headers: { 'x-google-access-token': token },
        body: JSON.stringify({
          documentId: docUrlOrId.trim(),
          subjectId: selectedSubjectId || null,
        }),
      });
      setDocUrlOrId('');
      onImportedMedia?.(res.media);
      showToast(`Google Doc "${res.media.title}" importado.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo leer el Google Doc.', 'error');
    } finally {
      setImportingFileId(null);
    }
  };

  const handleLoadClassroomCourses = async () => {
    setLoadingCourses(true);
    try {
      const token = await ensureGoogleWorkspaceToken();
      setHasLiveGoogleToken(true);
      const res = await apiFetch<{ courses: ClassroomCourseMappingItem[] }>(
        '/api/connect/google/classroom/courses',
        {
          method: 'POST',
          headers: { 'x-google-access-token': token },
          body: JSON.stringify({}),
        }
      );
      setCourses(res.courses || []);
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron cargar tus cursos de Classroom.', 'error');
    } finally {
      setLoadingCourses(false);
    }
  };

  const handleLinkCourse = async (mappingId: string, subjectId: string | null, createIfNull: boolean) => {
    try {
      const res = await apiFetch<{ mapping: ClassroomCourseMappingItem }>(
        `/api/connect/google/classroom/courses/${mappingId}/link`,
        {
          method: 'POST',
          body: JSON.stringify({
            subjectId,
            createSubjectIfNull: createIfNull,
          }),
        }
      );
      setCourses((prev) => prev.map((c) => (c.id === mappingId ? res.mapping : c)));
      const subjRes = await apiFetch<{ subjects: SubjectOption[] }>('/api/academic/subjects').catch(() => null);
      if (subjRes?.subjects) setSubjects(subjRes.subjects);
      showToast('Curso vinculado a tu asignatura en MyStudent.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error vinculando curso.', 'error');
    }
  };

  const handleSyncCourse = async (externalCourseId: string) => {
    setSyncingCourseId(externalCourseId);
    try {
      const token = await ensureGoogleWorkspaceToken();
      setHasLiveGoogleToken(true);
      const res = await apiFetch<{ importedTasks: number; importedMaterials: number; importedNotes: number }>(
        `/api/connect/google/classroom/courses/${externalCourseId}/sync`,
        {
          method: 'POST',
          headers: { 'x-google-access-token': token },
          body: JSON.stringify({}),
        }
      );
      showToast(
        `Classroom sincronizado: ${res.importedTasks} tareas, ${res.importedMaterials} materiales y ${res.importedNotes} apuntes/anuncios.`,
        'success'
      );
      await handleLoadClassroomCourses();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error sincronizando curso.', 'error');
    } finally {
      setSyncingCourseId(null);
    }
  };

  const handleLoadRemoteSpotify = async () => {
    setLoadingRemoteSpotify(true);
    try {
      const res = await apiFetch<{ playlists: RemoteSpotifyPlaylist[] }>('/api/connect/spotify/remote-playlists');
      setRemotePlaylists(res.playlists || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error cargando listas de Spotify.', 'error');
    } finally {
      setLoadingRemoteSpotify(false);
    }
  };

  const handleImportSpotify = async (playlistUrlOrId: string) => {
    if (!playlistUrlOrId.trim()) return;
    setImportingPlaylistId(playlistUrlOrId);
    try {
      const res = await apiFetch<{ playlist: { title: string; trackCount: number } }>('/api/connect/spotify/import', {
        method: 'POST',
        body: JSON.stringify({
          playlistUrlOrId: playlistUrlOrId.trim(),
          category: spotifyCategory,
        }),
      });
      setSpotifyLinkInput('');
      onPlaylistsChanged?.();
      showToast(`Lista "${res.playlist.title}" (${res.playlist.trackCount} canciones) importada a Mis listas.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo importar la lista de Spotify.', 'error');
    } finally {
      setImportingPlaylistId(null);
    }
  };

  const handleLoadRemoteCanvaDesigns = async () => {
    setLoadingCanvaDesigns(true);
    try {
      const res = await apiFetch<{ designs: RemoteCanvaDesign[] }>('/api/connect/canva/designs');
      setRemoteCanvaDesigns(res.designs || []);
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron cargar tus diseños de Canva.', 'error');
    } finally {
      setLoadingCanvaDesigns(false);
    }
  };

  const handleImportCanvaUrl = async (urlOrId: string, designKey?: string) => {
    const clean = urlOrId.trim();
    if (!clean) return;
    const normalizedUrl = /^https?:\/\//i.test(clean)
      ? clean
      : `https://www.canva.com/design/${encodeURIComponent(clean)}/view`;
    setImportingCanvaId(designKey || clean);
    try {
      const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/media/import-link', {
        method: 'POST',
        body: JSON.stringify({
          url: normalizedUrl,
          subjectId: selectedSubjectId || null,
        }),
      });
      setCanvaLinkInput('');
      onImportedMedia?.(res.media);
      showToast(`Diseño de Canva "${res.media.title}" importado.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo importar el diseño de Canva.', 'error');
    } finally {
      setImportingCanvaId(null);
    }
  };

  if (loading) {
    return <LoadingState rows={3} label="Comprobando integraciones conectadas..." />;
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="ms-surface rounded-[var(--ms-radius-card)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ms-electric)]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>MyStudent AI Connect</span>
          </div>
          <h2 className="font-display text-base sm:text-lg font-bold text-[var(--ms-text)]">
            Cuentas conectadas y servicios externos
          </h2>
          <p className="text-xs text-[var(--ms-text-muted)] max-w-2xl">
            Solo solicitamos permisos de lectura autorizados. Los tokens de Google permanecen únicamente en memoria activa durante tu sesión y nunca mostramos una cuenta como conectada sin verificación real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <GoogleOfficialSignInButton
            onClick={() => void handleConnectGoogle()}
            loading={busyProvider === 'google_all'}
            label={hasLiveGoogleToken ? 'Renovar sesión Google' : 'Continuar con Google'}
          />
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="ms-surface-inset rounded-xl px-3 py-2 min-h-[40px] text-xs font-medium text-[var(--ms-text)] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Google Workspace Setup Notice (If not yet configured) */}
      {statusData && !statusData.googleWorkspaceClient?.configured && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                Configuración de Google Workspace (MyStudent Integrations) pendiente
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Para activar Google Drive, Docs, Classroom y Google Picker, añade las credenciales del nuevo proyecto en las variables de entorno o en el Panel de Administración.
              </p>
              {statusData.googleWorkspaceClient?.missingConfig && statusData.googleWorkspaceClient.missingConfig.length > 0 && (
                <p className="text-[11px] font-mono text-amber-700 dark:text-amber-300 pt-0.5">
                  Faltan: {statusData.googleWorkspaceClient.missingConfig.join(', ')}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent('mystudent:navigate', {
                  detail: { route: 'admin' },
                })
              )
            }
            className="ms-surface-inset rounded-xl px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0 self-end sm:self-center"
          >
            Ir a configuración admin
          </button>
        </div>
      )}

      {/* 6 Provider Cards Grid */}
      <div className={`grid grid-cols-1 ${compact ? 'md:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3'} gap-4`}>
        {PROVIDER_META.map((meta) => {
          const cap = statusData?.capabilities?.[meta.provider];
          const conn = getConnection(meta.provider);
          const isConnected = conn?.status === 'CONNECTED';
          const isExpired = conn?.status === 'EXPIRED';
          const hasError = conn?.status === 'ERROR' || Boolean(conn?.lastError);
          const isDisabledByAdmin = cap ? !cap.moduleEnabled : false;
          const isMissingServerEnv = cap ? !cap.configured : false;
          const grantedScopes = conn?.grantedScopes || conn?.scopes || [];
          const lastSyncAt = conn?.lastSyncAt || conn?.lastSyncedAt || null;
          const canOperateGoogle = isConnected && (hasLiveGoogleToken || Boolean(conn?.hasServerSessionToken));

          return (
            <div
              key={meta.provider}
              className="ms-surface rounded-[var(--ms-radius-card)] p-4 sm:p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-blue-50/90 dark:bg-slate-800 flex items-center justify-center shrink-0">
                      <ProviderIcon provider={meta.provider} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                        {meta.title}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isDisabledByAdmin
                          ? 'Desactivado por administración'
                          : isConnected
                          ? 'Conectado'
                          : isExpired
                          ? 'Sesión caducada'
                          : meta.provider === 'youtube'
                          ? 'Listo por enlace y transcripción'
                          : 'No conectado'}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold shrink-0 ${
                      isConnected
                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : isExpired
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : hasError
                        ? 'bg-red-500/12 text-red-700 dark:text-red-300'
                        : meta.provider === 'youtube'
                        ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isConnected ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : hasError ? (
                      <AlertCircle className="w-3 h-3" />
                    ) : (
                      <ShieldCheck className="w-3 h-3" />
                    )}
                    <span>
                      {isConnected
                        ? 'Conectado'
                        : isExpired
                        ? 'Caducado'
                        : hasError
                        ? 'Revisar'
                        : meta.provider === 'youtube'
                        ? 'Disponible'
                        : 'Desconectado'}
                    </span>
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {meta.subtitle}
                </p>

                {conn?.externalAccountName && (isConnected || isExpired) && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Cuenta:{' '}
                    <strong className="notranslate text-slate-800 dark:text-slate-200" translate="no">
                      {conn.externalAccountName}
                    </strong>
                    {meta.kind === 'google' && isConnected && !canOperateGoogle && (
                      <span className="ml-1.5 text-amber-600 dark:text-amber-400">
                        · Pulsa para reactivar sesión en esta pestaña
                      </span>
                    )}
                  </p>
                )}

                {grantedScopes.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Permisos concedidos
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 line-clamp-2 break-all">
                      {grantedScopes.map((s) => s.replace('https://www.googleapis.com/auth/', '')).join(', ')}
                    </p>
                  </div>
                )}

                {(conn?.connectedAt || lastSyncAt || conn?.tokenExpiresAt) && (
                  <div className="space-y-0.5 text-[11px] text-slate-400 tabular-nums">
                    {conn?.connectedAt && (
                      <p>Conectada: {new Date(conn.connectedAt).toLocaleDateString('es-ES')}</p>
                    )}
                    {lastSyncAt && (
                      <p>Última verificación: {new Date(lastSyncAt).toLocaleString('es-ES')}</p>
                    )}
                    {conn?.tokenExpiresAt && isConnected && (
                      <p>Expira: {new Date(conn.tokenExpiresAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</p>
                    )}
                  </div>
                )}

                {conn?.lastError && (
                  <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50/80 dark:bg-red-950/30 px-3 py-2 text-[11px] text-red-700 dark:text-red-300">
                    {conn.lastError}
                  </div>
                )}

                {isMissingServerEnv && cap && !isDisabledByAdmin && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/75 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                    Faltan credenciales en servidor ({cap.missingEnvVars.join(', ')}). Puedes seguir usando importación por enlace o archivo exportado cuando aplique.
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                {meta.kind === 'google' && (
                  <>
                    <button
                      type="button"
                      disabled={isDisabledByAdmin || isMissingServerEnv || busyProvider === 'google_all'}
                      onClick={() => {
                        if (!canOperateGoogle) {
                          void handleConnectGoogle();
                        } else {
                          setActiveTool(
                            meta.provider === 'google_drive'
                              ? 'drive'
                              : meta.provider === 'google_docs'
                              ? 'docs'
                              : 'classroom'
                          );
                        }
                      }}
                      className="liquid-btn-primary rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {busyProvider === 'google_all' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {!isConnected
                          ? 'Conectar Google'
                          : !canOperateGoogle
                          ? 'Reconectar Google'
                          : meta.provider === 'google_drive'
                          ? 'Explorar Drive'
                          : meta.provider === 'google_docs'
                          ? 'Importar Doc'
                          : 'Gestionar cursos'}
                      </span>
                    </button>

                    {(isConnected || isExpired) && (
                      <button
                        type="button"
                        disabled={verifyingProvider === meta.provider}
                        onClick={() => void handleVerifyConnection(meta.provider)}
                        className="ms-surface-inset rounded-xl px-2.5 py-2 min-h-[38px] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                        title="Comprobar conexión"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${verifyingProvider === meta.provider ? 'animate-spin' : ''}`} />
                        <span>Comprobar</span>
                      </button>
                    )}

                    {(isConnected || isExpired) && (
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnect(meta.provider)}
                        className="ms-surface-inset rounded-xl px-2.5 py-2 min-h-[38px] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 inline-flex items-center gap-1"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>Desconectar</span>
                      </button>
                    )}
                  </>
                )}

                {meta.kind === 'oauth' && (
                  <>
                    <button
                      type="button"
                      disabled={
                        isDisabledByAdmin ||
                        isMissingServerEnv ||
                        busyProvider === meta.provider
                      }
                      onClick={() => void handleConnectPopupOAuth(meta.provider as 'spotify' | 'canva')}
                      className="liquid-btn-primary rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {busyProvider === meta.provider && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{isConnected ? 'Reconectar' : `Conectar ${meta.title}`}</span>
                    </button>

                    {meta.provider === 'spotify' && (
                      <button
                        type="button"
                        onClick={() => setActiveTool(activeTool === 'spotify' ? 'none' : 'spotify')}
                        className="ms-surface-inset rounded-xl px-3 py-2 min-h-[38px] text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        Importar listas
                      </button>
                    )}

                    {meta.provider === 'canva' && (
                      <button
                        type="button"
                        onClick={() => setActiveTool(activeTool === 'canva' ? 'none' : 'canva')}
                        className="ms-surface-inset rounded-xl px-3 py-2 min-h-[38px] text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        Explorar diseños
                      </button>
                    )}

                    {(isConnected || isExpired) && (
                      <button
                        type="button"
                        disabled={verifyingProvider === meta.provider}
                        onClick={() => void handleVerifyConnection(meta.provider)}
                        className="ms-surface-inset rounded-xl px-2.5 py-2 min-h-[38px] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                        title="Comprobar conexión"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${verifyingProvider === meta.provider ? 'animate-spin' : ''}`} />
                        <span>Comprobar</span>
                      </button>
                    )}

                    {(isConnected || isExpired) && (
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnect(meta.provider)}
                        className="ms-surface-inset rounded-xl px-2.5 py-2 min-h-[38px] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 inline-flex items-center gap-1"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>Desconectar</span>
                      </button>
                    )}
                  </>
                )}

                {meta.kind === 'link' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('mystudent:navigate', {
                            detail: { route: 'ai' },
                          })
                        )
                      }
                      className="ms-surface-inset rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-semibold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1.5"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Abrir analizador en MyStudent AI</span>
                    </button>
                    <button
                      type="button"
                      disabled={verifyingProvider === meta.provider}
                      onClick={() => void handleVerifyConnection(meta.provider)}
                      className="ms-surface-inset rounded-xl px-2.5 py-2 min-h-[38px] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${verifyingProvider === meta.provider ? 'animate-spin' : ''}`} />
                      <span>Comprobar</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Workspace Tool Drawer */}
      {activeTool !== 'none' && (
        <section className="ms-spotlight-glass rounded-[var(--ms-radius-card)] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {(['drive', 'docs', 'classroom', 'spotify', 'canva'] as const).map((toolKey) => (
                <button
                  key={toolKey}
                  type="button"
                  onClick={() => setActiveTool(toolKey)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeTool === toolKey
                      ? 'liquid-btn-primary text-white'
                      : 'ms-surface-inset text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                  }`}
                >
                  {toolKey === 'drive'
                    ? 'Google Drive y Picker'
                    : toolKey === 'docs'
                    ? 'Google Docs'
                    : toolKey === 'classroom'
                    ? 'Google Classroom'
                    : toolKey === 'spotify'
                    ? 'Spotify Mis listas'
                    : 'Canva Diseños'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setActiveTool('none')}
              className="text-xs font-medium text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]"
            >
              Cerrar panel
            </button>
          </div>

          {subjects.length > 0 && activeTool !== 'spotify' && activeTool !== 'classroom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[var(--ms-text-muted)]">Asignatura de destino (opcional):</span>
              <Select
                value={selectedSubjectId}
                onChange={setSelectedSubjectId}
                options={[
                  { value: '', label: 'Sin asignar' },
                  ...subjects.map((s) => ({ value: s.id, label: s.name })),
                ]}
                className="min-w-[190px]"
              />
            </div>
          )}

          {/* GOOGLE DRIVE & PICKER */}
          {activeTool === 'drive' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleOpenPicker()}
                  disabled={loadingDrive}
                  className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Abrir selector oficial de Google Drive</span>
                </button>
                <input
                  type="text"
                  value={driveQuery}
                  onChange={(e) => setDriveQuery(e.target.value)}
                  placeholder="Buscar archivo por nombre en Drive..."
                  className="flex-1 min-w-[200px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleLoadDriveFiles()}
                  disabled={loadingDrive}
                  className="ms-surface-inset rounded-xl px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {loadingDrive ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>Listar archivos</span>
                </button>
              </div>

              {driveFiles.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 max-h-72 overflow-y-auto">
                  {driveFiles.map((file) => (
                    <div key={file.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                            {file.name}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{file.mimeType}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={importingFileId === file.id}
                        onClick={() => void handleImportDriveFile(file.id)}
                        className="rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 shrink-0 disabled:opacity-50"
                      >
                        {importingFileId === file.id ? 'Importando...' : 'Importar a IA'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* GOOGLE DOCS */}
          {activeTool === 'docs' && (
            <form onSubmit={handleImportGoogleDoc} className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Pega el enlace o ID de un Google Doc al que tengas acceso de lectura para convertirlo en apuntes, esquemas, flashcards o examen.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  required
                  value={docUrlOrId}
                  onChange={(e) => setDocUrlOrId(e.target.value)}
                  placeholder="https://docs.google.com/document/d/... o ID del documento"
                  className="flex-1 min-w-[240px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={importingFileId === 'gdoc'}
                  className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {importingFileId === 'gdoc' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Importar Google Doc</span>
                </button>
              </div>
            </form>
          )}

          {/* GOOGLE CLASSROOM */}
          {activeTool === 'classroom' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Carga tus cursos activos de Google Classroom, vincúlalos a tus asignaturas de MyStudent y sincroniza tareas, materiales y avisos sin duplicarlos.
                </p>
                <button
                  type="button"
                  disabled={loadingCourses}
                  onClick={() => void handleLoadClassroomCourses()}
                  className="liquid-btn-primary rounded-xl px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {loadingCourses ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>Cargar cursos de Classroom</span>
                </button>
              </div>

              {courses.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Pulsa «Cargar cursos de Classroom» para listar tus clases autorizadas.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {courses.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                          {c.externalCourseName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {c.externalSection ? `${c.externalSection} · ` : ''}
                          {c.lastSyncedAt
                            ? `Sincronizado ${new Date(c.lastSyncedAt).toLocaleString('es-ES')}`
                            : 'Sin sincronizar aún'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Select
                          value={c.subjectId || ''}
                          placeholder="Selecciona asignatura..."
                          onChange={(val) => {
                            if (val === '__NEW__') {
                              void handleLinkCourse(c.id, null, true);
                            } else {
                              void handleLinkCourse(c.id, val || null, false);
                            }
                          }}
                          options={[
                            { value: '', label: 'Selecciona asignatura...' },
                            { value: '__NEW__', label: '+ Crear asignatura automáticamente' },
                            ...subjects.map((s) => ({ value: s.id, label: s.name })),
                          ]}
                          className="min-w-[205px]"
                        />

                        <button
                          type="button"
                          disabled={syncingCourseId === c.externalCourseId}
                          onClick={() => void handleSyncCourse(c.externalCourseId)}
                          className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          {syncingCourseId === c.externalCourseId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <BookOpen className="w-3.5 h-3.5" />
                          )}
                          <span>Sincronizar contenido</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SPOTIFY IMPORT */}
          {activeTool === 'spotify' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={spotifyCategory}
                  onChange={setSpotifyCategory}
                  options={[
                    { value: 'estudio', label: 'Estudio' },
                    { value: 'concentracion', label: 'Concentración' },
                    { value: 'repaso', label: 'Repaso' },
                    { value: 'relajacion', label: 'Relajación' },
                  ]}
                  className="min-w-[145px]"
                />
                <input
                  type="text"
                  value={spotifyLinkInput}
                  onChange={(e) => setSpotifyLinkInput(e.target.value)}
                  placeholder="Pega enlace de playlist pública de Spotify..."
                  className="flex-1 min-w-[220px] rounded-xl ms-surface-inset px-3 py-2 text-xs text-[var(--ms-text)]"
                />
                <button
                  type="button"
                  disabled={!spotifyLinkInput.trim() || Boolean(importingPlaylistId)}
                  onClick={() => void handleImportSpotify(spotifyLinkInput)}
                  className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  Importar enlace
                </button>
                <button
                  type="button"
                  disabled={loadingRemoteSpotify}
                  onClick={() => void handleLoadRemoteSpotify()}
                  className="ms-surface-inset rounded-xl px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {loadingRemoteSpotify && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Ver mis playlists de Spotify</span>
                </button>
              </div>

              {remotePlaylists.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto">
                  {remotePlaylists.map((pl) => (
                    <div
                      key={pl.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {pl.coverUrl ? (
                          <img
                            src={pl.coverUrl}
                            alt=""
                            className="w-10 h-10 rounded-xl object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                            <Music2 className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                            {pl.name}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {pl.trackCount} canciones · <span className="notranslate" translate="no">{pl.ownerName}</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {pl.externalUrl && (
                          <a
                            href={pl.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Abrir en Spotify"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={importingPlaylistId === pl.id}
                          onClick={() => void handleImportSpotify(pl.id)}
                          className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {importingPlaylistId === pl.id ? 'Importando...' : 'Importar'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* CANVA DESIGNS */}
          {activeTool === 'canva' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Consulta tus diseños autorizados de Canva o pega un enlace/ID de diseño. Para analizar el texto completo de las diapositivas, también puedes subir el PDF o PPTX exportado en MyStudent AI.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={canvaLinkInput}
                  onChange={(e) => setCanvaLinkInput(e.target.value)}
                  placeholder="https://www.canva.com/design/... o ID de diseño"
                  className="flex-1 min-w-[220px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={!canvaLinkInput.trim() || Boolean(importingCanvaId)}
                  onClick={() => void handleImportCanvaUrl(canvaLinkInput)}
                  className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  Importar diseño
                </button>
                <button
                  type="button"
                  disabled={loadingCanvaDesigns}
                  onClick={() => void handleLoadRemoteCanvaDesigns()}
                  className="ms-surface-inset rounded-xl px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {loadingCanvaDesigns && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Ver mis diseños de Canva</span>
                </button>
              </div>

              {remoteCanvaDesigns.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto">
                  {remoteCanvaDesigns.map((design) => (
                    <div
                      key={design.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {design.thumbnailUrl ? (
                          <img
                            src={design.thumbnailUrl}
                            alt=""
                            className="w-10 h-10 rounded-xl object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0">
                            <Palette className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                            {design.title}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {design.pageCount ? `${design.pageCount} páginas` : 'Diseño Canva'}
                            {design.updatedAt ? ` · ${new Date(design.updatedAt).toLocaleDateString('es-ES')}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {design.viewUrl && (
                          <a
                            href={design.viewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Abrir en Canva"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={importingCanvaId === design.id}
                          onClick={() => void handleImportCanvaUrl(design.viewUrl, design.id)}
                          className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          {importingCanvaId === design.id ? 'Importando...' : 'Importar'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Confirmation Modal Before Disconnect */}
      <Modal
        open={Boolean(confirmDisconnect)}
        onClose={() => setConfirmDisconnect(null)}
        title="Confirmar desconexión"
        subtitle="Esta acción revocará el acceso guardado en MyStudent para esta integración."
      >
        <div className="space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <p>
            Podrás volver a conectar tu cuenta cuando quieras. Tus apuntes y materiales ya guardados en MyStudent no se eliminarán.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDisconnect(null)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmDisconnect()}
              className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Sí, desconectar</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
