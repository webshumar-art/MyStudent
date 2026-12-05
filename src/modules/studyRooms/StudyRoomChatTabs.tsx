import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Flag,
  Loader2,
  MessageSquare,
  Paperclip,
  Pin,
  Presentation,
  RefreshCw,
  Reply,
  Send,
  ShieldCheck,
  SmilePlus,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, getAuthHeaders } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { RichMathProse } from '../ai/AIPizarra.tsx';
import { playUiSfx } from '../../services/sfx.ts';
import type {
  StudyRoomAIMessageItem,
  StudyRoomMaterialItem,
  StudyRoomMessageItem,
} from '../../types/studyRooms.ts';

type AIIntent = 'TUTOR' | 'WHITEBOARD' | 'SUMMARY' | 'PROPOSE_CHALLENGE' | 'PROPOSE_TASKS';

const QUICK_EMOJIS = ['👍', '👏', '🔥', '💡', '❓'];

interface StudyRoomChatTabsProps {
  roomId: string;
  currentUserId: string;
  isHostOrMod: boolean;
  allowChallenges: boolean;
  activeSubTab: 'chat' | 'ai';
  onSwitchSubTab: (tab: 'chat' | 'ai') => void;
  messages: StudyRoomMessageItem[];
  hasMoreMessages: boolean;
  onLoadOlderMessages: () => Promise<void>;
  onMessageCreated: (msg: StudyRoomMessageItem) => void;
  onMessageReacted: (messageId: string, reactionsJson: Record<string, string[]>) => void;
  onMessagePinned: (messageId: string, isPinned: boolean) => void;
  onMessageDeleted: (messageId: string) => void;
  onReportMessage: (msgId: string, preview: string) => void;
  typingUsers: Array<{ userId: string; displayName: string }>;
  onSendTyping: (typing: boolean) => void;
  materials: StudyRoomMaterialItem[];
  aiMessages: StudyRoomAIMessageItem[];
  onAiMessageAppended: (msg: StudyRoomAIMessageItem) => void;
  onAiWhiteboardWritten: () => void;
  onRoomChallengesOrTasksCreated: () => void;
  forcedAiIntentRequest?: { intent: AIIntent; nonce: number } | null;
  peerAiStatus?: { status: string; detail?: string; requesterName?: string } | null;
  peerAiStreamingText?: string;
}

export function StudyRoomChatTabs({
  roomId,
  currentUserId,
  isHostOrMod,
  allowChallenges,
  activeSubTab,
  onSwitchSubTab,
  messages,
  hasMoreMessages,
  onLoadOlderMessages,
  onMessageCreated,
  onMessageReacted,
  onMessagePinned,
  onMessageDeleted,
  onReportMessage,
  typingUsers,
  onSendTyping,
  materials,
  aiMessages,
  onAiMessageAppended,
  onAiWhiteboardWritten,
  onRoomChallengesOrTasksCreated,
  forcedAiIntentRequest,
  peerAiStatus,
  peerAiStreamingText,
}: StudyRoomChatTabsProps) {
  const { showToast } = useToast();

  // Human chat composer state
  const [chatText, setChatText] = useState('');
  const [replyTo, setReplyTo] = useState<StudyRoomMessageItem | null>(null);
  const [emojiMenuForId, setEmojiMenuForId] = useState<string | null>(null);
  const [sendingChat, setSendingChat] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Group AI composer state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiIntent, setAiIntent] = useState<AIIntent>('TUTOR');
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<string[]>([]);
  const [aiStreaming, setAiStreaming] = useState(false);
  const [aiStatusLabel, setAiStatusLabel] = useState('MyStudent AI está preparando la respuesta…');
  const [streamingUserPrompt, setStreamingUserPrompt] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [aiError, setAiError] = useState<{
    message: string;
    cycleRenewsAt?: string;
    retryPrompt: string;
  } | null>(null);
  const [committedProposals, setCommittedProposals] = useState<Record<string, boolean>>({});
  const [committingProposalKey, setCommittingProposalKey] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const aiEndRef = useRef<HTMLDivElement | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const aiJobIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (forcedAiIntentRequest) {
      setAiIntent(forcedAiIntentRequest.intent);
      onSwitchSubTab('ai');
    }
  }, [forcedAiIntentRequest, onSwitchSubTab]);

  useEffect(() => {
    if (activeSubTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, activeSubTab]);

  useEffect(() => {
    if (activeSubTab === 'ai') {
      aiEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [aiMessages.length, streamingText, activeSubTab]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.isPinned && !m.isDeleted),
    [messages]
  );

  const sendHumanMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed || sendingChat) return;

    setSendingChat(true);
    try {
      const res = await apiFetch<{ message: StudyRoomMessageItem }>(
        `/api/study-rooms/${roomId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            content: trimmed,
            messageType: /^https?:\/\//i.test(trimmed) ? 'LINK' : 'CHAT',
            replyToId: replyTo?.id || null,
          }),
        }
      );
      setChatText('');
      setReplyTo(null);
      onSendTyping(false);
      onMessageCreated(res.message);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar el mensaje.', 'error');
    } finally {
      setSendingChat(false);
    }
  };

  const toggleReaction = async (msgId: string, emoji: string) => {
    setEmojiMenuForId(null);
    try {
      const res = await apiFetch<{ reactionsJson: Record<string, string[]> }>(
        `/api/study-rooms/${roomId}/messages/${msgId}/react`,
        {
          method: 'POST',
          body: JSON.stringify({ emoji }),
        }
      );
      onMessageReacted(msgId, res.reactionsJson);
    } catch {
      showToast('No se pudo actualizar la reacción.', 'error');
    }
  };

  const togglePin = async (msgId: string, currentPinned: boolean) => {
    try {
      const res = await apiFetch<{ isPinned: boolean }>(
        `/api/study-rooms/${roomId}/messages/${msgId}/pin`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isPinned: !currentPinned }),
        }
      );
      onMessagePinned(msgId, res.isPinned);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo fijar el mensaje.', 'error');
    }
  };

  const deleteMessage = async (msgId: string) => {
    try {
      await apiFetch(`/api/study-rooms/${roomId}/messages/${msgId}`, { method: 'DELETE' });
      onMessageDeleted(msgId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar el mensaje.', 'error');
    }
  };

  const executeGroupAiPrompt = async (submittedPrompt: string) => {
    const trimmed = submittedPrompt.trim();
    if (!trimmed || aiStreaming) return;

    const controller = new AbortController();
    aiAbortRef.current = controller;
    aiJobIdRef.current = null;
    const idempotencyKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `room-ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    setAiError(null);
    setAiStreaming(true);
    setAiStatusLabel('Validando consulta grupal…');
    setStreamingUserPrompt(trimmed);
    setStreamingText('');
    setAiPrompt('');

    let receivedAnyDelta = false;
    let whiteboardUpdated = false;

    try {
      const headers = await getAuthHeaders(true);
      const res = await fetch(`/api/study-rooms/${roomId}/ai/stream`, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          prompt: trimmed,
          mode: aiIntent,
          intent: aiIntent,
          materialIds: selectedMaterialIds,
          selectedMaterialIds,
          idempotencyKey,
          includeRoomContext: true,
        }),
      });

      if (!res.ok || !res.body) {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
          cycleRenewsAt?: string;
        };
        const err = new Error(errBody.error || 'Error al consultar a MyStudent AI grupal.') as Error & {
          cycleRenewsAt?: string;
        };
        err.cycleRenewsAt = errBody.cycleRenewsAt;
        throw err;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamDone = false;

      const processSseFrame = async (rawEvent: string) => {
        const lines = rawEvent.split(/\r?\n/);
        let eventType = 'message';
        let dataStr = '';
        for (const l of lines) {
          if (l.startsWith('event:')) {
            eventType = l.slice(6).trim();
          } else if (l.startsWith('data:')) {
            dataStr += l.slice(5).trimStart();
          }
        }
        if (!dataStr) {
          dataStr = lines.filter((l) => l.trim().startsWith('{') || l.trim().startsWith('[')).join('\n');
        }
        if (!dataStr) return;

        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(dataStr) as Record<string, unknown>;
        } catch {
          return;
        }

        const evType =
          eventType !== 'message'
            ? eventType
            : String(
                parsed.type ||
                  (parsed.delta !== undefined ? 'delta' : parsed.status !== undefined ? 'status' : parsed.error !== undefined ? 'error' : 'done')
              );
        if (evType === 'status') {
          const st = String(parsed.status || '');
          if (typeof parsed.jobId === 'string' && parsed.jobId) {
            aiJobIdRef.current = parsed.jobId;
          }
          if (st === 'QUEUED') {
            setAiStatusLabel('En cola de sala, procesando enseguida…');
          } else if (st === 'RECOVERING') {
            setAiStatusLabel('Cambiando automáticamente al proveedor de respaldo…');
          } else if (st === 'PROCESSING') {
            setAiStatusLabel('MyStudent AI está respondiendo…');
          } else if (parsed.detail) {
            setAiStatusLabel(String(parsed.detail));
          }
        } else if (evType === 'meta') {
          if (typeof parsed.jobId === 'string' && parsed.jobId) {
            aiJobIdRef.current = parsed.jobId;
          }
          setAiStatusLabel('MyStudent AI está respondiendo…');
        } else if (evType === 'delta' && typeof parsed.delta === 'string' && parsed.delta) {
          receivedAnyDelta = true;
          setStreamingText((prev) => prev + String(parsed.delta));
        } else if (evType === 'whiteboard' || evType === 'whiteboard_delta') {
          whiteboardUpdated = true;
          setStreamingText((prev) => prev || 'Actualizando pizarra grupal con bloques estructurados…');
        } else if (evType === 'error') {
          const err = new Error(
            String(parsed.error || 'Error durante la respuesta de MyStudent AI.')
          ) as Error & { cycleRenewsAt?: string };
          if (typeof parsed.cycleRenewsAt === 'string') {
            err.cycleRenewsAt = parsed.cycleRenewsAt;
          }
          throw err;
        } else if (evType === 'done') {
          streamDone = true;
          if (parsed.whiteboard || whiteboardUpdated) {
            onAiWhiteboardWritten();
            playUiSfx('whiteboardOpen');
            showToast('Pizarra grupal actualizada por MyStudent AI.', 'success');
          } else {
            playUiSfx('aiReady');
          }
          const refreshed = await apiFetch<{ messages: StudyRoomAIMessageItem[] }>(
            `/api/study-rooms/${roomId}/ai/messages`
          );
          for (const m of refreshed.messages || []) {
            onAiMessageAppended(m);
          }
        }
      };

      while (!streamDone) {
        const { done, value } = await reader.read();
        if (done) {
          if (buffer.trim()) {
            await processSseFrame(buffer);
            buffer = '';
          }
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || '';
        for (const rawEvent of events) {
          await processSseFrame(rawEvent);
        }
      }

      if (!streamDone && !controller.signal.aborted) {
        const refreshed = await apiFetch<{ messages: StudyRoomAIMessageItem[] }>(
          `/api/study-rooms/${roomId}/ai/messages`
        );
        for (const m of refreshed.messages || []) {
          onAiMessageAppended(m);
        }
      }
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === 'AbortError';
      if (aborted) {
        showToast('Generación detenida.', 'info');
      } else {
        const errObj = err as Error & { cycleRenewsAt?: string };
        const msg = errObj?.message || 'Error con MyStudent AI.';
        if (!receivedAnyDelta) {
          setAiPrompt((cur) => cur || trimmed);
        }
        setAiError({
          message: msg,
          cycleRenewsAt: errObj?.cycleRenewsAt,
          retryPrompt: trimmed,
        });
        showToast(msg, 'error');
      }
    } finally {
      aiAbortRef.current = null;
      aiJobIdRef.current = null;
      setAiStreaming(false);
      setStreamingUserPrompt('');
      setStreamingText('');
    }
  };

  const sendGroupAiPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeGroupAiPrompt(aiPrompt);
  };

  const cancelGroupAiPrompt = () => {
    aiAbortRef.current?.abort();
    const jobId = aiJobIdRef.current;
    if (jobId) {
      void apiFetch(`/api/ai/jobs/${jobId}/cancel`, { method: 'POST' }).catch(() => {});
    }
  };

  const confirmChallengeProposal = async (msgId: string, proposal: Record<string, unknown>) => {
    setCommittingProposalKey(`chal-${msgId}`);
    try {
      await apiFetch(`/api/study-rooms/${roomId}/challenges`, {
        method: 'POST',
        body: JSON.stringify({
          title: String(proposal.title || 'Reto colaborativo'),
          prompt: String(proposal.prompt || ''),
          subjectTopic: String(proposal.subjectTopic || ''),
          mode: proposal.mode || 'COLLABORATIVE',
          createdByAi: true,
          questionsJson: Array.isArray(proposal.questionsJson) ? proposal.questionsJson : [],
        }),
      });
      setCommittedProposals((prev) => ({ ...prev, [`chal-${msgId}`]: true }));
      onRoomChallengesOrTasksCreated();
      showToast('Reto publicado en la sala.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el reto.', 'error');
    } finally {
      setCommittingProposalKey(null);
    }
  };

  const confirmTasksProposal = async (
    msgId: string,
    tasksArr: Array<{ title: string; description?: string; priority?: string }>
  ) => {
    setCommittingProposalKey(`tasks-${msgId}`);
    try {
      for (const item of tasksArr.slice(0, 6)) {
        await apiFetch(`/api/study-rooms/${roomId}/tasks`, {
          method: 'POST',
          body: JSON.stringify({
            title: item.title,
            description: item.description || '',
            priority: item.priority || 'MEDIUM',
            createdByAi: true,
          }),
        });
      }
      setCommittedProposals((prev) => ({ ...prev, [`tasks-${msgId}`]: true }));
      onRoomChallengesOrTasksCreated();
      showToast('Tareas añadidas a los objetivos de la sala.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron crear las tareas.', 'error');
    } finally {
      setCommittingProposalKey(null);
    }
  };

  const msgMap = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  return (
    <div className="flex flex-col h-full min-h-[460px] rounded-3xl glass-panel overflow-hidden border border-slate-200/80 dark:border-slate-700/80">
      {/* Segmented Header Tabs */}
      <div className="p-2 border-b border-slate-200/70 dark:border-white/10 bg-white/75 dark:bg-slate-950/60 flex gap-1">
        <button
          type="button"
          onClick={() => onSwitchSubTab('chat')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2 min-h-[40px] text-xs font-semibold transition-colors ${
            activeSubTab === 'chat'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Chat de sala</span>
        </button>

        <button
          type="button"
          onClick={() => onSwitchSubTab('ai')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2 min-h-[40px] text-xs font-semibold transition-colors ${
            activeSubTab === 'ai'
              ? 'liquid-btn-primary text-white'
              : 'text-blue-700 dark:text-blue-300 hover:bg-blue-50/70 dark:hover:bg-blue-950/40'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>MyStudent AI grupal</span>
        </button>
      </div>

      {/* TAB 1: GROUP HUMAN CHAT */}
      {activeSubTab === 'chat' && (
        <div className="flex-1 flex flex-col min-h-0">
          {pinnedMessages.length > 0 && (
            <div className="px-3 py-2 border-b border-blue-200/70 dark:border-blue-900/50 bg-blue-50/65 dark:bg-blue-950/30 flex items-center gap-2 text-xs text-blue-900 dark:text-blue-100">
              <Pin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate flex-1">
                <strong className="font-semibold">{pinnedMessages[pinnedMessages.length - 1].senderName}:</strong>{' '}
                {pinnedMessages[pinnedMessages.length - 1].content}
              </span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {hasMoreMessages && (
              <div className="text-center">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={async () => {
                    setLoadingOlder(true);
                    await onLoadOlderMessages();
                    setLoadingOlder(false);
                  }}
                  className="rounded-xl glass-control px-3 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                >
                  {loadingOlder ? 'Cargando mensajes…' : 'Cargar mensajes anteriores'}
                </button>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Aún no hay mensajes en esta sala. Rompe el hielo con tu grupo.
              </div>
            ) : (
              messages.map((m) => {
                if (m.senderType === 'SYSTEM' || m.messageType === 'SYSTEM') {
                  return (
                    <div key={m.id} className="text-center py-1">
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        {m.content}
                      </span>
                    </div>
                  );
                }

                const isOwn = m.senderId === currentUserId;
                const parent = m.replyToId ? msgMap.get(m.replyToId) : null;
                const reactionEntries = Object.entries(m.reactionsJson || {}).filter(
                  ([, users]) => Array.isArray(users) && users.length > 0
                );

                return (
                  <div key={m.id} className="group flex items-start gap-2.5 text-xs">
                    <Avatar name={m.senderName} src={m.senderAvatar} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {m.senderName}
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {new Date(m.createdAt).toLocaleTimeString('es-ES', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {m.isPinned && <Pin className="w-3 h-3 text-blue-600" />}
                        </div>

                        {!m.isDeleted && (
                          <div className="relative flex items-center gap-0.5 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => setReplyTo(m)}
                              title="Responder"
                              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700"
                            >
                              <Reply className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEmojiMenuForId((prev) => (prev === m.id ? null : m.id))
                              }
                              title="Reaccionar"
                              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700"
                            >
                              <SmilePlus className="w-3 h-3" />
                            </button>
                            {isHostOrMod && (
                              <button
                                type="button"
                                onClick={() => void togglePin(m.id, m.isPinned)}
                                title={m.isPinned ? 'Desfijar' : 'Fijar'}
                                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-blue-600"
                              >
                                <Pin className="w-3 h-3" />
                              </button>
                            )}
                            {(isOwn || isHostOrMod) && (
                              <button
                                type="button"
                                onClick={() => void deleteMessage(m.id)}
                                title="Eliminar"
                                className="p-1 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                            {!isOwn && (
                              <button
                                type="button"
                                onClick={() => onReportMessage(m.id, m.content.slice(0, 80))}
                                title="Reportar mensaje"
                                className="p-1 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950/30 text-slate-400 hover:text-amber-600"
                              >
                                <Flag className="w-3 h-3" />
                              </button>
                            )}

                            {emojiMenuForId === m.id && (
                              <div className="absolute right-0 top-6 z-20 flex items-center gap-1 rounded-xl glass-floating px-2 py-1 shadow-lg">
                                {QUICK_EMOJIS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => void toggleReaction(m.id, em)}
                                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-sm"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {parent && !parent.isDeleted && (
                        <div className="mt-1 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 px-2.5 py-1 text-[11px] text-slate-500 truncate">
                          ↩ {parent.senderName}: {parent.content}
                        </div>
                      )}

                      <p
                        className={`mt-0.5 leading-relaxed whitespace-pre-wrap break-words ${
                          m.isDeleted
                            ? 'italic text-slate-400'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {m.content}
                      </p>

                      {reactionEntries.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {reactionEntries.map(([em, users]) => {
                            const reacted = users.includes(currentUserId);
                            return (
                              <button
                                key={em}
                                type="button"
                                onClick={() => void toggleReaction(m.id, em)}
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] tabular-nums border ${
                                  reacted
                                    ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-200'
                                    : 'border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900'
                                }`}
                              >
                                <span>{em}</span>
                                <span>{users.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {typingUsers.length > 0 && (
            <div className="px-3 py-1 text-[11px] text-slate-400 truncate">
              {typingUsers.map((t) => t.displayName).join(', ')} está escribiendo…
            </div>
          )}

          {replyTo && (
            <div className="px-3 py-1.5 border-t border-slate-200/70 dark:border-white/10 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate text-slate-500">
                Respondiendo a <strong>{replyTo.senderName}</strong>: {replyTo.content}
              </span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="p-0.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <form
            onSubmit={sendHumanMessage}
            className="p-2.5 border-t border-slate-200/70 dark:border-white/10 bg-white/75 dark:bg-slate-950/60 flex items-center gap-2"
          >
            <input
              type="text"
              value={chatText}
              onChange={(e) => {
                setChatText(e.target.value);
                onSendTyping(e.target.value.trim().length > 0);
              }}
              placeholder="Escribe al grupo o pega un enlace..."
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 min-h-[44px] text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            <button
              type="submit"
              disabled={sendingChat || !chatText.trim()}
              aria-label="Enviar mensaje"
              className="liquid-btn-primary rounded-xl p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center disabled:opacity-45"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: GROUP MYSTUDENT AI */}
      {activeSubTab === 'ai' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Room Isolation Notice */}
          <div className="px-3 py-2 border-b border-blue-200/60 dark:border-blue-900/40 bg-blue-50/55 dark:bg-blue-950/30 flex items-center gap-2 text-[11px] text-blue-900 dark:text-blue-200">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>
              IA compartida y aislada: solo usa los materiales, pizarra, chat y retos de esta sala.
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {aiMessages.length === 0 && !aiStreaming ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Conversación única compartida con MyStudent AI
                </p>
                <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                  Todo el grupo ve las respuestas aquí. Pide explicaciones paso a paso en la pizarra, resúmenes o retos para practicar juntos.
                </p>
              </div>
            ) : (
              aiMessages.map((msg) => {
                const payload = msg.structuredPayload || null;
                const payloadType = payload ? String(payload.type || payload.kind || '') : '';
                const rawChallengeProposal = payload?.proposal || payload?.draft;
                const chalProposal =
                  payloadType === 'CHALLENGE_PROPOSAL' && rawChallengeProposal && typeof rawChallengeProposal === 'object'
                    ? (rawChallengeProposal as Record<string, unknown>)
                    : null;
                const tasksProposal =
                  payloadType === 'TASKS_PROPOSAL' && Array.isArray(payload?.tasks)
                    ? (payload.tasks as Array<{ title: string; description?: string; priority?: string }>)
                    : null;

                return (
                  <div
                    key={msg.id}
                    className={`rounded-2xl p-3 text-xs space-y-2 ${
                      msg.role === 'user'
                        ? 'bg-slate-100/90 dark:bg-slate-800/80 ml-4'
                        : 'bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200/70 dark:border-blue-800/40 mr-2'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                        {msg.role === 'assistant' && (
                          <Sparkles className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        )}
                        <span>{msg.role === 'assistant' ? 'MyStudent AI' : msg.authorName}</span>
                      </span>
                      <span className="tabular-nums">
                        {new Date(msg.createdAt).toLocaleTimeString('es-ES', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {msg.attachmentNames?.length > 0 && (
                      <div className="flex flex-wrap gap-1 text-[10px] text-blue-700 dark:text-blue-300">
                        {msg.attachmentNames.map((n) => (
                          <span key={n} className="inline-flex items-center gap-1">
                            <Paperclip className="w-2.5 h-2.5" />
                            {n}
                          </span>
                        ))}
                      </div>
                    )}

                    {msg.role === 'assistant' ? (
                      <RichMathProse text={msg.content} className="text-xs" />
                    ) : (
                      <p className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap">{msg.content}</p>
                    )}

                    {chalProposal && allowChallenges && (
                      <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-white/85 dark:bg-slate-900 p-2.5 space-y-2">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          Propuesta de reto: {String(chalProposal.title || 'Ejercicio grupal')}
                        </p>
                        {committedProposals[`chal-${msg.id}`] ? (
                          <p className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Publicado en la pestaña Retos</span>
                          </p>
                        ) : (
                          <button
                            type="button"
                            disabled={committingProposalKey === `chal-${msg.id}`}
                            onClick={() => void confirmChallengeProposal(msg.id, chalProposal)}
                            className="liquid-btn-primary rounded-lg px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                          >
                            {committingProposalKey === `chal-${msg.id}`
                              ? 'Publicando…'
                              : 'Confirmar y lanzar reto en la sala'}
                          </button>
                        )}
                      </div>
                    )}

                    {tasksProposal && tasksProposal.length > 0 && (
                      <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-white/85 dark:bg-slate-900 p-2.5 space-y-2">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          Plan de objetivos sugerido ({tasksProposal.length} tareas)
                        </p>
                        <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                          {tasksProposal.map((t, i) => (
                            <li key={i}>• {t.title}</li>
                          ))}
                        </ul>
                        {committedProposals[`tasks-${msg.id}`] ? (
                          <p className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Tareas creadas en la sala</span>
                          </p>
                        ) : (
                          <button
                            type="button"
                            disabled={committingProposalKey === `tasks-${msg.id}`}
                            onClick={() => void confirmTasksProposal(msg.id, tasksProposal)}
                            className="liquid-btn-primary rounded-lg px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                          >
                            {committingProposalKey === `tasks-${msg.id}`
                              ? 'Guardando…'
                              : 'Confirmar y añadir a objetivos'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {aiStreaming && (
              <>
                {streamingUserPrompt && !aiMessages.some((m) => m.role === 'user' && m.content === streamingUserPrompt) && (
                  <div className="rounded-2xl p-3 text-xs bg-slate-100/90 dark:bg-slate-800/80 ml-4">
                    <p className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap">{streamingUserPrompt}</p>
                  </div>
                )}
                <div className="rounded-2xl p-3 text-xs bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/40 mr-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{aiStatusLabel}</span>
                    </span>
                    <button
                      type="button"
                      onClick={cancelGroupAiPrompt}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/80 dark:bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:text-red-600"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" />
                      <span>Detener</span>
                    </button>
                  </div>
                  {streamingText && <RichMathProse text={streamingText} className="text-xs" />}
                </div>
              </>
            )}

            {!aiStreaming && (peerAiStatus || peerAiStreamingText) && (
              <div className="rounded-2xl p-3 text-xs bg-blue-50/50 dark:bg-blue-950/25 border border-blue-200/60 dark:border-blue-800/40 mr-2 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    {peerAiStatus?.requesterName
                      ? `MyStudent AI respondiendo a ${peerAiStatus.requesterName}…`
                      : 'MyStudent AI está respondiendo al grupo…'}
                  </span>
                </div>
                {peerAiStreamingText && <RichMathProse text={peerAiStreamingText} className="text-xs" />}
              </div>
            )}

            {aiError && !aiStreaming && (
              <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-200 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                  <div className="space-y-1 flex-1">
                    <p className="font-semibold">{aiError.message}</p>
                    {aiError.cycleRenewsAt && (
                      <p className="text-[11px] text-red-700/80 dark:text-red-300/80">
                        Renovación del ciclo:{' '}
                        {new Date(aiError.cycleRenewsAt).toLocaleDateString('es-ES', {
                          day: 'numeric',
                          month: 'long',
                        })}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void executeGroupAiPrompt(aiError.retryPrompt)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-50"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Reintentar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiError(null)}
                    className="text-[11px] text-slate-500 hover:underline"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )}

            <div ref={aiEndRef} />
          </div>

          {/* Group AI Composer */}
          <form
            onSubmit={sendGroupAiPrompt}
            className="p-2.5 border-t border-slate-200/70 dark:border-white/10 bg-white/75 dark:bg-slate-950/60 space-y-2"
          >
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'TUTOR', label: 'Tutor', icon: <Sparkles className="w-3 h-3" /> },
                  { id: 'WHITEBOARD', label: 'Pizarra', icon: <Presentation className="w-3 h-3" /> },
                  { id: 'SUMMARY', label: 'Resumir', icon: null },
                  ...(allowChallenges ? [{ id: 'PROPOSE_CHALLENGE', label: 'Proponer reto', icon: null }] : []),
                  { id: 'PROPOSE_TASKS', label: 'Sugerir tareas', icon: null },
                ] as Array<{ id: AIIntent; label: string; icon: React.ReactNode }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAiIntent(m.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                    aiIntent === m.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            {materials.length > 0 && (
              <div className="flex items-center gap-1.5">
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedMaterialIds((prev) => Array.from(new Set([...prev, e.target.value])));
                    }
                  }}
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                >
                  <option value="">
                    + Vincular material de la sala ({selectedMaterialIds.length})
                  </option>
                  {materials.map((mat) => (
                    <option key={mat.id} value={mat.id}>
                      {mat.title || mat.fileName}
                    </option>
                  ))}
                </select>
                {selectedMaterialIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedMaterialIds([])}
                    className="text-[11px] text-red-600 hover:underline whitespace-nowrap"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder={
                  aiIntent === 'WHITEBOARD'
                    ? '¿Qué quieres que explique en la pizarra grupal?'
                    : 'Pregunta a MyStudent AI para todo el grupo...'
                }
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 min-h-[44px] text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              <button
                type="submit"
                disabled={aiStreaming || !aiPrompt.trim()}
                aria-label="Consultar a MyStudent AI"
                className="liquid-btn-primary rounded-xl p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center disabled:opacity-45"
              >
                {aiStreaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
