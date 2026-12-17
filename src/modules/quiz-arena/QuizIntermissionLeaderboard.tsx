import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Crown,
  Flame,
  Minus,
  Sparkles,
  Timer,
  Trophy,
} from 'lucide-react';
import type { QuizIntermissionLeaderboard as IntermissionData } from '../../types/quizArena.ts';

interface QuizIntermissionLeaderboardProps {
  leaderboard: IntermissionData;
  currentUserId: string;
  timeRemainingSec: number;
  teamMode?: boolean;
  teamsScore?: { TEAM_A: number; TEAM_B: number };
}

function RankDeltaBadge({ delta, previousRank }: { delta: number; previousRank: number | null }) {
  if (previousRank === null) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono text-[var(--ms-text-muted)] tabular-nums">
        <Minus className="w-3 h-3" />
        <span>0</span>
      </span>
    );
  }
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
        <ArrowUp className="w-3 h-3" />
        <span>+{delta}</span>
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums">
        <ArrowDown className="w-3 h-3" />
        <span>{delta}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[11px] font-mono text-[var(--ms-text-muted)] tabular-nums">
      <Minus className="w-3 h-3" />
      <span>0</span>
    </span>
  );
}

export const QuizIntermissionLeaderboard: React.FC<QuizIntermissionLeaderboardProps> = ({
  leaderboard,
  currentUserId,
  timeRemainingSec,
  teamMode = false,
  teamsScore = { TEAM_A: 0, TEAM_B: 0 },
}) => {
  const topThree = leaderboard.entries.slice(0, 3);
  const secondsLeft = Math.max(0, Math.ceil(timeRemainingSec));

  return (
    <div className="w-full max-w-4xl mx-auto flex flex-col gap-5 select-none">
      {/* Header Status & Countdown */}
      <div className="rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-950 text-white border border-indigo-800/50 shadow-xl relative overflow-hidden">
        <div className="absolute -right-14 -top-14 w-52 h-52 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono text-indigo-300 uppercase tracking-wider">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span>
                Clasificación provisional · Ronda {leaderboard.roundIndex + 1} de {leaderboard.totalRounds}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
              {leaderboard.personalMessage}
            </h2>
          </div>

          <div className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/10 border border-white/20 font-mono text-sm font-bold text-indigo-200 tabular-nums whitespace-nowrap">
            <Timer className="w-4 h-4 text-amber-300" />
            <span>Siguiente pregunta en {secondsLeft}s</span>
          </div>
        </div>

        {teamMode && (
          <div className="relative z-10 mt-4 pt-4 border-t border-white/10 grid grid-cols-2 gap-3 text-xs font-mono">
            <div className="rounded-2xl bg-blue-500/20 border border-blue-400/30 px-4 py-2.5 flex items-center justify-between">
              <span className="font-sans font-semibold text-blue-100">Equipo Azul</span>
              <span className="text-base font-black text-white tabular-nums">
                {teamsScore.TEAM_A.toLocaleString('es-ES')} pts
              </span>
            </div>
            <div className="rounded-2xl bg-amber-500/20 border border-amber-400/30 px-4 py-2.5 flex items-center justify-between">
              <span className="font-sans font-semibold text-amber-100">Equipo Naranja</span>
              <span className="text-base font-black text-white tabular-nums">
                {teamsScore.TEAM_B.toLocaleString('es-ES')} pts
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Top 3 Spotlight Cards */}
      {topThree.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {topThree.map((entry) => {
            const isMe = entry.userId === currentUserId;
            const isFirst = entry.rank === 1;
            return (
              <div
                key={entry.userId}
                className={`rounded-2xl p-4 border transition-all flex flex-col justify-between gap-3 ${
                  isFirst
                    ? 'bg-gradient-to-br from-amber-500/15 via-white/90 to-indigo-500/10 dark:from-amber-500/20 dark:via-slate-900/90 dark:to-indigo-500/15 border-amber-400/60 shadow-lg'
                    : isMe
                    ? 'ms-surface border-[var(--ms-electric)] ring-1 ring-[var(--ms-electric)]/30 shadow-md'
                    : 'ms-surface border-[var(--ms-border)] shadow-sm'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white text-sm shadow-sm shrink-0 relative overflow-hidden"
                      style={{ backgroundColor: entry.avatarColor || '#6366f1' }}
                    >
                      {entry.avatarUrl ? (
                        <img
                          src={entry.avatarUrl}
                          alt={entry.displayName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        entry.displayName.slice(0, 2).toUpperCase()
                      )}
                      {isFirst && (
                        <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-400 text-slate-900 flex items-center justify-center">
                          <Crown className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm text-[var(--ms-text)] truncate">
                          {entry.displayName}
                        </span>
                        {isMe && (
                          <span className="text-[10px] font-mono font-bold text-[var(--ms-electric)]">
                            (Tú)
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-[var(--ms-text-muted)]">
                        <span className="font-mono font-semibold tabular-nums">#{entry.rank}</span>
                        <RankDeltaBadge delta={entry.rankDelta} previousRank={entry.previousRank} />
                        {entry.streak >= 2 && (
                          <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-mono font-bold">
                            <Flame className="w-3 h-3" />
                            x{entry.streak}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-end justify-between pt-2 border-t border-[var(--ms-border)]">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--ms-text-muted)] font-mono">
                      Puntuación
                    </div>
                    <div className="text-lg font-black font-mono text-[var(--ms-text)] tabular-nums">
                      {entry.score.toLocaleString('es-ES')}
                    </div>
                  </div>
                  {entry.roundPoints > 0 ? (
                    <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      +{entry.roundPoints.toLocaleString('es-ES')} ronda
                    </span>
                  ) : (
                    <span className="text-[11px] font-mono text-[var(--ms-text-muted)] tabular-nums">
                      +0 ronda
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Leaderboard Table */}
      <div className="rounded-3xl ms-surface border border-[var(--ms-border)] shadow-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--ms-border)] flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--ms-text-muted)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
            <span>Tabla general ({leaderboard.entries.length} jugadores)</span>
          </div>
          <span className="text-xs font-mono text-[var(--ms-text-muted)]">
            Diferencia respecto al rival superior
          </span>
        </div>

        <div className="divide-y divide-[var(--ms-border)]">
          {leaderboard.entries.map((entry) => {
            const isMe = entry.userId === currentUserId;
            return (
              <div
                key={entry.userId}
                className={`px-5 py-3 flex items-center justify-between gap-3 transition-colors ${
                  isMe ? 'bg-[rgba(var(--ms-accent-rgb),0.10)]' : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 shrink-0 flex flex-col items-center">
                    <span
                      className={`text-sm font-black font-mono tabular-nums ${
                        entry.rank === 1
                          ? 'text-amber-500'
                          : entry.rank === 2
                          ? 'text-slate-400'
                          : entry.rank === 3
                          ? 'text-amber-700 dark:text-amber-500'
                          : 'text-[var(--ms-text-muted)]'
                      }`}
                    >
                      #{entry.rank}
                    </span>
                    <RankDeltaBadge delta={entry.rankDelta} previousRank={entry.previousRank} />
                  </div>

                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-white text-xs shrink-0 overflow-hidden"
                    style={{ backgroundColor: entry.avatarColor || '#6366f1' }}
                  >
                    {entry.avatarUrl ? (
                      <img src={entry.avatarUrl} alt={entry.displayName} className="w-full h-full object-cover" />
                    ) : (
                      entry.displayName.slice(0, 2).toUpperCase()
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-sm text-[var(--ms-text)] truncate">
                        {entry.displayName}
                      </span>
                      {isMe && (
                        <span className="text-[11px] font-mono font-bold text-[var(--ms-electric)]">
                          Tú
                        </span>
                      )}
                      {entry.isCustomNickname && (
                        <span
                          className="text-[10px] font-mono text-[var(--ms-text-muted)]"
                          title={`Nombre de cuenta: ${entry.accountDisplayName}`}
                        >
                          · Apodo
                        </span>
                      )}
                      {entry.status === 'ELIMINATED' && (
                        <span className="text-[10px] font-mono text-rose-500">· Eliminado</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--ms-text-muted)] truncate">
                      {entry.aheadPlayerName && entry.gapToAhead > 0
                        ? `A ${entry.gapToAhead.toLocaleString('es-ES')} pts de ${entry.aheadPlayerName}`
                        : entry.rank === 1
                        ? 'En cabeza de la clasificación'
                        : `${entry.correctCount} aciertos`}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 font-mono">
                  <div className="text-sm sm:text-base font-extrabold text-[var(--ms-text)] tabular-nums">
                    {entry.score.toLocaleString('es-ES')} pts
                  </div>
                  <div
                    className={`text-[11px] tabular-nums ${
                      entry.roundPoints > 0
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-[var(--ms-text-muted)]'
                    }`}
                  >
                    {entry.roundPoints > 0 ? `+${entry.roundPoints.toLocaleString('es-ES')}` : '+0'} esta ronda
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
