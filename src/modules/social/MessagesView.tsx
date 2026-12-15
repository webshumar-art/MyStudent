import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Ban, Flag, MessageSquare, Send } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { getSupabaseBrowserClient } from '../../lib/supabase.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Button, Input, Textarea } from '../../components/ui/FormControls.tsx';

interface ConversationSummary {
  id: string;
  type: 'DIRECT' | 'GROUP';
  group: { id: string; name: string; imageUrl: string | null } | null;
  otherUser: { userId: string; username: string; displayName: string; avatarUrl: string | null } | null;
  lastMessage: { content: string; createdAt: string } | null;
  unreadCount: number;
}

interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  createdAt: string;
  senderName: string;
  senderUsername: string;
  senderAvatar: string | null;
}

export function MessagesView({ initialConversationId }: { initialConversationId?: string | null }) {
  const { profile, subscribeRealtime } = useAuth();
  const { showToast } = useToast();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConversationId || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const convChannelRef = useRef<RealtimeChannel | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef<number>(0);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiFetch<{ conversations: ConversationSummary[] }>('/api/social/conversations');
      setConversations(res.conversations);
      if (!activeConvId && initialConversationId) {
        setActiveConvId(initialConversationId);
      } else if (!activeConvId && res.conversations.length > 0) {
        setActiveConvId(res.conversations[0].id);
      }
    } catch {
      showToast('No se pudieron cargar las conversaciones.', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeConvId, initialConversationId, showToast]);

  const loadMessages = useCallback(async (convId: string) => {
    try {
      const res = await apiFetch<{ messages: ChatMessage[] }>(
        `/api/social/conversations/${convId}/messages`
      );
      setMessages(res.messages);
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron cargar los mensajes.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (initialConversationId) setActiveConvId(initialConversationId);
  }, [initialConversationId]);

  useEffect(() => {
    if (activeConvId) {
      loadMessages(activeConvId);
    }
  }, [activeConvId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    const unsub = subscribeRealtime((evt) => {
      if (evt.type === 'message:new') {
        const msg = evt.payload as ChatMessage;
        if (msg.conversationId === activeConvId) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        }
        loadConversations();
      }
    });
    return unsub;
  }, [activeConvId, subscribeRealtime, loadConversations]);

  // Direct Supabase Realtime conversation channel (Free Plan Broadcast + typing indicator)
  useEffect(() => {
    setTypingUser(null);
    if (!activeConvId) return;

    let cancelled = false;
    let activeChannel: RealtimeChannel | null = null;

    const joinConvChannel = async () => {
      const sb = await getSupabaseBrowserClient();
      if (!sb || cancelled) return;

      activeChannel = sb
        .channel(`mystudent-conv:${activeConvId}`)
        .on('broadcast', { event: 'mystudent_event' }, ({ payload }) => {
          if (payload && typeof payload === 'object' && 'type' in payload) {
            const evt = payload as { type: string; payload: ChatMessage };
            if (evt.type === 'message:new' && evt.payload?.id) {
              setMessages((prev) =>
                prev.some((m) => m.id === evt.payload.id) ? prev : [...prev, evt.payload]
              );
              loadConversations();
            }
          }
        })
        .on('broadcast', { event: 'typing' }, ({ payload }) => {
          const data = payload as { userId?: string; displayName?: string };
          if (data?.userId && data.userId !== profile?.id) {
            setTypingUser(data.displayName || 'Alguien');
            if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
            typingTimeoutRef.current = window.setTimeout(() => setTypingUser(null), 2600);
          }
        })
        .subscribe();

      convChannelRef.current = activeChannel;
    };

    void joinConvChannel();

    return () => {
      cancelled = true;
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      if (activeChannel) {
        convChannelRef.current = null;
        void getSupabaseBrowserClient().then((sb) => {
          if (sb && activeChannel) void sb.removeChannel(activeChannel);
        });
      }
    };
  }, [activeConvId, profile?.id, loadConversations]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConvId || !draft.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiFetch<{ message: ChatMessage }>(
        `/api/social/conversations/${activeConvId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content: draft.trim() }),
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setDraft('');
      loadConversations();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar el mensaje.', 'error');
    } finally {
      setSending(false);
    }
  };

  const activeConv = conversations.find((c) => c.id === activeConvId) || null;

  const blockActiveUser = async () => {
    if (!activeConv?.otherUser) return;
    try {
      await apiFetch('/api/social/blocks', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: activeConv.otherUser.userId }),
      });
      showToast('Usuario bloqueado. Ya no recibirás mensajes suyos.', 'info');
    } catch {
      showToast('No se pudo bloquear al usuario.', 'error');
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv) return;
    try {
      await apiFetch('/api/social/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'CONVERSATION',
          targetId: activeConv.id,
          reason: reportReason,
        }),
      });
      showToast('Conversación reportada al equipo de moderación.', 'success');
      setReportOpen(false);
      setReportReason('');
    } catch {
      showToast('No se pudo enviar el reporte.', 'error');
    }
  };

  if (loading) return <LoadingState rows={4} />;

  if (conversations.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Mensajes
        </h1>
        <EmptyState
          icon={<MessageSquare className="w-5 h-5" />}
          title="Todavía no tienes conversaciones"
          description="Busca compañeros en Comunidad o únete a un grupo de estudio para iniciar una conversación."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ms-text)]">
        Mensajes en tiempo real
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 ms-surface rounded-2xl overflow-hidden lg:h-[calc(100vh-13rem)] min-h-[480px]">
        {/* Left Conversation List */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[var(--ms-border-subtle)] overflow-y-auto max-h-[260px] lg:max-h-none divide-y divide-[var(--ms-border-subtle)]">
          {conversations.map((c) => {
            const title =
              c.type === 'GROUP'
                ? c.group?.name || 'Grupo'
                : c.otherUser?.displayName || 'Estudiante';
            const avatar = c.type === 'GROUP' ? c.group?.imageUrl : c.otherUser?.avatarUrl;
            const active = c.id === activeConvId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveConvId(c.id)}
                className={`w-full text-left p-4 flex items-center gap-3 transition-colors ${
                  active
                    ? 'bg-[rgba(var(--ms-accent-rgb),0.12)]'
                    : 'hover:bg-[rgba(var(--ms-accent-rgb),0.05)]'
                }`}
              >
                <Avatar name={title} src={avatar} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[var(--ms-text)] truncate notranslate" translate="no">
                      {title}
                    </p>
                    {c.unreadCount > 0 && (
                      <span className="font-mono text-xs font-semibold text-[var(--ms-electric)] tabular-nums shrink-0">
                        {c.unreadCount} sin leer
                      </span>
                    )}
                  </div>
                  <p className={`text-xs text-[var(--ms-text-muted)] truncate ${c.lastMessage?.content ? 'notranslate' : ''}`} translate={c.lastMessage?.content ? 'no' : undefined}>
                    {c.lastMessage?.content || 'Sin mensajes aún'}
                  </p>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right Chat Thread */}
        <section className="lg:col-span-8 flex flex-col h-[520px] lg:h-full min-h-0">
          {activeConv ? (
            <>
              <div className="flex items-center justify-between border-b border-[var(--ms-border-subtle)] px-5 py-3.5">
                <div className="flex items-center gap-3">
                  <Avatar
                    name={
                      activeConv.type === 'GROUP'
                        ? activeConv.group?.name || 'Grupo'
                        : activeConv.otherUser?.displayName || 'Estudiante'
                    }
                    src={
                      activeConv.type === 'GROUP'
                        ? activeConv.group?.imageUrl
                        : activeConv.otherUser?.avatarUrl
                    }
                    size="md"
                  />
                  <div>
                    <p className="text-sm font-semibold text-[var(--ms-text)] notranslate" translate="no">
                      {activeConv.type === 'GROUP'
                        ? activeConv.group?.name
                        : activeConv.otherUser?.displayName}
                    </p>
                    <p className="text-xs text-[var(--ms-text-muted)]">
                      {typingUser ? (
                        <>
                          <span className="notranslate" translate="no">{typingUser}</span> está escribiendo...
                        </>
                      ) : activeConv.type === 'GROUP' ? (
                        'Chat de grupo'
                      ) : (
                        <span className="notranslate" translate="no">@{activeConv.otherUser?.username || ''}</span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {activeConv.type === 'DIRECT' && activeConv.otherUser && (
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Ban className="w-3.5 h-3.5" />}
                      onClick={blockActiveUser}
                    >
                      Bloquear
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Flag className="w-3.5 h-3.5" />}
                    onClick={() => setReportOpen(true)}
                  >
                    Reportar
                  </Button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[var(--ms-pearl)]/45">
                {messages.length === 0 ? (
                  <p className="text-center text-xs text-[var(--ms-text-muted)] py-10">
                    Envía el primer mensaje para iniciar la conversación.
                  </p>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderId === profile?.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        {!isMine && (
                          <span className="text-[11px] text-[var(--ms-text-muted)] mb-0.5 px-1 notranslate" translate="no">
                            {m.senderName}
                          </span>
                        )}
                        <div
                          className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm ${
                            isMine
                              ? 'liquid-btn-primary text-white shadow-xs'
                              : 'ms-surface-inset text-[var(--ms-text)]'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words notranslate" translate="no">{m.content}</p>
                        </div>
                        <span className="text-[10px] text-[var(--ms-text-muted)]/80 mt-0.5 px-1 tabular-nums">
                          {new Date(m.createdAt).toLocaleTimeString('es-ES', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="border-t border-[var(--ms-border-subtle)] p-3 flex items-center gap-2 bg-[var(--ms-surface-solid)]/80"
              >
                <div className="flex-1">
                  <Input
                    type="text"
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      const now = Date.now();
                      if (convChannelRef.current && profile && now - lastTypingSentRef.current > 1500) {
                        lastTypingSentRef.current = now;
                        void convChannelRef.current.send({
                          type: 'broadcast',
                          event: 'typing',
                          payload: { userId: profile.id, displayName: profile.displayName },
                        });
                      }
                    }}
                    placeholder="Escribe un mensaje..."
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!draft.trim()}
                  loading={sending}
                  leftIcon={<Send className="w-4 h-4" />}
                >
                  <span className="hidden sm:inline">Enviar</span>
                </Button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-[var(--ms-text-muted)]">
              Selecciona una conversación.
            </div>
          )}
        </section>
      </div>

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="Reportar conversación">
        <form onSubmit={submitReport} className="space-y-4">
          <Textarea
            label="Motivo"
            required
            rows={3}
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            placeholder="Describe el incidente..."
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setReportOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="destructive">
              Reportar
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
