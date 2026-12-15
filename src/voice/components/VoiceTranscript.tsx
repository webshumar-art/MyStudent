import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Send, Sparkles, X } from 'lucide-react';
import { Button, Input } from '../../components/ui/FormControls.tsx';
import type { VoiceTranscriptEntry } from '../VoiceProvider.tsx';
import type { VoiceToolProposal } from '../types.ts';

export function VoiceTranscript({
  entries,
  pendingProposals,
  onSendText,
  onConfirmProposal,
  onDismissProposal,
}: {
  entries: VoiceTranscriptEntry[];
  pendingProposals: VoiceToolProposal[];
  onSendText: (text: string) => void;
  onConfirmProposal: (proposalId: string) => void;
  onDismissProposal: (proposalId: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries.length, pendingProposals.length]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    }).catch(() => {});
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendText(draft.trim());
    setDraft('');
  };

  return (
    <div className="flex flex-col h-full min-h-[220px] max-h-[340px]">
      <div className="flex-1 overflow-y-auto overscroll-contain space-y-2.5 pr-1">
        {entries.length === 0 && pendingProposals.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--ms-border)] ms-surface-inset p-5 text-center space-y-2">
            <Sparkles className="w-5 h-5 text-[var(--ms-electric)] mx-auto" />
            <p className="text-xs font-medium text-[var(--ms-text)]">
              Habla con naturalidad o escribe una pregunta rápida
            </p>
            <p className="text-[11px] text-[var(--ms-text-muted)]">
              Puedes pedir explicaciones paso a paso, repasar exámenes próximos, consultar tareas o practicar idiomas en voz alta.
            </p>
          </div>
        ) : (
          entries.map((entry) => (
            <div
              key={entry.id}
              className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                entry.role === 'user'
                  ? 'ml-8 liquid-btn-primary text-white'
                  : entry.role === 'system'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                  : 'mr-6 ms-surface-inset text-[var(--ms-text)] border border-[var(--ms-border)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <span className="text-[10px] font-semibold opacity-75">
                  {entry.role === 'user'
                    ? 'Tú'
                    : entry.role === 'system'
                    ? 'Acción confirmada'
                    : 'MyStudent Voice'}
                </span>
                {entry.role === 'assistant' && (
                  <button
                    type="button"
                    onClick={() => handleCopy(entry.id, entry.text)}
                    aria-label="Copiar transcripción"
                    className="opacity-65 hover:opacity-100 p-0.5"
                  >
                    {copiedId === entry.id ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                )}
              </div>
              <p className="whitespace-pre-wrap">{entry.text}</p>
            </div>
          ))
        )}

        {pendingProposals.map((prop) => (
          <div
            key={prop.proposalId}
            className="rounded-2xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/90 dark:bg-amber-950/40 p-3 space-y-2 text-xs"
          >
            <p className="font-semibold text-amber-950 dark:text-amber-100">
              Confirmación requerida antes de guardar
            </p>
            <p className="text-amber-800 dark:text-amber-200">{prop.summary}</p>
            <div className="flex items-center gap-2 pt-0.5">
              <Button
                size="sm"
                onClick={() => onConfirmProposal(prop.proposalId)}
                leftIcon={<Check className="w-3.5 h-3.5" />}
              >
                Confirmar
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onDismissProposal(prop.proposalId)}
                leftIcon={<X className="w-3.5 h-3.5" />}
              >
                Cancelar
              </Button>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Quick Text Fallback Input */}
      <form onSubmit={handleSubmit} className="mt-2.5 flex items-center gap-2">
        <Input
          containerClassName="flex-1"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Escribe aquí si prefieres responder sin micrófono..."
        />
        <Button
          type="submit"
          variant="primary"
          disabled={!draft.trim()}
          aria-label="Enviar mensaje de texto"
          className="!px-3"
        >
          <Send className="w-3.5 h-3.5" />
        </Button>
      </form>
    </div>
  );
}
