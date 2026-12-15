import React, { useEffect, useState } from 'react';
import { Check, Globe2, HelpCircle, Lock, Send, Trophy } from 'lucide-react';
import { CountryFlagSvg } from './CountryFlagSvg.tsx';
import type { PartyRoundPublicView } from '../../../types/party.ts';

interface ProgressiveGuessGameProps {
  round: PartyRoundPublicView;
  myUserId: string;
  isSpectator: boolean;
  onAction: (action: Record<string, unknown>) => Promise<void>;
}

export function ProgressiveGuessGame({
  round,
  myUserId,
  isSpectator,
  onAction,
}: ProgressiveGuessGameProps) {
  const st = round.progressiveState;
  const [typedGuess, setTypedGuess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setTypedGuess('');
    setSubmitting(false);
  }, [round.roundId]);

  if (!st) return null;

  const isCountry = st.mode === 'GUESS_COUNTRY';
  const hasSolved = st.correctUserIds.includes(myUserId);
  const attemptsUsed = Number(st.attemptCounts[myUserId] || 0);
  const exhausted = attemptsUsed >= 3 || st.answeredUserIds.includes(myUserId);

  const submitAnswer = async (text: string) => {
    if (!text.trim() || submitting || hasSolved || exhausted || isSpectator || round.status !== 'ACTIVE') {
      return;
    }
    setSubmitting(true);
    try {
      await onAction({ type: 'GUESS', guess: text.trim() });
      setTypedGuess('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitAnswer(typedGuess);
  };

  const totalSteps = Math.max(st.maxClues, st.revealedClues.length);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="ms-surface rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {isCountry ? (
            <CountryFlagSvg iso2={st.flagIso2} colors={st.countryColors} />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-800/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Trophy className="w-8 h-8" />
            </div>
          )}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              {isCountry ? 'Adivina el País' : 'Adivina el Jugador'} · Pista {st.clueStep}/{st.maxClues}
            </p>
            <h3 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              {st.reveal ? st.reveal.answer : isCountry ? '¿De qué país es esta bandera?' : '¿Qué futbolista es?'}
            </h3>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/80 px-2 py-0.5 font-bold text-blue-700 dark:text-blue-300">
                +{st.potentialPoints} pts ahora
              </span>
              <span>·</span>
              <span>Intentos: {attemptsUsed}/3</span>
            </div>
          </div>
        </div>

        {isCountry && (
          <Globe2 className="w-6 h-6 text-amber-500/70 hidden sm:block shrink-0" />
        )}
      </div>

      {/* Progressive Clues Stepper + List */}
      <div className="ms-surface rounded-3xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-blue-600" />
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Pistas progresivas
            </h4>
          </div>
          <div className="flex items-center gap-1.5">
            {Array.from({ length: totalSteps }).map((_, i) => (
              <span
                key={i}
                className={`h-2 rounded-full transition-all duration-300 ${
                  i < st.revealedClues.length
                    ? 'w-6 bg-blue-600 dark:bg-blue-400'
                    : 'w-2.5 bg-slate-200 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {Array.from({ length: totalSteps }).map((_, idx) => {
            const clue = st.revealedClues[idx];
            if (!clue) {
              return (
                <div
                  key={`locked-${idx}`}
                  className="rounded-2xl border border-dashed border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 px-4 py-3 flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500"
                >
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Pista {idx + 1} se desbloqueará pronto...</span>
                </div>
              );
            }
            return (
              <div
                key={`${clue.label}-${idx}`}
                className="rounded-2xl border border-blue-200/70 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/70 px-4 py-3 shadow-xs"
              >
                <p className="text-[11px] font-bold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                  Pista {idx + 1} · {clue.label}
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                  {clue.value}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Answer Controls */}
      {round.status === 'ACTIVE' && !isSpectator && (
        <div className="ms-surface rounded-3xl p-5 space-y-4">
          {hasSolved ? (
            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-2">
              <Check className="w-4 h-4" />
              ¡Respuesta correcta! Esperando al resto del grupo.
            </p>
          ) : exhausted ? (
            <p className="text-sm font-semibold text-amber-600 dark:text-amber-400">
              Agotaste tus 3 intentos en esta ronda. Espera la revelación final.
            </p>
          ) : (
            <>
              <form onSubmit={handleFormSubmit} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={typedGuess}
                  onChange={(e) => setTypedGuess(e.target.value)}
                  placeholder={
                    isCountry
                      ? 'Escribe el país (español o inglés)...'
                      : 'Escribe el nombre del futbolista...'
                  }
                  className="flex-1 rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  disabled={submitting || !typedGuess.trim()}
                  className="liquid-btn-primary rounded-2xl px-5 py-2.5 min-h-[44px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enviar respuesta</span>
                </button>
              </form>

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  O elige una de las 4 opciones rápidas
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {st.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={submitting}
                      onClick={() => void submitAnswer(opt)}
                      className="ms-surface-inset rounded-2xl px-4 py-3 min-h-[46px] text-left text-sm font-bold text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:bg-blue-50/90 dark:hover:bg-slate-800 transition-all"
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Full Reveal Card */}
      {st.reveal && (
        <div className="ms-surface rounded-3xl p-5 space-y-2 border border-emerald-300/80 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/25">
          <h4 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
            {st.reveal.answer} · <span className="text-emerald-700 dark:text-emerald-400">{st.reveal.subtitle}</span>
          </h4>
          <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200 list-disc pl-4">
            {st.reveal.facts.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
