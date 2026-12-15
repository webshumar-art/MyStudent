import { useEffect, useRef, useState } from 'react';
import {
  FileText,
  FolderOpen,
  Globe,
  GraduationCap,
  Image,
  Link2,
  Loader2,
  Music2,
  Palette,
  Upload,
  Video,
  Youtube,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import {
  connectExternalOAuthPopup,
  ensureGoogleWorkspaceToken,
  openGoogleDrivePicker,
} from '../../lib/googleWorkspaceAuth.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import type {
  ClassroomCourseMappingItem,
  ConnectStatusResponse,
  GoogleDriveFileItem,
  ImportedMediaItem,
  ImportedPlaylistItem,
} from './types.ts';

type ConnectSourceTab =
  | 'menu'
  | 'link'
  | 'youtube'
  | 'canva'
  | 'video'
  | 'spotify'
  | 'google_drive'
  | 'google_docs'
  | 'google_classroom';

interface ChatConnectModalProps {
  open: boolean;
  onClose: () => void;
  subjectId: string | null;
  onUploadRegularFiles: (files: File[]) => Promise<void>;
  onMediaAttached: (media: ImportedMediaItem) => void;
  onPlaylistAttached: (playlist: ImportedPlaylistItem) => void;
}

export function ChatConnectModal({
  open,
  onClose,
  subjectId,
  onUploadRegularFiles,
  onMediaAttached,
  onPlaylistAttached,
}: ChatConnectModalProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<ConnectSourceTab>('menu');
  const [busy, setBusy] = useState(false);

  // URL inputs
  const [linkUrl, setLinkUrl] = useState('');
  const [ytTranscript, setYtTranscript] = useState('');

  // Status & external lists
  const [statusData, setStatusData] = useState<ConnectStatusResponse | null>(null);
  const [playlists, setPlaylists] = useState<ImportedPlaylistItem[]>([]);
  const [spotifyUrl, setSpotifyUrl] = useState('');
  const [driveFiles, setDriveFiles] = useState<GoogleDriveFileItem[]>([]);
  const [driveSearch, setDriveSearch] = useState('');
  const [docInput, setDocInput] = useState('');
  const [courses, setCourses] = useState<ClassroomCourseMappingItem[]>([]);

  const regularFileRef = useRef<HTMLInputElement | null>(null);
  const imageFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setTab('menu');
      return;
    }
    void apiFetch<ConnectStatusResponse>('/api/connect/status')
      .then(setStatusData)
      .catch(() => {});
  }, [open]);

  const loadPlaylists = async () => {
    try {
      const res = await apiFetch<{ playlists: ImportedPlaylistItem[] }>('/api/connect/spotify/playlists');
      setPlaylists(res.playlists || []);
    } catch {
      // non-blocking
    }
  };

  useEffect(() => {
    if (open && tab === 'spotify') {
      void loadPlaylists();
    }
  }, [open, tab]);

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkUrl.trim()) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/media/import-link', {
        method: 'POST',
        body: JSON.stringify({
          url: linkUrl.trim(),
          subjectId,
          userTranscript: tab === 'youtube' && ytTranscript.trim() ? ytTranscript.trim() : undefined,
        }),
      });
      setLinkUrl('');
      setYtTranscript('');
      onMediaAttached(res.media);
      showToast(`"${res.media.title}" añadido al contexto del chat.`, 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo importar el enlace.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 30 * 1024 * 1024) {
      showToast('El vídeo supera el límite de 30 MB.', 'error');
      return;
    }
    setBusy(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('No se pudo leer el vídeo.'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/media/upload-video', {
        method: 'POST',
        body: JSON.stringify({
          subjectId,
          fileName: file.name,
          mimeType: file.type || 'video/mp4',
          dataBase64,
        }),
      });
      onMediaAttached(res.media);
      showToast('Vídeo subido. El análisis continúa en segundo plano sin bloquear el chat.', 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo subir el vídeo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCanvaFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/media/canva-export', {
        method: 'POST',
        body: JSON.stringify({
          subjectId,
          fileName: file.name,
          mimeType: file.type,
          dataBase64,
        }),
      });
      onMediaAttached(res.media);
      showToast(`Diseño de Canva "${res.media.title}" listo para analizar.`, 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error importando archivo de Canva.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleImportSpotifyLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spotifyUrl.trim()) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ playlist: ImportedPlaylistItem }>('/api/connect/spotify/import', {
        method: 'POST',
        body: JSON.stringify({
          playlistUrlOrId: spotifyUrl.trim(),
          category: 'estudio',
        }),
      });
      setSpotifyUrl('');
      onPlaylistAttached(res.playlist);
      showToast(`Lista "${res.playlist.title}" adjuntada al chat.`, 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo importar la lista de Spotify.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGooglePicker = async () => {
    setBusy(true);
    try {
      const token = await ensureGoogleWorkspaceToken();
      const picked = await openGoogleDrivePicker({
        accessToken: token,
        apiKey: statusData?.googleWorkspaceClient.apiKey,
        appId: statusData?.googleWorkspaceClient.appId,
      });
      for (const file of picked) {
        const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/google/drive/import', {
          method: 'POST',
          headers: { 'x-google-access-token': token },
          body: JSON.stringify({ fileId: file.id, subjectId }),
        });
        onMediaAttached(res.media);
      }
      if (picked.length > 0) {
        showToast(`${picked.length} archivo(s) de Drive adjuntados.`, 'success');
        onClose();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo abrir Google Picker.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleListDrive = async () => {
    setBusy(true);
    try {
      const token = await ensureGoogleWorkspaceToken();
      const q = driveSearch.trim() ? `?q=${encodeURIComponent(driveSearch.trim())}` : '';
      const res = await apiFetch<{ files: GoogleDriveFileItem[] }>(`/api/connect/google/drive/files${q}`, {
        headers: { 'x-google-access-token': token },
      });
      setDriveFiles(res.files || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron cargar archivos de Drive.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleImportDriveItem = async (fileId: string) => {
    setBusy(true);
    try {
      const token = await ensureGoogleWorkspaceToken();
      const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/google/drive/import', {
        method: 'POST',
        headers: { 'x-google-access-token': token },
        body: JSON.stringify({ fileId, subjectId }),
      });
      onMediaAttached(res.media);
      showToast(`"${res.media.title}" adjuntado al chat.`, 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error importando archivo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleImportGoogleDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docInput.trim()) return;
    setBusy(true);
    try {
      const token = await ensureGoogleWorkspaceToken();
      const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/google/docs/import', {
        method: 'POST',
        headers: { 'x-google-access-token': token },
        body: JSON.stringify({ documentId: docInput.trim(), subjectId }),
      });
      setDocInput('');
      onMediaAttached(res.media);
      showToast(`Google Doc "${res.media.title}" adjuntado al chat.`, 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo importar Google Doc.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadClassroom = async () => {
    setBusy(true);
    try {
      const token = await ensureGoogleWorkspaceToken();
      const res = await apiFetch<{ courses: ClassroomCourseMappingItem[] }>(
        '/api/connect/google/classroom/courses',
        {
          method: 'POST',
          headers: { 'x-google-access-token': token },
          body: JSON.stringify({}),
        }
      );
      setCourses(res.courses || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error cargando Classroom.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncClassroomCourse = async (externalCourseId: string) => {
    setBusy(true);
    try {
      const token = await ensureGoogleWorkspaceToken();
      const res = await apiFetch<{ importedTasks: number; importedMaterials: number; importedNotes: number }>(
        `/api/connect/google/classroom/courses/${externalCourseId}/sync`,
        {
          method: 'POST',
          headers: { 'x-google-access-token': token },
          body: JSON.stringify({}),
        }
      );
      showToast(
        `Sincronizados ${res.importedTasks} deberes y ${res.importedMaterials + res.importedNotes} recursos de Classroom.`,
        'success'
      );
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error sincronizando curso.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const MENU_OPTIONS: Array<{
    id: string;
    label: string;
    desc: string;
    Icon: typeof FileText;
    accent: string;
    onClick: () => void;
  }> = [
    {
      id: 'file',
      label: 'Subir archivo',
      desc: 'PDF, Word (.docx), texto, Markdown o CSV',
      Icon: Upload,
      accent: 'text-blue-600 bg-blue-500/10',
      onClick: () => regularFileRef.current?.click(),
    },
    {
      id: 'image',
      label: 'Subir imagen',
      desc: 'Foto de ejercicio, esquema o pizarra',
      Icon: Image,
      accent: 'text-sky-600 bg-sky-500/10',
      onClick: () => imageFileRef.current?.click(),
    },
    {
      id: 'video',
      label: 'Subir vídeo',
      desc: 'MP4, MOV o WebM para análisis asíncrono',
      Icon: Video,
      accent: 'text-violet-600 bg-violet-500/10',
      onClick: () => setTab('video'),
    },
    {
      id: 'link',
      label: 'Introducir enlace',
      desc: 'Artículo, documentación o página educativa',
      Icon: Link2,
      accent: 'text-cyan-600 bg-cyan-500/10',
      onClick: () => setTab('link'),
    },
    {
      id: 'youtube',
      label: 'Importar desde YouTube',
      desc: 'Enlace de vídeo y transcripción autorizada',
      Icon: Youtube,
      accent: 'text-rose-600 bg-rose-500/10',
      onClick: () => setTab('youtube'),
    },
    {
      id: 'canva',
      label: 'Importar desde Canva',
      desc: 'Enlace de diseño, cuenta Canva o PDF/PPTX',
      Icon: Palette,
      accent: 'text-indigo-600 bg-indigo-500/10',
      onClick: () => setTab('canva'),
    },
    {
      id: 'spotify',
      label: 'Importar desde Spotify',
      desc: 'Adjunta tus listas musicales para estudiar',
      Icon: Music2,
      accent: 'text-emerald-600 bg-emerald-500/10',
      onClick: () => setTab('spotify'),
    },
    {
      id: 'google_drive',
      label: 'Importar desde Google Drive',
      desc: 'Selector oficial Google Picker o búsqueda',
      Icon: FolderOpen,
      accent: 'text-blue-600 bg-blue-500/10',
      onClick: () => setTab('google_drive'),
    },
    {
      id: 'google_docs',
      label: 'Importar desde Google Docs',
      desc: 'Lectura directa de documentos Google Docs',
      Icon: FileText,
      accent: 'text-sky-600 bg-sky-500/10',
      onClick: () => setTab('google_docs'),
    },
    {
      id: 'google_classroom',
      label: 'Importar desde Google Classroom',
      desc: 'Sincroniza tareas, materiales y apuntes de clase',
      Icon: GraduationCap,
      accent: 'text-emerald-600 bg-emerald-500/10',
      onClick: () => setTab('google_classroom'),
    },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adjuntar e importar contenido"
      subtitle="MyStudent AI Connect · Todo tu material externo en el chat"
      maxWidthClass="max-w-2xl"
    >
      <input
        ref={regularFileRef}
        type="file"
        multiple
        accept=".pdf,.docx,.txt,.md,.csv"
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length > 0) {
            await onUploadRegularFiles(files);
            onClose();
          }
        }}
      />
      <input
        ref={imageFileRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length > 0) {
            await onUploadRegularFiles(files);
            onClose();
          }
        }}
      />

      <div className="space-y-4">
        {tab !== 'menu' && (
          <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800 pb-2.5">
            <button
              type="button"
              onClick={() => setTab('menu')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              ← Ver todas las fuentes
            </button>
          </div>
        )}

        {tab === 'menu' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {MENU_OPTIONS.map((opt) => {
              const Icon = opt.Icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={opt.onClick}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 hover:border-blue-400 p-3 flex items-center gap-3 text-left transition-all"
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${opt.accent}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {opt.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                      {opt.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {(tab === 'link' || tab === 'youtube') && (
          <form onSubmit={handleImportUrl} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                {tab === 'youtube' ? 'Enlace de vídeo de YouTube' : 'Enlace web educativo'}
              </label>
              <input
                type="url"
                required
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder={
                  tab === 'youtube' ? 'https://www.youtube.com/watch?v=...' : 'https://...'
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs"
              />
            </div>

            {tab === 'youtube' && (
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Transcripción o subtítulos autorizados (opcional)
                </label>
                <textarea
                  rows={4}
                  value={ytTranscript}
                  onChange={(e) => setYtTranscript(e.target.value)}
                  placeholder="Si el vídeo no tiene subtítulos públicos, pega aquí la transcripción para analizar el contenido completo..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="liquid-btn-primary rounded-xl px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
              <span>Importar al chat</span>
            </button>
          </form>
        )}

        {tab === 'video' && (
          <div className="space-y-3 text-xs">
            <p className="text-slate-600 dark:text-slate-300">
              Sube un vídeo educativo propio o autorizado (MP4, MOV o WebM, hasta 30 MB). Se procesará en segundo plano sin bloquear el chat.
            </p>
            <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 p-6 text-center cursor-pointer hover:border-blue-500">
              {busy ? (
                <Loader2 className="w-6 h-6 animate-spin text-blue-600 mb-2" />
              ) : (
                <Video className="w-6 h-6 text-blue-600 mb-2" />
              )}
              <span className="font-semibold text-slate-900 dark:text-white">
                {busy ? 'Subiendo vídeo...' : 'Seleccionar vídeo MP4 / MOV / WebM'}
              </span>
              <span className="text-[11px] text-slate-500 mt-1">
                Extracción de audio, transcripción y conceptos clave automáticos
              </span>
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                className="hidden"
                disabled={busy}
                onChange={handleVideoUpload}
              />
            </label>
          </div>
        )}

        {tab === 'canva' && (
          <div className="space-y-4 text-xs">
            <form onSubmit={handleImportUrl} className="space-y-2.5">
              <label className="block font-semibold text-slate-700 dark:text-slate-200">
                Enlace de diseño o presentación de Canva
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="url"
                  required
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://www.canva.com/design/..."
                  className="flex-1 min-w-[200px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  Analizar enlace
                </button>
              </div>
            </form>

            <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  try {
                    const res = await connectExternalOAuthPopup('canva');
                    if (res.success) showToast('Canva conectado.', 'success');
                    else showToast(res.error || 'No se pudo conectar Canva.', 'error');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Canva requiere credenciales.', 'error');
                  }
                }}
                className="ms-surface-inset rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                Conectar cuenta Canva
              </button>

              <label className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Subir PDF / PPTX exportado</span>
                <input
                  type="file"
                  accept=".pdf,.pptx,.docx,.txt"
                  className="hidden"
                  disabled={busy}
                  onChange={handleCanvaFileUpload}
                />
              </label>
            </div>
          </div>
        )}

        {tab === 'spotify' && (
          <div className="space-y-4 text-xs">
            <form onSubmit={handleImportSpotifyLink} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={spotifyUrl}
                onChange={(e) => setSpotifyUrl(e.target.value)}
                placeholder="Pega enlace de playlist pública de Spotify..."
                className="flex-1 min-w-[200px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busy || !spotifyUrl.trim()}
                className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                Importar y adjuntar
              </button>
            </form>

            {playlists.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                  Mis listas importadas
                </p>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        onPlaylistAttached(pl);
                        onClose();
                      }}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-2 text-left hover:border-emerald-400"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                        {pl.title}
                      </span>
                      <span className="text-[11px] text-emerald-600 font-semibold shrink-0">
                        {pl.trackCount} canciones · Adjuntar
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'google_drive' && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGooglePicker()}
                className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Abrir selector oficial Google Drive</span>
              </button>
              <input
                type="text"
                value={driveSearch}
                onChange={(e) => setDriveSearch(e.target.value)}
                placeholder="Buscar por nombre..."
                className="flex-1 min-w-[160px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleListDrive()}
                className="ms-surface-inset rounded-xl px-3 py-2 font-semibold"
              >
                Buscar
              </button>
            </div>

            {driveFiles.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                {driveFiles.map((f) => (
                  <div key={f.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-slate-900 dark:text-white notranslate" translate="no">
                      {f.name}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleImportDriveItem(f.id)}
                      className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white shrink-0"
                    >
                      Adjuntar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'google_docs' && (
          <form onSubmit={handleImportGoogleDoc} className="space-y-3 text-xs">
            <label className="block font-semibold text-slate-700 dark:text-slate-200">
              Enlace o ID del Google Doc
            </label>
            <input
              type="text"
              required
              value={docInput}
              onChange={(e) => setDocInput(e.target.value)}
              placeholder="https://docs.google.com/document/d/..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Importar Google Doc</span>
            </button>
          </form>
        )}

        {tab === 'google_classroom' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="text-slate-600 dark:text-slate-300">
                Sincroniza tareas, materiales y avisos de un curso de Classroom en tus asignaturas.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLoadClassroom()}
                className="liquid-btn-primary rounded-xl px-3.5 py-2 font-semibold shrink-0"
              >
                {busy ? 'Cargando...' : 'Cargar cursos'}
              </button>
            </div>
            {courses.length > 0 && (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {courses.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                      {c.externalCourseName}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSyncClassroomCourse(c.externalCourseId)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shrink-0"
                    >
                      Sincronizar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
