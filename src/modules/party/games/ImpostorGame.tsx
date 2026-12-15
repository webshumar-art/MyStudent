import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, MessageCircle, Search, Send, ShieldAlert, Sparkles, Users, Vote } from 'lucide-react';
import { PartyAvatar2D } from '../PartyAvatar2D.tsx';
import type { PartyPlayerSummary, PartyRoundPublicView } from '../../../types/party.ts';

interface ImpostorGameProps {
  round: PartyRoundPublicView;
  players: PartyPlayerSummary[];
  myUserId: string;
  isSpectator: boolean;
  onAction: (action: Record<string, unknown>) => Promise<void>;
}

const OUTCOME_LABELS: Record<'CREW_CAUGHT_WIN' | 'IMPOSTOR_WORD_STEAL' | 'IMPOSTOR_ESCAPED', { title: string; tone: string }> = {
  CREW_CAUGHT_WIN: {
    title: '¡La tripulación atrapó al impostor!',
    tone: 'border-emerald-300/80 dark:border-emerald-700/70 bg-emerald-50/70 dark:bg-emerald-950/30',
  },
  IMPOSTOR_WORD_STEAL: {
    title: 'El impostor robó la victoria adivinando la palabra',
    tone: 'border-rose-300/80 dark:border-rose-700/70 bg-rose-50/70 dark:bg-rose-950/30',
  },
  IMPOSTOR_ESCAPED: {
    title: 'El impostor logró escapar sin ser descubierto',
    tone: 'border-amber-300/80 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/30',
  },
};

export function ImpostorGame({
  round,
  players,
  myUserId,
  isSpectator,
  onAction,
}: ImpostorGameProps) {
  const st = round.impostorState;
  const [secretVisible, setSecretVisible] = useState(true);
  const [clueInput, setClueInput] = useState('');
  const [wordGuessInput, setWordGuessInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setClueInput('');
    setWordGuessInput('');
    setSubmitting(false);
  }, [round.roundId, round.phase]);

  if (!st) return null;

  const isImpostor = round.viewerSecret.role === 'IMPOSTOR';
  const myTurn = st.currentTurnUserId === myUserId && round.phase === 'CLUES' && !isSpectator;
  const hasVoted = st.votesCastUserIds.includes(myUserId);
  const requestedEarly = st.earlyVoteUserIds.includes(myUserId);
  const isCaughtImpostor =
    round.phase === 'IMPOSTOR_GUESS' && (st.caughtImpostorIds || []).includes(myUserId);

  const playerMap = new Map(players.map((p) => [p.userId, p]));

  const handleSubmitClue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clueInput.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onAction({ type: 'IMPOSTOR_CLUE', clue: clueInput.trim() });
      setClueInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (targetUserId: string) => {
    if (submitting || hasVoted || isSpectator) return;
    setSubmitting(true);
    try {
      await onAction({ type: 'IMPOSTOR_VOTE', targetUserId });
    } finally {
      setSubmitting(false);
    }
  };

  const handleImpostorGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wordGuessInput.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onAction({ type: 'IMPOSTOR_GUESS_WORD', guess: wordGuessInput.trim() });
      setWordGuessInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const currentTurnIdx = st.currentTurnIndex ?? 0;

  return (
    <div className="space-y-4">
      {/* Secret Role & Word Card */}
      <div
        className={`ms-surface rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 border ${
          !isSpectator && secretVisible && isImpostor
            ? 'border-rose-300/80 dark:border-rose-800/70'
            : 'border-slate-200/70 dark:border-slate-800'
        }`}
      >
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Impostor · Categoría: {st.category} · {st.impostorCount} impostor{st.impostorCount > 1 ? 'es' : ''}
          </p>
          {isSpectator ? (
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Modo espectador · Observando pistas y votación sin acceso a palabras secretas
            </p>
          ) : secretVisible ? (
            isImpostor ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-xs font-extrabold text-rose-700 dark:text-rose-300">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  ERES EL IMPOSTOR
                </span>
                <span className="text-sm text-slate-700 dark:text-slate-200">
                  Pista guía: <strong className="text-slate-900 dark:text-white">{round.viewerSecret.impostorHint || 'Sin pista'}</strong>
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-xl bg-blue-100 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2.5 py-1 text-xs font-bold text-blue-700 dark:text-blue-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  TRIPULANTE
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">Palabra secreta:</span>
                <span className="font-display text-lg sm:text-xl font-extrabold text-blue-700 dark:text-blue-300">
                  {round.viewerSecret.secretWord || '—'}
                </span>
              </div>
            )
          ) : (
            <p className="text-sm font-medium text-slate-500">Información secreta oculta (pulsa Mostrar si estás solo)</p>
          )}
        </div>

        {!isSpectator && (
          <button
            type="button"
            onClick={() => setSecretVisible((v) => !v)}
            className="ms-surface-inset rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
          >
            {secretVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{secretVisible ? 'Ocultar rol' : 'Mostrar rol'}</span>
          </button>
        )}
      </div>

      {/* Phase 1: Turn-based Clue Submission + Turn Order Strip */}
      {round.phase === 'CLUES' && round.status === 'ACTIVE' && (
        <div className="ms-surface rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-blue-600" />
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Vuelta de pistas {st.lap}/{st.maxLaps}
              </h3>
            </div>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Turno actual:{' '}
              <strong className="text-blue-600 dark:text-blue-400">
                {playerMap.get(st.currentTurnUserId || '')?.displayName || 'Jugador'}
              </strong>
            </span>
          </div>

          {/* Turn order visual strip */}
          {st.turnOrder.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {st.turnOrder.map((uid, idx) => {
                const p = playerMap.get(uid);
                const isActive = uid === st.currentTurnUserId;
                const isDone = idx < currentTurnIdx;
                return (
                  <div
                    key={uid}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold border transition-all ${
                      isActive
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 shadow-sm'
                        : isDone
                          ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 text-slate-500'
                    }`}
                  >
                    <PartyAvatar2D config={p?.avatarConfig} size="xs" />
                    <span className="truncate max-w-[90px]">{p?.displayName || 'Jugador'}</span>
                    {isDone && <Check className="w-3 h-3 text-emerald-600 shrink-0" />}
                    {isActive && <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />}
                  </div>
                );
              })}
            </div>
          )}

          {myTurn ? (
            <form onSubmit={handleSubmitClue} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={36}
                value={clueInput}
                onChange={(e) => setClueInput(e.target.value)}
                placeholder="Escribe una pista sutil (sin decir la palabra)..."
                className="flex-1 rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={submitting || !clueInput.trim()}
                className="liquid-btn-primary rounded-2xl px-5 py-2.5 min-h-[44px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar pista</span>
              </button>
            </form>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Esperando la pista de {playerMap.get(st.currentTurnUserId || '')?.displayName || '...'}
            </p>
          )}
        </div>
      )}

      {/* Clues Board */}
      <div className="ms-surface rounded-3xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Search className="w-4 h-4 text-blue-600" />
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Pistas registradas ({st.clues.length})
          </h3>
        </div>
        {st.clues.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Aún no se han enviado pistas en esta ronda.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {st.clues.map((c, idx) => {
              const p = playerMap.get(c.userId);
              return (
                <div
                  key={`${c.userId}-${c.lap}-${idx}`}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/65 px-3.5 py-2.5 shadow-xs"
                >
                  <PartyAvatar2D config={p?.avatarConfig} size="xs" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {p?.displayName || c.displayName} · Vuelta {c.lap}
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      «{c.clue}»
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Phase 2: Debate & Hidden Voting */}
      {round.phase === 'DEBATE' && round.status === 'ACTIVE' && (
        <div className="ms-surface rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Vote className="w-4 h-4 text-blue-600" />
                Debate y votación secreta ({st.votesCastUserIds.length}/{players.length} votos)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Debatid por chat o voz y votad quién creéis que es el impostor.
              </p>
            </div>
            {!isSpectator && !requestedEarly && (
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  if (submitting) return;
                  setSubmitting(true);
                  try {
                    await onAction({ type: 'IMPOSTOR_EARLY_VOTE' });
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="ms-surface-inset rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-blue-700 dark:text-blue-300 disabled:opacity-50"
              >
                Adelantar cierre ({st.earlyVoteUserIds.length})
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {players.map((p) => {
              const voted = st.votesCastUserIds.includes(p.userId);
              return (
                <button
                  key={p.userId}
                  type="button"
                  disabled={hasVoted || isSpectator || submitting}
                  onClick={() => handleVote(p.userId)}
                  className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white/85 dark:bg-slate-900/70 p-3.5 hover:border-blue-500 hover:-translate-y-0.5 disabled:opacity-65 disabled:hover:translate-y-0 transition-all min-h-[120px] shadow-xs"
                >
                  <PartyAvatar2D config={p.avatarConfig} size="sm" />
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-full">
                    {p.displayName}
                  </span>
                  <span
                    className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                      voted ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    {voted ? (
                      <>
                        <Check className="w-3 h-3" /> Ya votó
                      </>
                    ) : hasVoted ? (
                      'Voto oculto'
                    ) : (
                      'Votar sospechoso'
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {hasVoted && (
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" /> Tu voto secreto quedó registrado. Esperando al resto.
            </p>
          )}
        </div>
      )}

      {/* Phase 3: Caught Impostor Last Chance Word Guess */}
      {round.phase === 'IMPOSTOR_GUESS' && round.status === 'ACTIVE' && (
        <div className="ms-surface rounded-3xl p-5 space-y-4 border border-amber-300/80 dark:border-amber-700/70">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            ¡Impostor descubierto! Última oportunidad de robo
          </h3>
          {isCaughtImpostor ? (
            <form onSubmit={handleImpostorGuess} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={wordGuessInput}
                onChange={(e) => setWordGuessInput(e.target.value)}
                placeholder="¿Cuál era la palabra secreta?"
                className="flex-1 rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-sm text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={submitting || !wordGuessInput.trim()}
                className="liquid-btn-primary rounded-2xl px-5 py-2.5 min-h-[44px] text-xs font-semibold"
              >
                Arriesgar palabra
              </button>
            </form>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              El impostor descubierto tiene unos segundos para intentar adivinar la palabra secreta...
            </p>
          )}
        </div>
      )}

      {/* Reveal Summary */}
      {st.reveal && (
        <div className={`ms-surface rounded-3xl p-5 space-y-2.5 border ${OUTCOME_LABELS[st.reveal.outcome].tone}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              {OUTCOME_LABELS[st.reveal.outcome].title}
            </h3>
            <span className="rounded-xl bg-white/80 dark:bg-slate-900/70 px-3 py-1 text-xs font-bold text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/70">
              Palabra: {st.reveal.secretWord}
            </span>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-200">
            Impostor(es):{' '}
            <strong>
              {st.reveal.impostorIds.map((id) => playerMap.get(id)?.displayName || 'Jugador').join(', ')}
            </strong>{' '}
            · Pista del impostor: «{st.reveal.impostorHint}»
          </p>
        </div>
      )}
    </div>
  );
}
