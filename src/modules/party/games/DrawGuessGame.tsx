import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eraser, Palette, Pencil, RotateCcw, Send, Sparkles, Trash2 } from 'lucide-react';
import type { PartyDrawStroke, PartyPlayerSummary, PartyRoundPublicView } from '../../../types/party.ts';

interface DrawGuessGameProps {
  round: PartyRoundPublicView;
  players: PartyPlayerSummary[];
  myUserId: string;
  isSpectator: boolean;
  localStrokes: PartyDrawStroke[];
  setLocalStrokes: React.Dispatch<React.SetStateAction<PartyDrawStroke[]>>;
  sendDrawStroke: (roundId: string, stroke: PartyDrawStroke) => boolean;
  sendDrawAction: (roundId: string, action: 'undo' | 'clear') => boolean;
  onAction: (action: Record<string, unknown>) => Promise<void>;
}

const BRUSH_COLORS = [
  '#0F172A',
  '#475569',
  '#2563EB',
  '#0EA5E9',
  '#06B6D4',
  '#10B981',
  '#84CC16',
  '#F59E0B',
  '#F97316',
  '#EF4444',
  '#EC4899',
  '#8B5CF6',
];

const BRUSH_SIZES = [
  { value: 4, label: 'Fino', dotClass: 'w-2 h-2' },
  { value: 7, label: 'Medio', dotClass: 'w-3 h-3' },
  { value: 13, label: 'Grueso', dotClass: 'w-4.5 h-4.5' },
];

export function DrawGuessGame({
  round,
  players,
  myUserId,
  isSpectator,
  localStrokes,
  setLocalStrokes,
  sendDrawStroke,
  sendDrawAction,
  onAction,
}: DrawGuessGameProps) {
  const st = round.drawState;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<PartyDrawStroke | null>(null);
  const lastEmitAtRef = useRef<number>(0);

  const [color, setColor] = useState('#0F172A');
  const [strokeWidth, setStrokeWidth] = useState(7);
  const [isEraser, setIsEraser] = useState(false);
  const [guessText, setGuessText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [canvasMetrics, setCanvasMetrics] = useState({ cssW: 960, cssH: 540, dpr: 1 });

  const isDrawer = Boolean(st && st.drawerId === myUserId && round.status === 'ACTIVE');
  const hasGuessed = Boolean(st && st.guessedUserIds.includes(myUserId));

  useEffect(() => {
    setGuessText('');
    setSubmitting(false);
    activeStrokeRef.current = null;
  }, [round.roundId]);

  // Keep canvas crisp on Retina / responsive containers while preserving normalized [0..1] coords
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      setCanvasMetrics((prev) =>
        prev.cssW === rect.width && prev.cssH === rect.height && prev.dpr === dpr
          ? prev
          : { cssW: rect.width, cssH: rect.height, dpr }
      );
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Crisp pure white 2D board surface with faint guide grid
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    const widthScale = (w / 960) || 1;
    const drawList = [...localStrokes];
    if (activeStrokeRef.current) drawList.push(activeStrokeRef.current);

    for (const stroke of drawList) {
      const pts = stroke.points;
      if (!pts || pts.length === 0) continue;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = stroke.isEraser ? '#FFFFFF' : stroke.color || '#0F172A';
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = Math.max(2, (stroke.strokeWidth || 6) * widthScale);

      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x * w, pts[0].y * h, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      ctx.beginPath();
      ctx.moveTo(pts[0].x * w, pts[0].y * h);

      if (pts.length === 2) {
        ctx.lineTo(pts[1].x * w, pts[1].y * h);
      } else {
        // Quadratic Bezier midpoint smoothing for fluid hand-drawn lines
        for (let i = 1; i < pts.length - 1; i++) {
          const xc = ((pts[i].x + pts[i + 1].x) * 0.5) * w;
          const yc = ((pts[i].y + pts[i + 1].y) * 0.5) * h;
          ctx.quadraticCurveTo(pts[i].x * w, pts[i].y * h, xc, yc);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x * w, last.y * h);
      }

      ctx.stroke();
      ctx.restore();
    }
  }, [localStrokes, canvasMetrics]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  const toNormPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawer) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toNormPoint(e);
    const newStroke: PartyDrawStroke = {
      strokeId: `${myUserId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: myUserId,
      color,
      strokeWidth: isEraser ? strokeWidth * 2.5 : strokeWidth,
      isEraser,
      points: [pt],
      ended: false,
    };
    activeStrokeRef.current = newStroke;
    renderCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawer || !activeStrokeRef.current) return;
    const pt = toNormPoint(e);
    const pts = activeStrokeRef.current.points;
    const lastPt = pts[pts.length - 1];
    if (lastPt && Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y) < 0.002) {
      return;
    }
    pts.push(pt);
    renderCanvas();

    const now = Date.now();
    if (now - lastEmitAtRef.current >= 24) {
      lastEmitAtRef.current = now;
      sendDrawStroke(round.roundId, {
        ...activeStrokeRef.current,
        points: [...pts],
      });
    }
  };

  const finishStroke = () => {
    if (!isDrawer || !activeStrokeRef.current) return;
    const finished: PartyDrawStroke = { ...activeStrokeRef.current, ended: true };
    activeStrokeRef.current = null;
    setLocalStrokes((prev) => [...prev, finished]);
    sendDrawStroke(round.roundId, finished);
    void onAction({ type: 'DRAW_SYNC', drawAction: 'push', strokes: [finished] });
  };

  const handleUndo = () => {
    if (!isDrawer || localStrokes.length === 0) return;
    setLocalStrokes((prev) => prev.slice(0, -1));
    sendDrawAction(round.roundId, 'undo');
    void onAction({ type: 'DRAW_SYNC', drawAction: 'undo' });
  };

  const handleClear = () => {
    if (!isDrawer || localStrokes.length === 0) return;
    setLocalStrokes([]);
    sendDrawAction(round.roundId, 'clear');
    void onAction({ type: 'DRAW_SYNC', drawAction: 'clear' });
  };

  const handleGuessSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guessText.trim() || submitting || isDrawer || isSpectator || hasGuessed) return;
    setSubmitting(true);
    try {
      await onAction({ type: 'GUESS', guess: guessText.trim() });
      setGuessText('');
    } finally {
      setSubmitting(false);
    }
  };

  if (!st) return null;

  const guessersTarget = Math.max(1, players.length - 1);

  return (
    <div className="space-y-4">
      {/* Header Prompt Card */}
      <div className="ms-surface rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Dibuja y Adivina · {st.category} · Dibuja: {st.drawerName}
          </p>
          {isDrawer ? (
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Pencil className="w-3.5 h-3.5 text-sky-600" /> Tu palabra:
              </span>
              <span className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-sky-600 dark:text-sky-300">
                {round.viewerSecret.secretWord}
              </span>
            </div>
          ) : st.revealWord ? (
            <p className="font-display text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
              Palabra: {st.revealWord}
            </p>
          ) : (
            <p className="font-mono text-lg sm:text-xl font-bold tracking-[0.22em] text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {st.wordPattern}{' '}
              <span className="text-xs font-sans tracking-normal font-medium text-slate-500 dark:text-slate-400">
                ({st.wordLength} letras)
              </span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-900/70 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
          <Sparkles className="w-3.5 h-3.5 text-sky-500" />
          <span>
            Aciertos: <strong className="text-slate-900 dark:text-white">{st.guessedUserIds.length}</strong>/{guessersTarget}
          </span>
        </div>
      </div>

      {/* Drawing Canvas */}
      <div className="ms-surface rounded-3xl p-3 sm:p-4 space-y-3">
        <div className="relative rounded-2xl overflow-hidden border-2 border-slate-200/90 dark:border-slate-700/90 bg-white shadow-inner">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            className={`w-full aspect-[16/9] block touch-none ${
              isDrawer ? 'cursor-crosshair' : 'cursor-default'
            }`}
          />
          {!isDrawer && localStrokes.length === 0 && round.status === 'ACTIVE' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <p className="rounded-xl bg-white/90 px-3.5 py-2 text-xs font-semibold text-slate-500 border border-slate-200/80 shadow-sm">
                {st.drawerName} está empezando a dibujar...
              </p>
            </div>
          )}
        </div>

        {/* Drawer Toolbar */}
        {isDrawer && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Palette className="w-4 h-4 text-slate-400 mr-1" />
              {BRUSH_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Color ${hex}`}
                  onClick={() => {
                    setIsEraser(false);
                    setColor(hex);
                  }}
                  style={{ backgroundColor: hex }}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    !isEraser && color === hex
                      ? 'border-sky-600 scale-115 ring-2 ring-sky-400/40'
                      : 'border-white dark:border-slate-800 hover:scale-105'
                  }`}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {BRUSH_SIZES.map((sz) => (
                <button
                  key={sz.value}
                  type="button"
                  title={sz.label}
                  onClick={() => setStrokeWidth(sz.value)}
                  className={`px-2.5 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    strokeWidth === sz.value
                      ? 'liquid-btn-primary text-white'
                      : 'ms-surface-inset text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span
                    className={`${sz.dotClass} rounded-full ${
                      strokeWidth === sz.value ? 'bg-white' : 'bg-slate-600 dark:bg-slate-300'
                    }`}
                  />
                  <span>{sz.label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIsEraser((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold transition-colors ${
                  isEraser
                    ? 'liquid-btn-primary text-white'
                    : 'ms-surface-inset text-slate-700 dark:text-slate-200'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Goma</span>
              </button>
              <button
                type="button"
                disabled={localStrokes.length === 0}
                onClick={handleUndo}
                className="ms-surface-inset inline-flex items-center gap-1 rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-45"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Deshacer</span>
              </button>
              <button
                type="button"
                disabled={localStrokes.length === 0}
                onClick={handleClear}
                className="ms-surface-inset inline-flex items-center gap-1 rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-45"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            </div>
          </div>
        )}

        {/* Live Guessed Order Strip */}
        {st.guessOrder.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800/80">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Acertaron:
            </span>
            {st.guessOrder.map((g, idx) => (
              <span
                key={g.userId}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums"
              >
                <span>#{idx + 1}</span>
                <span>{g.displayName}</span>
                <span className="text-emerald-600 dark:text-emerald-400">+{g.points}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Guess Input for Non-Drawers */}
      {!isDrawer && !isSpectator && round.status === 'ACTIVE' && (
        <div className="ms-surface rounded-3xl p-4">
          {hasGuessed ? (
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
              <Check className="w-4 h-4" />
              ¡Ya acertaste el dibujo! Esperando a que termine la ronda.
            </p>
          ) : (
            <form onSubmit={handleGuessSubmit} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={guessText}
                onChange={(e) => setGuessText(e.target.value)}
                placeholder="¿Qué está dibujando? Escribe tu respuesta aquí..."
                className="flex-1 rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="submit"
                disabled={submitting || !guessText.trim()}
                className="liquid-btn-primary rounded-2xl px-5 py-2.5 min-h-[44px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Adivinar</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
