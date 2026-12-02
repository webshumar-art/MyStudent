import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  Edit3,
  FileText,
  History,
  Loader2,
  Paperclip,
  Plus,
  Presentation,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { HomeworkCameraModal } from './HomeworkCameraModal.tsx';
import type {
  AIConversationItem,
  AIDocumentItem,
  AIMessageItem,
  AINoteOption,
  AIStorageMode,
  AISubjectOption,
} from './types.ts';

interface AITutorChatProps {
  subjects: AISubjectOption[];
  documents: AIDocumentItem[];
  notes: AINoteOption[];
  initialPrompt?: string;
  initialSubjectId?: string | null;
  onCreditsChanged: () => void;
  onUploadDocument: (
    file: File,
    subjectId: string | null,
    storageMode?: AIStorageMode
  ) => Promise<AIDocumentItem | null>;
  onSendToWhiteboard?: (text: string, subjectId: string | null) => void;
}

function FormattedAnswer({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
      {lines.map((raw, idx) => {
        const line = raw.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1.5" />;
        }
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="font-display text-sm font-semibold text-slate-900 dark:text-white pt-1">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="font-display text-base font-semibold text-slate-900 dark:text-white pt-1.5">
              {line.slice(3)}
            </h3>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-violet-500 shrink-0" />
              <span>{renderInlineBold(line.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, idx) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {p.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{p}</React.Fragment>;
  });
}

export function AITutorChat({
  subjects,
  documents,
  notes,
  initialPrompt,
  initialSubjectId,
  onCreditsChanged,
  onUploadDocument,
  onSendToWhiteboard,
}: AITutorChatProps) {
  const { showToast } = useToast();

  const [conversations, setConversations] = useState<AIConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessageItem[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const [subjectId, setSubjectId] = useState<string>(initialSubjectId || '');
  const [mode, setMode] = useState<'TUTOR' | 'EXPLAIN'>('TUTOR');
  const [prompt, setPrompt] = useState(initialPrompt || '');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialPrompt) setPrompt(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    if (initialSubjectId) setSubjectId(initialSubjectId);
  }, [initialSubjectId]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiFetch<{ conversations: AIConversationItem[] }>('/api/ai/conversations');
      setConversations(res.conversations);
    } catch {
      // non-blocking
    } finally {
      setLoadingConvs(false);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const openConversation = useCallback(
    async (convId: string) => {
      setActiveConvId(convId);
      setHistoryDrawerOpen(false);
      setStreamError(null);
      setLoadingMsgs(true);
      try {
        const res = await apiFetch<{ conversation: AIConversationItem; messages: AIMessageItem[] }>(
          `/api/ai/conversations/${convId}`
        );
        setMessages(res.messages);
        if (res.conversation.subjectId) {
          setSubjectId(res.conversation.subjectId);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo cargar el chat.', 'error');
      } finally {
        setLoadingMsgs(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const startNewChat = () => {
    abortRef.current?.abort();
    setActiveConvId(null);
    setMessages([]);
    setStreamingText('');
    setStreamError(null);
    setLastFailedMessage(null);
    setHistoryDrawerOpen(false);
  };

  const handleRenameConversation = async (convId: string) => {
    if (!editingTitle.trim()) return;
    try {
      await apiFetch(`/api/ai/conversations/${convId}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: editingTitle.trim() }),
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
        startNewChat();
      }
      void loadConversations();
    } catch {
      showToast('No se pudo eliminar la conversación.', 'error');
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingFile(true);
    try {
      for (const file of files) {
        const doc = await onUploadDocument(file, subjectId || null, 'TEMPORARY');
        if (doc) {
          setSelectedDocIds((prev) => Array.from(new Set([...prev, doc.id])));
        }
      }
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePhotoCapture = async (file: File) => {
    setUploadingFile(true);
    try {
      const doc = await onUploadDocument(file, subjectId || null, 'TEMPORARY');
      if (doc) {
        setSelectedDocIds((prev) => Array.from(new Set([...prev, doc.id])));
      }
    } finally {
      setUploadingFile(false);
    }
  };

  const sendMessage = async (overrideMessage?: string) => {
    const text = (overrideMessage ?? prompt).trim();
    if (!text || streaming) return;

    setStreamError(null);
    setLastFailedMessage(null);
    if (!overrideMessage) setPrompt('');
    setStreaming(true);
    setStreamingText('');

    const optimisticUser: AIMessageItem = {
      id: `temp-${Date.now()}`,
      conversationId: activeConvId || 'pending',
      role: 'user',
      content: text,
      attachmentIds: selectedDocIds,
      attachmentNames: documents
        .filter((d) => selectedDocIds.includes(d.id))
        .map((d) => d.fileName),
      modelUsed: '',
      operationKey: mode === 'EXPLAIN' ? 'explain' : 'chat',
      creditsCharged: 0,
      status: 'COMPLETED',
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    const controller = new AbortController();
    abortRef.current = controller;

    let resolvedConvId = activeConvId;

    try {
      const token = await getAuthToken();
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          conversationId: activeConvId || undefined,
          subjectId: subjectId || null,
          message: text,
          mode,
          documentIds: selectedDocIds,
          noteIds: selectedNoteIds,
        }),
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || 'Error al comunicarse con MyStudent AI.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';
      let accumulated = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const raw of lines) {
          const line = raw.trimEnd();
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const dataStr = line.slice(5).trim();
            if (!dataStr) continue;
            try {
              const payload = JSON.parse(dataStr) as Record<string, unknown>;
              if (currentEvent === 'meta') {
                if (typeof payload.conversationId === 'string') {
                  resolvedConvId = payload.conversationId;
                  setActiveConvId(payload.conversationId);
                }
              } else if (currentEvent === 'delta') {
                const delta = String(payload.delta || '');
                if (delta) {
                  accumulated += delta;
                  setStreamingText(accumulated);
                }
              } else if (currentEvent === 'error') {
                throw new Error(String(payload.error || 'Error durante la generación.'));
              } else if (currentEvent === 'done') {
                if (typeof payload.conversationId === 'string') {
                  resolvedConvId = payload.conversationId;
                }
              }
            } catch (parseErr) {
              if (currentEvent === 'error') throw parseErr;
            }
          }
        }
      }

      setStreamingText('');
      if (resolvedConvId) {
        await openConversation(resolvedConvId);
      }
      void loadConversations();
      onCreditsChanged();
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setStreamingText('');
        if (resolvedConvId) {
          await openConversation(resolvedConvId);
        }
        onCreditsChanged();
      } else {
        const msg = err instanceof Error ? err.message : 'No se pudo completar la respuesta.';
        setStreamError(msg);
        setLastFailedMessage(text);
        setStreamingText('');
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleRegenerateLast = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      void sendMessage(lastUser.content);
    }
  };

  const copyContent = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      showToast('No se pudo copiar al portapapeles.', 'error');
    }
  };

  const ConversationList = (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Historial
        </span>
        <button
          type="button"
          onClick={startNewChat}
          className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nuevo</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loadingConvs ? (
          <div className="p-4 text-xs text-slate-400">Cargando chats...</div>
        ) : conversations.length === 0 ? (
          <p className="p-4 text-xs text-slate-400 text-center">
            Tus conversaciones con MyStudent AI aparecerán aquí.
          </p>
        ) : (
          conversations.map((conv) => (
            <div
              key={conv.id}
              className={`group rounded-xl p-2 text-xs transition-colors ${
                activeConvId === conv.id
                  ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-900 dark:text-violet-200'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
              }`}
            >
              {editingConvId === conv.id ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={editingTitle}
                    onChange={(e) => setEditingTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleRenameConversation(conv.id);
                      if (e.key === 'Escape') setEditingConvId(null);
                    }}
                    className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => void handleRenameConversation(conv.id)}
                    className="p-1 text-emerald-600"
                    aria-label="Guardar título"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => void openConversation(conv.id)}
                    className="flex-1 text-left font-medium truncate py-0.5"
                  >
                    {conv.title}
                  </button>
                  <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingConvId(conv.id);
                        setEditingTitle(conv.title);
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      aria-label="Renombrar conversación"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteConversation(conv.id)}
                      className="p-1 text-slate-400 hover:text-red-600"
                      aria-label="Eliminar conversación"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[580px]">
      {/* Desktop Conversation Sidebar */}
      <aside className="hidden lg:block lg:col-span-3 glass-panel rounded-2xl overflow-hidden h-[640px]">
        {ConversationList}
      </aside>

      {/* Main Chat Panel */}
      <section className="lg:col-span-9 glass-panel rounded-2xl flex flex-col h-[640px] overflow-hidden relative">
        {/* Top Controls Bar */}
        <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHistoryDrawerOpen((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <History className="w-3.5 h-3.5" />
              <span>Chats</span>
            </button>

            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMode('TUTOR')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  mode === 'TUTOR'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Tutor IA
              </button>
              <button
                type="button"
                onClick={() => setMode('EXPLAIN')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  mode === 'EXPLAIN'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Explicar paso a paso
              </button>
            </div>
          </div>

          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            aria-label="Asignatura de contexto"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 max-w-[200px]"
          >
            <option value="">Todas las asignaturas</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {/* Mobile History Overlay */}
        {historyDrawerOpen && (
          <div className="lg:hidden absolute inset-0 z-20 bg-white dark:bg-slate-900 flex flex-col">
            <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-semibold">Conversaciones</span>
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{ConversationList}</div>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {loadingMsgs ? (
            <div className="flex items-center justify-center h-full text-xs text-slate-400 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Cargando conversación...</span>
            </div>
          ) : messages.length === 0 && !streamingText ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
              <div className="w-11 h-11 rounded-2xl bg-violet-100 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  ¿Qué estudiamos hoy?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Pregúntame dudas de tus asignaturas, sube un PDF o foto de un ejercicio, o pídeme una explicación guiada en 6 pasos.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full text-left">
                {[
                  'Explícame este tema desde cero con un ejemplo práctico',
                  'Resuelve este ejercicio paso a paso sin saltarte nada',
                  '¿Cómo preparo mejor mi próximo examen de esta semana?',
                  'Hazme 3 preguntas rápidas para comprobar si lo entendí',
                ].map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => setPrompt(starter)}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((m, idx) => {
                const isLastAssistant =
                  m.role === 'assistant' && idx === messages.length - 1 && !streaming;
                return (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                        m.role === 'user'
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60'
                      }`}
                    >
                      {m.attachmentNames && m.attachmentNames.length > 0 && (
                        <div className="mb-1.5 flex flex-wrap gap-1.5 text-[11px] opacity-90">
                          {m.attachmentNames.map((n, i) => (
                            <span key={i} className="inline-flex items-center gap-1 underline">
                              <FileText className="w-3 h-3" />
                              {n}
                            </span>
                          ))}
                        </div>
                      )}

                      {m.role === 'user' ? (
                        <p className="text-sm whitespace-pre-wrap">{m.content}</p>
                      ) : (
                        <>
                          {m.content ? (
                            <FormattedAnswer text={m.content} />
                          ) : (
                            <p className="text-xs text-red-600 dark:text-red-400">
                              {m.errorMessage || 'Respuesta interrumpida.'}
                            </p>
                          )}

                          <div className="mt-2.5 pt-2 border-t border-slate-200/60 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                            <span>
                              {m.modelUsed || 'MyStudent AI'}
                              {m.status === 'STOPPED' ? ' · Detenido' : ''}
                              {m.creditsCharged > 0 ? ` · ${m.creditsCharged} cr.` : ''}
                            </span>
                            <div className="flex flex-wrap items-center gap-2.5">
                              {m.content && onSendToWhiteboard && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSendToWhiteboard(
                                      `Explica paso a paso de forma visual en pizarra:\n\n${m.content.slice(0, 2200)}`,
                                      subjectId || null
                                    )
                                  }
                                  className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 hover:underline font-medium"
                                >
                                  <Presentation className="w-3 h-3" />
                                  <span>Ver en Pizarra IA</span>
                                </button>
                              )}
                              {m.content && (
                                <button
                                  type="button"
                                  onClick={() => void copyContent(m.id, m.content)}
                                  className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200"
                                >
                                  {copiedId === m.id ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-500" />
                                      <span>Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copiar</span>
                                    </>
                                  )}
                                </button>
                              )}
                              {isLastAssistant && (
                                <button
                                  type="button"
                                  onClick={handleRegenerateLast}
                                  className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>Regenerar</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {streaming && (
                <div className="flex justify-start">
                  <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl border border-violet-200/80 dark:border-violet-900/50 bg-violet-50/40 dark:bg-violet-950/20 px-4 py-3">
                    {streamingText ? (
                      <FormattedAnswer text={streamingText} />
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-violet-700 dark:text-violet-300">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Analizando contexto académico...</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {streamError && (
                <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-3 flex flex-wrap items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{streamError}</span>
                  </div>
                  {lastFailedMessage && (
                    <button
                      type="button"
                      onClick={() => void sendMessage(lastFailedMessage)}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Reintentar</span>
                    </button>
                  )}
                </div>
              )}
              <div ref={endRef} />
            </>
          )}
        </div>

        {/* Context Attachments + Input Composer */}
        <div className="p-3 sm:p-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5 bg-slate-50/50 dark:bg-slate-950/40 shrink-0">
          {(selectedDocIds.length > 0 || selectedNoteIds.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {selectedDocIds.map((id) => {
                const doc = documents.find((d) => d.id === id);
                if (!doc) return null;
                return (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-slate-700 dark:text-slate-200"
                  >
                    <FileText className="w-3 h-3 text-blue-600" />
                    <span className="truncate max-w-[140px]">{doc.fileName}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedDocIds((p) => p.filter((x) => x !== id))}
                      className="text-slate-400 hover:text-red-500"
                      aria-label="Quitar documento"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
              {selectedNoteIds.map((id) => {
                const note = notes.find((n) => n.id === id);
                if (!note) return null;
                return (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-slate-700 dark:text-slate-200"
                  >
                    <span className="truncate max-w-[140px]">Apunte: {note.title}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedNoteIds((p) => p.filter((x) => x !== id))}
                      className="text-slate-400 hover:text-red-500"
                      aria-label="Quitar apunte"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md,.csv,image/png,image/jpeg,image/webp"
              onChange={handleFilePick}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingFile || streaming}
              onClick={() => fileInputRef.current?.click()}
              title="Adjuntar PDF, Word, texto o imágenes"
              aria-label="Adjuntar archivo"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 shrink-0"
            >
              {uploadingFile ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Paperclip className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              disabled={uploadingFile || streaming}
              onClick={() => setCameraOpen(true)}
              title="Fotografiar ejercicio o pizarra"
              aria-label="Fotografiar ejercicio"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 min-h-[44px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span className="hidden md:inline">Fotografiar</span>
            </button>

            {notes.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const id = e.target.value;
                  if (id && !selectedNoteIds.includes(id)) {
                    setSelectedNoteIds((prev) => [...prev, id]);
                  }
                }}
                aria-label="Añadir apunte al contexto"
                className="hidden sm:block rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2.5 min-h-[44px] text-xs text-slate-600 dark:text-slate-300 max-w-[150px]"
              >
                <option value="">+ Apunte</option>
                {notes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title}
                  </option>
                ))}
              </select>
            )}

            <textarea
              rows={1}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Escribe tu duda, ejercicio o tema..."
              className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 min-h-[44px] max-h-32 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
            />

            {streaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Detener</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!prompt.trim()}
                onClick={() => void sendMessage()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <HomeworkCameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={handlePhotoCapture}
      />
    </div>
  );
}
