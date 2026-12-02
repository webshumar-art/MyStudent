import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Lock, Plus, Trash2, Users } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import type { CommunityPoll } from '../../types/mystudent.ts';

interface ScopeItem {
  id: string;
  name: string;
}

export function PollsSection({
  fixedScopeType,
  fixedScopeId,
}: {
  fixedScopeType?: 'GROUP' | 'CLASS';
  fixedScopeId?: string;
}) {
  const { profile, subscribeRealtime } = useAuth();
  const { showToast } = useToast();

  const [polls, setPolls] = useState<CommunityPoll[]>([]);
  const [groups, setGroups] = useState<ScopeItem[]>([]);
  const [classes, setClasses] = useState<ScopeItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedOptions, setSelectedOptions] = useState<Record<string, string[]>>({});
  const [createOpen, setCreateOpen] = useState(false);

  const [scopeType, setScopeType] = useState<'GROUP' | 'CLASS'>(fixedScopeType || 'GROUP');
  const [scopeId, setScopeId] = useState(fixedScopeId || '');
  const [question, setQuestion] = useState('');
  const [optionsText, setOptionsText] = useState<string[]>(['', '']);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [closesAt, setClosesAt] = useState('');

  const loadPolls = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (fixedScopeType) params.set('scopeType', fixedScopeType);
      if (fixedScopeId) params.set('scopeId', fixedScopeId);
      const q = params.toString() ? `?${params.toString()}` : '';
      const res = await apiFetch<{ polls: CommunityPoll[] }>(`/api/community/polls${q}`);
      setPolls(res.polls);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error cargando encuestas.', 'error');
    } finally {
      setLoading(false);
    }
  }, [fixedScopeType, fixedScopeId, showToast]);

  useEffect(() => {
    void loadPolls();
  }, [loadPolls]);

  useEffect(() => {
    if (fixedScopeType && fixedScopeId) {
      setScopeType(fixedScopeType);
      setScopeId(fixedScopeId);
      return;
    }
    Promise.all([
      apiFetch<{ groups: ScopeItem[] }>('/api/social/groups').catch(() => ({ groups: [] })),
      apiFetch<{ classes: ScopeItem[] }>('/api/classes').catch(() => ({ classes: [] })),
    ]).then(([gRes, cRes]) => {
      setGroups(gRes.groups);
      setClasses(cRes.classes);
      if (gRes.groups.length > 0) {
        setScopeType('GROUP');
        setScopeId(gRes.groups[0].id);
      } else if (cRes.classes.length > 0) {
        setScopeType('CLASS');
        setScopeId(cRes.classes[0].id);
      }
    });
  }, [fixedScopeType, fixedScopeId]);

  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === 'community:poll') void loadPolls();
    });
  }, [subscribeRealtime, loadPolls]);

  const handleToggleOption = (poll: CommunityPoll, optId: string) => {
    setSelectedOptions((prev) => {
      const current = prev[poll.id] || [];
      if (!poll.allowMultiple) return { ...prev, [poll.id]: [optId] };
      return {
        ...prev,
        [poll.id]: current.includes(optId)
          ? current.filter((x) => x !== optId)
          : [...current, optId],
      };
    });
  };

  const castVote = async (pollId: string) => {
    const chosen = selectedOptions[pollId] || [];
    if (chosen.length === 0) {
      showToast('Selecciona al menos una opción.', 'info');
      return;
    }
    try {
      await apiFetch(`/api/community/polls/${pollId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ optionIds: chosen }),
      });
      showToast('Voto registrado.', 'success');
      await loadPolls();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo votar.', 'error');
    }
  };

  const closePoll = async (pollId: string) => {
    try {
      await apiFetch(`/api/community/polls/${pollId}/close`, { method: 'PATCH' });
      showToast('Encuesta cerrada.', 'info');
      await loadPolls();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cerrar.', 'error');
    }
  };

  const deletePoll = async (pollId: string) => {
    try {
      await apiFetch(`/api/community/polls/${pollId}`, { method: 'DELETE' });
      showToast('Encuesta eliminada.', 'info');
      await loadPolls();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar.', 'error');
    }
  };

  const createPoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOptions = optionsText.map((o) => o.trim()).filter(Boolean);
    if (cleanedOptions.length < 2) {
      showToast('Introduce al menos 2 opciones.', 'error');
      return;
    }
    try {
      await apiFetch('/api/community/polls', {
        method: 'POST',
        body: JSON.stringify({
          scopeType: fixedScopeType || scopeType,
          groupId: (fixedScopeType || scopeType) === 'GROUP' ? fixedScopeId || scopeId : null,
          classId: (fixedScopeType || scopeType) === 'CLASS' ? fixedScopeId || scopeId : null,
          question: question.trim(),
          options: cleanedOptions,
          isAnonymous,
          allowMultiple,
          closesAt: closesAt ? new Date(closesAt).toISOString() : null,
        }),
      });
      showToast('Encuesta publicada.', 'success');
      setCreateOpen(false);
      setQuestion('');
      setOptionsText(['', '']);
      setClosesAt('');
      await loadPolls();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la encuesta.', 'error');
    }
  };

  const availableScopes = scopeType === 'GROUP' ? groups : classes;
  const canCreate = Boolean(fixedScopeId) || groups.length > 0 || classes.length > 0;

  if (loading) return <LoadingState rows={3} />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Encuestas ({polls.length})
          </h3>
          <p className="text-xs text-slate-500">
            Consulta opiniones y decide fechas o actividades con resultados reales.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva encuesta</span>
          </button>
        )}
      </div>

      {polls.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="w-5 h-5" />}
          title="No hay encuestas activas"
          description={
            canCreate
              ? 'Crea una encuesta para tu grupo o clase.'
              : 'Únete primero a un grupo de estudio o clase para participar en encuestas.'
          }
          actionLabel={canCreate ? 'Crear primera encuesta' : undefined}
          onAction={canCreate ? () => setCreateOpen(true) : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {polls.map((poll) => {
            const hasVoted = poll.myVotes.length > 0;
            const lockedSingleVote = !poll.allowMultiple && hasVoted;
            const canVote = !poll.effectiveClosed && !lockedSingleVote;
            const isOwner = poll.authorId === profile?.id || profile?.role === 'ADMIN';
            const draftSelection = selectedOptions[poll.id] || poll.myVotes;

            return (
              <div
                key={poll.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500 mb-1">
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
                        {poll.scopeType === 'GROUP' ? 'Grupo' : 'Clase'}: {poll.scopeName || 'Comunidad'}
                      </span>
                      {poll.isAnonymous && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 px-2 py-0.5">
                          <Lock className="w-3 h-3" /> Anónima
                        </span>
                      )}
                      {poll.effectiveClosed && (
                        <span className="rounded bg-red-50 dark:bg-red-950/40 text-red-600 px-2 py-0.5">
                          Cerrada
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {poll.question}
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Por {poll.author?.displayName || 'Estudiante'} ·{' '}
                      <span className="font-mono tabular-nums">{poll.participantCount}</span> participantes
                      {poll.closesAt &&
                        ` · Cierra ${new Date(poll.closesAt).toLocaleDateString('es-ES')}`}
                    </p>
                  </div>
                  {isOwner && (
                    <div className="flex items-center gap-1 shrink-0">
                      {!poll.effectiveClosed && (
                        <button
                          type="button"
                          onClick={() => closePoll(poll.id)}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Cerrar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deletePoll(poll.id)}
                        className="rounded-lg p-1 text-slate-400 hover:text-red-600"
                        title="Eliminar encuesta"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {poll.options.map((opt) => {
                    const isPicked = draftSelection.includes(opt.id);
                    const isMySavedVote = poll.myVotes.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!canVote}
                        onClick={() => handleToggleOption(poll, opt.id)}
                        className={`w-full text-left rounded-xl border p-2.5 transition-colors relative overflow-hidden ${
                          isPicked
                            ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                            : 'border-slate-200 dark:border-slate-800'
                        } ${!canVote ? 'cursor-default' : 'hover:border-blue-400'}`}
                      >
                        <div
                          className="absolute inset-y-0 left-0 bg-blue-500/10 dark:bg-blue-500/15 transition-all"
                          style={{ width: `${opt.percentage}%` }}
                        />
                        <div className="relative flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                            {isMySavedVote && <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                            <span>{opt.label}</span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 shrink-0">
                            {opt.votesCount} ({opt.percentage}%)
                          </span>
                        </div>
                        {!poll.isAnonymous && opt.voters.length > 0 && (
                          <div className="relative mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                            <Users className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {opt.voters.map((v) => v.displayName).join(', ')}
                            </span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {canVote && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-400">
                      {poll.allowMultiple
                        ? 'Puedes seleccionar varias opciones'
                        : 'Solo un voto por estudiante'}
                    </span>
                    <button
                      type="button"
                      onClick={() => castVote(poll.id)}
                      className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      {hasVoted ? 'Actualizar voto' : 'Votar'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Nueva encuesta">
        <form onSubmit={createPoll} className="space-y-4">
          {!fixedScopeId && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Ámbito</label>
                <select
                  value={scopeType}
                  onChange={(e) => {
                    const next = e.target.value as 'GROUP' | 'CLASS';
                    setScopeType(next);
                    const list = next === 'GROUP' ? groups : classes;
                    setScopeId(list[0]?.id || '');
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="GROUP" disabled={groups.length === 0}>
                    Grupo de estudio
                  </option>
                  <option value="CLASS" disabled={classes.length === 0}>
                    Clase académica
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Destino</label>
                <select
                  required
                  value={scopeId}
                  onChange={(e) => setScopeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {availableScopes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">Pregunta</label>
            <input
              type="text"
              required
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="¿Qué día preferís hacer la sesión de repaso?"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium">Opciones (2 - 10)</label>
            {optionsText.map((opt, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="text"
                  required={idx < 2}
                  value={opt}
                  onChange={(e) =>
                    setOptionsText((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                  placeholder={`Opción ${idx + 1}`}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm"
                />
                {optionsText.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptionsText((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 text-xs text-red-600"
                  >
                    Quitar
                  </button>
                )}
              </div>
            ))}
            {optionsText.length < 10 && (
              <button
                type="button"
                onClick={() => setOptionsText((prev) => [...prev, ''])}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                + Añadir opción
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
              />
              <span>Votación anónima</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
              <input
                type="checkbox"
                checked={allowMultiple}
                onChange={(e) => setAllowMultiple(e.target.checked)}
              />
              <span>Permitir múltiples opciones</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Fecha de cierre (opcional)</label>
            <input
              type="datetime-local"
              value={closesAt}
              onChange={(e) => setClosesAt(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Publicar encuesta
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
