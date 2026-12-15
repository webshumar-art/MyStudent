import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Edit3,
  FileText,
  FolderOpen,
  History,
  Link2,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  Presentation,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import { AIPizarra, RichMathProse } from './AIPizarra.tsx';
import { DocumentUploaderPanel } from './DocumentUploaderPanel.tsx';
import { HomeworkCameraModal } from './HomeworkCameraModal.tsx';
import {
  InlineAssessmentCard,
  InlineFlashcardsCard,
  InlineStudyPlanCard,
  InlineSummaryCard,
  InlineWhiteboardCard,
} from './InlineMultimodalCards.tsx';
import { ChatConnectModal } from '../connect/ChatConnectModal.tsx';
import { ExternalAttachmentCard, SpotifyPlaylistAttachmentChip } from '../connect/ExternalAttachmentCard.tsx';
import { IntegrationsPanel } from '../connect/IntegrationsPanel.tsx';
import type {
  ImportedMediaItem,
  ImportedMediaListResponse,
  ImportedPlaylistItem,
  MediaAnalysisResultItem,
} from '../connect/types.ts';
import type {
  AIAssessmentItem,
  AIConversationItem,
  AIDocumentItem,
  AIGeneratedMaterialItem,
  AIMessageItem,
  AIOverviewResponse,
  AIStorageMode,
  AIStudyPlanItem,
  AIToolTab,
  UnifiedAIIntent,
  WhiteboardBlock,
  WhiteboardLesson,
} from './types.ts';

function toolToIntentHint(raw?: string | null): UnifiedAIIntent | 'AUTO' {
  if (!raw) return 'AUTO';
  const normalized = raw.toLowerCase();
  if (normalized === 'whiteboard' || normalized === 'pizarra' || normalized === 'homework') {
    return 'WHITEBOARD';
  }
  if (normalized === 'summarize' || normalized === 'summarizer') {
    return 'SUMMARY';
  }
  if (normalized === 'flashcards') {
    return 'FLASHCARDS';
  }
  if (normalized === 'assessments' || normalized === 'tests') {
    return 'TEST_EXAM_PREP';
  }
  if (normalized === 'study_plan') {
    return 'STUDY_PLAN';
  }
  if (normalized === 'chat') {
    return 'TUTOR';
  }
  return 'AUTO';
}

const INTENT_OPTIONS: Array<{ id: UnifiedAIIntent | 'AUTO'; label: string }> = [
  { id: 'AUTO', label: 'Modo automático' },
  { id: 'TUTOR', label: 'Tutoría directa' },
  { id: 'WHITEBOARD', label: 'Pizarra paso a paso' },
  { id: 'SUMMARY', label: 'Resumen estructurado' },
  { id: 'FLASHCARDS', label: 'Flashcards' },
  { id: 'TEST_EXAM_PREP', label: 'Test / Diagnóstico' },
  { id: 'STUDY_PLAN', label: 'Plan de estudio' },
];

const INTENT_LABELS: Record<UnifiedAIIntent, string> = {
  TUTOR: 'Tutor IA',
  WHITEBOARD: 'Pizarra interactiva',
  SUMMARY: 'Resumen',
  FLASHCARDS: 'Flashcards',
  TEST_EXAM_PREP: 'Evaluación',
  STUDY_PLAN: 'Plan de estudio',
};

const QUICK_STARTERS: Array<{ label: string; prompt: string; intent: UnifiedAIIntent }> = [
  {
    label: 'Resolver en Pizarra con gráfica',
    prompt: 'Resuelve paso a paso x^2 - 5x + 6 = 0 y representa su parábola.',
    intent: 'WHITEBOARD',
  },
  {
    label: 'Resumen claro de tema',
    prompt: 'Haz un resumen estructurado con las ideas clave y definiciones principales de este tema.',
    intent: 'SUMMARY',
  },
  {
    label: 'Mazo de flashcards',
    prompt: 'Crea 8 flashcards de repaso activo sobre los conceptos fundamentales de esta asignatura.',
    intent: 'FLASHCARDS',
  },
  {
    label: 'Test de práctica',
    prompt: 'Genera un test interactivo de 5 preguntas de nivel medio para comprobar lo que sé.',
    intent: 'TEST_EXAM_PREP',
  },
];

interface AIWorkspaceViewProps {
  initialTool?: AIToolTab;
  initialPrompt?: string;
  initialSubjectId?: string | null;
  initialNoteId?: string | null;
}

export function AIWorkspaceView({
  initialTool,
  initialPrompt,
  initialSubjectId,
  initialNoteId,
}: AIWorkspaceViewProps) {
  const { showToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const [overview, setOverview] = useState<AIOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Conversations & messages
  const [conversations, setConversations] = useState<AIConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessageItem[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [documentsModalOpen, setDocumentsModalOpen] = useState(initialTool === 'documents');
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteConvId, setConfirmDeleteConvId] = useState<string | null>(null);

  // Composer & context state
  const [subjectId, setSubjectId] = useState<string>(initialSubjectId || '');
  const [intentHint, setIntentHint] = useState<UnifiedAIIntent | 'AUTO'>(() =>
    toolToIntentHint(initialTool)
  );
  const [inputText, setInputText] = useState<string>(initialPrompt || '');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
  const [selectedPlaylistIds, setSelectedPlaylistIds] = useState<string[]>([]);
  const [importedMediaList, setImportedMediaList] = useState<ImportedMediaItem[]>([]);
  const [importedResults, setImportedResults] = useState<MediaAnalysisResultItem[]>([]);
  const [importedPlaylists, setImportedPlaylists] = useState<ImportedPlaylistItem[]>([]);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [connectionsModalOpen, setConnectionsModalOpen] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  // Live streaming state
  const [streaming, setStreaming] = useState(false);
  const [streamingStatus, setStreamingStatus] = useState<
    'VALIDATING' | 'QUEUED' | 'PROCESSING' | 'RECOVERING' | null
  >(null);
  const [streamingIntent, setStreamingIntent] = useState<UnifiedAIIntent>('TUTOR');
  const [streamingText, setStreamingText] = useState('');
  const [streamingPayload, setStreamingPayload] = useState<Record<string, unknown> | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Controlled AIPizarra state inside AIWorkspaceView
  const [whiteboardLesson, setWhiteboardLesson] = useState<WhiteboardLesson | null>(null);
  const [whiteboardMaterialId, setWhiteboardMaterialId] = useState<string | null>(null);
  const [whiteboardVisibleCount, setWhiteboardVisibleCount] = useState<number>(1);
  const [whiteboardIsStreaming, setWhiteboardIsStreaming] = useState<boolean>(false);
  const [whiteboardAutoPlaying, setWhiteboardAutoPlaying] = useState<boolean>(false);
  const [whiteboardFullProcedure, setWhiteboardFullProcedure] = useState<boolean>(false);
  const [whiteboardOpen, setWhiteboardOpen] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  // Explanation control handlers directly managing AIPizarra state
  const handleWhiteboardPrevStep = useCallback(() => {
    setWhiteboardAutoPlaying(false);
    setWhiteboardFullProcedure(false);
    setWhiteboardVisibleCount((prev) => Math.max(1, prev - 1));
  }, []);

  const handleWhiteboardNextStep = useCallback(() => {
    const total = whiteboardLesson?.blocks.length || 1;
    setWhiteboardAutoPlaying(false);
    setWhiteboardFullProcedure(false);
    setWhiteboardVisibleCount((prev) => Math.min(total, prev + 1));
  }, [whiteboardLesson?.blocks.length]);

  const handleWhiteboardRestart = useCallback(() => {
    setWhiteboardAutoPlaying(false);
    setWhiteboardFullProcedure(false);
    setWhiteboardVisibleCount(1);
  }, []);

  const handleWhiteboardShowAll = useCallback(() => {
    const total = whiteboardLesson?.blocks.length || 1;
    setWhiteboardAutoPlaying(false);
    setWhiteboardVisibleCount(total);
  }, [whiteboardLesson?.blocks.length]);

  const handleWhiteboardToggleAutoPlay = useCallback(() => {
    const total = whiteboardLesson?.blocks.length || 1;
    setWhiteboardFullProcedure(false);
    if (whiteboardVisibleCount >= total) {
      setWhiteboardVisibleCount(1);
      setWhiteboardAutoPlaying(true);
    } else {
      setWhiteboardAutoPlaying((prev) => !prev);
    }
  }, [whiteboardLesson?.blocks.length, whiteboardVisibleCount]);

  const handleWhiteboardToggleFullProcedure = useCallback(() => {
    setWhiteboardAutoPlaying(false);
    setWhiteboardFullProcedure((prev) => !prev);
  }, []);

  const openLessonInWhiteboard = useCallback(
    (lessonToLoad: WhiteboardLesson, matId?: string | null) => {
      setWhiteboardLesson(lessonToLoad);
      setWhiteboardMaterialId(matId ?? null);
      setWhiteboardIsStreaming(false);
      setWhiteboardFullProcedure(false);
      setWhiteboardVisibleCount(prefersReducedMotion ? Math.max(1, lessonToLoad.blocks.length) : 1);
      setWhiteboardAutoPlaying(!prefersReducedMotion && lessonToLoad.blocks.length > 1);
      setWhiteboardOpen(true);
    },
    [prefersReducedMotion]
  );

  // Auto-play progression effect for AIPizarra
  useEffect(() => {
    if (!whiteboardAutoPlaying || !whiteboardLesson) return;
    const total = whiteboardLesson.blocks.length;
    if (whiteboardVisibleCount >= total) {
      if (!whiteboardIsStreaming) {
        setWhiteboardAutoPlaying(false);
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setWhiteboardVisibleCount((prev) => Math.min(total, prev + 1));
    }, 1450);
    return () => window.clearTimeout(timer);
  }, [whiteboardAutoPlaying, whiteboardVisibleCount, whiteboardLesson, whiteboardIsStreaming]);

  // Read launch state from sessionStorage (Deep-links from StudyView, AcademicView, Dashboard)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('mystudent_ai_launch');
      if (!raw) return;
      sessionStorage.removeItem('mystudent_ai_launch');
      const parsed = JSON.parse(raw) as {
        tool?: string;
        prompt?: string;
        subjectId?: string | null;
        noteId?: string | null;
        spotifyPlaylistId?: string | null;
        whiteboardLesson?: WhiteboardLesson | null;
      };
      if (parsed.tool === 'documents') {
        setDocumentsModalOpen(true);
      } else if (parsed.tool) {
        setIntentHint(toolToIntentHint(parsed.tool));
      }
      if (parsed.prompt) setInputText(parsed.prompt);
      if (parsed.subjectId !== undefined) setSubjectId(parsed.subjectId || '');
      if (parsed.noteId) setSelectedNoteIds([parsed.noteId]);
      if (parsed.spotifyPlaylistId) {
        setSelectedPlaylistIds([parsed.spotifyPlaylistId]);
      }
      if (parsed.whiteboardLesson) {
        openLessonInWhiteboard(parsed.whiteboardLesson, null);
      }
    } catch {
      // ignore session storage errors
    }
  }, [openLessonInWhiteboard]);

  useEffect(() => {
    if (initialTool === 'documents') {
      setDocumentsModalOpen(true);
    } else if (initialTool) {
      setIntentHint(toolToIntentHint(initialTool));
    }
  }, [initialTool]);

  useEffect(() => {
    if (initialPrompt !== undefined) setInputText(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    if (initialSubjectId !== undefined) setSubjectId(initialSubjectId || '');
  }, [initialSubjectId]);

  useEffect(() => {
    if (initialNoteId) {
      setSelectedNoteIds((prev) => Array.from(new Set([...prev, initialNoteId])));
    }
  }, [initialNoteId]);

  const loadOverview = useCallback(async () => {
    try {
      setError(null);
      const data = await apiFetch<AIOverviewResponse>('/api/ai/overview');
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar MyStudent AI.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiFetch<{ conversations: AIConversationItem[] }>('/api/ai/conversations');
      setConversations(data.conversations || []);
    } catch {
      // ignore non-fatal initial history error
    } finally {
      setLoadingConvs(false);
    }
  }, []);

  const loadMessages = useCallback(async (convId: string) => {
    setLoadingMsgs(true);
    try {
      const data = await apiFetch<{
        conversation: AIConversationItem;
        messages: AIMessageItem[];
      }>(`/api/ai/conversations/${convId}`);
      setMessages(data.messages || []);
      if (data.conversation.subjectId) {
        setSubjectId(data.conversation.subjectId);
      }
    } catch {
      showToast('No se pudo cargar la conversación.', 'error');
    } finally {
      setLoadingMsgs(false);
    }
  }, [showToast]);

  const loadConnectResources = useCallback(async () => {
    try {
      const [mediaRes, plRes] = await Promise.all([
        apiFetch<ImportedMediaListResponse>('/api/connect/media').catch(() => null),
        apiFetch<{ playlists: ImportedPlaylistItem[] }>('/api/connect/spotify/playlists').catch(() => null),
      ]);
      if (mediaRes) {
        setImportedMediaList(mediaRes.media || []);
        setImportedResults(mediaRes.results || []);
      }
      if (plRes) {
        setImportedPlaylists(plRes.playlists || []);
      }
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    void loadConversations();
    void loadConnectResources();
  }, [loadOverview, loadConversations, loadConnectResources]);

  useEffect(() => {
    const hasPendingVideo = importedMediaList.some(
      (m) => m.status === 'PROCESSING' || m.status === 'PENDING'
    );
    if (!hasPendingVideo) return;
    const timer = window.setInterval(() => {
      void loadConnectResources();
    }, 4500);
    return () => window.clearInterval(timer);
  }, [importedMediaList, loadConnectResources]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  }, [messages, streamingText, streamingPayload, prefersReducedMotion]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleUploadDocument = async (
    file: File,
    subjId: string | null = null,
    storageMode: AIStorageMode = 'PERMANENT'
  ): Promise<AIDocumentItem | null> => {
    try {
      const maxBytes = overview?.credits.planLimits.maxFileBytes || 2097152;
      if (file.size > maxBytes) {
        const mb = (maxBytes / (1024 * 1024)).toFixed(1);
        throw new Error(`El archivo supera el límite de ${mb} MB para tu plan.`);
      }

      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{ document: AIDocumentItem }>('/api/ai/documents', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          dataBase64,
          subjectId: subjId,
          storageMode,
          expiresInMinutes: storageMode === 'TEMPORARY' ? 240 : undefined,
        }),
      });
      showToast(
        storageMode === 'TEMPORARY'
          ? `Archivo temporal "${res.document.fileName}" listo para esta consulta.`
          : `Documento "${res.document.fileName}" guardado en tu biblioteca IA.`,
        'success'
      );
      void loadOverview();
      return res.document;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo subir el archivo.', 'error');
      return null;
    }
  };

  const handleAttachFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setUploadingAttachment(true);
    try {
      for (const file of files) {
        const doc = await handleUploadDocument(file, subjectId || null, 'TEMPORARY');
        if (doc) {
          setSelectedDocIds((prev) => Array.from(new Set([...prev, doc.id])));
        }
      }
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleDeleteDocument = async (id: string) => {
    try {
      await apiFetch(`/api/ai/documents/${id}`, { method: 'DELETE' });
      setSelectedDocIds((prev) => prev.filter((d) => d !== id));
      showToast('Documento eliminado.', 'success');
      void loadOverview();
    } catch {
      showToast('No se pudo eliminar el documento.', 'error');
    }
  };

  const handleSelectConversation = (convId: string) => {
    abortRef.current?.abort();
    setStreaming(false);
    setStreamingText('');
    setStreamingPayload(null);
    setActiveConvId(convId);
    setHistoryDrawerOpen(false);
    void loadMessages(convId);
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setStreamingText('');
    setStreamingPayload(null);
    setActiveConvId(null);
    setMessages([]);
    setHistoryDrawerOpen(false);
  };

  const handleRenameConversation = async (convId: string) => {
    const clean = editingTitle.trim();
    if (!clean) {
      setEditingConvId(null);
      return;
    }
    try {
      await apiFetch(`/api/ai/conversations/${convId}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: clean }),
      });
      setEditingConvId(null);
      void loadConversations();
    } catch {
      showToast('No se pudo renombrar la conversación.', 'error');
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await apiFetch(`/api/ai/conversations/${convId}`, { method: 'DELETE' });
      if (activeConvId === convId) {
        handleNewChat();
      }
      setConfirmDeleteConvId(null);
      void loadConversations();
      showToast('Conversación eliminada.', 'success');
    } catch {
      showToast('No se pudo eliminar la conversación.', 'error');
    }
  };

  const handleStopStreaming = useCallback(() => {
    const jobId = activeJobIdRef.current;
    abortRef.current?.abort();
    if (jobId) {
      activeJobIdRef.current = null;
      void apiFetch(`/api/ai/jobs/${jobId}/cancel`, { method: 'POST' }).catch(() => {});
    }
  }, []);

  const handleSend = async (overrideMessage?: string, overrideIntent?: UnifiedAIIntent | 'AUTO') => {
    const trimmed = (overrideMessage ?? inputText).trim();
    const hasAttachments =
      selectedDocIds.length > 0 || selectedMediaIds.length > 0 || selectedPlaylistIds.length > 0;
    if ((!trimmed && !hasAttachments) || streaming) return;

    const effectiveIntentHint = overrideIntent ?? intentHint;
    const displayText = trimmed || 'Analiza el contenido o recurso adjunto.';
    const idempotencyKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    const attachedNames = [
      ...selectedDocIds
        .map((id) => overview?.documents.find((d) => d.id === id)?.fileName || 'Archivo')
        .filter(Boolean),
      ...selectedMediaIds
        .map((id) => importedMediaList.find((m) => m.id === id)?.title || 'Recurso externo')
        .filter(Boolean),
      ...selectedPlaylistIds
        .map((id) => importedPlaylists.find((p) => p.id === id)?.title || 'Playlist Spotify')
        .filter(Boolean),
    ];

    const optimisticUserMsg: AIMessageItem = {
      id: `tmp-user-${Date.now()}`,
      conversationId: activeConvId || 'pending',
      role: 'user',
      content: displayText,
      attachmentIds: selectedDocIds,
      attachmentNames: attachedNames,
      modelUsed: '',
      operationKey: 'chat',
      creditsCharged: 0,
      status: 'COMPLETED',
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    if (!overrideMessage) setInputText('');
    setStreaming(true);
    setStreamingStatus('VALIDATING');
    setStreamingIntent(effectiveIntentHint === 'AUTO' ? 'TUTOR' : effectiveIntentHint);
    setStreamingText('');
    setStreamingPayload(null);
    setWhiteboardIsStreaming(false);
    activeJobIdRef.current = null;

    const controller = new AbortController();
    abortRef.current = controller;
    let resolvedConvId = activeConvId;

    try {
      const token = await getAuthToken();
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          conversationId: activeConvId || undefined,
          subjectId: subjectId || null,
          message: trimmed,
          requestedIntent: effectiveIntentHint === 'AUTO' ? undefined : effectiveIntentHint,
          documentIds: selectedDocIds,
          noteIds: selectedNoteIds,
          importedMediaIds: selectedMediaIds,
          importedPlaylistIds: selectedPlaylistIds,
          idempotencyKey,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        let errMessage = 'Error al conectar con MyStudent AI.';
        try {
          const errJson = (await response.json()) as { error?: string; cycleRenewsAt?: string };
          if (errJson?.error) {
            errMessage = errJson.error;
            if (errJson.cycleRenewsAt) {
              const renewDate = new Date(errJson.cycleRenewsAt).toLocaleDateString('es-ES', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              });
              if (!errMessage.includes(renewDate)) {
                errMessage = `${errMessage} (Renovación: ${renewDate})`;
              }
            }
          }
        } catch {
          // ignore parse failure
        }
        throw new Error(errMessage);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const rawEvents = buffer.split(/\r?\n\r?\n/);
        buffer = rawEvents.pop() || '';

        for (const chunk of rawEvents) {
          const lines = chunk.split(/\r?\n/);
          let eventType = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataStr += line.slice(5).trim();
            }
          }
          if (!dataStr) continue;

          try {
            const parsed = JSON.parse(dataStr) as Record<string, unknown>;
            if (eventType === 'status') {
              const st = String(parsed.status || '').toUpperCase();
              if (st === 'QUEUED' || st === 'PROCESSING' || st === 'RECOVERING' || st === 'VALIDATING') {
                setStreamingStatus(st as 'VALIDATING' | 'QUEUED' | 'PROCESSING' | 'RECOVERING');
              }
              if (typeof parsed.jobId === 'string' && parsed.jobId) {
                activeJobIdRef.current = parsed.jobId;
              }
            } else if (eventType === 'meta') {
              if (typeof parsed.conversationId === 'string') {
                resolvedConvId = parsed.conversationId;
                setActiveConvId(parsed.conversationId);
              }
              if (typeof parsed.intent === 'string') {
                setStreamingIntent(parsed.intent as UnifiedAIIntent);
              }
              if (typeof parsed.jobId === 'string' && parsed.jobId) {
                activeJobIdRef.current = parsed.jobId;
              }
            } else if (eventType === 'intent') {
              if (typeof parsed.intent === 'string') {
                setStreamingIntent(parsed.intent as UnifiedAIIntent);
              }
            } else if (eventType === 'whiteboard_meta') {
              const meta = parsed as Omit<WhiteboardLesson, 'blocks'>;
              setWhiteboardLesson({
                title: meta.title || 'Explicación en Pizarra IA',
                subjectHint: meta.subjectHint || 'General',
                discipline: meta.discipline || 'GENERAL',
                summary: meta.summary || '',
                needsRetake: Boolean(meta.needsRetake),
                retakeReason: meta.retakeReason || '',
                blocks: [],
              });
              setWhiteboardMaterialId(null);
              setWhiteboardVisibleCount(1);
              setWhiteboardFullProcedure(false);
              setWhiteboardAutoPlaying(false);
              setWhiteboardIsStreaming(true);
              setWhiteboardOpen(true);
            } else if (eventType === 'whiteboard_block') {
              const block = parsed as WhiteboardBlock;
              setWhiteboardLesson((prev) => {
                const nextBlocks = [...(prev?.blocks || []), block];
                setWhiteboardVisibleCount(nextBlocks.length);
                return {
                  title: prev?.title || 'Explicación en Pizarra IA',
                  subjectHint: prev?.subjectHint || 'General',
                  discipline: prev?.discipline || 'GENERAL',
                  summary: prev?.summary || '',
                  needsRetake: prev?.needsRetake,
                  retakeReason: prev?.retakeReason,
                  blocks: nextBlocks,
                };
              });
              setWhiteboardOpen(true);
            } else if (eventType === 'whiteboard_done') {
              const donePayload = parsed as { lesson?: WhiteboardLesson; materialId?: string };
              if (donePayload.lesson) {
                setWhiteboardLesson(donePayload.lesson);
                setWhiteboardVisibleCount((prevCount) =>
                  Math.max(prevCount, Math.min(donePayload.lesson!.blocks.length, prevCount || 1))
                );
              }
              if (donePayload.materialId) {
                setWhiteboardMaterialId(donePayload.materialId);
              }
              setWhiteboardIsStreaming(false);
            } else if (eventType === 'structured_payload') {
              setStreamingPayload(parsed);
            } else if (eventType === 'delta' && typeof parsed.delta === 'string') {
              setStreamingStatus('PROCESSING');
              setStreamingText((prev) => prev + parsed.delta);
            } else if (eventType === 'error') {
              let sseErrMsg = String(parsed.error || 'Error en la generación.');
              if (typeof parsed.cycleRenewsAt === 'string' && parsed.cycleRenewsAt) {
                const renewDate = new Date(parsed.cycleRenewsAt).toLocaleDateString('es-ES', {
                  day: '2-digit',
                  month: 'long',
                  year: 'numeric',
                });
                if (!sseErrMsg.includes(renewDate)) {
                  sseErrMsg = `${sseErrMsg} (Renovación: ${renewDate})`;
                }
              }
              throw new Error(sseErrMsg);
            }
          } catch (innerErr) {
            if (innerErr instanceof Error && innerErr.message && eventType === 'error') {
              throw innerErr;
            }
          }
        }
      }

      setSelectedDocIds([]);
      setSelectedNoteIds([]);
      setSelectedMediaIds([]);
      setSelectedPlaylistIds([]);
      void loadOverview();
      void loadConversations();
      void loadConnectResources();
      if (resolvedConvId) {
        await loadMessages(resolvedConvId);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        showToast('Respuesta detenida.', 'info');
        if (resolvedConvId) {
          void loadMessages(resolvedConvId);
        }
      } else {
        if (!overrideMessage && trimmed) {
          setInputText((prev) => prev || trimmed);
        }
        setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
        showToast(
          err instanceof Error ? err.message : 'No se pudo completar la consulta.',
          'error'
        );
      }
    } finally {
      setStreaming(false);
      setStreamingStatus(null);
      setStreamingText('');
      setStreamingPayload(null);
      setWhiteboardIsStreaming(false);
      abortRef.current = null;
      activeJobIdRef.current = null;
    }
  };

  const renderStructuredPayloadCard = (
    payload: Record<string, unknown> | null | undefined,
    msgContent?: string
  ) => {
    if (!payload || typeof payload !== 'object' || !('kind' in payload)) return null;
    const kind = String(payload.kind);

    if (kind === 'WHITEBOARD' && payload.lesson) {
      const lesson = payload.lesson as WhiteboardLesson;
      const matId = typeof payload.materialId === 'string' ? payload.materialId : null;
      return (
        <InlineWhiteboardCard
          lesson={lesson}
          materialId={matId}
          onOpenWhiteboard={(l, mId) => openLessonInWhiteboard(l, mId)}
          onOpenCamera={() => setCameraOpen(true)}
        />
      );
    }

    if (kind === 'SUMMARY' && payload.material) {
      return (
        <InlineSummaryCard
          material={payload.material as unknown as AIGeneratedMaterialItem}
          onSavedNote={() => void loadOverview()}
        />
      );
    }

    if (kind === 'FLASHCARDS' && payload.material) {
      return (
        <InlineFlashcardsCard
          material={payload.material as unknown as AIGeneratedMaterialItem}
        />
      );
    }

    if (kind === 'ASSESSMENT' && payload.assessment) {
      return (
        <InlineAssessmentCard
          assessment={payload.assessment as unknown as AIAssessmentItem}
          onExplainInWhiteboard={(prompt, subj) => {
            if (subj) setSubjectId(subj);
            void handleSend(prompt, 'WHITEBOARD');
          }}
        />
      );
    }

    if (kind === 'STUDY_PLAN' && payload.plan) {
      return <InlineStudyPlanCard plan={payload.plan as unknown as AIStudyPlanItem} />;
    }

    if (kind === 'RETAKE_REQUIRED') {
      return (
        <div className="mt-3 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 p-3.5 flex items-center justify-between gap-3 text-xs">
          <span className="text-amber-900 dark:text-amber-200">
            {String(payload.reason || msgContent || 'Repite la fotografía para distinguir el ejercicio.')}
          </span>
          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-semibold text-white shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Repetir foto</span>
          </button>
        </div>
      );
    }

    return null;
  };

  if (loading) {
    return <LoadingState rows={4} variant="workspace" label="Iniciando MyStudent AI..." />;
  }

  if (error || !overview) {
    return (
      <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-6 flex items-center justify-between gap-4 text-sm text-red-700 dark:text-red-300">
        <span>{error || 'No se pudo conectar con MyStudent AI.'}</span>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void loadOverview();
          }}
          className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const { credits } = overview;
  const creditPct = Math.min(
    100,
    Math.round(
      (credits.balance.creditsRemaining / Math.max(1, credits.balance.monthlyAllowance)) * 100
    )
  );
  const showDockedWhiteboard = whiteboardOpen && Boolean(whiteboardLesson);

  return (
    <div className="space-y-4">
      {/* Unified Header */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ms-electric)]">
            <Sparkles className="w-4 h-4" />
            <span>Estudio Unificado · Plan {credits.planLimits.displayName}</span>
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-[26px] font-bold tracking-[-0.02em] text-[var(--ms-text)]">
            MyStudent AI
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryDrawerOpen((v) => !v)}
            className="lg:hidden inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-2 min-h-[42px] text-xs font-medium text-[var(--ms-text)]"
          >
            <History className="w-4 h-4 text-[var(--ms-electric)]" />
            <span>Historial</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!whiteboardLesson) {
                setIntentHint('WHITEBOARD');
                composerRef.current?.focus();
                showToast('Escribe tu ejercicio o duda y la Pizarra se abrirá en directo.', 'info');
              } else {
                setWhiteboardOpen((v) => !v);
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[42px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              showDockedWhiteboard
                ? 'liquid-btn-primary text-white'
                : 'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)]'
            }`}
          >
            {whiteboardIsStreaming ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Presentation className="w-4 h-4 text-[var(--ms-electric)]" />
            )}
            <span>
              {showDockedWhiteboard
                ? 'Ocultar Pizarra'
                : whiteboardLesson
                ? `Pizarra (${whiteboardLesson.blocks.length})`
                : 'Pizarra IA'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setDocumentsModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3.5 py-2 min-h-[42px] text-xs font-medium text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-4 h-4 text-[var(--ms-electric)]" />
            <span>Documentos ({overview.documents.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setConnectionsModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3.5 py-2 min-h-[42px] text-xs font-medium text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap shrink-0"
          >
            <Link2 className="w-4 h-4 text-[var(--ms-electric)]" />
            <span>Conexiones</span>
          </button>

          {/* Credits Status */}
          <div className="ms-surface rounded-2xl px-4 py-2 min-w-[205px] space-y-1">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-[var(--ms-text-muted)]">Créditos</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--ms-text)]">
                {credits.balance.creditsRemaining} / {credits.balance.monthlyAllowance}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--ms-surface-inset)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  creditPct < 20 ? 'bg-amber-500' : 'bg-[var(--ms-electric)]'
                }`}
                style={{ width: `${creditPct}%` }}
              />
            </div>
          </div>
        </div>
      </header>

      {overview.emergencyStop && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/30 px-4 py-3 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            MyStudent AI se encuentra pausado temporalmente por el equipo de administración. Puedes seguir consultando tus conversaciones y materiales guardados.
          </span>
        </div>
      )}

      {!overview.providersReady && !overview.emergencyStop && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/30 px-4 py-3 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            El servidor aún no tiene configurada una clave de proveedor de IA activa (`GEMINI_API_KEY` / `OPENAI_API_KEY`) o todos los proveedores están desactivados.
          </span>
        </div>
      )}

      {/* Main Split AI Studio Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Conversation Rail */}
        <aside
          className={`${
            historyDrawerOpen ? 'block' : 'hidden'
          } lg:block ${
            showDockedWhiteboard ? 'lg:col-span-3 xl:col-span-2' : 'lg:col-span-3'
          } ms-surface rounded-[var(--ms-radius-card)] p-3.5 space-y-3 max-h-[76vh] overflow-y-auto`}
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleNewChat}
              className="liquid-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 min-h-[42px] text-xs font-semibold text-white"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva consulta</span>
            </button>
            {historyDrawerOpen && (
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(false)}
                aria-label="Cerrar historial"
                className="lg:hidden rounded-xl p-2 min-w-[40px] min-h-[40px] text-[var(--ms-text-muted)] hover:bg-[var(--ms-surface-inset)]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="space-y-1">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Conversaciones recientes
            </p>
            {loadingConvs ? (
              <div className="p-3 space-y-2">
                <div className="h-9 rounded-xl liquid-shimmer" />
                <div className="h-9 rounded-xl liquid-shimmer" />
              </div>
            ) : conversations.length === 0 ? (
              <p className="px-2 py-4 text-xs text-slate-400">
                Aún no tienes conversaciones guardadas.
              </p>
            ) : (
              conversations.map((conv) => {
                const isActive = conv.id === activeConvId;
                const isEditing = editingConvId === conv.id;
                const isDeleting = confirmDeleteConvId === conv.id;

                return (
                  <div
                    key={conv.id}
                    className={`group rounded-xl p-2 transition-colors ${
                      isActive
                        ? 'bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/70'
                        : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60 border border-transparent'
                    }`}
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRenameConversation(conv.id);
                            if (e.key === 'Escape') setEditingConvId(null);
                          }}
                          autoFocus
                          className="w-full rounded-lg border border-blue-300 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRenameConversation(conv.id)}
                          className="rounded-lg p-1 text-emerald-600 hover:bg-emerald-50"
                          aria-label="Guardar título"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : isDeleting ? (
                      <div className="flex items-center justify-between gap-2 px-1 py-0.5 text-xs">
                        <span className="text-red-600 dark:text-red-400 font-medium">¿Eliminar?</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteConversation(conv.id)}
                            className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-semibold text-white"
                          >
                            Sí
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteConvId(null)}
                            className="rounded-lg px-2 py-1 text-[11px] text-slate-500 hover:text-slate-800"
                          >
                            No
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSelectConversation(conv.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p
                            className={`text-xs font-medium truncate ${
                              isActive
                                ? 'text-blue-900 dark:text-blue-100'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {conv.title}
                          </p>
                          <p className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                            {new Date(conv.lastMessageAt).toLocaleDateString('es-ES')}
                          </p>
                        </button>
                        <div className="flex items-center gap-0.5 opacity-80 lg:opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingConvId(conv.id);
                              setEditingTitle(conv.title);
                            }}
                            aria-label="Renombrar"
                            className="rounded-lg p-1.5 text-slate-400 hover:text-blue-600"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteConvId(conv.id)}
                            aria-label="Eliminar"
                            className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Central Unified Intelligent Chat */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingOver(false);
            const files = Array.from(e.dataTransfer.files || []);
            if (files.length > 0) void handleAttachFiles(files);
          }}
          className={`relative ms-surface rounded-[var(--ms-radius-card)] flex flex-col min-h-[70vh] max-h-[82vh] overflow-hidden ${
            isDraggingOver ? 'ring-2 ring-[var(--ms-electric)]' : ''
          } ${showDockedWhiteboard ? 'lg:col-span-5 xl:col-span-5' : 'lg:col-span-9'}`}
        >
          {isDraggingOver && (
            <div className="absolute inset-0 z-20 bg-[var(--ms-surface-elevated)] backdrop-blur-md flex items-center justify-center p-6 text-center pointer-events-none">
              <div className="rounded-2xl border-2 border-dashed border-[var(--ms-electric)] px-8 py-6 space-y-1">
                <p className="text-sm font-semibold text-[var(--ms-electric)]">
                  Suelta aquí tu PDF, DOCX, texto o foto
                </p>
                <p className="text-xs text-[var(--ms-text-muted)]">
                  Se adjuntará automáticamente a tu consulta.
                </p>
              </div>
            </div>
          )}

          {/* Context Bar */}
          <div className="border-b ms-hairline px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-[var(--ms-surface-inset)]">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={subjectId}
                onChange={setSubjectId}
                options={[
                  { value: '', label: 'Todas las asignaturas' },
                  ...overview.subjects.map((s) => ({ value: s.id, label: s.name })),
                ]}
                className="min-w-[190px]"
              />

              <Select
                value={intentHint}
                onChange={(val) => setIntentHint(val as UnifiedAIIntent | 'AUTO')}
                options={INTENT_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
                className="min-w-[180px]"
              />
            </div>

            {streaming && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ms-electric)]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{INTENT_LABELS[streamingIntent]}</span>
              </span>
            )}
          </div>

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {loadingMsgs ? (
              <LoadingState rows={3} label="Cargando conversación..." />
            ) : messages.length === 0 && !streaming ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-8 px-3 space-y-5">
                <div className="w-12 h-12 rounded-2xl bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-electric)] flex items-center justify-center">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h2 className="font-display text-lg font-bold text-[var(--ms-text)]">
                    Un único asistente para todo tu estudio
                  </h2>
                  <p className="text-xs text-[var(--ms-text-muted)]">
                    Pregunta dudas, sube fotos de deberes o apuntes y MyStudent AI activará automáticamente la Pizarra interactiva, resúmenes, flashcards, tests o planes de estudio.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-xl text-left">
                  {QUICK_STARTERS.map((starter) => (
                    <button
                      key={starter.label}
                      type="button"
                      onClick={() => void handleSend(starter.prompt, starter.intent)}
                      className="rounded-2xl ms-surface-inset p-3.5 hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors space-y-1"
                    >
                      <p className="text-xs font-semibold text-[var(--ms-electric)]">
                        {starter.label}
                      </p>
                      <p className="text-[11px] text-[var(--ms-text-muted)] line-clamp-2">
                        {starter.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const msgIntent = msg.intent as UnifiedAIIntent | undefined;
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 ${
                          isUser
                            ? 'liquid-btn-primary text-white'
                            : 'ms-surface-inset text-[var(--ms-text)]'
                        }`}
                      >
                        {isUser ? (
                          <div className="space-y-1.5 text-sm">
                            <p className="whitespace-pre-wrap notranslate" translate="no">
                              {msg.content}
                            </p>
                            {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {msg.attachmentNames.map((name, i) => (
                                  <span
                                    key={i}
                                    className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2 py-0.5 text-[11px] notranslate"
                                    translate="no"
                                  >
                                    <FileText className="w-3 h-3" />
                                    <span className="truncate max-w-[140px]">{name}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {msgIntent && msgIntent !== 'TUTOR' && (
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                                {INTENT_LABELS[msgIntent] || msgIntent}
                              </p>
                            )}

                            {msg.status === 'ERROR' ? (
                              <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
                                <AlertCircle className="w-4 h-4 shrink-0" />
                                <span>{msg.errorMessage || 'No se pudo generar esta respuesta.'}</span>
                              </div>
                            ) : (
                              <RichMathProse text={msg.content} />
                            )}

                            {renderStructuredPayloadCard(msg.structuredPayload, msg.content)}

                            {msg.status !== 'ERROR' && msg.content && (
                              <div className="pt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard.writeText(msg.content);
                                    setCopiedId(msg.id);
                                    window.setTimeout(() => setCopiedId(null), 1500);
                                  }}
                                  className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200"
                                >
                                  {copiedId === msg.id ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{copiedId === msg.id ? 'Copiado' : 'Copiar'}</span>
                                </button>

                                {(!msg.structuredPayload ||
                                  (msg.structuredPayload as { kind?: string }).kind !== 'WHITEBOARD') && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSend(
                                        `Explica este tema paso a paso en la pizarra con fórmulas y ejemplos:\n${msg.content.slice(0, 500)}`,
                                        'WHITEBOARD'
                                      )
                                    }
                                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                                  >
                                    <Presentation className="w-3 h-3" />
                                    <span>Pasar a Pizarra</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {streaming && (
                  <div className="flex justify-start">
                    <div className="max-w-[92%] sm:max-w-[85%] rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/25 px-4 py-3 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-300">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>
                          {streamingStatus === 'QUEUED'
                            ? 'En cola esperando turno...'
                            : streamingStatus === 'RECOVERING'
                            ? 'Cambiando a proveedor de respaldo...'
                            : streamingIntent === 'WHITEBOARD'
                            ? 'Escribiendo explicación en AIPizarra...'
                            : `Generando respuesta (${INTENT_LABELS[streamingIntent]})...`}
                        </span>
                      </div>
                      {streamingText && <RichMathProse text={streamingText} />}
                      {streamingPayload && renderStructuredPayloadCard(streamingPayload, streamingText)}
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {/* Bottom Composer */}
          <div className="border-t ms-hairline p-3.5 sm:p-4 bg-[var(--ms-surface-inset)] space-y-2.5">
            {selectedMediaIds.length > 0 && (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {selectedMediaIds.map((mediaId) => {
                  const media = importedMediaList.find((m) => m.id === mediaId);
                  if (!media) return null;
                  return (
                    <ExternalAttachmentCard
                      key={media.id}
                      media={media}
                      results={importedResults.filter((r) => r.mediaId === media.id)}
                      attachedToChat
                      onToggleAttach={() =>
                        setSelectedMediaIds((prev) => prev.filter((id) => id !== media.id))
                      }
                      onMediaUpdated={(updated) => {
                        setImportedMediaList((prev) =>
                          prev.some((x) => x.id === updated.id)
                            ? prev.map((x) => (x.id === updated.id ? updated : x))
                            : [updated, ...prev]
                        );
                      }}
                      onResultCreated={(res) => setImportedResults((prev) => [res, ...prev])}
                      onDeleted={(id) => {
                        setImportedMediaList((prev) => prev.filter((x) => x.id !== id));
                        setSelectedMediaIds((prev) => prev.filter((x) => x !== id));
                      }}
                    />
                  );
                })}
              </div>
            )}

            {(selectedDocIds.length > 0 || selectedNoteIds.length > 0 || selectedPlaylistIds.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {selectedDocIds.map((docId) => {
                  const doc = overview.documents.find((d) => d.id === docId);
                  return (
                    <span
                      key={docId}
                      className="inline-flex items-center gap-1 rounded-lg bg-[rgba(var(--ms-accent-rgb),0.10)] border border-[rgba(var(--ms-accent-rgb),0.22)] px-2.5 py-1 text-[var(--ms-electric)]"
                    >
                      <FileText className="w-3 h-3" />
                      <span className="truncate max-w-[140px] notranslate" translate="no">
                        {doc?.fileName || 'Archivo'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedDocIds((prev) => prev.filter((id) => id !== docId))
                        }
                        aria-label="Quitar archivo"
                        className="hover:text-red-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
                {selectedNoteIds.map((noteId) => {
                  const note = overview.notes.find((n) => n.id === noteId);
                  return (
                    <span
                      key={noteId}
                      className="inline-flex items-center gap-1 rounded-lg ms-surface-inset px-2.5 py-1 text-[var(--ms-text)]"
                    >
                      <span className="truncate max-w-[140px] notranslate" translate="no">
                        {note?.title || 'Apunte'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedNoteIds((prev) => prev.filter((id) => id !== noteId))
                        }
                        aria-label="Quitar apunte"
                        className="hover:text-red-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
                {selectedPlaylistIds.map((plId) => {
                  const pl = importedPlaylists.find((p) => p.id === plId);
                  if (!pl) return null;
                  return (
                    <SpotifyPlaylistAttachmentChip
                      key={pl.id}
                      playlist={pl}
                      onRemove={() =>
                        setSelectedPlaylistIds((prev) => prev.filter((id) => id !== pl.id))
                      }
                    />
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={uploadingAttachment || streaming}
                  onClick={() => setCameraOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-xs font-medium text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap shrink-0"
                >
                  {uploadingAttachment ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--ms-electric)]" />
                  ) : (
                    <Camera className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
                  )}
                  <span>Foto</span>
                </button>

                <button
                  type="button"
                  disabled={uploadingAttachment || streaming}
                  onClick={() => setConnectModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[rgba(var(--ms-accent-rgb),0.10)] border border-[rgba(var(--ms-accent-rgb),0.22)] px-3 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-electric)] hover:bg-[rgba(var(--ms-accent-rgb),0.16)] whitespace-nowrap shrink-0"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Adjuntar e importar</span>
                </button>

                {overview.notes.length > 0 && (
                  <Select
                    value=""
                    placeholder="+ Apunte"
                    onChange={(val) => {
                      if (val) {
                        setSelectedNoteIds((prev) => Array.from(new Set([...prev, val])));
                      }
                    }}
                    options={overview.notes.map((n) => ({ value: n.id, label: n.title }))}
                    className="min-w-[155px] max-w-[190px]"
                  />
                )}

                {overview.documents.length > 0 && (
                  <Select
                    value=""
                    placeholder="+ Archivo"
                    onChange={(val) => {
                      if (val) {
                        setSelectedDocIds((prev) => Array.from(new Set([...prev, val])));
                      }
                    }}
                    options={overview.documents.map((d) => ({ value: d.id, label: d.fileName }))}
                    className="min-w-[155px] max-w-[190px]"
                  />
                )}
              </div>
            </div>

            <div className="flex items-end gap-2">
              <textarea
                ref={composerRef}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                rows={2}
                placeholder="Pregunta cualquier duda, pide un esquema en la pizarra, un resumen, flashcards o un test..."
                className="flex-1 resize-none rounded-2xl ms-surface-inset px-3.5 py-2.5 min-h-[44px] max-h-36 text-sm text-[var(--ms-text)] placeholder:text-[var(--ms-text-muted)]/60 focus:outline-none ms-accent-ring"
              />

              {streaming ? (
                <button
                  type="button"
                  onClick={handleStopStreaming}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-red-600 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Detener</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={
                    !inputText.trim() &&
                    selectedDocIds.length === 0 &&
                    selectedMediaIds.length === 0 &&
                    selectedPlaylistIds.length === 0
                  }
                  onClick={() => void handleSend()}
                  className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enviar</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Controlled Docked AIPizarra Panel */}
        {showDockedWhiteboard && (
          <div className="lg:col-span-4 xl:col-span-5 space-y-3">
            <AIPizarra
              compact
              hidePromptComposer
              subjects={overview.subjects}
              documents={overview.documents}
              notes={overview.notes}
              initialSubjectId={subjectId || null}
              lesson={whiteboardLesson}
              materialId={whiteboardMaterialId}
              visibleCount={whiteboardVisibleCount}
              isStreaming={whiteboardIsStreaming}
              isAutoPlaying={whiteboardAutoPlaying}
              fullProcedureMode={whiteboardFullProcedure}
              onPrevStep={handleWhiteboardPrevStep}
              onNextStep={handleWhiteboardNextStep}
              onRestart={handleWhiteboardRestart}
              onShowAll={handleWhiteboardShowAll}
              onToggleAutoPlay={handleWhiteboardToggleAutoPlay}
              onToggleFullProcedure={handleWhiteboardToggleFullProcedure}
              onSelectSavedLesson={(l, mId) => openLessonInWhiteboard(l, mId)}
              onOpenCamera={() => setCameraOpen(true)}
              onClose={() => setWhiteboardOpen(false)}
              onCreditsChanged={() => void loadOverview()}
              onUploadDocument={handleUploadDocument}
              onAskAboutStep={(questionPrompt, subj) => {
                if (subj) setSubjectId(subj);
                setInputText(questionPrompt);
                setIntentHint('TUTOR');
                composerRef.current?.focus();
              }}
            />
          </div>
        )}
      </div>

      {/* Documents & Usage Modal */}
      {documentsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4"
          onClick={() => setDocumentsModalOpen(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[88vh] overflow-y-auto ms-spotlight-glass rounded-[var(--ms-radius-card)] p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--ms-text)]">
                  Documentos, consumo y créditos
                </h2>
                <p className="text-xs text-[var(--ms-text-muted)]">
                  Gestiona tu biblioteca de estudio IA y consulta tus movimientos de créditos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDocumentsModalOpen(false)}
                aria-label="Cerrar documentos y consumo"
                className="rounded-xl p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--ms-text-muted)] hover:bg-[var(--ms-surface-inset)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7">
                <DocumentUploaderPanel
                  documents={overview.documents}
                  subjects={overview.subjects}
                  maxFileBytes={credits.planLimits.maxFileBytes}
                  retentionDays={overview.retentionDays}
                  onDocumentsChanged={loadOverview}
                  onDeleteDocument={handleDeleteDocument}
                />
              </div>

              <section className="lg:col-span-5 ms-surface rounded-2xl p-4 sm:p-5 space-y-4 h-fit">
                <h3 className="font-display text-base font-semibold text-[var(--ms-text)]">
                  Consumo mensual y movimientos
                </h3>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl ms-surface-inset p-3">
                    <p className="text-[var(--ms-text-muted)]">Consultas este mes</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[var(--ms-text)]">
                      {overview.usage.monthTotals.requests}
                    </p>
                  </div>
                  <div className="rounded-xl ms-surface-inset p-3">
                    <p className="text-[var(--ms-text-muted)]">Créditos consumidos</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[var(--ms-text)]">
                      {overview.usage.monthTotals.creditsUsed}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Historial reciente de créditos
                  </p>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
                    {credits.recentTransactions.length === 0 ? (
                      <p className="py-4 text-slate-400">Sin movimientos registrados aún.</p>
                    ) : (
                      credits.recentTransactions.map((tx) => (
                        <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-slate-800 dark:text-slate-200 truncate">{tx.reason}</p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {new Date(tx.createdAt).toLocaleString('es-ES')}
                            </p>
                          </div>
                          <span
                            className={`font-mono font-semibold tabular-nums shrink-0 ${
                              tx.delta >= 0
                                ? 'text-emerald-600'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {tx.delta >= 0 ? `+${tx.delta}` : tx.delta}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      <HomeworkCameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => void handleAttachFiles([file])}
      />

      <ChatConnectModal
        open={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        subjectId={subjectId || null}
        onUploadRegularFiles={handleAttachFiles}
        onMediaAttached={(media) => {
          setImportedMediaList((prev) => [media, ...prev.filter((x) => x.id !== media.id)]);
          setSelectedMediaIds((prev) => Array.from(new Set([...prev, media.id])));
        }}
        onPlaylistAttached={(pl) => {
          setImportedPlaylists((prev) => [pl, ...prev.filter((x) => x.id !== pl.id)]);
          setSelectedPlaylistIds((prev) => Array.from(new Set([...prev, pl.id])));
        }}
      />

      <Modal
        open={connectionsModalOpen}
        onClose={() => setConnectionsModalOpen(false)}
        title="MyStudent AI Connect · Cuentas conectadas"
        subtitle="Conecta servicios externos o importa recursos desde Drive, Docs, Classroom, Spotify y Canva"
        maxWidthClass="max-w-5xl"
      >
        <IntegrationsPanel
          compact
          subjects={overview.subjects}
          onImportedMedia={(media) => {
            setImportedMediaList((prev) => [media, ...prev.filter((x) => x.id !== media.id)]);
            setSelectedMediaIds((prev) => Array.from(new Set([...prev, media.id])));
            setConnectionsModalOpen(false);
          }}
          onPlaylistsChanged={() => void loadConnectResources()}
        />
      </Modal>
    </div>
  );
}
