import { useEffect, useState } from 'react';
import { Check, Crown, Flag, SkipForward, Sparkles } from 'lucide-react';
import { PartyAvatar2D } from '../PartyAvatar2D.tsx';
import type { PartyPlayerSummary, PartyRoundPublicView } from '../../../types/party.ts';

interface MostLikelyGameProps {
  round: PartyRoundPublicView;
  players: PartyPlayerSummary[];
  myUserId: string;
  isSpectator: boolean;
  onAction: (action: Record<string, unknown>) => Promise<void>;
  onReportPrompt: (promptId: string) => Promise<void>;
}

export function MostLikelyGame({
  round,
  players,
  myUserId,
  isSpectator,
  onAction,
  onReportPrompt,
}: MostLikelyGameProps) {
  const st = round.mostLikelyState;
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSubmitting(false);
  }, [round.roundId]);

  if (!st) return null;

  const hasVoted = st.votesCastUserIds.includes(myUserId);
  const totalVotes = st.reveal
    ? Object.values(st.reveal.voteCounts).reduce((acc, v) => acc + v, 0)
    : st.votesCastUserIds.length;

  const submitGuarded = async (action: Record<string, unknown>) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onAction(action);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Prompt Card */}
      <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-3 border border-violet-200/70 dark:border-violet-800/50">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-violet-600 dark:text-violet-400">
            Quién es Más Probable · {st.category}
          </span>
          <div className="flex items-center gap-2">
            {!isSpectator && round.status === 'ACTIVE' && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitGuarded({ type: 'MOST_LIKELY_SKIP' })}
                className="ms-surface-inset rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 disabled:opacity-50"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Saltar ({st.skipVoteUserIds.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void onReportPrompt(st.promptId)}
              className="ms-surface-inset rounded-xl px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-slate-500 hover:text-rose-600 inline-flex items-center gap-1"
              title="Reportar pregunta"
            >
              <Flag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reportar</span>
            </button>
          </div>
        </div>

        <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-snug">
          {st.promptText}
        </h3>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          <span>
            <strong className="text-slate-800 dark:text-slate-200">{st.votesCastUserIds.length}</strong>/{players.length} votos secretos emitidos
          </span>
        </div>
      </div>

      {/* Voting or Animated Tally Reveal */}
      {!st.reveal ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {players.map((p) => {
            const pVoted = st.votesCastUserIds.includes(p.userId);
            return (
              <button
                key={p.userId}
                type="button"
                disabled={submitting || hasVoted || isSpectator || round.status !== 'ACTIVE'}
                onClick={() => void submitGuarded({ type: 'MOST_LIKELY_VOTE', targetUserId: p.userId })}
                className="flex flex-col items-center gap-2.5 rounded-3xl ms-surface p-4 hover:border-violet-500 hover:-translate-y-0.5 disabled:opacity-65 disabled:hover:translate-y-0 transition-all min-h-[136px] border border-slate-200/80 dark:border-slate-800 shadow-xs"
              >
                <PartyAvatar2D config={p.avatarConfig} size="md" />
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-full">
                  {p.displayName}
                </span>
                <span
                  className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                    pVoted ? 'text-emerald-600 dark:text-emerald-400' : 'text-violet-600 dark:text-violet-400'
                  }`}
                >
                  {pVoted ? (
                    <>
                      <Check className="w-3 h-3" /> Ya votó
                    </>
                  ) : hasVoted ? (
                    'Esperando...'
                  ) : (
                    'Elegir'
                  )}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="ms-surface rounded-3xl p-5 space-y-3.5 border border-violet-200/70 dark:border-violet-800/50">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {st.reveal.isTie ? 'Resultado: ¡Empate!' : 'Resultado de la votación'}
            </h4>
          </div>
          <div className="space-y-3">
            {[...players]
              .sort(
                (a, b) =>
                  Number(st.reveal?.voteCounts[b.userId] || 0) - Number(st.reveal?.voteCounts[a.userId] || 0)
              )
              .map((p) => {
                const votes = Number(st.reveal?.voteCounts[p.userId] || 0);
                const pct = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
                const isWinner = st.reveal?.winnerIds.includes(p.userId);
                return (
                  <div key={p.userId} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <PartyAvatar2D config={p.avatarConfig} size="xs" />
                        <span
                          className={`font-bold inline-flex items-center gap-1 ${
                            isWinner ? 'text-violet-700 dark:text-violet-300' : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {p.displayName}
                          {isWinner && <Crown className="w-3.5 h-3.5 text-amber-500" />}
                        </span>
                      </div>
                      <span className="font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {votes} voto{votes === 1 ? '' : 's'} ({pct}%)
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isWinner ? 'bg-violet-600 dark:bg-violet-500' : 'bg-sky-400/75'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {hasVoted && !st.reveal && (
        <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5" /> Voto secreto registrado. Se revelará cuando todos voten.
        </p>
      )}
    </div>
  );
}
