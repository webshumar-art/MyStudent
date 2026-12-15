import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  BookOpen,
  Check,
  Edit3,
  FolderPlus,
  Globe2,
  History,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import {
  SUPPORTED_DICTIONARY_PAIRS,
  type DictionaryLang,
  type DictionaryLookupResult,
  type DictionaryPair,
} from '../../services/dictionary/DictionaryService.ts';
import type {
  DictionaryHistoryItem,
  VocabularyCollection,
  VocabularyEntry,
} from '../../types/mystudent.ts';

const LANG_SPEECH_MAP: Record<DictionaryLang, string> = {
  en: 'en-US',
  es: 'es-ES',
  ca: 'ca-ES',
  fr: 'fr-FR',
};

const LANG_BADGE_LABEL: Record<string, string> = {
  en: 'EN',
  es: 'ES',
  ca: 'CA',
  fr: 'FR',
};

const COLLECTION_COLORS = [
  '#2563EB',
  '#0F766E',
  '#7C3AED',
  '#D97706',
  '#DC2626',
  '#059669',
];

function speakOrPlayPronunciation(word: string, audioUrl?: string, lang: DictionaryLang = 'en') {
  if (audioUrl && audioUrl.startsWith('https://')) {
    try {
      const audio = new Audio(audioUrl);
      void audio.play().catch(() => {
        fallbackSpeechSynthesis(word, lang);
      });
      return;
    } catch {
      // fallback below
    }
  }
  fallbackSpeechSynthesis(word, lang);
}

function fallbackSpeechSynthesis(word: string, lang: DictionaryLang) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(word);
    utter.lang = LANG_SPEECH_MAP[lang] || 'en-US';
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synthesis errors
  }
}

export interface DictionaryViewProps {
  compact?: boolean;
  initialQuery?: string;
  onInsertWord?: (formattedText: string) => void;
}

export function DictionaryView({
  compact = false,
  initialQuery = '',
  onInsertWord,
}: DictionaryViewProps) {
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'lookup' | 'vocabulary'>('lookup');
  const [schemaReady, setSchemaReady] = useState(true);

  // Lookup state
  const [pair, setPair] = useState<DictionaryPair>('en-es');
  const [query, setQuery] = useState(initialQuery);
  const [lookingUp, setLookingUp] = useState(false);
  const [result, setResult] = useState<DictionaryLookupResult | null>(null);
  const [currentHistoryId, setCurrentHistoryId] = useState<string | null>(null);
  const [currentHistoryFav, setCurrentHistoryFav] = useState(false);

  // History state
  const [history, setHistory] = useState<DictionaryHistoryItem[]>([]);
  const [historyFilterFavOnly, setHistoryFilterFavOnly] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);

  // Save-to-vocab inline drawer state
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveCollectionId, setSaveCollectionId] = useState('');
  const [saveTransEs, setSaveTransEs] = useState('');
  const [saveTransCa, setSaveTransCa] = useState('');
  const [saveTransTarget, setSaveTransTarget] = useState('');
  const [saveDef, setSaveDef] = useState('');
  const [saveExample, setSaveExample] = useState('');
  const [saveNotes, setSaveNotes] = useState('');
  const [savingVocab, setSavingVocab] = useState(false);

  // Mi vocabulario state
  const [collections, setCollections] = useState<VocabularyCollection[]>([]);
  const [entries, setEntries] = useState<VocabularyEntry[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('ALL');
  const [vocabSearch, setVocabSearch] = useState('');
  const [vocabFavOnly, setVocabFavOnly] = useState(false);

  // Collection Modal
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState<VocabularyCollection | null>(null);
  const [colName, setColName] = useState('');
  const [colPair, setColPair] = useState<DictionaryPair>('en-es');
  const [colDesc, setColDesc] = useState('');
  const [colColor, setColColor] = useState(COLLECTION_COLORS[0]);
  const [savingCollection, setSavingCollection] = useState(false);

  // Edit Vocabulary Entry Modal
  const [editingEntry, setEditingEntry] = useState<VocabularyEntry | null>(null);
  const [editEntryEs, setEditEntryEs] = useState('');
  const [editEntryCa, setEditEntryCa] = useState('');
  const [editEntryTarget, setEditEntryTarget] = useState('');
  const [editEntryDef, setEditEntryDef] = useState('');
  const [editEntryExample, setEditEntryExample] = useState('');
  const [editEntryNotes, setEditEntryNotes] = useState('');
  const [editEntryColId, setEditEntryColId] = useState('');

  // Flashcards Review Mode
  const [reviewMode, setReviewMode] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [reviewFlipped, setReviewFlipped] = useState(false);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const loadDictionaryData = useCallback(async () => {
    try {
      const [histRes, colRes, vocabRes] = await Promise.all([
        apiFetch<{ schemaReady: boolean; history: DictionaryHistoryItem[] }>('/api/dictionary/history'),
        apiFetch<{ schemaReady: boolean; collections: VocabularyCollection[] }>('/api/dictionary/collections'),
        apiFetch<{ schemaReady: boolean; entries: VocabularyEntry[] }>('/api/dictionary/vocabulary'),
      ]);
      setSchemaReady(histRes.schemaReady && colRes.schemaReady && vocabRes.schemaReady);
      setHistory(histRes.history || []);
      setCollections(colRes.collections || []);
      setEntries(vocabRes.entries || []);
    } catch {
      // Keep UI functional even if history fails to load
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    void loadDictionaryData();
  }, [loadDictionaryData]);

  const runLookup = useCallback(
    async (termOverride?: string, pairOverride?: DictionaryPair) => {
      const term = (termOverride ?? query).trim();
      const targetPair = pairOverride ?? pair;
      if (!term) {
        showToast('Introduce una palabra o expresión para buscar.', 'info');
        return;
      }
      if (termOverride !== undefined) setQuery(term);
      if (pairOverride !== undefined) setPair(pairOverride);

      setLookingUp(true);
      setSaveOpen(false);
      try {
        const res = await apiFetch<{
          schemaReady: boolean;
          result: DictionaryLookupResult;
          historyEntry: DictionaryHistoryItem | null;
        }>(`/api/dictionary/lookup?q=${encodeURIComponent(term)}&pair=${encodeURIComponent(targetPair)}`);

        setSchemaReady(res.schemaReady);
        setResult(res.result);
        setCurrentHistoryId(res.historyEntry?.id || null);
        setCurrentHistoryFav(Boolean(res.historyEntry?.isFavorite));

        // Prepare save-to-vocab defaults from result
        const firstMeaning = res.result.meanings[0];
        const firstDef = firstMeaning?.definitions[0];
        setSaveTransEs(res.result.translationEs || '');
        setSaveTransCa(res.result.translationCa || '');
        setSaveTransTarget(res.result.primaryTranslation || '');
        setSaveDef(firstDef?.definition || '');
        setSaveExample(firstDef?.example || '');
        setSaveNotes('');

        if (res.historyEntry) {
          setHistory((prev) => {
            const without = prev.filter((item) => item.id !== res.historyEntry!.id);
            return [res.historyEntry!, ...without].slice(0, 50);
          });
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudo consultar el diccionario.',
          'error'
        );
      } finally {
        setLookingUp(false);
      }
    },
    [pair, query, showToast]
  );

  useEffect(() => {
    if (initialQuery.trim()) {
      void runLookup(initialQuery.trim(), pair);
    }
    // run only on mount when initialQuery is supplied
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canSwapPair = useMemo(() => {
    const [src, tgt] = pair.split('-');
    const swapped = `${tgt}-${src}` as DictionaryPair;
    return SUPPORTED_DICTIONARY_PAIRS.some((p) => p.pair === swapped);
  }, [pair]);

  const handleSwapPair = () => {
    const [src, tgt] = pair.split('-');
    const swapped = `${tgt}-${src}` as DictionaryPair;
    if (SUPPORTED_DICTIONARY_PAIRS.some((p) => p.pair === swapped)) {
      setPair(swapped);
    }
  };

  const handleToggleHistoryFavorite = async (id: string, nextVal?: boolean) => {
    try {
      const res = await apiFetch<{ historyEntry: DictionaryHistoryItem }>(
        `/api/dictionary/history/${id}/favorite`,
        {
          method: 'PATCH',
          body: JSON.stringify(nextVal !== undefined ? { isFavorite: nextVal } : {}),
        }
      );
      setHistory((prev) =>
        prev.map((item) => (item.id === id ? res.historyEntry : item))
      );
      if (currentHistoryId === id) {
        setCurrentHistoryFav(res.historyEntry.isFavorite);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo marcar favorito.', 'error');
    }
  };

  const handleDeleteHistory = async (id: string) => {
    try {
      await apiFetch(`/api/dictionary/history/${id}`, { method: 'DELETE' });
      setHistory((prev) => prev.filter((item) => item.id !== id));
      if (currentHistoryId === id) {
        setCurrentHistoryId(null);
        setCurrentHistoryFav(false);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar del historial.', 'error');
    }
  };

  const handleSaveToVocabulary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result) return;
    setSavingVocab(true);
    try {
      const res = await apiFetch<{ entry: VocabularyEntry }>('/api/dictionary/vocabulary', {
        method: 'POST',
        body: JSON.stringify({
          collectionId: saveCollectionId || null,
          word: result.query,
          sourceLang: result.sourceLang,
          targetLang: result.targetLang,
          translationEs: saveTransEs,
          translationCa: saveTransCa,
          translationTarget: saveTransTarget || result.primaryTranslation,
          definition: saveDef,
          example: saveExample,
          phonetic: result.phonetic,
          audioUrl: result.audioUrl,
          partOfSpeech: result.meanings[0]?.partOfSpeech || '',
          synonymsJson: result.synonyms,
          notes: saveNotes,
          isFavorite: currentHistoryFav,
        }),
      });
      setEntries((prev) => [res.entry, ...prev]);
      setSaveOpen(false);
      showToast(`"${result.query}" guardada en Mi vocabulario.`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo guardar en Mi vocabulario.',
        'error'
      );
    } finally {
      setSavingVocab(false);
    }
  };

  const openCollectionForm = (col: VocabularyCollection | null) => {
    setEditingCollection(col);
    setColName(col?.name || '');
    setColPair((col?.languagePair as DictionaryPair) || pair);
    setColDesc(col?.description || '');
    setColColor(col?.color || COLLECTION_COLORS[0]);
    setCollectionModalOpen(true);
  };

  const handleSubmitCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colName.trim()) return;
    setSavingCollection(true);
    try {
      if (editingCollection) {
        const res = await apiFetch<{ collection: VocabularyCollection }>(
          `/api/dictionary/collections/${editingCollection.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              name: colName.trim(),
              languagePair: colPair,
              description: colDesc.trim(),
              color: colColor,
            }),
          }
        );
        setCollections((prev) =>
          prev.map((c) => (c.id === editingCollection.id ? res.collection : c))
        );
        showToast('Colección actualizada.', 'success');
      } else {
        const res = await apiFetch<{ collection: VocabularyCollection }>(
          '/api/dictionary/collections',
          {
            method: 'POST',
            body: JSON.stringify({
              name: colName.trim(),
              languagePair: colPair,
              description: colDesc.trim(),
              color: colColor,
            }),
          }
        );
        setCollections((prev) => [res.collection, ...prev]);
        setSelectedCollectionId(res.collection.id);
        showToast('Colección creada.', 'success');
      }
      setCollectionModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la colección.', 'error');
    } finally {
      setSavingCollection(false);
    }
  };

  const handleDeleteCollection = async (colId: string) => {
    try {
      await apiFetch(`/api/dictionary/collections/${colId}`, { method: 'DELETE' });
      setCollections((prev) => prev.filter((c) => c.id !== colId));
      setEntries((prev) =>
        prev.map((entry) =>
          entry.collectionId === colId ? { ...entry, collectionId: null } : entry
        )
      );
      if (selectedCollectionId === colId) setSelectedCollectionId('ALL');
      showToast('Colección eliminada.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar la colección.', 'error');
    }
  };

  const openEditEntry = (entry: VocabularyEntry) => {
    setEditingEntry(entry);
    setEditEntryEs(entry.translationEs);
    setEditEntryCa(entry.translationCa);
    setEditEntryTarget(entry.translationTarget);
    setEditEntryDef(entry.definition);
    setEditEntryExample(entry.example);
    setEditEntryNotes(entry.notes);
    setEditEntryColId(entry.collectionId || '');
  };

  const handleSaveEditEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    try {
      const res = await apiFetch<{ entry: VocabularyEntry }>(
        `/api/dictionary/vocabulary/${editingEntry.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            collectionId: editEntryColId || null,
            translationEs: editEntryEs,
            translationCa: editEntryCa,
            translationTarget: editEntryTarget,
            definition: editEntryDef,
            example: editEntryExample,
            notes: editEntryNotes,
          }),
        }
      );
      setEntries((prev) =>
        prev.map((item) => (item.id === editingEntry.id ? res.entry : item))
      );
      setEditingEntry(null);
      showToast('Palabra actualizada.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar.', 'error');
    }
  };

  const handleToggleEntryFavorite = async (entry: VocabularyEntry) => {
    try {
      const res = await apiFetch<{ entry: VocabularyEntry }>(
        `/api/dictionary/vocabulary/${entry.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isFavorite: !entry.isFavorite }),
        }
      );
      setEntries((prev) => prev.map((item) => (item.id === entry.id ? res.entry : item)));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar favorito.', 'error');
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    try {
      await apiFetch(`/api/dictionary/vocabulary/${entryId}`, { method: 'DELETE' });
      setEntries((prev) => prev.filter((item) => item.id !== entryId));
      showToast('Palabra eliminada de tu vocabulario.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar.', 'error');
    }
  };

  const handleReviewAnswer = async (entry: VocabularyEntry, correct: boolean) => {
    setReviewSubmitting(true);
    try {
      const res = await apiFetch<{ entry: VocabularyEntry }>(
        `/api/dictionary/vocabulary/${entry.id}/review`,
        {
          method: 'POST',
          body: JSON.stringify({ correct }),
        }
      );
      setEntries((prev) => prev.map((item) => (item.id === entry.id ? res.entry : item)));
      setReviewFlipped(false);
      setReviewIndex((prev) => prev + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo registrar el repaso.', 'error');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const filteredHistory = useMemo(
    () => (historyFilterFavOnly ? history.filter((h) => h.isFavorite) : history),
    [history, historyFilterFavOnly]
  );

  const filteredVocab = useMemo(() => {
    const q = vocabSearch.trim().toLowerCase();
    return entries.filter((entry) => {
      if (selectedCollectionId === 'NONE' && entry.collectionId !== null) return false;
      if (
        selectedCollectionId !== 'ALL' &&
        selectedCollectionId !== 'NONE' &&
        entry.collectionId !== selectedCollectionId
      ) {
        return false;
      }
      if (vocabFavOnly && !entry.isFavorite) return false;
      if (
        q &&
        !entry.word.toLowerCase().includes(q) &&
        !entry.translationEs.toLowerCase().includes(q) &&
        !entry.translationCa.toLowerCase().includes(q) &&
        !entry.translationTarget.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [entries, selectedCollectionId, vocabFavOnly, vocabSearch]);

  const collectionMap = useMemo(() => {
    const m = new Map<string, VocabularyCollection>();
    for (const c of collections) m.set(c.id, c);
    return m;
  }, [collections]);

  const activeReviewEntry =
    reviewMode && filteredVocab.length > 0
      ? filteredVocab[reviewIndex % filteredVocab.length]
      : null;

  if (loadingInitial) {
    return <LoadingState rows={4} variant="workspace" label="Cargando diccionario..." />;
  }

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      {/* Header + Sub-tabs */}
      <div className="ms-surface rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
            <Globe2 className="w-4 h-4" />
            <span>MyStudent Dictionary</span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            Diccionario multilingüe y Mi vocabulario
          </h2>
          {!compact && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consulta definiciones reales, fonética, audio, sinónimos y traducciones al español, catalán, inglés y francés.
            </p>
          )}
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-2xl ms-surface-inset self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('lookup');
              setReviewMode(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === 'lookup'
                ? 'liquid-btn-primary text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Diccionario</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('vocabulary')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === 'vocabulary'
                ? 'liquid-btn-primary text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>Mi vocabulario ({entries.length})</span>
          </button>
        </div>
      </div>

      {!schemaReady && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200">
          Puedes consultar definiciones y traducciones en directo ahora mismo. Para guardar historial, colecciones y palabras en «Mi vocabulario», aplica la migración pendiente en base de datos.
        </div>
      )}

      {activeTab === 'lookup' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left / Main Search + Result */}
          <div className={`${compact ? 'lg:col-span-12' : 'lg:col-span-8'} space-y-5`}>
            {/* Search Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runLookup();
              }}
              className="ms-surface rounded-2xl p-4 space-y-3"
            >
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="flex items-center gap-1.5 shrink-0">
                  <Select
                    value={pair}
                    onChange={(val) => setPair(val as DictionaryPair)}
                    options={SUPPORTED_DICTIONARY_PAIRS.map((p) => ({
                      value: p.pair,
                      label: p.label,
                    }))}
                    className="min-w-[180px]"
                  />
                  <button
                    type="button"
                    disabled={!canSwapPair}
                    onClick={handleSwapPair}
                    title="Invertir idiomas"
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 min-h-[42px] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Busca una palabra o expresión (ej. resilience, photosynthèse...)"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 dark:text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={lookingUp}
                  className="liquid-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-2.5 min-h-[42px] text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap"
                >
                  {lookingUp ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>{lookingUp ? 'Buscando...' : 'Buscar'}</span>
                </button>
              </div>
            </form>

            {/* Lookup Result */}
            {result ? (
              <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                        {result.query}
                      </h3>
                      <span className="rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                        {LANG_BADGE_LABEL[result.sourceLang]} → {LANG_BADGE_LABEL[result.targetLang]}
                      </span>
                      {result.phonetic && (
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {result.phonetic}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          speakOrPlayPronunciation(
                            result.query,
                            result.audioUrl,
                            result.sourceLang
                          )
                        }
                        title="Escuchar pronunciación"
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Pronunciar</span>
                      </button>
                    </div>
                    {result.externalSources.length > 0 && (
                      <p className="text-[11px] text-slate-400">
                        Fuentes reales: {result.externalSources.join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {currentHistoryId && (
                      <button
                        type="button"
                        onClick={() => void handleToggleHistoryFavorite(currentHistoryId)}
                        className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                          currentHistoryFav
                            ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${currentHistoryFav ? 'fill-amber-400 text-amber-500' : ''}`}
                        />
                        <span>{currentHistoryFav ? 'Favorita' : 'Favorito'}</span>
                      </button>
                    )}

                    {onInsertWord && (
                      <button
                        type="button"
                        onClick={() => {
                          const trans = result.primaryTranslation || result.translationEs || result.translationCa;
                          const defLine = result.meanings[0]?.definitions[0]?.definition;
                          const formatted = [
                            `**${result.query}**${result.phonetic ? ` (${result.phonetic})` : ''}`,
                            trans ? `— ${trans}` : '',
                            defLine ? `: ${defLine}` : '',
                          ]
                            .filter(Boolean)
                            .join(' ');
                          onInsertWord(formatted);
                          showToast('Palabra insertada en el editor.', 'success');
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Insertar</span>
                      </button>
                    )}

                    {schemaReady && (
                      <button
                        type="button"
                        onClick={() => setSaveOpen((prev) => !prev)}
                        className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white"
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        <span>Guardar en Mi vocabulario</span>
                      </button>
                    )}
                  </div>
                </div>

                {result.warning && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                    {result.warning}
                  </div>
                )}

                {/* Multilingual Translations Box */}
                {(result.primaryTranslation || result.translationEs || result.translationCa) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-2xl border border-blue-200/80 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/30 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                        Traducción ({LANG_BADGE_LABEL[result.targetLang]})
                      </p>
                      <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                        {result.primaryTranslation || '—'}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/75 dark:bg-slate-900/60 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Español (ES)
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                        {result.translationEs || '—'}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/75 dark:bg-slate-900/60 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Català (CA)
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                        {result.translationCa || '—'}
                      </p>
                    </div>
                  </div>
                )}

                {result.alternativeTranslations.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-slate-500 font-medium">Alternativas:</span>
                    {result.alternativeTranslations.map((alt) => (
                      <span
                        key={alt}
                        className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200"
                      >
                        {alt}
                      </span>
                    ))}
                  </div>
                )}

                {/* Inline Save-to-Vocabulary Form */}
                {saveOpen && (
                  <form
                    onSubmit={handleSaveToVocabulary}
                    className="rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                        Guardar "{result.query}" en Mi vocabulario
                      </h4>
                      <button
                        type="button"
                        onClick={() => setSaveOpen(false)}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <Select
                        label="Colección"
                        value={saveCollectionId}
                        onChange={setSaveCollectionId}
                        options={[
                          { value: '', label: 'Sin colección' },
                          ...collections.map((c) => ({ value: c.id, label: c.name })),
                        ]}
                      />
                      <div>
                        <label className="block font-medium mb-1">
                          Traducción principal ({LANG_BADGE_LABEL[result.targetLang]})
                        </label>
                        <input
                          type="text"
                          value={saveTransTarget}
                          onChange={(e) => setSaveTransTarget(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Traducción Español</label>
                        <input
                          type="text"
                          value={saveTransEs}
                          onChange={(e) => setSaveTransEs(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Traducció Català</label>
                        <input
                          type="text"
                          value={saveTransCa}
                          onChange={(e) => setSaveTransCa(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                        />
                      </div>
                    </div>
                    <div className="text-xs space-y-2">
                      <div>
                        <label className="block font-medium mb-1">Definición guardada</label>
                        <input
                          type="text"
                          value={saveDef}
                          onChange={(e) => setSaveDef(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-medium mb-1">Ejemplo</label>
                          <input
                            type="text"
                            value={saveExample}
                            onChange={(e) => setSaveExample(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Notas personales</label>
                          <input
                            type="text"
                            value={saveNotes}
                            onChange={(e) => setSaveNotes(e.target.value)}
                            placeholder="Regla mnemotécnica, contexto..."
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                          />
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setSaveOpen(false)}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={savingVocab}
                        className="rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {savingVocab ? 'Guardando...' : 'Guardar palabra'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Meanings & Definitions */}
                {result.meanings.length > 0 ? (
                  <div className="space-y-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Definiciones y ejemplos
                    </h4>
                    {result.meanings.map((group, idx) => (
                      <div
                        key={`${group.partOfSpeech}-${idx}`}
                        className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 p-4 space-y-2.5"
                      >
                        <span className="inline-block rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold italic text-slate-700 dark:text-slate-200">
                          {group.partOfSpeech}
                        </span>
                        <ol className="list-decimal pl-5 space-y-2 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                          {group.definitions.map((d, dIdx) => (
                            <li key={dIdx} className="space-y-1">
                              <p>{d.definition}</p>
                              {d.example && (
                                <p className="text-xs italic text-slate-500 dark:text-slate-400">
                                  “{d.example}”
                                </p>
                              )}
                            </li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    No se encontraron definiciones gramaticales adicionales para este término en el idioma de origen; arriba tienes la traducción disponible.
                  </p>
                )}

                {/* Clickable Synonyms */}
                {result.synonyms.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Sinónimos (pulsa para consultar)
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {result.synonyms.map((syn) => (
                        <button
                          key={syn}
                          type="button"
                          onClick={() => void runLookup(syn, pair)}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        >
                          {syn}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                icon={<Globe2 className="w-6 h-6" />}
                title="Consulta cualquier palabra en segundos"
                description="Elige el par de idiomas (Inglés, Francés, Español o Catalán), busca una palabra y guárdala en tu vocabulario personal."
              />
            )}
          </div>

          {/* Right / Bottom History & Favorites */}
          <div className={`${compact ? 'lg:col-span-12' : 'lg:col-span-4'} space-y-4`}>
            <div className="ms-surface rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Historial ({filteredHistory.length})</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setHistoryFilterFavOnly((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    historyFilterFavOnly
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <Star className={`w-3 h-3 ${historyFilterFavOnly ? 'fill-amber-400' : ''}`} />
                  <span>{historyFilterFavOnly ? 'Favoritas' : 'Todas'}</span>
                </button>
              </div>

              {filteredHistory.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  {historyFilterFavOnly
                    ? 'Aún no has marcado palabras favoritas.'
                    : 'Tus búsquedas recientes aparecerán aquí.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-[460px] overflow-y-auto">
                  {filteredHistory.map((item) => {
                    const snap = item.resultSnapshotJson as Partial<DictionaryLookupResult> | undefined;
                    const itemPair = `${item.sourceLang}-${item.targetLang}` as DictionaryPair;
                    return (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (snap && snap.query) {
                              setQuery(snap.query);
                              setPair(itemPair);
                              setResult(snap as DictionaryLookupResult);
                              setCurrentHistoryId(item.id);
                              setCurrentHistoryFav(item.isFavorite);
                              const firstDef = snap.meanings?.[0]?.definitions?.[0];
                              setSaveTransEs(snap.translationEs || '');
                              setSaveTransCa(snap.translationCa || '');
                              setSaveTransTarget(snap.primaryTranslation || '');
                              setSaveDef(firstDef?.definition || '');
                              setSaveExample(firstDef?.example || '');
                            } else {
                              void runLookup(item.query, itemPair);
                            }
                          }}
                          className="min-w-0 flex-1 text-left hover:text-blue-600"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {item.query}
                            </span>
                            <span className="text-[10px] font-medium text-slate-400">
                              {item.sourceLang.toUpperCase()}→{item.targetLang.toUpperCase()}
                            </span>
                          </div>
                          {snap?.primaryTranslation && (
                            <p className="text-[11px] text-slate-500 truncate">
                              {snap.primaryTranslation}
                            </p>
                          )}
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleHistoryFavorite(item.id)}
                            title="Favorita"
                            className="p-1 text-slate-400 hover:text-amber-500"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                item.isFavorite ? 'fill-amber-400 text-amber-500' : ''
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteHistory(item.id)}
                            title="Quitar del historial"
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* ==================== MI VOCABULARIO ==================== */
        <div className="space-y-5">
          {/* Collections + Controls */}
          <div className="ms-surface rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCollectionId('ALL');
                    setReviewIndex(0);
                  }}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selectedCollectionId === 'ALL'
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Todas ({entries.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCollectionId('NONE');
                    setReviewIndex(0);
                  }}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selectedCollectionId === 'NONE'
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Sin colección ({entries.filter((e) => !e.collectionId).length})
                </button>
                {collections.map((col) => {
                  const active = selectedCollectionId === col.id;
                  const count = entries.filter((e) => e.collectionId === col.id).length;
                  return (
                    <div key={col.id} className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCollectionId(col.id);
                          setReviewIndex(0);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: col.color || '#2563EB' }}
                        />
                        <span>
                          {col.name} ({count})
                        </span>
                      </button>
                      {active && (
                        <>
                          <button
                            type="button"
                            onClick={() => openCollectionForm(col)}
                            title="Editar colección"
                            className="p-1 text-slate-400 hover:text-blue-600"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCollection(col.id)}
                            title="Eliminar colección"
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {schemaReady && (
                  <button
                    type="button"
                    onClick={() => openCollectionForm(null)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-blue-600" />
                    <span>Nueva colección</span>
                  </button>
                )}

                {filteredVocab.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewMode((v) => !v);
                      setReviewIndex(0);
                      setReviewFlipped(false);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                      reviewMode
                        ? 'bg-emerald-600 text-white'
                        : 'liquid-btn-primary text-white'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{reviewMode ? 'Salir de Flashcards' : 'Modo Repaso (Flashcards)'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={vocabSearch}
                  onChange={(e) => setVocabSearch(e.target.value)}
                  placeholder="Filtrar por palabra o traducción ES/CA..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-2 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => setVocabFavOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                  vocabFavOnly
                    ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${vocabFavOnly ? 'fill-amber-400' : ''}`} />
                <span>Solo favoritas</span>
              </button>
            </div>
          </div>

          {/* Flashcard Review Mode OR List */}
          {reviewMode && activeReviewEntry ? (
            <div className="ms-surface rounded-3xl p-6 sm:p-8 max-w-2xl mx-auto space-y-5 text-center">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  Tarjeta {(reviewIndex % filteredVocab.length) + 1} de {filteredVocab.length}
                </span>
                <span>
                  Dominio: {activeReviewEntry.masteryLevel}/5 · Repasos: {activeReviewEntry.reviewCount}
                </span>
              </div>

              <div
                onClick={() => setReviewFlipped((f) => !f)}
                className="cursor-pointer rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 p-8 min-h-[220px] flex flex-col items-center justify-center gap-3 shadow-sm hover:border-blue-400 transition-colors"
              >
                {!reviewFlipped ? (
                  <>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      {activeReviewEntry.sourceLang.toUpperCase()} · Pulsa para ver traducción
                    </span>
                    <h3 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
                      {activeReviewEntry.word}
                    </h3>
                    {activeReviewEntry.phonetic && (
                      <p className="font-mono text-sm text-slate-500">
                        {activeReviewEntry.phonetic}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        speakOrPlayPronunciation(
                          activeReviewEntry.word,
                          activeReviewEntry.audioUrl,
                          activeReviewEntry.sourceLang as DictionaryLang
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>Escuchar</span>
                    </button>
                  </>
                ) : (
                  <div className="space-y-3 text-center">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600">
                      Traducción y contexto
                    </span>
                    <p className="text-xl font-bold text-slate-900 dark:text-white">
                      {activeReviewEntry.translationTarget ||
                        activeReviewEntry.translationEs ||
                        activeReviewEntry.translationCa}
                    </p>
                    <div className="flex flex-wrap justify-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                      {activeReviewEntry.translationEs && (
                        <span>ES: <strong>{activeReviewEntry.translationEs}</strong></span>
                      )}
                      {activeReviewEntry.translationCa && (
                        <span>CA: <strong>{activeReviewEntry.translationCa}</strong></span>
                      )}
                    </div>
                    {activeReviewEntry.definition && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                        {activeReviewEntry.definition}
                      </p>
                    )}
                    {activeReviewEntry.example && (
                      <p className="text-xs italic text-slate-500">
                        “{activeReviewEntry.example}”
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={reviewSubmitting}
                  onClick={() => void handleReviewAnswer(activeReviewEntry, false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Repasar otra vez</span>
                </button>
                <button
                  type="button"
                  disabled={reviewSubmitting}
                  onClick={() => void handleReviewAnswer(activeReviewEntry, true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>¡Lo sé! (+dominio)</span>
                </button>
              </div>
            </div>
          ) : filteredVocab.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="w-6 h-6" />}
              title="Tu vocabulario está vacío aquí"
              description="Busca palabras en la pestaña Diccionario y pulsa «Guardar en Mi vocabulario» para organizarlas y repasarlas."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredVocab.map((entry) => {
                const col = entry.collectionId ? collectionMap.get(entry.collectionId) : null;
                return (
                  <article
                    key={entry.id}
                    className="ms-surface rounded-2xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-slate-900 dark:text-white">
                              {entry.word}
                            </h3>
                            <span className="text-[10px] font-semibold uppercase rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-slate-600 dark:text-slate-300">
                              {entry.sourceLang}→{entry.targetLang}
                            </span>
                            {entry.phonetic && (
                              <span className="font-mono text-[11px] text-slate-400">
                                {entry.phonetic}
                              </span>
                            )}
                          </div>
                          {col && (
                            <span
                              className="inline-flex items-center gap-1 mt-1 text-[11px] font-medium"
                              style={{ color: col.color || '#2563EB' }}
                            >
                              ● {col.name}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              speakOrPlayPronunciation(
                                entry.word,
                                entry.audioUrl,
                                entry.sourceLang as DictionaryLang
                              )
                            }
                            title="Pronunciar"
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleEntryFavorite(entry)}
                            title="Favorita"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                entry.isFavorite ? 'fill-amber-400 text-amber-500' : ''
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditEntry(entry)}
                            title="Editar"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteEntry(entry.id)}
                            title="Eliminar"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 text-xs">
                        {entry.translationEs && (
                          <span className="rounded-lg bg-blue-50 dark:bg-blue-950/40 px-2.5 py-1 font-medium text-blue-800 dark:text-blue-200">
                            ES: {entry.translationEs}
                          </span>
                        )}
                        {entry.translationCa && (
                          <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 font-medium text-emerald-800 dark:text-emerald-200">
                            CA: {entry.translationCa}
                          </span>
                        )}
                        {entry.translationTarget &&
                          entry.translationTarget !== entry.translationEs &&
                          entry.translationTarget !== entry.translationCa && (
                            <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200">
                              {entry.targetLang.toUpperCase()}: {entry.translationTarget}
                            </span>
                          )}
                      </div>

                      {entry.definition && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {entry.definition}
                        </p>
                      )}
                      {entry.example && (
                        <p className="text-[11px] italic text-slate-500">
                          “{entry.example}”
                        </p>
                      )}
                      {entry.notes && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 rounded-lg px-2.5 py-1.5">
                          Nota: {entry.notes}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                      <div className="flex items-center gap-1">
                        <span>Dominio:</span>
                        {[1, 2, 3, 4, 5].map((lvl) => (
                          <span
                            key={lvl}
                            className={`w-2 h-2 rounded-full ${
                              lvl <= (entry.masteryLevel || 0)
                                ? 'bg-emerald-500'
                                : 'bg-slate-200 dark:bg-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                      <span>Repasos: {entry.reviewCount || 0}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Collection Create/Edit Modal */}
      <Modal
        open={collectionModalOpen}
        onClose={() => setCollectionModalOpen(false)}
        title={editingCollection ? 'Editar colección' : 'Nueva colección de vocabulario'}
      >
        <form onSubmit={handleSubmitCollection} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Nombre</label>
            <input
              type="text"
              required
              value={colName}
              onChange={(e) => setColName(e.target.value)}
              placeholder="Ej. Inglés C1 · Verbos frasales"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <Select
            label="Par de idiomas"
            value={colPair}
            onChange={(val) => setColPair(val as DictionaryPair)}
            options={SUPPORTED_DICTIONARY_PAIRS.map((p) => ({
              value: p.pair,
              label: p.label,
            }))}
          />
          <div>
            <label className="block text-xs font-medium mb-1">Descripción (opcional)</label>
            <input
              type="text"
              value={colDesc}
              onChange={(e) => setColDesc(e.target.value)}
              placeholder="Tema o unidad del curso..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Color</label>
            <div className="flex gap-2">
              {COLLECTION_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColColor(c)}
                  className={`w-7 h-7 rounded-full border-2 ${
                    colColor === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCollectionModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingCollection}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {savingCollection ? 'Guardando...' : 'Guardar colección'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Vocabulary Entry Modal */}
      <Modal
        open={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        title={editingEntry ? `Editar "${editingEntry.word}"` : ''}
      >
        <form onSubmit={handleSaveEditEntry} className="space-y-3 text-xs">
          <Select
            label="Colección"
            value={editEntryColId}
            onChange={setEditEntryColId}
            options={[
              { value: '', label: 'Sin colección' },
              ...collections.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-medium mb-1">Español (ES)</label>
              <input
                type="text"
                value={editEntryEs}
                onChange={(e) => setEditEntryEs(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Català (CA)</label>
              <input
                type="text"
                value={editEntryCa}
                onChange={(e) => setEditEntryCa(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Traducción objetivo</label>
              <input
                type="text"
                value={editEntryTarget}
                onChange={(e) => setEditEntryTarget(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Definición</label>
            <textarea
              rows={2}
              value={editEntryDef}
              onChange={(e) => setEditEntryDef(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Ejemplo</label>
            <input
              type="text"
              value={editEntryExample}
              onChange={(e) => setEditEntryExample(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Notas</label>
            <input
              type="text"
              value={editEntryNotes}
              onChange={(e) => setEditEntryNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingEntry(null)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
            >
              Guardar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
