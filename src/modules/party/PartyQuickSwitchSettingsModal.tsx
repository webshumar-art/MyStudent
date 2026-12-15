import { useEffect, useState } from 'react';
import { BookOpen, GraduationCap, Keyboard, LayoutGrid, RotateCcw } from 'lucide-react';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import {
  DEFAULT_QUICK_SWITCH_SETTINGS,
  formatKeyboardEventCombo,
  validateQuickSwitchShortcut,
} from './partyQuickSwitchStorage.ts';
import type {
  PartyQuickSwitchSettings,
  QuickSwitchMode,
  QuickSwitchTargetSection,
} from '../../types/party.ts';

interface PartyQuickSwitchSettingsModalProps {
  open: boolean;
  settings: PartyQuickSwitchSettings;
  onClose: () => void;
  onSave: (next: PartyQuickSwitchSettings) => void;
}

export function PartyQuickSwitchSettingsModal({
  open,
  settings,
  onClose,
  onSave,
}: PartyQuickSwitchSettingsModalProps) {
  const [draft, setDraft] = useState<PartyQuickSwitchSettings>(settings);
  const [capturing, setCapturing] = useState(false);
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft({
        ...DEFAULT_QUICK_SWITCH_SETTINGS,
        ...settings,
        mode:
          settings.mode ||
          (settings.neutralPreset === 'review_notes' ? 'review_notes' : 'classroom'),
      });
      setCapturing(false);
      setShortcutError(null);
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open || !capturing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setCapturing(false);
        return;
      }
      const combo = formatKeyboardEventCombo(e);
      if (!combo) return;
      e.preventDefault();
      e.stopPropagation();
      const err = validateQuickSwitchShortcut(combo);
      if (err) {
        setShortcutError(err);
        return;
      }
      setShortcutError(null);
      setDraft((prev) => ({ ...prev, shortcut: combo }));
      setCapturing(false);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, capturing]);

  const handleSave = () => {
    const err = validateQuickSwitchShortcut(draft.shortcut);
    if (err) {
      setShortcutError(err);
      return;
    }
    const mode = draft.mode || 'classroom';
    onSave({
      ...draft,
      mode,
      neutralPreset: mode === 'review_notes' ? 'review_notes' : 'study_summary',
      targetSection: draft.targetSection || 'academic',
      showReturnButton: draft.showReturnButton !== false,
    });
    onClose();
  };

  const activeMode: QuickSwitchMode = draft.mode || 'classroom';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ajustes de Vista rápida (Quick Switch)"
      subtitle="Cambia la pantalla visible en MyStudent Party y Hide & Seek 3D sin salir de la sala ni desconectar la partida."
    >
      <div className="space-y-5">
        <div className="rounded-2xl border border-blue-100/80 dark:border-slate-800 bg-blue-50/40 dark:bg-slate-900/50 p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Al pulsar tu atajo se oculta la vista del juego y se muestra una pantalla académica real con tus propios datos, manteniendo abierta la conexión, el reloj y el audio de la sala.
        </div>

        {/* Shortcut Config */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Atajo de teclado (solo fuera de cuadros de texto)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShortcutError(null);
                setCapturing((c) => !c);
              }}
              className={`flex-1 min-w-[200px] rounded-2xl px-4 py-2.5 min-h-[44px] text-xs font-semibold inline-flex items-center justify-between gap-3 transition-all ${
                capturing
                  ? 'border-2 border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-200'
                  : 'ms-surface-inset text-slate-800 dark:text-slate-100'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{capturing ? 'Pulsa tu nueva combinación...' : 'Combinación actual'}</span>
              </span>
              <kbd className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold">
                {draft.shortcut}
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                setCapturing(false);
                setShortcutError(null);
                setDraft((prev) => ({
                  ...prev,
                  shortcut: DEFAULT_QUICK_SWITCH_SETTINGS.shortcut,
                }));
              }}
              title="Restablecer a Alt+Q"
              className="ms-surface-inset rounded-2xl px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Alt+Q</span>
            </button>
          </div>
          {shortcutError && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{shortcutError}</p>
          )}
        </div>

        {/* Mode Selection */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            ¿Qué quieres abrir al activar Vista rápida?
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {(
              [
                {
                  id: 'classroom',
                  title: 'Modo Classroom realista',
                  desc: 'Tablón, entregas y apuntes reales.',
                  icon: <GraduationCap className="w-4 h-4 text-emerald-600" />,
                },
                {
                  id: 'mystudent_section',
                  title: 'Sección real de MyStudent',
                  desc: 'Tu Inicio, Apuntes, Clases, Horario o Calendario.',
                  icon: <LayoutGrid className="w-4 h-4 text-blue-600" />,
                },
                {
                  id: 'study_summary',
                  title: 'Resumen de enfoque',
                  desc: 'Vista limpia con bloque Pomodoro 25 min.',
                  icon: <BookOpen className="w-4 h-4 text-slate-600" />,
                },
                {
                  id: 'review_notes',
                  title: 'Apuntes de repaso activo',
                  desc: 'Guía compacta de síntesis espaciada.',
                  icon: <BookOpen className="w-4 h-4 text-indigo-600" />,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, mode: opt.id }))}
                className={`text-left rounded-2xl p-3 border transition-all flex items-start gap-2.5 ${
                  activeMode === opt.id
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35'
                    : 'border-slate-200/80 dark:border-slate-800 ms-surface-inset'
                }`}
              >
                <div className="mt-0.5 shrink-0">{opt.icon}</div>
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{opt.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Section Picker when mystudent_section */}
        {activeMode === 'mystudent_section' && (
          <Select
            label="Sección real de MyStudent a mostrar"
            value={draft.targetSection || 'academic'}
            onChange={(val) =>
              setDraft((prev) => ({
                ...prev,
                targetSection: val as QuickSwitchTargetSection,
              }))
            }
            options={[
              { value: 'academic', label: 'Académico (Asignaturas, Tareas y Exámenes)' },
              { value: 'notes', label: 'Apuntes personales' },
              { value: 'classes', label: 'Mis Clases' },
              { value: 'calendar', label: 'Calendario académico' },
              { value: 'schedule', label: 'Horario semanal' },
              { value: 'dashboard', label: 'Inicio (Dashboard principal)' },
            ]}
          />
        )}

        {/* Custom Header / Course Title */}
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Título personalizado del encabezado / aula (opcional)
          </label>
          <input
            type="text"
            value={draft.customHeaderTitle || ''}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, customHeaderTitle: e.target.value }))
            }
            placeholder="Ej: Matemáticas II · Práctica de evaluación"
            className="w-full rounded-2xl ms-surface-inset px-4 py-2.5 text-xs"
          />
        </div>

        {/* Options */}
        <div className="space-y-2.5">
          <label className="flex items-start gap-3 rounded-2xl ms-surface p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.muteVoiceOnSwitch}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, muteVoiceOnSwitch: e.target.checked }))
              }
              className="mt-0.5"
            />
            <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              <strong className="block font-semibold">Silenciar micrófono automáticamente</strong>
              Si estás en el chat de voz de la sala, silencia tu micrófono al activar Vista rápida.
            </span>
          </label>

          <label className="flex items-start gap-3 rounded-2xl ms-surface p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.showReturnButton !== false}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, showReturnButton: e.target.checked }))
              }
              className="mt-0.5"
            />
            <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              <strong className="block font-semibold">Mostrar barra superior discreta de retorno</strong>
              Si se oculta, solo verás un pequeño icono en la esquina inferior izquierda y podrás volver con tu atajo ({draft.shortcut}).
            </span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="ms-surface-inset rounded-2xl px-4 py-2.5 min-h-[42px] text-xs font-semibold text-slate-600 dark:text-slate-300"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="liquid-btn-primary rounded-2xl px-5 py-2.5 min-h-[42px] text-xs font-bold"
          >
            Guardar ajustes
          </button>
        </div>
      </div>
    </Modal>
  );
}
