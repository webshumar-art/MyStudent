import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ListMusic,
  Music2,
  Plus,
  RefreshCw,
  Star,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useGlobalAudio, type AudioPlaylistItem, type AudioTrackItem } from '../../contexts/GlobalAudioContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';

export function AdminAudioPanel() {
  const { showToast } = useToast();
  const { reloadCatalog } = useGlobalAudio();

  const [loading, setLoading] = useState(true);
  const [schemaReady, setSchemaReady] = useState(true);
  const [tracks, setTracks] = useState<AudioTrackItem[]>([]);
  const [playlists, setPlaylists] = useState<AudioPlaylistItem[]>([]);

  // New track form
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('MyStudent Sound Lab');
  const [category, setCategory] = useState('Lo-fi');
  const [sourceUrl, setSourceUrl] = useState('/audio/lofi_midnight_campus.mp3');
  const [recommendedMode, setRecommendedMode] = useState<'study' | 'focus' | 'rest'>('study');
  const [licenseNote, setLicenseNote] = useState('Recurso de audio libre de derechos');
  const [submittingTrack, setSubmittingTrack] = useState(false);

  // New playlist form
  const [plTitle, setPlTitle] = useState('');
  const [plDescription, setPlDescription] = useState('');
  const [plCategory, setPlCategory] = useState('Concentración');
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const [submittingPl, setSubmittingPl] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        schemaReady: boolean;
        tracks: AudioTrackItem[];
        playlists: AudioPlaylistItem[];
      }>('/api/audio/admin/catalog');
      setSchemaReady(res.schemaReady !== false);
      setTracks(Array.isArray(res.tracks) ? res.tracks : []);
      setPlaylists(Array.isArray(res.playlists) ? res.playlists : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar el catálogo.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !sourceUrl.trim()) return;
    setSubmittingTrack(true);
    try {
      await apiFetch('/api/audio/admin/tracks', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          artist: artist.trim(),
          category: category.trim(),
          sourceUrl: sourceUrl.trim(),
          recommendedMode,
          licenseNote: licenseNote.trim(),
        }),
      });
      setTitle('');
      showToast('Pista de audio añadida al catálogo.', 'success');
      await loadData();
      void reloadCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la pista.', 'error');
    } finally {
      setSubmittingTrack(false);
    }
  };

  const toggleTrackFlag = async (
    track: AudioTrackItem,
    field: 'isActive' | 'isFeatured'
  ) => {
    try {
      await apiFetch(`/api/audio/admin/tracks/${track.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !track[field] }),
      });
      await loadData();
      void reloadCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar la pista.', 'error');
    }
  };

  const deleteTrack = async (id: string) => {
    try {
      await apiFetch(`/api/audio/admin/tracks/${id}`, { method: 'DELETE' });
      showToast('Pista eliminada.', 'success');
      await loadData();
      void reloadCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar la pista.', 'error');
    }
  };

  const handleAddPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plTitle.trim()) return;
    setSubmittingPl(true);
    try {
      await apiFetch('/api/audio/admin/playlists', {
        method: 'POST',
        body: JSON.stringify({
          title: plTitle.trim(),
          description: plDescription.trim(),
          category: plCategory.trim(),
          trackIds: selectedTrackIds,
        }),
      });
      setPlTitle('');
      setPlDescription('');
      setSelectedTrackIds([]);
      showToast('Lista de reproducción oficial creada.', 'success');
      await loadData();
      void reloadCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la playlist.', 'error');
    } finally {
      setSubmittingPl(false);
    }
  };

  if (loading) {
    return <LoadingState rows={4} label="Cargando gestión de música y audio..." />;
  }

  return (
    <div className="space-y-6">
      {!schemaReady && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Migración SQL 0022 pendiente de ejecutar en Supabase</p>
            <p className="mt-1">
              El reproductor utiliza temporalmente el catálogo integrado en /audio/*.mp3. Aplica{' '}
              <code className="font-mono">supabase/manual_migrations/202601010022_mystudent_global_update.sql</code>{' '}
              para habilitar edición y guardado persistente desde este panel.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Track Catalog */}
        <section className="lg:col-span-7 glass-panel rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Music2 className="w-4 h-4 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Pistas de estudio ({tracks.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1 rounded-xl glass-control px-3 py-1.5 text-xs font-medium"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Actualizar</span>
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {tracks.map((t) => (
              <div
                key={t.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {t.title}
                  </p>
                  <p className="text-slate-500 truncate tabular-nums">
                    {t.category} · {t.artist} · {t.sourceUrl} · {t.playCount} reprod.
                  </p>
                </div>
                {schemaReady && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void toggleTrackFlag(t, 'isFeatured')}
                      title="Destacar pista"
                      className={`px-2.5 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1 ${
                        t.isFeatured
                          ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      <Star className="w-3 h-3" />
                      <span>Destacada</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleTrackFlag(t, 'isActive')}
                      className={`px-2.5 py-1.5 rounded-lg font-medium ${
                        t.isActive
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600'
                      }`}
                    >
                      {t.isActive ? 'Activa' : 'Oculta'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteTrack(t.id)}
                      aria-label={`Eliminar ${t.title}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Add Track & Playlists Forms */}
        <div className="lg:col-span-5 space-y-6">
          <form onSubmit={handleAddTrack} className="glass-panel rounded-3xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600" />
              <span>Añadir pista de estudio</span>
            </h3>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Título de la pista"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Autor / Colección"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="Lo-fi">Lo-fi</option>
                <option value="Piano">Piano</option>
                <option value="Ambient">Ambient</option>
                <option value="Lluvia">Lluvia</option>
                <option value="Naturaleza">Naturaleza</option>
                <option value="Concentración">Concentración</option>
                <option value="Energía">Energía</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="/audio/... o https://..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={recommendedMode}
                onChange={(e) =>
                  setRecommendedMode(e.target.value as 'study' | 'focus' | 'rest')
                }
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="study">Modo Estudio</option>
                <option value="focus">Modo Focus</option>
                <option value="rest">Modo Relajación</option>
              </select>
              <input
                type="text"
                value={licenseNote}
                onChange={(e) => setLicenseNote(e.target.value)}
                placeholder="Nota de licencia"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={!schemaReady || submittingTrack}
              className="w-full liquid-btn-primary rounded-xl py-2.5 text-xs font-semibold disabled:opacity-50"
            >
              {submittingTrack ? 'Guardando...' : 'Guardar pista en catálogo'}
            </button>
          </form>

          <form onSubmit={handleAddPlaylist} className="glass-panel rounded-3xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ListMusic className="w-4 h-4 text-blue-600" />
              <span>Crear playlist oficial ({playlists.length} activas)</span>
            </h3>
            <input
              type="text"
              required
              value={plTitle}
              onChange={(e) => setPlTitle(e.target.value)}
              placeholder="Nombre de la lista"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={plDescription}
              onChange={(e) => setPlDescription(e.target.value)}
              placeholder="Descripción breve"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={plCategory}
              onChange={(e) => setPlCategory(e.target.value)}
              placeholder="Categoría"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            {schemaReady && tracks.length > 0 && (
              <div className="max-h-32 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-xl p-2">
                {tracks.map((tr) => (
                  <label key={tr.id} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedTrackIds.includes(tr.id)}
                      onChange={(e) =>
                        setSelectedTrackIds((prev) =>
                          e.target.checked
                            ? [...prev, tr.id]
                            : prev.filter((id) => id !== tr.id)
                        )
                      }
                    />
                    <span className="truncate">{tr.title}</span>
                  </label>
                ))}
              </div>
            )}
            <button
              type="submit"
              disabled={!schemaReady || submittingPl}
              className="w-full rounded-xl bg-slate-900 dark:bg-blue-600 text-white py-2.5 text-xs font-semibold disabled:opacity-50"
            >
              {submittingPl ? 'Creando...' : 'Publicar lista oficial'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
