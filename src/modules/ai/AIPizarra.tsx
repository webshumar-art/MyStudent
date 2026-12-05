import React, { useEffect, useMemo, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  BookmarkPlus,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Eye,
  FileUp,
  Layers,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { FocusExpandable, FocusTriggerButton } from '../../components/ui/FocusMode.tsx';
import { HomeworkCameraModal } from './HomeworkCameraModal.tsx';
import type {
  AIDocumentItem,
  AIGeneratedMaterialItem,
  AINoteOption,
  AISubjectOption,
  WhiteboardBlock,
  WhiteboardLesson,
} from './types.ts';

export interface AIPizarraProps {
  subjects?: AISubjectOption[];
  documents?: AIDocumentItem[];
  notes?: AINoteOption[];
  initialPrompt?: string;
  initialSubjectId?: string | null;
  /** Controlled lesson prop driven directly by AIWorkspaceView streaming state */
  lesson?: WhiteboardLesson | null;
  /** Legacy alias kept for compatibility */
  externalLesson?: WhiteboardLesson | null;
  materialId?: string | null;
  visibleCount?: number;
  isStreaming?: boolean;
  isAutoPlaying?: boolean;
  fullProcedureMode?: boolean;
  hidePromptComposer?: boolean;
  compact?: boolean;
  onNextStep?: () => void;
  onPrevStep?: () => void;
  onRestart?: () => void;
  onShowAll?: () => void;
  onToggleAutoPlay?: () => void;
  onToggleFullProcedure?: () => void;
  onSelectSavedLesson?: (lesson: WhiteboardLesson, materialId: string | null) => void;
  onOpenCamera?: () => void;
  onClose?: () => void;
  onCreditsChanged?: () => void;
  onAskAboutStep?: (questionPrompt: string, subjectId: string | null) => void;
  onUploadDocument?: (
    file: File,
    subjectId: string | null,
    storageMode?: 'PERMANENT' | 'TEMPORARY'
  ) => Promise<AIDocumentItem | null>;
}

export function KaTeXMath({ latex, displayMode = false }: { latex: string; displayMode?: boolean }) {
  const html = useMemo(() => {
    const clean = String(latex || '')
      .trim()
      .replace(/^\$\$/, '')
      .replace(/\$\$$/, '')
      .trim();
    if (!clean) return '';
    try {
      return katex.renderToString(clean, {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        output: 'html',
      });
    } catch {
      return '';
    }
  }, [latex, displayMode]);

  if (!html) {
    return (
      <code className="font-mono text-sm text-slate-800 dark:text-slate-100 break-words">
        {latex}
      </code>
    );
  }

  return (
    <div
      className={
        displayMode
          ? 'katex-display overflow-x-auto max-w-full py-1'
          : 'inline-block align-middle max-w-full overflow-x-auto'
      }
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function renderInlineFormatting(text: string): React.ReactNode {
  const tokens: Array<{ kind: 'text' | 'inline' | 'display' | 'bold' | 'code'; value: string }> = [];
  const regex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\*\*[^*\n]+?\*\*|`[^`\n]+?`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('$$') && raw.endsWith('$$')) {
      tokens.push({ kind: 'display', value: raw.slice(2, -2) });
    } else if (raw.startsWith('$') && raw.endsWith('$')) {
      tokens.push({ kind: 'inline', value: raw.slice(1, -1) });
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ kind: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ kind: 'code', value: raw.slice(1, -1) });
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', value: text.slice(lastIndex) });
  }

  return tokens.map((part, idx) => {
    if (part.kind === 'display') {
      return <KaTeXMath key={idx} latex={part.value} displayMode />;
    }
    if (part.kind === 'inline') {
      return <KaTeXMath key={idx} latex={part.value} displayMode={false} />;
    }
    if (part.kind === 'bold') {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.value}
        </strong>
      );
    }
    if (part.kind === 'code') {
      return (
        <code
          key={idx}
          className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[12px] font-mono text-blue-700 dark:text-blue-300"
        >
          {part.value}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part.value}</React.Fragment>;
  });
}

/**
 * Renders structured academic prose safely with Markdown headings, lists, bold, and $...$ / $$...$$ KaTeX math.
 */
export function RichMathProse({ text, className = '' }: { text: string; className?: string }) {
  const lines = useMemo(() => String(text || '').split('\n'), [text]);

  return (
    <div className={`space-y-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200 ${className}`}>
      {lines.map((raw, idx) => {
        const line = raw.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="font-display text-sm font-semibold text-slate-900 dark:text-white pt-1">
              {renderInlineFormatting(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="font-display text-base font-semibold text-slate-900 dark:text-white pt-1.5">
              {renderInlineFormatting(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">{renderInlineFormatting(line.slice(2))}</div>
            </div>
          );
        }
        return <div key={idx}>{renderInlineFormatting(line)}</div>;
      })}
    </div>
  );
}

export function InteractiveSVGChart({
  block,
}: {
  block: Extract<WhiteboardBlock, { type: 'chart' }>;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const width = 560;
  const height = 250;
  const padL = 52;
  const padR = 24;
  const padT = 22;
  const padB = 38;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const yValues = block.points.map((p) => p.y);
  const minYRaw = Math.min(...yValues);
  const maxYRaw = Math.max(...yValues);
  const minY = minYRaw === maxYRaw ? minYRaw - 1 : minYRaw - (maxYRaw - minYRaw) * 0.12;
  const maxY = minYRaw === maxYRaw ? maxYRaw + 1 : maxYRaw + (maxYRaw - minYRaw) * 0.12;

  const numericX = block.points.every((p) => typeof p.x === 'number');
  const minX = numericX ? Math.min(...block.points.map((p) => Number(p.x))) : 0;
  const maxX = numericX
    ? Math.max(...block.points.map((p) => Number(p.x)))
    : Math.max(1, block.points.length - 1);

  const coords = block.points.map((p, idx) => {
    const xRatio =
      maxX === minX
        ? idx / Math.max(1, block.points.length - 1)
        : ((numericX ? Number(p.x) : idx) - minX) / (maxX - minX);
    const yRatio = (p.y - minY) / Math.max(0.0001, maxY - minY);
    return {
      cx: padL + xRatio * innerW,
      cy: padT + (1 - yRatio) * innerH,
      point: p,
    };
  });

  const polyline = coords.map((c) => `${c.cx.toFixed(1)},${c.cy.toFixed(1)}`).join(' ');
  const activePoint = activeIdx !== null ? coords[activeIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">{block.title}</p>
        {activePoint ? (
          <span className="text-xs font-mono tabular-nums text-blue-700 dark:text-blue-300">
            {block.xLabel}: {String(activePoint.point.x)} · {block.yLabel}: {activePoint.point.y}
            {activePoint.point.label ? ` (${activePoint.point.label})` : ''}
          </span>
        ) : (
          <span className="text-xs text-slate-400">Pulsa o pasa sobre un punto para ver valores</span>
        )}
      </div>

      <div className="w-full overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white/85 dark:bg-slate-950/75 p-2">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[300px] h-auto select-none">
          {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
            const yPos = padT + t * innerH;
            const yVal = maxY - t * (maxY - minY);
            return (
              <g key={i}>
                <line
                  x1={padL}
                  y1={yPos}
                  x2={width - padR}
                  y2={yPos}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={yPos + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {Number.isInteger(yVal) ? yVal : yVal.toFixed(1)}
                </text>
              </g>
            );
          })}

          <line
            x1={padL}
            y1={padT}
            x2={padL}
            y2={height - padB}
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-600"
            strokeWidth={1.5}
          />
          <line
            x1={padL}
            y1={height - padB}
            x2={width - padR}
            y2={height - padB}
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-600"
            strokeWidth={1.5}
          />

          {block.chartType === 'bar' ? (
            coords.map((c, idx) => {
              const barW = Math.max(12, Math.min(36, innerW / Math.max(2, coords.length * 1.6)));
              const barH = Math.max(2, height - padB - c.cy);
              return (
                <rect
                  key={idx}
                  x={c.cx - barW / 2}
                  y={c.cy}
                  width={barW}
                  height={barH}
                  rx={4}
                  className={`cursor-pointer transition-opacity ${
                    activeIdx === idx
                      ? 'fill-blue-500 opacity-100'
                      : 'fill-blue-600/80 dark:fill-blue-500/75 hover:opacity-100'
                  }`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => setActiveIdx(idx)}
                />
              );
            })
          ) : (
            <>
              {block.chartType !== 'scatter' && (
                <polyline
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={polyline}
                />
              )}
              {coords.map((c, idx) => (
                <g
                  key={idx}
                  className="cursor-pointer"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => setActiveIdx(idx)}
                >
                  <circle
                    cx={c.cx}
                    cy={c.cy}
                    r={activeIdx === idx ? 6.5 : 4.5}
                    className={
                      activeIdx === idx
                        ? 'fill-sky-400 stroke-white dark:stroke-slate-900'
                        : 'fill-blue-600 stroke-white dark:stroke-slate-900'
                    }
                    strokeWidth={2}
                  />
                </g>
              ))}
            </>
          )}

          {coords.map((c, idx) => {
            if (coords.length > 10 && idx % 2 !== 0 && idx !== coords.length - 1) return null;
            return (
              <text
                key={`xl-${idx}`}
                x={c.cx}
                y={height - padB + 16}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
              >
                {String(c.point.x).slice(0, 8)}
              </text>
            );
          })}

          <text
            x={width / 2}
            y={height - 4}
            textAnchor="middle"
            className="fill-slate-500 text-[11px] font-medium"
          >
            {block.xLabel}
          </text>
        </svg>
      </div>
      {block.caption && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{block.caption}</p>
      )}
    </div>
  );
}

export function InteractiveDiagram({
  block,
}: {
  block: Extract<WhiteboardBlock, { type: 'diagram' }>;
}) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(block.nodes[0]?.id || null);
  const selectedNode = block.nodes.find((n) => n.id === selectedNodeId);

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-slate-900 dark:text-white">{block.title}</p>
      <div className="flex flex-wrap items-center gap-2">
        {block.nodes.map((node, idx) => {
          const isSelected = node.id === selectedNodeId;
          const outgoing = block.edges.filter((e) => e.from === node.id);
          return (
            <React.Fragment key={node.id}>
              <button
                type="button"
                onClick={() => setSelectedNodeId(node.id)}
                className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors min-h-[44px] ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100'
                    : 'border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/80 text-slate-800 dark:text-slate-200 hover:border-blue-400'
                }`}
              >
                <span className="text-xs font-semibold block">{node.label}</span>
              </button>
              {idx < block.nodes.length - 1 && (
                <span className="text-xs text-slate-400 px-1" aria-hidden="true">
                  {outgoing[0]?.label ? `— ${outgoing[0].label} →` : '→'}
                </span>
              )}
            </React.Fragment>
          );
        })}
      </div>
      {selectedNode?.detail && (
        <p className="rounded-xl bg-slate-100/85 dark:bg-slate-800/75 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200">
          <span className="font-semibold">{selectedNode.label}: </span>
          {selectedNode.detail}
        </p>
      )}
    </div>
  );
}

export function AIPizarra({
  subjects = [],
  documents = [],
  notes = [],
  initialPrompt = '',
  initialSubjectId = null,
  lesson: controlledLesson,
  externalLesson = null,
  materialId: controlledMaterialId,
  visibleCount: controlledVisibleCount,
  isStreaming = false,
  isAutoPlaying: controlledAutoPlaying,
  fullProcedureMode: controlledFullProcedureMode,
  hidePromptComposer = false,
  compact = false,
  onNextStep,
  onPrevStep,
  onRestart,
  onShowAll,
  onToggleAutoPlay,
  onToggleFullProcedure,
  onSelectSavedLesson,
  onOpenCamera,
  onClose,
  onCreditsChanged,
  onAskAboutStep,
  onUploadDocument,
}: AIPizarraProps) {
  const { showToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const [subjectId, setSubjectId] = useState<string>(initialSubjectId || '');
  const [promptInput, setPromptInput] = useState<string>(initialPrompt || '');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);

  // Internal fallback state for standalone / uncontrolled usage
  const [internalLesson, setInternalLesson] = useState<WhiteboardLesson | null>(externalLesson);
  const [savedWhiteboards, setSavedWhiteboards] = useState<AIGeneratedMaterialItem[]>([]);
  const [internalMaterialId, setInternalMaterialId] = useState<string | null>(null);
  const [internalVisibleCount, setInternalVisibleCount] = useState<number>(1);
  const [internalAutoPlaying, setInternalAutoPlaying] = useState<boolean>(false);
  const [internalFullProcedureMode, setInternalFullProcedureMode] = useState<boolean>(false);

  const [generating, setGenerating] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const isControlledLesson = controlledLesson !== undefined;
  const activeLesson = isControlledLesson ? controlledLesson : internalLesson;
  const activeMaterialId =
    controlledMaterialId !== undefined ? controlledMaterialId : internalMaterialId;
  const activeVisibleCount =
    controlledVisibleCount !== undefined ? controlledVisibleCount : internalVisibleCount;
  const activeAutoPlaying =
    controlledAutoPlaying !== undefined ? controlledAutoPlaying : internalAutoPlaying;
  const activeFullProcedureMode =
    controlledFullProcedureMode !== undefined
      ? controlledFullProcedureMode
      : internalFullProcedureMode;

  useEffect(() => {
    if (initialSubjectId !== undefined) setSubjectId(initialSubjectId || '');
  }, [initialSubjectId]);

  useEffect(() => {
    if (initialPrompt) setPromptInput(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    if (!isControlledLesson && externalLesson) {
      setInternalLesson(externalLesson);
      setInternalMaterialId(null);
      setInternalVisibleCount(prefersReducedMotion ? externalLesson.blocks.length : 1);
      setInternalAutoPlaying(!prefersReducedMotion && externalLesson.blocks.length > 1);
      setInternalFullProcedureMode(false);
    }
  }, [isControlledLesson, externalLesson, prefersReducedMotion]);

  const loadSavedWhiteboards = async () => {
    try {
      const data = await apiFetch<{ materials: AIGeneratedMaterialItem[] }>(
        '/api/ai/materials?type=WHITEBOARD'
      );
      setSavedWhiteboards(data.materials || []);
    } catch {
      // ignore non-critical list load
    }
  };

  useEffect(() => {
    void loadSavedWhiteboards();
  }, [activeMaterialId]);

  // Internal auto-write cadence timer only when uncontrolled
  useEffect(() => {
    if (controlledAutoPlaying !== undefined || controlledVisibleCount !== undefined) return;
    if (!internalAutoPlaying || !internalLesson) return;
    if (internalVisibleCount >= internalLesson.blocks.length) {
      setInternalAutoPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setInternalVisibleCount((prev) => Math.min(internalLesson.blocks.length, prev + 1));
    }, 1450);
    return () => window.clearTimeout(timer);
  }, [
    controlledAutoPlaying,
    controlledVisibleCount,
    internalAutoPlaying,
    internalVisibleCount,
    internalLesson,
  ]);

  const handleGenerate = async (overridePrompt?: string) => {
    const query = (overridePrompt ?? promptInput).trim();
    if (!query && selectedDocIds.length === 0 && selectedNoteIds.length === 0) {
      showToast('Escribe una duda o problema, o adjunta un documento/foto para explicar.', 'error');
      return;
    }
    setGenerating(true);
    setInternalAutoPlaying(false);
    try {
      const res = await apiFetch<{
        material: AIGeneratedMaterialItem;
        lesson: WhiteboardLesson;
      }>('/api/ai/whiteboard', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: subjectId || null,
          documentIds: selectedDocIds,
          noteIds: selectedNoteIds,
          prompt: query,
        }),
      });
      if (onSelectSavedLesson) {
        onSelectSavedLesson(res.lesson, res.material.id);
      } else {
        setInternalLesson(res.lesson);
        setInternalMaterialId(res.material.id);
        setInternalFullProcedureMode(false);
        setInternalVisibleCount(prefersReducedMotion ? res.lesson.blocks.length : 1);
        setInternalAutoPlaying(!prefersReducedMotion && res.lesson.blocks.length > 1);
      }
      void loadSavedWhiteboards();
      onCreditsChanged?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo generar la pizarra.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveAsNote = async () => {
    if (!activeMaterialId) {
      showToast('Espera a que la pizarra termine de generarse para guardarla.', 'info');
      return;
    }
    setSavingNote(true);
    try {
      const res = await apiFetch<{ alreadySaved?: boolean }>(
        `/api/ai/materials/${activeMaterialId}/save-note`,
        {
          method: 'POST',
        }
      );
      showToast(
        res.alreadySaved
          ? 'Ya estaba guardado en Mis apuntes.'
          : 'Pizarra guardada en Mis apuntes (+15 XP).',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar en apuntes.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handlePhotoCaptured = async (file: File) => {
    if (!onUploadDocument) return;
    setUploadingPhoto(true);
    try {
      const doc = await onUploadDocument(file, subjectId || null, 'TEMPORARY');
      if (doc) {
        setSelectedDocIds((prev) => Array.from(new Set([...prev, doc.id])));
      }
    } finally {
      setUploadingPhoto(false);
    }
  };

  const triggerPrevStep = () => {
    if (onPrevStep) {
      onPrevStep();
      return;
    }
    setInternalAutoPlaying(false);
    setInternalVisibleCount((v) => Math.max(1, v - 1));
  };

  const triggerNextStep = () => {
    if (onNextStep) {
      onNextStep();
      return;
    }
    const maxLen = activeLesson?.blocks.length || 1;
    setInternalAutoPlaying(false);
    setInternalVisibleCount((v) => Math.min(maxLen, v + 1));
  };

  const triggerToggleAutoPlay = () => {
    if (onToggleAutoPlay) {
      onToggleAutoPlay();
      return;
    }
    const maxLen = activeLesson?.blocks.length || 1;
    if (internalVisibleCount >= maxLen) {
      setInternalVisibleCount(1);
      setInternalAutoPlaying(true);
    } else {
      setInternalAutoPlaying((p) => !p);
    }
  };

  const triggerRestart = () => {
    if (onRestart) {
      onRestart();
      return;
    }
    setInternalAutoPlaying(false);
    setInternalVisibleCount(1);
  };

  const triggerShowAll = () => {
    if (onShowAll) {
      onShowAll();
      return;
    }
    setInternalAutoPlaying(false);
    setInternalVisibleCount(activeLesson?.blocks.length || 1);
  };

  const triggerToggleFullProcedure = () => {
    if (onToggleFullProcedure) {
      onToggleFullProcedure();
      return;
    }
    setInternalFullProcedureMode((v) => !v);
  };

  const totalBlocks = activeLesson?.blocks.length || 0;
  const shownBlocks = activeLesson
    ? activeFullProcedureMode
      ? activeLesson.blocks
      : activeLesson.blocks.slice(0, Math.min(totalBlocks, Math.max(1, activeVisibleCount)))
    : [];

  return (
    <div className={compact ? 'space-y-3' : 'space-y-5'}>
      {!hidePromptComposer && (
        <section className="rounded-3xl glass-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>AIPizarra interactiva</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Explicaciones paso a paso con fórmulas KaTeX, operaciones, gráficos interactivos y esquemas.
              </p>
            </div>

            {savedWhiteboards.length > 0 && (
              <select
                aria-label="Cargar pizarra anterior"
                value={activeMaterialId || ''}
                onChange={(e) => {
                  const mat = savedWhiteboards.find((m) => m.id === e.target.value);
                  if (!mat) return;
                  const storedLesson = (mat.payload?.lesson || null) as WhiteboardLesson | null;
                  if (storedLesson) {
                    if (onSelectSavedLesson) {
                      onSelectSavedLesson(storedLesson, mat.id);
                    } else {
                      setInternalLesson(storedLesson);
                      setInternalMaterialId(mat.id);
                      setInternalVisibleCount(storedLesson.blocks.length);
                      setInternalAutoPlaying(false);
                    }
                  }
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900 px-3 py-2 min-h-[40px] text-xs text-slate-700 dark:text-slate-200 max-w-full sm:max-w-[260px]"
              >
                <option value="">Pizarras guardadas ({savedWhiteboards.length})</option>
                {savedWhiteboards.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3 space-y-2">
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 px-3 py-2.5 min-h-[44px] text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">Asignatura general</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap gap-1.5">
                {onUploadDocument && (
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => (onOpenCamera ? onOpenCamera() : setCameraOpen(true))}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900 px-3 py-2 min-h-[44px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    {uploadingPhoto ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                    ) : (
                      <Camera className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    )}
                    <span>Fotografiar</span>
                  </button>
                )}

                {onUploadDocument && (
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900 px-3 py-2 min-h-[44px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0">
                    <FileUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Adjuntar</span>
                    <input
                      type="file"
                      accept=".pdf,.docx,.txt,.md,.csv,image/png,image/jpeg,image/webp"
                      multiple
                      className="hidden"
                      onChange={async (e) => {
                        const files = Array.from(e.target.files || []);
                        e.target.value = '';
                        for (const f of files) {
                          const doc = await onUploadDocument(f, subjectId || null, 'TEMPORARY');
                          if (doc) setSelectedDocIds((prev) => Array.from(new Set([...prev, doc.id])));
                        }
                      }}
                    />
                  </label>
                )}
              </div>
            </div>

            <div className="md:col-span-9 flex flex-col gap-2.5">
              <textarea
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                rows={2}
                placeholder="Ej: Resuelve paso a paso x^2 - 5x + 6 = 0 con su parábola, explica la ley de Ohm o sintetiza la Revolución Francesa en esquema..."
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  {documents.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          setSelectedDocIds((prev) => Array.from(new Set([...prev, e.target.value])));
                        }
                      }}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    >
                      <option value="">+ Vincular archivo ({selectedDocIds.length})</option>
                      {documents.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.fileName}
                        </option>
                      ))}
                    </select>
                  )}
                  {notes.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          setSelectedNoteIds((prev) => Array.from(new Set([...prev, e.target.value])));
                        }
                      }}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    >
                      <option value="">+ Vincular apunte ({selectedNoteIds.length})</option>
                      {notes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.title}
                        </option>
                      ))}
                    </select>
                  )}
                  {(selectedDocIds.length > 0 || selectedNoteIds.length > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDocIds([]);
                        setSelectedNoteIds([]);
                      }}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Limpiar adjuntos ({selectedDocIds.length + selectedNoteIds.length})
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleGenerate()}
                  className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 min-h-[44px] text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 ml-auto"
                >
                  {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>{generating ? 'Preparando pizarra...' : 'Explicar en Pizarra'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Whiteboard Stage */}
      {activeLesson ? (
        <FocusExpandable
          title={activeLesson.title}
          subtitle={activeLesson.subjectHint || 'Pizarra interactiva paso a paso'}
          mode="workspace"
          maxWidthClass="max-w-6xl"
        >
          {({ isFocused, toggleFocus }) => (
        <section className="rounded-3xl glass-panel overflow-hidden border border-slate-200/80 dark:border-slate-700/80">
          {/* Top Classroom Header */}
          <div className="border-b border-slate-200/70 dark:border-white/10 bg-blue-50/55 dark:bg-slate-950/60 px-4 sm:px-5 py-3.5 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-blue-700 dark:text-blue-300">
                    {activeLesson.subjectHint || 'Pizarra interactiva'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {activeFullProcedureMode
                      ? `${totalBlocks} bloques`
                      : `Paso ${Math.min(activeVisibleCount, Math.max(1, totalBlocks))} de ${Math.max(1, totalBlocks)}`}
                  </span>
                  {isStreaming && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1.5 font-medium text-blue-600 dark:text-blue-400">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Escribiendo en directo</span>
                      </span>
                    </>
                  )}
                </div>
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                  {activeLesson.title}
                </h3>
                {activeLesson.summary && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">{activeLesson.summary}</p>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <FocusTriggerButton
                  isFocused={isFocused}
                  onClick={toggleFocus}
                  label="Ampliar"
                  exitLabel="Reducir"
                />
                {onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Cerrar pizarra"
                    className="rounded-xl p-2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:bg-white/80 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {savedWhiteboards.length > 0 && hidePromptComposer && (
                  <select
                    aria-label="Cambiar de pizarra guardada"
                    value={activeMaterialId || ''}
                    onChange={(e) => {
                      const mat = savedWhiteboards.find((m) => m.id === e.target.value);
                      if (!mat) return;
                      const storedLesson = (mat.payload?.lesson || null) as WhiteboardLesson | null;
                      if (storedLesson) {
                        if (onSelectSavedLesson) {
                          onSelectSavedLesson(storedLesson, mat.id);
                        } else {
                          setInternalLesson(storedLesson);
                          setInternalMaterialId(mat.id);
                          setInternalVisibleCount(storedLesson.blocks.length);
                          setInternalAutoPlaying(false);
                        }
                      }
                    }}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 px-2.5 py-2 min-h-[40px] text-xs text-slate-700 dark:text-slate-200 max-w-[200px]"
                  >
                    <option value="">Historial ({savedWhiteboards.length})</option>
                    {savedWhiteboards.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.title}
                      </option>
                    ))}
                  </select>
                )}

                {activeMaterialId && (
                  <button
                    type="button"
                    disabled={savingNote}
                    onClick={() => void handleSaveAsNote()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{savingNote ? 'Guardando...' : 'Guardar en apuntes'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={triggerToggleFullProcedure}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 min-h-[40px] text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeFullProcedureMode
                      ? 'liquid-btn-primary'
                      : 'border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Procedimiento completo</span>
                </button>
              </div>
            </div>
          </div>

          {/* Unreadable photo safety warning */}
          {activeLesson.needsRetake && (
            <div className="m-4 sm:m-5 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                    La imagen no se distingue con suficiente claridad
                  </p>
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    {activeLesson.retakeReason ||
                      'Para evitar errores, repite la fotografía con buena iluminación y enfoque.'}
                  </p>
                </div>
              </div>
              {(onOpenCamera || onUploadDocument) && (
                <button
                  type="button"
                  onClick={() => (onOpenCamera ? onOpenCamera() : setCameraOpen(true))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 min-h-[44px] text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap shrink-0"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Repetir foto</span>
                </button>
              )}
            </div>
          )}

          {/* Progressive Controls Bar */}
          {!activeFullProcedureMode && totalBlocks > 0 && (
            <div className="border-b border-slate-200/70 dark:border-white/10 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 bg-white/50 dark:bg-slate-900/50">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={activeVisibleCount <= 1}
                  onClick={triggerPrevStep}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Anterior</span>
                </button>

                <button
                  type="button"
                  disabled={activeVisibleCount >= totalBlocks}
                  onClick={triggerNextStep}
                  className="liquid-btn-primary inline-flex items-center gap-1 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <span>Siguiente paso</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={triggerToggleAutoPlay}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50/60 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {activeAutoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{activeAutoPlaying ? 'Pausar' : 'Auto-escribir'}</span>
                </button>

                <button
                  type="button"
                  onClick={triggerRestart}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50/60 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reiniciar</span>
                </button>

                <button
                  type="button"
                  onClick={triggerShowAll}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50/60 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Mostrar todo</span>
                </button>
              </div>

              {/* Progress Bar */}
              <div className="flex items-center gap-2 min-w-[130px]">
                <div className="h-1.5 flex-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${Math.round((Math.min(activeVisibleCount, totalBlocks) / totalBlocks) * 100)}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {Math.min(activeVisibleCount, totalBlocks)}/{totalBlocks}
                </span>
              </div>
            </div>
          )}

          {/* Rendered Blocks */}
          <div
            className={`p-4 sm:p-6 space-y-4 bg-gradient-to-b from-blue-50/35 to-white/60 dark:from-slate-950/60 dark:to-slate-900/50 ${
              isFocused ? 'max-h-none' : 'max-h-[68vh] overflow-y-auto'
            }`}
          >
            {shownBlocks.map((block, idx) => (
              <motion.div
                key={block.id || idx}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/90 p-4 sm:p-5 shadow-xs space-y-3"
              >
                {block.type === 'text' && (
                  <>
                    {block.title && (
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {block.title}
                      </h4>
                    )}
                    <RichMathProse text={block.content} />
                  </>
                )}

                {block.type === 'formula' && (
                  <div className="space-y-2">
                    {block.title && (
                      <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                        {block.title}
                      </p>
                    )}
                    <div className="rounded-xl bg-slate-900 dark:bg-slate-950 text-white px-4 py-4 text-center overflow-x-auto">
                      <KaTeXMath latex={block.latex} displayMode={block.displayMode !== false} />
                    </div>
                    {block.caption && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{block.caption}</p>
                    )}
                  </div>
                )}

                {block.type === 'operation' && (
                  <div className="space-y-3">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {block.title}
                    </h4>
                    <div className="space-y-2.5 divide-y divide-slate-100 dark:divide-slate-800">
                      {block.steps.map((op, opIdx) => (
                        <div
                          key={opIdx}
                          className="pt-2 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            {op.label && (
                              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                                {op.label}
                              </span>
                            )}
                            {op.note && (
                              <span className="text-xs text-slate-400 block">{op.note}</span>
                            )}
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/80 px-3.5 py-2 text-slate-900 dark:text-slate-100 overflow-x-auto">
                            <KaTeXMath latex={op.latex} displayMode={false} />
                          </div>
                        </div>
                      ))}
                    </div>
                    {block.resultLatex && (
                      <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-emerald-900 dark:text-emerald-200 overflow-x-auto">
                        <KaTeXMath latex={block.resultLatex} displayMode />
                      </div>
                    )}
                  </div>
                )}

                {block.type === 'step' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Paso {block.stepNumber}. {block.title}
                      </h4>
                      {onAskAboutStep && (
                        <button
                          type="button"
                          onClick={() =>
                            onAskAboutStep(
                              `Tengo una duda sobre el Paso ${block.stepNumber} ("${block.title}") de "${activeLesson.title}": ${block.explanation}`,
                              subjectId || initialSubjectId || null
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Preguntar sobre este paso</span>
                        </button>
                      )}
                    </div>
                    <RichMathProse text={block.explanation} />
                    {block.latex && (
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-950/75 px-4 py-3 text-slate-900 dark:text-slate-100 overflow-x-auto">
                        <KaTeXMath latex={block.latex} displayMode />
                      </div>
                    )}
                    {block.tip && (
                      <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50/80 dark:bg-amber-950/35 rounded-xl px-3 py-2">
                        Consejo clave: {block.tip}
                      </p>
                    )}
                  </div>
                )}

                {block.type === 'chart' && <InteractiveSVGChart block={block} />}

                {block.type === 'diagram' && <InteractiveDiagram block={block} />}

                {block.type === 'code' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                        <Code2 className="w-3.5 h-3.5" />
                        <span>{block.title || block.language}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(block.snippet);
                          setCopiedCodeId(block.id);
                          window.setTimeout(() => setCopiedCodeId(null), 1600);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
                      >
                        {copiedCodeId === block.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedCodeId === block.id ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                    <pre className="rounded-xl bg-slate-950 text-slate-100 p-4 text-xs font-mono overflow-x-auto">
                      <code>{block.snippet}</code>
                    </pre>
                    {block.caption && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{block.caption}</p>
                    )}
                  </div>
                )}

                {block.type === 'conclusion' && (
                  <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/70 p-4 space-y-2">
                    <h4 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                      {block.title || 'Conclusión final'}
                    </h4>
                    <RichMathProse text={block.result} />
                    {block.resultLatex && (
                      <div className="rounded-lg bg-white/85 dark:bg-slate-900/85 px-3 py-2 text-emerald-900 dark:text-emerald-200 overflow-x-auto">
                        <KaTeXMath latex={block.resultLatex} displayMode />
                      </div>
                    )}
                    {block.verification && (
                      <p className="text-xs text-emerald-800 dark:text-emerald-300">
                        Comprobación: {block.verification}
                      </p>
                    )}
                    {block.keyRule && (
                      <p className="text-xs font-medium text-emerald-900 dark:text-emerald-200">
                        Para recordar: {block.keyRule}
                      </p>
                    )}
                  </div>
                )}
              </motion.div>
            ))}

            {isStreaming && (
              <div className="rounded-2xl border border-blue-200/70 dark:border-blue-800/60 bg-white/80 dark:bg-slate-900/70 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generando siguiente bloque en la pizarra...</span>
                </div>
                <div className="h-3 w-3/4 rounded-lg liquid-shimmer" />
                <div className="h-3 w-1/2 rounded-lg liquid-shimmer" />
              </div>
            )}
          </div>
        </section>
          )}
        </FocusExpandable>
      ) : (
        <div className="rounded-3xl glass-panel p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            La Pizarra IA está lista para explicar paso a paso
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
            Escribe un ejercicio de matemáticas, física o química, adjunta una fotografía o solicita un esquema interactivo en el chat.
          </p>
        </div>
      )}

      {!onOpenCamera && (
        <HomeworkCameraModal
          open={cameraOpen}
          onClose={() => setCameraOpen(false)}
          onCapture={handlePhotoCaptured}
        />
      )}
    </div>
  );
}
