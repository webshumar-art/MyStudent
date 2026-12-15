import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Flag, ShieldCheck, Sparkles, XCircle } from 'lucide-react';
import { apiFetch } from '../../../lib/api.ts';
import type { PartyRoundPublicView } from '../../../types/party.ts';

interface TruthOrLieGameProps {
  round: PartyRoundPublicView;
  myUserId: string;
  isSpectator: boolean;
  onAction: (action: Record<string, unknown>) => Promise<void>;
  onReportPrompt: (promptRef: string) => Promise<void>;
}

const MODE_LABELS: Record<
  'CURIOSIDADES' | 'CULTURA_GENERAL' | 'SITUACIONES' | 'PERSONAL_SAFE' | 'RAPIDAS',
  string
> = {
  CURIOSIDADES: 'Curiosidades',
  CULTURA_GENERAL: 'Cultura general',
  SITUACIONES: 'Situaciones',
  PERSONAL_SAFE: 'Personal segura',
  RAPIDAS: 'Rápidas',
};

export function TruthOrLieGame({
  round,
  myUserId,
  isSpectator,
  onAction,
  onReportPrompt,
}: TruthOrLieGameProps) {
  const st = round.truthOrLieState;
  const [mode, setMode] = useState<'CURIOSIDADES' | 'CULTURA_GENERAL' | 'SITUACIONES' | 'PERSONAL_SAFE' | 'RAPIDAS'>('CURIOSIDADES');
  const [customStatement, setCustomStatement] = useState('');
  const [customIsTrue, setCustomIsTrue] = useState(true);
  const [presets, setPresets] = useState<Array<{ id: string; mode: string; statement: string; isTrue: boolean }>>([]);
  const [submitting, setSubmitting] = useState(false);

  const isPresenter = Boolean(st && st.presenterId === myUserId);

  useEffect(() => {
    setCustomStatement('');
    setSubmitting(false);
  }, [round.roundId]);

  useEffect(() => {
    if (!isPresenter || round.phase !== 'PRESENTER_SETUP') return;
    void apiFetch<{ prompts: typeof presets }>('/api/party/truth-or-lie/prompts')
      .then((res) => setPresets(res.prompts || []))
      .catch(() => {});
  }, [isPresenter, round.phase]);

  if (!st) return null;

  const hasVoted = st.votesCastUserIds.includes(myUserId);
  const filteredPresets = presets.filter((p) => p.mode === mode);

  const handlePresentCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customStatement.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onAction({
        type: 'TRUTH_OR_LIE_PRESENT',
        mode,
        statement: customStatement.trim(),
        isTrue: customIsTrue,
      });
      setCustomStatement('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUsePreset = async (promptId?: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onAction({
        type: 'TRUTH_OR_LIE_PRESENT',
        mode,
        promptId,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (isTrueChoice: boolean) => {
    if (submitting || hasVoted || isPresenter || isSpectator) return;
    setSubmitting(true);
    try {
      await onAction({ type: 'TRUTH_OR_LIE_VOTE', isTrue: isTrueChoice });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Phase 1: Presenter Choice */}
      {round.phase === 'PRESENTER_SETUP' && round.status === 'ACTIVE' && (
        <div className="ms-surface rounded-3xl p-5 space-y-4 border border-pink-200/70 dark:border-pink-800/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-pink-600 dark:text-pink-400">
                Verdad o Mentira · Presentador: {st.presenterName}
              </p>
              <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                {isPresenter
                  ? 'Elige una afirmación o inventa una para despistar al grupo'
                  : `${st.presenterName} está preparando la afirmación...`}
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              Modo seguro
            </span>
          </div>

          {isPresenter && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(MODE_LABELS) as Array<keyof typeof MODE_LABELS>).map((mKey) => (
                  <button
                    key={mKey}
                    type="button"
                    onClick={() => setMode(mKey)}
                    className={`rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold transition-colors ${
                      mode === mKey
                        ? 'liquid-btn-primary text-white'
                        : 'ms-surface-inset text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {MODE_LABELS[mKey]}
                  </button>
                ))}
              </div>

              {/* Quick Safe Presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Frases listas para jugar
                  </p>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleUsePreset(undefined)}
                    className="ms-surface-inset rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold text-blue-700 dark:text-blue-300 inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Elegir una aleatoria</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredPresets.slice(0, 4).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleUsePreset(p.id)}
                      className="text-left rounded-2xl ms-surface-inset p-3.5 hover:border-blue-400 hover:bg-blue-50/80 dark:hover:bg-slate-800 space-y-1.5 transition-all"
                    >
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                        {p.statement}
                      </p>
                      <span
                        className={`inline-block rounded-lg px-2 py-0.5 text-[10px] font-bold uppercase ${
                          p.isTrue
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        Solución: {p.isTrue ? 'Verdad' : 'Mentira'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Safe Statement */}
              <form onSubmit={handlePresentCustom} className="space-y-3 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  O escribe tu propia afirmación
                </p>
                <input
                  type="text"
                  maxLength={160}
                  value={customStatement}
                  onChange={(e) => setCustomStatement(e.target.value)}
                  placeholder="Ej.: Nunca he viajado en tren de alta velocidad / En clase siempre llevo dos bolígrafos..."
                  className="w-full rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-sm text-slate-900 dark:text-white"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCustomIsTrue(true)}
                      className={`rounded-xl px-4 py-2 min-h-[40px] text-xs font-bold transition-colors ${
                        customIsTrue
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'ms-surface-inset text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Es Verdad
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomIsTrue(false)}
                      className={`rounded-xl px-4 py-2 min-h-[40px] text-xs font-bold transition-colors ${
                        !customIsTrue
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'ms-surface-inset text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Es Mentira
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || !customStatement.trim()}
                    className="liquid-btn-primary rounded-2xl px-5 py-2.5 min-h-[44px] text-xs font-semibold disabled:opacity-50"
                  >
                    Lanzar al grupo
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Phase 2 & 3: Statement + Voting + Reveal */}
      {st.statementText && (
        <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-5 border border-pink-200/70 dark:border-pink-800/50">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-pink-600 dark:text-pink-400">
              {st.presenterName} afirma · {MODE_LABELS[st.selectedMode] || st.selectedMode}
            </span>
            <button
              type="button"
              onClick={() => void onReportPrompt(st.promptId || st.statementText || 'custom')}
              className="ms-surface-inset rounded-xl px-2.5 py-1.5 min-h-[34px] text-xs text-slate-500 hover:text-rose-600 inline-flex items-center gap-1"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Reportar</span>
            </button>
          </div>

          <blockquote className="rounded-2xl bg-white/75 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-snug">
            «{st.statementText}»
          </blockquote>

          {round.phase === 'VOTING' && round.status === 'ACTIVE' && (
            isPresenter ? (
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                Tu afirmación es <strong>{round.viewerSecret.isTrueSecret ? 'VERDAD' : 'MENTIRA'}</strong>. Esperando votos ({st.votesCastUserIds.length})...
              </p>
            ) : isSpectator ? (
              <p className="text-xs text-slate-500">Espectador · Esperando votación.</p>
            ) : hasVoted ? (
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
                <Check className="w-4 h-4" />
                Voto secreto registrado. Esperando revelación...
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleVote(true)}
                  className="rounded-2xl border-2 border-emerald-300 dark:border-emerald-800 bg-emerald-50/90 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 hover:-translate-y-0.5 px-5 py-4 min-h-[60px] flex items-center justify-center gap-2 text-sm font-extrabold text-emerald-700 dark:text-emerald-300 transition-all shadow-xs"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  <span>ES VERDAD</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleVote(false)}
                  className="rounded-2xl border-2 border-rose-300 dark:border-rose-800 bg-rose-50/90 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 hover:-translate-y-0.5 px-5 py-4 min-h-[60px] flex items-center justify-center gap-2 text-sm font-extrabold text-rose-700 dark:text-rose-300 transition-all shadow-xs"
                >
                  <XCircle className="w-5 h-5" />
                  <span>ES MENTIRA</span>
                </button>
              </div>
            )
          )}

          {st.reveal && (
            <div
              className={`rounded-2xl p-4 border space-y-1.5 ${
                st.reveal.isTrue
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/35'
                  : 'border-rose-300 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/35'
              }`}
            >
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                Solución: {st.reveal.isTrue ? 'VERDAD' : 'MENTIRA'} · Engañó a {st.reveal.fooledCount} jugador(es)
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-200">{st.reveal.explanation}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
