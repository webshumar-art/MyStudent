import React, { useEffect, useState } from 'react';
import { Clock, MessageSquareText, Trash2 } from 'lucide-react';
import type { VoiceSessionRecord, VoiceTranscriptMessage } from '../types.ts';

export function VoiceHistory({
  sessions,
  messages,
  loading,
  onLoadHistory,
  onSelectSession,
  onDeleteSession,
}: {
  sessions: VoiceSessionRecord[];
  messages: VoiceTranscriptMessage[];
  loading: boolean;
  onLoadHistory: () => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    onLoadHistory();
  }, [onLoadHistory]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs max-h-[340px]">
      <div className="md:col-span-5 space-y-2 overflow-y-auto max-h-[320px] pr-1">
        {loading && sessions.length === 0 ? (
          <p className="text-slate-500 py-6 text-center">Cargando sesiones de voz...</p>
        ) : sessions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center text-slate-500">
            Aún no tienes sesiones de voz guardadas.
          </div>
        ) : (
          sessions.map((s) => (
            <div
              key={s.id}
              className={`rounded-xl border p-2.5 cursor-pointer transition-colors ${
                selectedId === s.id
                  ? 'border-blue-400 bg-blue-50/70 dark:bg-blue-950/40'
                  : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
              onClick={() => {
                setSelectedId(s.id);
                onSelectSession(s.id);
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {s.voiceName} · {s.language.toUpperCase()}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (selectedId === s.id) setSelectedId(null);
                    onDeleteSession(s.id);
                  }}
                  aria-label="Eliminar sesión"
                  className="text-slate-400 hover:text-rose-600 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(s.startedAt).toLocaleDateString('es-ES')}
                </span>
                <span>{s.turnsCount} turnos</span>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="md:col-span-7 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3 overflow-y-auto max-h-[320px] space-y-2">
        {!selectedId ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 py-8 gap-2">
            <MessageSquareText className="w-5 h-5 text-blue-500" />
            <p>Selecciona una sesión para revisar su transcripción.</p>
          </div>
        ) : loading ? (
          <p className="text-slate-500 py-8 text-center">Cargando transcripción...</p>
        ) : messages.length === 0 ? (
          <p className="text-slate-500 py-8 text-center">
            No se guardaron transcripciones en esta sesión.
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl px-3 py-2 text-xs ${
                m.role === 'user'
                  ? 'bg-blue-600 text-white ml-6'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 mr-4'
              }`}
            >
              <span className="block text-[10px] font-semibold opacity-75 mb-0.5">
                {m.role === 'user' ? 'Tú' : 'Tutor de voz'}
              </span>
              <p className="whitespace-pre-wrap">{m.transcript}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
