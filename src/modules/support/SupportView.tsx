import React, { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, Plus, Send } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';

interface TicketSummary {
  id: string;
  userId: string;
  subject: string;
  category: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

interface TicketMessage {
  id: string;
  senderId: string;
  body: string;
  isInternalNote: boolean;
  createdAt: string;
  senderName: string;
  senderRole: string;
}

const CATEGORY_LABEL: Record<string, string> = {
  ACCOUNT: 'Cuenta',
  ACADEMIC: 'Módulo académico',
  SOCIAL: 'Comunidad y mensajes',
  BUG: 'Error técnico',
  MODERATION: 'Moderación',
  OTHER: 'Otro',
};

const STATUS_LABEL: Record<string, string> = {
  OPEN: 'Abierto',
  IN_REVIEW: 'En revisión',
  AWAITING_REPLY: 'Esperando tu respuesta',
  RESOLVED: 'Resuelto',
  CLOSED: 'Cerrado',
};

export function SupportView() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<TicketSummary | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('ACCOUNT');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reply, setReply] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const loadTickets = useCallback(async () => {
    try {
      const res = await apiFetch<{ tickets: TicketSummary[] }>('/api/support');
      setTickets(res.tickets);
    } catch {
      showToast('No se pudieron cargar tus tickets de soporte.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const openTicket = useCallback(
    async (ticketId: string) => {
      setLoadingThread(true);
      try {
        const res = await apiFetch<{ ticket: TicketSummary; messages: TicketMessage[] }>(
          `/api/support/${ticketId}`
        );
        setSelectedTicket(res.ticket);
        setMessages(res.messages);
      } catch {
        showToast('No se pudo abrir la conversación del ticket.', 'error');
      } finally {
        setLoadingThread(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ticket: TicketSummary }>('/api/support', {
        method: 'POST',
        body: JSON.stringify({ subject: subject.trim(), category, body: body.trim() }),
      });
      showToast('Ticket enviado correctamente.', 'success');
      setSubject('');
      setBody('');
      setCreateOpen(false);
      await loadTickets();
      await openTicket(res.ticket.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el ticket.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !reply.trim()) return;
    setSendingReply(true);
    try {
      await apiFetch(`/api/support/${selectedTicket.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: reply.trim() }),
      });
      setReply('');
      await openTicket(selectedTicket.id);
      await loadTickets();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar el mensaje.', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  if (loading) {
    return <LoadingState rows={4} label="Cargando centro de soporte" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Ayuda y Soporte
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Envía dudas técnicas, incidencias de cuenta o reportes y sigue su estado aquí.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Nuevo ticket</span>
        </button>
      </div>

      {tickets.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8">
          <EmptyState
            icon={<LifeBuoy className="w-6 h-6" />}
            title="No tienes tickets abiertos"
            description="Si encuentras un problema o necesitas asistencia con tu cuenta, abre una consulta con el equipo de MyStudent."
            actionLabel="Crear ticket de soporte"
            onAction={() => setCreateOpen(true)}
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Ticket list */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Mis consultas ({tickets.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
              {tickets.map((t) => {
                const active = selectedTicket?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openTicket(t.id)}
                    className={`w-full text-left px-5 py-4 transition-colors ${
                      active
                        ? 'bg-blue-50/60 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {t.subject}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {CATEGORY_LABEL[t.category] || t.category} · {STATUS_LABEL[t.status] || t.status}
                      </span>
                      <span className="tabular-nums shrink-0">
                        {new Date(t.updatedAt).toLocaleDateString('es-ES', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Ticket conversation */}
          <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-[460px]">
            {!selectedTicket ? (
              <div className="flex-1 flex items-center justify-center p-8">
                <EmptyState
                  icon={<LifeBuoy className="w-5 h-5" />}
                  title="Selecciona una consulta"
                  description="Elige un ticket de la izquierda para ver las respuestas y añadir comentarios."
                />
              </div>
            ) : loadingThread ? (
              <div className="p-6">
                <LoadingState rows={3} label="Cargando mensajes del ticket" />
              </div>
            ) : (
              <>
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {selectedTicket.subject}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {CATEGORY_LABEL[selectedTicket.category] || selectedTicket.category} ·{' '}
                    {STATUS_LABEL[selectedTicket.status] || selectedTicket.status}
                  </p>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-4 max-h-[400px]">
                  {messages.map((m) => {
                    const isMine = m.senderId === profile?.id;
                    return (
                      <div
                        key={m.id}
                        className={`rounded-xl p-4 text-sm ${
                          isMine
                            ? 'bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 ml-6'
                            : 'bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 mr-6'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {m.senderName}
                            {m.senderRole !== 'STUDENT' ? ` · ${m.senderRole}` : ''}
                          </span>
                          <span className="tabular-nums">
                            {new Date(m.createdAt).toLocaleString('es-ES', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-slate-700 dark:text-slate-200">{m.body}</p>
                      </div>
                    );
                  })}
                </div>

                {selectedTicket.status !== 'CLOSED' && (
                  <form
                    onSubmit={handleSendReply}
                    className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2"
                  >
                    <input
                      type="text"
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder="Escribe una respuesta adicional..."
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !reply.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Enviar</span>
                    </button>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nuevo ticket de soporte"
        subtitle="Describe tu incidencia con el mayor detalle posible."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Asunto
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Ej. Problema al subir un archivo en apuntes"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Categoría
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Descripción
            </label>
            <textarea
              required
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Explica qué ocurrió y en qué sección de la plataforma..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? 'Enviando...' : 'Enviar ticket'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
