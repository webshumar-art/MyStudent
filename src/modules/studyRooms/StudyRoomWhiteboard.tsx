import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Camera,
  Circle,
  Eraser,
  GitBranch,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  Minus,
  MousePointer,
  Pen,
  Redo2,
  RotateCcw,
  Save,
  Sigma,
  Sparkles,
  Square,
  StickyNote,
  Table as TableIcon,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { FocusExpandable, FocusTriggerButton } from '../../components/ui/FocusMode.tsx';
import { AIPizarra, InteractiveDiagram, InteractiveSVGChart, KaTeXMath } from '../ai/AIPizarra.tsx';
import type { EphemeralStrokeState, RemoteCursorState } from './useRoomRealtime.ts';
import type {
  RoomWhiteboardElement,
  StudyRoomWhiteboardSnapshot,
  StudyRoomWhiteboardState,
} from '../../types/studyRooms.ts';
import type { WhiteboardBlock, WhiteboardLesson } from '../ai/types.ts';

type ToolMode =
  | 'select'
  | 'pan'
  | 'pen'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'text'
  | 'sticky'
  | 'formula'
  | 'table'
  | 'image';

const PALETTE = ['#2563eb', '#0f172a', '#ef4444', '#059669', '#d97706', '#7c3aed'];

interface StudyRoomWhiteboardProps {
  roomId: string;
  currentUserId: string;
  currentUserName: string;
  canEdit: boolean;
  isHostOrMod: boolean;
  whiteboardEditMode: string;
  initialState: StudyRoomWhiteboardState;
  remoteCursors: Record<string, RemoteCursorState>;
  ephemeralStrokes: Record<string, EphemeralStrokeState>;
  onSendCursor: (x: number, y: number, tool?: string) => void;
  onSendEphemeralStroke: (
    strokeId: string,
    color: string,
    strokeWidth: number,
    points: Array<{ x: number; y: number }>,
    ended?: boolean
  ) => void;
  onAskAiExplainOnBoard?: () => void;
  externalSyncState?: StudyRoomWhiteboardState | null;
  externalClearedNonce?: number;
  onStateSynced?: (state: StudyRoomWhiteboardState) => void;
}

type WhiteboardSyncStatus = 'SYNCED' | 'SYNCING' | 'PENDING' | 'ERROR';

function extractWhiteboardState(res: {
  whiteboard?: StudyRoomWhiteboardState | null;
  state?: StudyRoomWhiteboardState | null;
}): StudyRoomWhiteboardState | null {
  return res.whiteboard ?? res.state ?? null;
}

function mergeLocalAndServerElements(
  serverElements: RoomWhiteboardElement[],
  pendingUpserts: Map<string, RoomWhiteboardElement>,
  pendingDeletes: Set<string>
): RoomWhiteboardElement[] {
  const map = new Map<string, RoomWhiteboardElement>();
  const order: string[] = [];

  for (const el of serverElements) {
    if (!el?.id || pendingDeletes.has(el.id)) continue;
    map.set(el.id, el);
    order.push(el.id);
  }
  for (const [id, el] of pendingUpserts.entries()) {
    if (pendingDeletes.has(id)) continue;
    if (!map.has(id)) {
      order.push(id);
    }
    map.set(id, el);
  }
  return order.map((id) => map.get(id)!).filter(Boolean);
}

function buildSmoothSvgPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = Math.round(((points[i].x + points[i + 1].x) / 2) * 10) / 10;
    const midY = Math.round(((points[i].y + points[i + 1].y) / 2) * 10) / 10;
    d += ` Q ${points[i].x} ${points[i].y} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

export function StudyRoomWhiteboard({
  roomId,
  currentUserId,
  currentUserName,
  canEdit,
  isHostOrMod,
  whiteboardEditMode,
  initialState,
  remoteCursors,
  ephemeralStrokes,
  onSendCursor,
  onSendEphemeralStroke,
  onAskAiExplainOnBoard,
  externalSyncState,
  externalClearedNonce = 0,
  onStateSynced,
}: StudyRoomWhiteboardProps) {
  const { showToast } = useToast();

  const [elements, setElements] = useState<RoomWhiteboardElement[]>(initialState.elementsJson || []);
  const [aiLesson, setAiLesson] = useState<WhiteboardLesson | null>(initialState.aiBlocksJson || null);
  const [version, setVersion] = useState<number>(initialState.version || 1);
  const [zoom, setZoom] = useState<number>(initialState.viewportJson?.zoom || 1);
  const [pan, setPan] = useState<{ x: number; y: number }>({
    x: initialState.viewportJson?.x || 0,
    y: initialState.viewportJson?.y || 0,
  });

  const [tool, setTool] = useState<ToolMode>('pen');
  const [color, setColor] = useState<string>('#2563eb');
  const [strokeWidth, setStrokeWidth] = useState<number>(3);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<RoomWhiteboardElement[][]>([]);
  const [redoStack, setRedoStack] = useState<RoomWhiteboardElement[][]>([]);
  const [syncStatus, setSyncStatus] = useState<WhiteboardSyncStatus>('SYNCED');
  const [syncErrorText, setSyncErrorText] = useState<string | null>(null);

  // Interactive drawing / dragging states
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [draftPen, setDraftPen] = useState<{
    id: string;
    points: Array<{ x: number; y: number }>;
  } | null>(null);
  const [draftShape, setDraftShape] = useState<{
    type: 'line' | 'arrow' | 'rect' | 'circle';
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);
  const [panStart, setPanStart] = useState<{ mx: number; my: number; px: number; py: number } | null>(null);
  const [dragMove, setDragMove] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origX2?: number;
    origY2?: number;
    origPoints?: Array<{ x: number; y: number }>;
  } | null>(null);

  // AI docked whiteboard overlay
  const [showAiDock, setShowAiDock] = useState<boolean>(Boolean(initialState.aiBlocksJson));
  const [aiVisibleCount, setAiVisibleCount] = useState<number>(
    initialState.aiBlocksJson?.blocks?.length || 1
  );

  // Modals (Text/Formula/Table/Chart/Diagram/Image/Snapshots/Clear)
  const [textModal, setTextModal] = useState<{
    mode: 'text' | 'sticky' | 'formula';
    x: number;
    y: number;
    value: string;
  } | null>(null);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [tableInput, setTableInput] = useState('Columna 1 | Columna 2\nDato A | Dato B\nDato C | Dato D');
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [chartModalOpen, setChartModalOpen] = useState(false);
  const [chartTitle, setChartTitle] = useState('Gráfico de ejemplo');
  const [chartPointsText, setChartPointsText] = useState('1,2\n2,4\n3,6\n4,8');
  const [diagramModalOpen, setDiagramModalOpen] = useState(false);
  const [diagramTitle, setDiagramTitle] = useState('Mapa conceptual');
  const [diagramNodesText, setDiagramNodesText] = useState('Concepto base -> Desarrollo -> Conclusión');

  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [snapshots, setSnapshots] = useState<StudyRoomWhiteboardSnapshot[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const elementsRef = useRef<RoomWhiteboardElement[]>(elements);
  elementsRef.current = elements;
  const versionRef = useRef(version);
  versionRef.current = version;
  const aiLessonRef = useRef(aiLesson);
  aiLessonRef.current = aiLesson;
  const panRef = useRef(pan);
  panRef.current = pan;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const pendingUpsertsRef = useRef<Map<string, RoomWhiteboardElement>>(new Map());
  const pendingDeletesRef = useRef<Set<string>>(new Set());
  const fullSyncPendingRef = useRef(false);
  const inFlightRef = useRef(false);
  const flushAgainRef = useRef(false);
  const lastClearNonceRef = useRef(externalClearedNonce);

  const makeElId = useCallback(
    (prefix: string) =>
      `${prefix}-${currentUserId.slice(0, 6)}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    [currentUserId]
  );

  // Sync if initialState roomId changes
  useEffect(() => {
    setElements(initialState.elementsJson || []);
    elementsRef.current = initialState.elementsJson || [];
    setAiLesson(initialState.aiBlocksJson || null);
    setVersion(initialState.version || 1);
    versionRef.current = initialState.version || 1;
    pendingUpsertsRef.current.clear();
    pendingDeletesRef.current.clear();
    fullSyncPendingRef.current = false;
    setSyncStatus('SYNCED');
    setSyncErrorText(null);
  }, [initialState.roomId]);

  // Apply incoming realtime state from other peers
  useEffect(() => {
    if (!externalSyncState) return;
    if (externalSyncState.version <= versionRef.current) return;

    const merged = mergeLocalAndServerElements(
      externalSyncState.elementsJson || [],
      pendingUpsertsRef.current,
      pendingDeletesRef.current
    );
    elementsRef.current = merged;
    setElements(merged);
    setAiLesson(externalSyncState.aiBlocksJson || null);
    if (externalSyncState.aiBlocksJson?.blocks?.length) {
      setShowAiDock(true);
      setAiVisibleCount(externalSyncState.aiBlocksJson.blocks.length);
    }
    versionRef.current = externalSyncState.version;
    setVersion(externalSyncState.version);
  }, [externalSyncState]);

  useEffect(() => {
    if (externalClearedNonce === lastClearNonceRef.current) return;
    lastClearNonceRef.current = externalClearedNonce;
    pendingUpsertsRef.current.clear();
    pendingDeletesRef.current.clear();
    fullSyncPendingRef.current = false;
    elementsRef.current = [];
    setElements([]);
    setSelectedId(null);
    setUndoStack([]);
    setRedoStack([]);
    setAiLesson(null);
    setShowAiDock(false);
    setSyncStatus('SYNCED');
    setSyncErrorText(null);
  }, [externalClearedNonce]);

  const flushQueue = useCallback(
    async (retryOnConflict = true) => {
      if (inFlightRef.current) {
        flushAgainRef.current = true;
        return;
      }

      const hasFullSync = fullSyncPendingRef.current;
      const hasUpserts = pendingUpsertsRef.current.size > 0;
      const hasDeletes = pendingDeletesRef.current.size > 0;
      if (!hasFullSync && !hasUpserts && !hasDeletes) {
        setSyncStatus('SYNCED');
        return;
      }

      inFlightRef.current = true;
      setSyncStatus('SYNCING');
      setSyncErrorText(null);

      const batchUpserts = Array.from(pendingUpsertsRef.current.values());
      const batchDeletes = Array.from(pendingDeletesRef.current.values());
      const fullSnapshot = hasFullSync ? elementsRef.current : null;

      pendingUpsertsRef.current.clear();
      pendingDeletesRef.current.clear();
      fullSyncPendingRef.current = false;

      let hadError = false;
      try {
        const res = await apiFetch<{
          whiteboard?: StudyRoomWhiteboardState;
          state?: StudyRoomWhiteboardState;
        }>(`/api/study-rooms/${roomId}/whiteboard`, {
          method: 'PUT',
          body: JSON.stringify({
            baseVersion: versionRef.current,
            ...(fullSnapshot !== null
              ? { elementsJson: fullSnapshot }
              : { upsertElements: batchUpserts, deleteIds: batchDeletes }),
            aiBlocksJson: aiLessonRef.current,
            viewportJson: { x: panRef.current.x, y: panRef.current.y, zoom: zoomRef.current },
          }),
        });

        const wb = extractWhiteboardState(res);
        if (!wb) {
          throw new Error('Respuesta incompleta del servidor al guardar la pizarra.');
        }

        const merged = mergeLocalAndServerElements(
          wb.elementsJson || [],
          pendingUpsertsRef.current,
          pendingDeletesRef.current
        );
        elementsRef.current = merged;
        setElements(merged);
        versionRef.current = wb.version;
        setVersion(wb.version);
        onStateSynced?.(wb);
        setSyncStatus(
          pendingUpsertsRef.current.size > 0 || pendingDeletesRef.current.size > 0
            ? 'PENDING'
            : 'SYNCED'
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && retryOnConflict) {
          try {
            const freshRes = await apiFetch<{
              whiteboard?: StudyRoomWhiteboardState | null;
              state?: StudyRoomWhiteboardState | null;
            }>(`/api/study-rooms/${roomId}/whiteboard`);
            const freshWb = extractWhiteboardState(freshRes);
            if (freshWb) {
              versionRef.current = freshWb.version;
              setVersion(freshWb.version);
              setAiLesson(freshWb.aiBlocksJson || null);

              // Re-queue current batch so local delta isn't lost on retry
              if (fullSnapshot !== null) {
                fullSyncPendingRef.current = true;
              } else {
                for (const u of batchUpserts) {
                  if (!pendingUpsertsRef.current.has(u.id)) pendingUpsertsRef.current.set(u.id, u);
                }
                for (const d of batchDeletes) pendingDeletesRef.current.add(d);
              }
              const merged = mergeLocalAndServerElements(
                freshWb.elementsJson || [],
                pendingUpsertsRef.current,
                pendingDeletesRef.current
              );
              elementsRef.current = merged;
              setElements(merged);
              onStateSynced?.(freshWb);
              flushAgainRef.current = true;
            }
          } catch {
            hadError = true;
            setSyncStatus('ERROR');
            setSyncErrorText('No se pudo resincronizar la pizarra.');
          }
        } else {
          // Put unsaved deltas back into queue so retry succeeds without data loss
          if (fullSnapshot !== null) {
            fullSyncPendingRef.current = true;
          } else {
            for (const u of batchUpserts) {
              if (!pendingUpsertsRef.current.has(u.id)) pendingUpsertsRef.current.set(u.id, u);
            }
            for (const d of batchDeletes) pendingDeletesRef.current.add(d);
          }
          hadError = true;
          setSyncStatus('ERROR');
          setSyncErrorText(
            err instanceof Error ? err.message : 'Error al sincronizar cambios con la sala.'
          );
        }
      } finally {
        inFlightRef.current = false;
        if (flushAgainRef.current) {
          flushAgainRef.current = false;
          void flushQueue(false);
        } else if (
          !hadError &&
          pendingUpsertsRef.current.size === 0 &&
          pendingDeletesRef.current.size === 0 &&
          !fullSyncPendingRef.current
        ) {
          setSyncStatus('SYNCED');
        }
      }
    },
    [roomId, onStateSynced]
  );

  const enqueueUpsert = useCallback(
    (el: RoomWhiteboardElement, nextElements: RoomWhiteboardElement[], pushUndo = true) => {
      if (pushUndo) {
        setUndoStack((prev) => [...prev.slice(-24), elementsRef.current]);
        setRedoStack([]);
      }
      elementsRef.current = nextElements;
      setElements(nextElements);
      pendingDeletesRef.current.delete(el.id);
      pendingUpsertsRef.current.set(el.id, el);
      void flushQueue(true);
    },
    [flushQueue]
  );

  const enqueueDelete = useCallback(
    (deletedId: string, nextElements: RoomWhiteboardElement[], pushUndo = true) => {
      if (pushUndo) {
        setUndoStack((prev) => [...prev.slice(-24), elementsRef.current]);
        setRedoStack([]);
      }
      elementsRef.current = nextElements;
      setElements(nextElements);
      pendingUpsertsRef.current.delete(deletedId);
      pendingDeletesRef.current.add(deletedId);
      void flushQueue(true);
    },
    [flushQueue]
  );

  const enqueueFullSnapshot = useCallback(
    (nextElements: RoomWhiteboardElement[]) => {
      elementsRef.current = nextElements;
      setElements(nextElements);
      pendingUpsertsRef.current.clear();
      pendingDeletesRef.current.clear();
      fullSyncPendingRef.current = true;
      void flushQueue(true);
    },
    [flushQueue]
  );

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 100, y: 100 };
    return {
      x: Math.round(((clientX - rect.left - pan.x) / zoom) * 10) / 10,
      y: Math.round(((clientY - rect.top - pan.y) / zoom) * 10) / 10,
    };
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setZoom((z) => Math.max(0.5, Math.min(2.2, Math.round((z + delta) * 100) / 100)));
      return;
    }
    setPan((prev) => ({
      x: Math.round(prev.x - e.deltaX),
      y: Math.round(prev.y - e.deltaY),
    }));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && tool !== 'pan') return;
    const pt = toCanvasCoords(e.clientX, e.clientY);

    if (tool === 'pan') {
      setPanStart({ mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y });
      return;
    }

    if (!canEdit) return;

    if (tool === 'select') {
      setSelectedId(null);
      return;
    }

    if (tool === 'pen') {
      const strokeId = makeElId('pen');
      setDraftPen({ id: strokeId, points: [pt] });
      onSendEphemeralStroke(strokeId, color, strokeWidth, [pt], false);
      return;
    }

    if (tool === 'line' || tool === 'arrow' || tool === 'rect' || tool === 'circle') {
      setDraftShape({ type: tool, startX: pt.x, startY: pt.y, endX: pt.x, endY: pt.y });
      return;
    }

    if (tool === 'text' || tool === 'sticky' || tool === 'formula') {
      setTextModal({ mode: tool, x: pt.x, y: pt.y, value: '' });
      return;
    }

    if (tool === 'table') {
      setTableModalOpen(true);
      return;
    }

    if (tool === 'image') {
      setImageModalOpen(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    onSendCursor(pt.x, pt.y, tool);

    if (panStart) {
      setPan({
        x: panStart.px + (e.clientX - panStart.mx),
        y: panStart.py + (e.clientY - panStart.my),
      });
      return;
    }

    if (dragMove && canEdit) {
      const dx = pt.x - dragMove.startX;
      const dy = pt.y - dragMove.startY;
      setElements((prev) =>
        prev.map((el) => {
          if (el.id !== dragMove.id) return el;
          return {
            ...el,
            x: dragMove.origX + dx,
            y: dragMove.origY + dy,
            ...(dragMove.origX2 !== undefined ? { x2: dragMove.origX2 + dx } : {}),
            ...(dragMove.origY2 !== undefined ? { y2: dragMove.origY2 + dy } : {}),
            ...(dragMove.origPoints
              ? {
                  points: dragMove.origPoints.map((p) => ({ x: p.x + dx, y: p.y + dy })),
                }
              : {}),
          };
        })
      );
      return;
    }

    if (draftPen) {
      const nextPoints = [...draftPen.points, pt];
      setDraftPen({ ...draftPen, points: nextPoints });
      onSendEphemeralStroke(draftPen.id, color, strokeWidth, nextPoints, false);
      return;
    }

    if (draftShape) {
      setDraftShape({ ...draftShape, endX: pt.x, endY: pt.y });
    }
  };

  const handlePointerUp = () => {
    if (panStart) {
      setPanStart(null);
      return;
    }

    if (dragMove) {
      const movedId = dragMove.id;
      setDragMove(null);
      const moved = elementsRef.current.find((el) => el.id === movedId);
      if (moved) {
        const stamped = { ...moved, updatedAt: new Date().toISOString() };
        const nextList = elementsRef.current.map((el) => (el.id === movedId ? stamped : el));
        enqueueUpsert(stamped, nextList, false);
      }
      return;
    }

    if (draftPen) {
      onSendEphemeralStroke(draftPen.id, color, strokeWidth, draftPen.points, true);
      if (draftPen.points.length >= 2) {
        const minX = Math.min(...draftPen.points.map((p) => p.x));
        const minY = Math.min(...draftPen.points.map((p) => p.y));
        const newEl: RoomWhiteboardElement = {
          id: draftPen.id,
          type: 'pen',
          x: minX,
          y: minY,
          points: draftPen.points,
          color,
          strokeWidth,
          authorId: currentUserId,
          authorName: currentUserName,
          updatedAt: new Date().toISOString(),
        };
        enqueueUpsert(newEl, [...elementsRef.current, newEl]);
      }
      setDraftPen(null);
      return;
    }

    if (draftShape) {
      const dx = draftShape.endX - draftShape.startX;
      const dy = draftShape.endY - draftShape.startY;
      if (Math.hypot(dx, dy) > 8) {
        const x = Math.min(draftShape.startX, draftShape.endX);
        const y = Math.min(draftShape.startY, draftShape.endY);
        const w = Math.abs(dx);
        const h = Math.abs(dy);
        const newEl: RoomWhiteboardElement = {
          id: makeElId(draftShape.type),
          type: draftShape.type,
          x: draftShape.type === 'line' || draftShape.type === 'arrow' ? draftShape.startX : x,
          y: draftShape.type === 'line' || draftShape.type === 'arrow' ? draftShape.startY : y,
          x2: draftShape.endX,
          y2: draftShape.endY,
          width: w,
          height: h,
          color,
          strokeWidth,
          authorId: currentUserId,
          authorName: currentUserName,
          updatedAt: new Date().toISOString(),
        };
        enqueueUpsert(newEl, [...elementsRef.current, newEl]);
      }
      setDraftShape(null);
    }
  };

  const handleUndo = () => {
    if (!canEdit || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, elementsRef.current]);
    enqueueFullSnapshot(prev);
  };

  const handleRedo = () => {
    if (!canEdit || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, elementsRef.current]);
    enqueueFullSnapshot(next);
  };

  const deleteSelected = () => {
    if (!canEdit || !selectedId) return;
    const idToDelete = selectedId;
    const next = elementsRef.current.filter((el) => el.id !== idToDelete);
    setSelectedId(null);
    enqueueDelete(idToDelete, next);
  };

  const loadSnapshots = async () => {
    setLoadingSnapshots(true);
    try {
      const res = await apiFetch<{ snapshots: StudyRoomWhiteboardSnapshot[] }>(
        `/api/study-rooms/${roomId}/whiteboard/snapshots`
      );
      setSnapshots(res.snapshots || []);
    } catch {
      showToast('No se pudieron cargar las versiones guardadas.', 'error');
    } finally {
      setLoadingSnapshots(false);
    }
  };

  const saveSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/study-rooms/${roomId}/whiteboard/snapshots`, {
        method: 'POST',
        body: JSON.stringify({ label: snapshotLabel.trim() || `Instantánea v${version}` }),
      });
      setSnapshotLabel('');
      showToast('Instantánea de pizarra guardada.', 'success');
      void loadSnapshots();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar instantánea.', 'error');
    }
  };

  const restoreSnapshot = async (snapId: string) => {
    try {
      const res = await apiFetch<{
        whiteboard?: StudyRoomWhiteboardState;
        state?: StudyRoomWhiteboardState;
      }>(`/api/study-rooms/${roomId}/whiteboard/snapshots/${snapId}/restore`, { method: 'POST' });
      const wb = extractWhiteboardState(res);
      if (wb) {
        pendingUpsertsRef.current.clear();
        pendingDeletesRef.current.clear();
        fullSyncPendingRef.current = false;
        elementsRef.current = wb.elementsJson || [];
        setElements(wb.elementsJson || []);
        setAiLesson(wb.aiBlocksJson || null);
        versionRef.current = wb.version;
        setVersion(wb.version);
        onStateSynced?.(wb);
      }
      setSnapshotsOpen(false);
      showToast('Pizarra restaurada correctamente.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo restaurar.', 'error');
    }
  };

  const clearBoardConfirmed = async () => {
    try {
      const res = await apiFetch<{
        whiteboard?: StudyRoomWhiteboardState;
        state?: StudyRoomWhiteboardState;
      }>(`/api/study-rooms/${roomId}/whiteboard/clear`, {
        method: 'POST',
        body: JSON.stringify({ clearAi: true }),
      });
      const wb = extractWhiteboardState(res);
      pendingUpsertsRef.current.clear();
      pendingDeletesRef.current.clear();
      fullSyncPendingRef.current = false;
      elementsRef.current = [];
      setElements([]);
      setSelectedId(null);
      setUndoStack([]);
      setRedoStack([]);
      setAiLesson(null);
      setShowAiDock(false);
      if (wb) {
        versionRef.current = wb.version;
        setVersion(wb.version);
        onStateSynced?.(wb);
      }
      setSyncStatus('SYNCED');
      setConfirmClearOpen(false);
      showToast('Pizarra limpiada (se guardó copia automática en el historial).', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo limpiar la pizarra.', 'error');
    }
  };

  const insertTextOrFormula = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textModal || !textModal.value.trim()) return;
    const newEl: RoomWhiteboardElement = {
      id: makeElId(textModal.mode),
      type: textModal.mode,
      x: textModal.x,
      y: textModal.y,
      color,
      ...(textModal.mode === 'formula'
        ? { latex: textModal.value.trim() }
        : { text: textModal.value.trim() }),
      ...(textModal.mode === 'sticky' ? { fillColor: '#fef3c7' } : {}),
      authorId: currentUserId,
      authorName: currentUserName,
      updatedAt: new Date().toISOString(),
    };
    enqueueUpsert(newEl, [...elementsRef.current, newEl]);
    setTextModal(null);
  };

  const insertTable = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = tableInput
      .split('\n')
      .map((l) => l.split('|').map((c) => c.trim()))
      .filter((r) => r.length > 0 && r.some(Boolean));
    if (lines.length === 0) return;
    const headers = lines[0];
    const rows = lines.slice(1);
    const newEl: RoomWhiteboardElement = {
      id: makeElId('table'),
      type: 'table',
      x: 120,
      y: 120,
      color,
      tableData: { headers, rows: rows.length > 0 ? rows : [headers.map(() => '—')] },
      authorId: currentUserId,
      authorName: currentUserName,
      updatedAt: new Date().toISOString(),
    };
    enqueueUpsert(newEl, [...elementsRef.current, newEl]);
    setTableModalOpen(false);
  };

  const insertImage = (e: React.FormEvent) => {
    e.preventDefault();
    const url = imageUrlInput.trim();
    if (!url || (!url.startsWith('https://') && !url.startsWith('/api/storage/'))) {
      showToast('Usa una URL HTTPS válida o un archivo de imagen de sala.', 'error');
      return;
    }
    const newEl: RoomWhiteboardElement = {
      id: makeElId('image'),
      type: 'image',
      x: 140,
      y: 140,
      width: 260,
      color,
      imageUrl: url,
      authorId: currentUserId,
      authorName: currentUserName,
      updatedAt: new Date().toISOString(),
    };
    enqueueUpsert(newEl, [...elementsRef.current, newEl]);
    setImageModalOpen(false);
    setImageUrlInput('');
  };

  const insertChart = (e: React.FormEvent) => {
    e.preventDefault();
    const pts = chartPointsText
      .split('\n')
      .map((line) => line.split(',').map((s) => s.trim()))
      .filter((parts) => parts.length >= 2 && !Number.isNaN(Number(parts[1])))
      .map((parts) => ({
        x: Number.isNaN(Number(parts[0])) ? parts[0] : Number(parts[0]),
        y: Number(parts[1]),
      }));
    if (pts.length === 0) {
      showToast('Introduce puntos válidos con formato x,y.', 'error');
      return;
    }
    const id = makeElId('chart');
    const block: Extract<WhiteboardBlock, { type: 'chart' }> = {
      id,
      type: 'chart',
      chartType: 'line',
      title: chartTitle.trim() || 'Gráfico',
      xLabel: 'X',
      yLabel: 'Y',
      points: pts,
    };
    const newEl: RoomWhiteboardElement = {
      id,
      type: 'chart',
      x: 110,
      y: 110,
      color,
      chartData: block,
      authorId: currentUserId,
      authorName: currentUserName,
      updatedAt: new Date().toISOString(),
    };
    enqueueUpsert(newEl, [...elementsRef.current, newEl]);
    setChartModalOpen(false);
  };

  const insertDiagram = (e: React.FormEvent) => {
    e.preventDefault();
    const labels = diagramNodesText
      .split('->')
      .map((s) => s.trim())
      .filter(Boolean);
    if (labels.length < 2) {
      showToast('Escribe al menos 2 nodos separados por "->".', 'error');
      return;
    }
    const nodes = labels.map((label, idx) => ({ id: `n${idx}`, label }));
    const edges = labels.slice(0, -1).map((_, idx) => ({ from: `n${idx}`, to: `n${idx + 1}` }));
    const id = makeElId('diagram');
    const block: Extract<WhiteboardBlock, { type: 'diagram' }> = {
      id,
      type: 'diagram',
      title: diagramTitle.trim() || 'Esquema',
      nodes,
      edges,
    };
    const newEl: RoomWhiteboardElement = {
      id,
      type: 'diagram',
      x: 110,
      y: 120,
      color,
      diagramData: block,
      authorId: currentUserId,
      authorName: currentUserName,
      updatedAt: new Date().toISOString(),
    };
    enqueueUpsert(newEl, [...elementsRef.current, newEl]);
    setDiagramModalOpen(false);
  };

  const svgElements = useMemo(
    () => elements.filter((el) => ['pen', 'line', 'arrow', 'rect', 'circle'].includes(el.type)),
    [elements]
  );
  const htmlElements = useMemo(
    () => elements.filter((el) => !['pen', 'line', 'arrow', 'rect', 'circle'].includes(el.type)),
    [elements]
  );

  const toolsList: Array<{ id: ToolMode; label: string; icon: React.ReactNode }> = [
    { id: 'select', label: 'Seleccionar', icon: <MousePointer className="w-4 h-4" /> },
    { id: 'pan', label: 'Mover lienzo', icon: <Layers className="w-4 h-4" /> },
    { id: 'pen', label: 'Lápiz libre', icon: <Pen className="w-4 h-4" /> },
    { id: 'line', label: 'Línea', icon: <Minus className="w-4 h-4" /> },
    { id: 'arrow', label: 'Flecha', icon: <ArrowUpRight className="w-4 h-4" /> },
    { id: 'rect', label: 'Rectángulo', icon: <Square className="w-4 h-4" /> },
    { id: 'circle', label: 'Elipse', icon: <Circle className="w-4 h-4" /> },
    { id: 'text', label: 'Texto', icon: <Type className="w-4 h-4" /> },
    { id: 'sticky', label: 'Nota adhesiva', icon: <StickyNote className="w-4 h-4" /> },
    { id: 'formula', label: 'Fórmula KaTeX', icon: <Sigma className="w-4 h-4" /> },
    { id: 'table', label: 'Tabla', icon: <TableIcon className="w-4 h-4" /> },
    { id: 'image', label: 'Imagen', icon: <ImageIcon className="w-4 h-4" /> },
  ];

  const visibleCursors = Object.values(remoteCursors);

  useEffect(() => {
    if (!canEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        deleteSelected();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, selectedId, deleteSelected, handleUndo, handleRedo]);

  return (
    <>
    <FocusExpandable
      title="Pizarra colaborativa"
      subtitle={
        canEdit
          ? 'Edición compartida en tiempo real · Ctrl+Z deshacer · Supr borrar selección'
          : 'Modo solo lectura en directo'
      }
      mode="workspace"
      layout="canvas"
      maxWidthClass="max-w-[96vw]"
      className="h-full"
    >
      {({ isFocused, toggleFocus }) => (
    <div
      className={`flex flex-col rounded-3xl ms-surface border border-slate-200/80 dark:border-slate-700/80 ${
        isFocused
          ? 'min-h-[calc(100dvh-7.5rem)] xl:h-full overflow-visible xl:overflow-hidden'
          : 'h-full min-h-[460px] overflow-hidden'
      }`}
    >
      {/* Top Toolbar */}
      <div className="border-b border-slate-200/70 dark:border-white/10 bg-white/75 dark:bg-slate-950/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {toolsList.map((t) => {
            const disabled = !canEdit && t.id !== 'select' && t.id !== 'pan';
            return (
              <button
                key={t.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setTool(t.id);
                  if (t.id === 'table' && canEdit) setTableModalOpen(true);
                  if (t.id === 'image' && canEdit) setImageModalOpen(true);
                }}
                title={t.label}
                aria-label={t.label}
                className={`p-2 min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center transition-colors disabled:opacity-35 ${
                  tool === t.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {t.icon}
              </button>
            );
          })}

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setChartModalOpen(true)}
                title="Insertar gráfico SVG"
                aria-label="Insertar gráfico"
                className="p-2 min-w-[38px] min-h-[38px] rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <BarChart3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDiagramModalOpen(true)}
                title="Insertar mapa o esquema conceptual"
                aria-label="Insertar esquema"
                className="p-2 min-w-[38px] min-h-[38px] rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <GitBranch className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        {/* Color & Stroke & History */}
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <div className="flex items-center gap-1 px-1.5 py-1 rounded-xl bg-slate-100/80 dark:bg-slate-900">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                  className={`w-4 h-4 rounded-full transition-transform ${
                    color === c ? 'scale-125 ring-2 ring-blue-500 ring-offset-1' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
              <div
                role="group"
                aria-label="Grosor del trazo"
                className="ml-1 inline-flex items-center gap-0.5 rounded-lg bg-white/70 dark:bg-slate-800/70 p-0.5"
              >
                {[2, 3, 5, 8].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setStrokeWidth(w)}
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-mono tabular-nums transition-colors ${
                      strokeWidth === w
                        ? 'bg-blue-600 text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {w}px
                  </button>
                ))}
              </div>
            </div>
          )}

          {canEdit && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Deshacer"
                className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title="Rehacer"
                className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
              >
                <Redo2 className="w-4 h-4" />
              </button>
              {selectedId && (
                <button
                  type="button"
                  onClick={deleteSelected}
                  title="Eliminar elemento seleccionado"
                  className="p-2 rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-1 text-xs font-mono tabular-nums text-slate-500">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100))}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Alejar"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Math.round((z + 0.15) * 100) / 100))}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Acercar"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Restablecer vista"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setSnapshotsOpen(true);
              void loadSnapshots();
            }}
            className="inline-flex items-center gap-1 rounded-xl ms-surface-inset px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Versiones</span>
          </button>

          {aiLesson && (
            <button
              type="button"
              onClick={() => setShowAiDock((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold ${
                showAiDock
                  ? 'liquid-btn-primary text-white'
                  : 'ms-surface-inset text-blue-700 dark:text-blue-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{showAiDock ? 'Ocultar Pizarra IA' : 'Ver Pizarra IA'}</span>
            </button>
          )}

          {onAskAiExplainOnBoard && (
            <button
              type="button"
              onClick={onAskAiExplainOnBoard}
              className="inline-flex items-center gap-1 rounded-xl ms-surface-inset px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Explicar en Pizarra</span>
            </button>
          )}

          {isHostOrMod && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl ms-surface-inset px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400"
              title="Limpiar pizarra"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Limpiar</span>
            </button>
          )}

          <FocusTriggerButton
            isFocused={isFocused}
            onClick={toggleFocus}
            label="Ampliar"
            exitLabel="Reducir"
          />
        </div>
      </div>

      {/* Permission / Status thin bar */}
      <div className="px-4 py-1.5 border-b border-slate-200/50 dark:border-white/5 bg-slate-50/70 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2">
          {!canEdit ? (
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium">
              <Lock className="w-3 h-3" />
              <span>
                Modo solo lectura (
                {whiteboardEditMode === 'HOSTS_ONLY' ? 'solo anfitrión y moderadores' : 'requiere permiso'}
                )
              </span>
            </span>
          ) : (
            <span>Edición activa · clic o arrastra sobre el lienzo</span>
          )}
          <span>·</span>
          <span className="font-mono tabular-nums">v{version}</span>
          {syncStatus === 'SYNCING' && (
            <span className="text-blue-600 dark:text-blue-400">· Sincronizando…</span>
          )}
          {syncStatus === 'SYNCED' && (
            <span className="text-emerald-600 dark:text-emerald-400">· Sincronizado</span>
          )}
          {syncStatus === 'PENDING' && (
            <span className="text-amber-600 dark:text-amber-400">· Cambios pendientes</span>
          )}
          {syncStatus === 'ERROR' && (
            <button
              type="button"
              onClick={() => void flushQueue(true)}
              className="text-red-600 dark:text-red-400 hover:underline font-medium"
              title={syncErrorText || undefined}
            >
              · Error de sincronización · Reintentar
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <span>{elements.length} elementos</span>
        </div>
      </div>

      {/* Main Split Stage: Collaborative Canvas + Optional AI Structured Board */}
      <div
        className={`flex-1 flex flex-col xl:flex-row min-h-0 ${
          isFocused ? 'overflow-visible xl:overflow-hidden' : 'overflow-hidden'
        }`}
      >
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onWheel={handleCanvasWheel}
          className={`relative flex-1 min-h-[380px] overflow-hidden select-none touch-none bg-white dark:bg-slate-950 ${
            tool === 'pan'
              ? 'cursor-grab active:cursor-grabbing'
              : canEdit && tool !== 'select'
              ? 'cursor-crosshair'
              : 'cursor-default'
          }`}
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(148,163,184,0.22) 1px, transparent 1px)',
            backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
        >
          {/* Transformed World Container */}
          <div
            className="absolute inset-0 origin-top-left"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            {/* Vector SVG Layer */}
            <svg className="overflow-visible w-[4000px] h-[4000px] pointer-events-none">
              <defs>
                <marker
                  id="wb-arrowhead"
                  markerWidth="8"
                  markerHeight="8"
                  refX="6"
                  refY="3"
                  orient="auto"
                >
                  <path d="M0,0 L0,6 L7,3 z" fill="currentColor" />
                </marker>
              </defs>

              {svgElements.map((el) => {
                const isSelected = el.id === selectedId;
                const sw = el.strokeWidth || 3;
                if (el.type === 'pen' && el.points && el.points.length > 1) {
                  const d = buildSmoothSvgPath(el.points);
                  return (
                    <path
                      key={el.id}
                      d={d}
                      fill="none"
                      stroke={el.color}
                      strokeWidth={isSelected ? sw + 2 : sw}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="pointer-events-auto cursor-pointer"
                      onPointerDown={(ev) => {
                        if (tool !== 'select') return;
                        ev.stopPropagation();
                        setSelectedId(el.id);
                        if (canEdit) {
                          const pt = toCanvasCoords(ev.clientX, ev.clientY);
                          setDragMove({
                            id: el.id,
                            startX: pt.x,
                            startY: pt.y,
                            origX: el.x,
                            origY: el.y,
                            origPoints: el.points,
                          });
                        }
                      }}
                    />
                  );
                }
                if (el.type === 'rect') {
                  return (
                    <rect
                      key={el.id}
                      x={el.x}
                      y={el.y}
                      width={el.width || 60}
                      height={el.height || 40}
                      rx={8}
                      fill={isSelected ? 'rgba(37,99,235,0.08)' : 'transparent'}
                      stroke={el.color}
                      strokeWidth={isSelected ? sw + 1.5 : sw}
                      className="pointer-events-auto cursor-pointer"
                      onPointerDown={(ev) => {
                        if (tool !== 'select') return;
                        ev.stopPropagation();
                        setSelectedId(el.id);
                        if (canEdit) {
                          const pt = toCanvasCoords(ev.clientX, ev.clientY);
                          setDragMove({
                            id: el.id,
                            startX: pt.x,
                            startY: pt.y,
                            origX: el.x,
                            origY: el.y,
                          });
                        }
                      }}
                    />
                  );
                }
                if (el.type === 'circle') {
                  const rx = Math.max(10, (el.width || 60) / 2);
                  const ry = Math.max(10, (el.height || 60) / 2);
                  return (
                    <ellipse
                      key={el.id}
                      cx={el.x + rx}
                      cy={el.y + ry}
                      rx={rx}
                      ry={ry}
                      fill={isSelected ? 'rgba(37,99,235,0.08)' : 'transparent'}
                      stroke={el.color}
                      strokeWidth={isSelected ? sw + 1.5 : sw}
                      className="pointer-events-auto cursor-pointer"
                      onPointerDown={(ev) => {
                        if (tool !== 'select') return;
                        ev.stopPropagation();
                        setSelectedId(el.id);
                        if (canEdit) {
                          const pt = toCanvasCoords(ev.clientX, ev.clientY);
                          setDragMove({
                            id: el.id,
                            startX: pt.x,
                            startY: pt.y,
                            origX: el.x,
                            origY: el.y,
                          });
                        }
                      }}
                    />
                  );
                }
                if (el.type === 'line' || el.type === 'arrow') {
                  return (
                    <line
                      key={el.id}
                      x1={el.x}
                      y1={el.y}
                      x2={el.x2 ?? el.x + 80}
                      y2={el.y2 ?? el.y}
                      stroke={el.color}
                      style={{ color: el.color }}
                      strokeWidth={isSelected ? sw + 1.5 : sw}
                      strokeLinecap="round"
                      markerEnd={el.type === 'arrow' ? 'url(#wb-arrowhead)' : undefined}
                      className="pointer-events-auto cursor-pointer"
                      onPointerDown={(ev) => {
                        if (tool !== 'select') return;
                        ev.stopPropagation();
                        setSelectedId(el.id);
                        if (canEdit) {
                          const pt = toCanvasCoords(ev.clientX, ev.clientY);
                          setDragMove({
                            id: el.id,
                            startX: pt.x,
                            startY: pt.y,
                            origX: el.x,
                            origY: el.y,
                            origX2: el.x2,
                            origY2: el.y2,
                          });
                        }
                      }}
                    />
                  );
                }
                return null;
              })}

              {/* Ephemeral remote strokes being drawn right now */}
              {Object.values(ephemeralStrokes).map((st) => {
                if (st.points.length < 2) return null;
                const d = buildSmoothSvgPath(st.points);
                return (
                  <path
                    key={st.strokeId}
                    d={d}
                    fill="none"
                    stroke={st.color}
                    strokeWidth={st.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.75}
                  />
                );
              })}

              {/* Local Draft Pen */}
              {draftPen && draftPen.points.length > 1 && (
                <path
                  d={buildSmoothSvgPath(draftPen.points)}
                  fill="none"
                  stroke={color}
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Local Draft Shape */}
              {draftShape && (draftShape.type === 'line' || draftShape.type === 'arrow') && (
                <line
                  x1={draftShape.startX}
                  y1={draftShape.startY}
                  x2={draftShape.endX}
                  y2={draftShape.endY}
                  stroke={color}
                  strokeWidth={strokeWidth}
                  strokeDasharray="4 4"
                />
              )}
              {draftShape && draftShape.type === 'rect' && (
                <rect
                  x={Math.min(draftShape.startX, draftShape.endX)}
                  y={Math.min(draftShape.startY, draftShape.endY)}
                  width={Math.abs(draftShape.endX - draftShape.startX)}
                  height={Math.abs(draftShape.endY - draftShape.startY)}
                  rx={8}
                  fill="none"
                  stroke={color}
                  strokeWidth={strokeWidth}
                  strokeDasharray="4 4"
                />
              )}
              {draftShape && draftShape.type === 'circle' && (
                <ellipse
                  cx={(draftShape.startX + draftShape.endX) / 2}
                  cy={(draftShape.startY + draftShape.endY) / 2}
                  rx={Math.max(4, Math.abs(draftShape.endX - draftShape.startX) / 2)}
                  ry={Math.max(4, Math.abs(draftShape.endY - draftShape.startY) / 2)}
                  fill="none"
                  stroke={color}
                  strokeWidth={strokeWidth}
                  strokeDasharray="4 4"
                />
              )}
            </svg>

            {/* Rich HTML Interactive Elements (Text, Sticky, Formula, Table, Charts, Diagrams, Images) */}
            {htmlElements.map((el) => {
              const isSelected = el.id === selectedId;
              return (
                <div
                  key={el.id}
                  onPointerDown={(ev) => {
                    if (tool === 'pan') return;
                    ev.stopPropagation();
                    setSelectedId(el.id);
                    if (canEdit && tool === 'select') {
                      const pt = toCanvasCoords(ev.clientX, ev.clientY);
                      setDragMove({
                        id: el.id,
                        startX: pt.x,
                        startY: pt.y,
                        origX: el.x,
                        origY: el.y,
                      });
                    }
                  }}
                  style={{ left: el.x, top: el.y }}
                  className={`absolute rounded-2xl transition-shadow ${
                    isSelected ? 'ring-2 ring-blue-500 shadow-lg' : ''
                  } ${tool === 'select' && canEdit ? 'cursor-move' : ''}`}
                >
                  {el.type === 'text' && (
                    <div
                      className="px-3 py-1.5 text-sm font-medium bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-700/80 rounded-xl shadow-xs max-w-xs whitespace-pre-wrap"
                      style={{ color: el.color }}
                    >
                      {el.text}
                    </div>
                  )}

                  {el.type === 'sticky' && (
                    <div className="w-52 p-3.5 rounded-2xl bg-amber-100/95 dark:bg-amber-900/75 border border-amber-300/80 dark:border-amber-700 text-xs text-slate-900 dark:text-amber-50 shadow-sm whitespace-pre-wrap">
                      {el.text}
                      <p className="mt-2 text-[10px] text-amber-800/70 dark:text-amber-200/70">
                        — {el.authorName}
                      </p>
                    </div>
                  )}

                  {el.type === 'formula' && (
                    <div className="px-4 py-2.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-blue-200 dark:border-blue-800 shadow-sm">
                      <KaTeXMath latex={el.latex || ''} displayMode />
                    </div>
                  )}

                  {el.type === 'table' && el.tableData && (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 overflow-hidden shadow-sm">
                      <table className="text-xs text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-800">
                            {el.tableData.headers.map((h, i) => (
                              <th
                                key={i}
                                className="px-3 py-1.5 font-semibold text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700"
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {el.tableData.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="border-b last:border-0 border-slate-100 dark:border-slate-800">
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="px-3 py-1.5 text-slate-700 dark:text-slate-200">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {el.type === 'chart' && el.chartData && (
                    <div className="w-[400px] max-w-[80vw] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-3 shadow-sm">
                      <InteractiveSVGChart block={el.chartData} />
                    </div>
                  )}

                  {el.type === 'diagram' && el.diagramData && (
                    <div className="w-[380px] max-w-[80vw] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-3 shadow-sm">
                      <InteractiveDiagram block={el.diagramData} />
                    </div>
                  )}

                  {el.type === 'image' && el.imageUrl && (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-sm">
                      <img
                        src={el.imageUrl}
                        alt="Recurso visual en pizarra"
                        className="max-w-[260px] max-h-[200px] rounded-xl object-contain"
                      />
                    </div>
                  )}
                </div>
              );
            })}

            {/* Remote Live Cursors */}
            {visibleCursors.map((cursor) => (
              <div
                key={cursor.userId}
                style={{ left: cursor.x, top: cursor.y }}
                className="absolute pointer-events-none z-20 -translate-x-1 -translate-y-1 transition-all motion-reduce:transition-none duration-75"
              >
                <div className="w-3 h-3 rounded-full bg-blue-600 ring-2 ring-white dark:ring-slate-900 shadow-xs" />
                <span className="mt-0.5 inline-block rounded-md bg-slate-900/85 dark:bg-blue-600 px-1.5 py-0.5 text-[10px] font-medium text-white whitespace-nowrap shadow-xs">
                  {cursor.displayName}
                </span>
              </div>
            ))}
          </div>

          {elements.length === 0 && !aiLesson && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
              <div className="max-w-xs space-y-1.5 opacity-75">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  Pizarra colaborativa lista
                </p>
                <p className="text-xs text-slate-400">
                  Dibuja trazos, inserta fórmulas KaTeX, tablas, esquemas o pide a MyStudent AI que escriba una explicación paso a paso.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Docked Group AI Whiteboard Lesson */}
        {showAiDock && aiLesson && (
          <div
            className={`xl:w-[440px] border-t xl:border-t-0 xl:border-l border-slate-200/80 dark:border-slate-700/80 bg-slate-50/75 dark:bg-slate-950/60 overflow-y-auto p-3 ${
              isFocused ? 'max-h-none xl:max-h-full' : 'max-h-[360px] xl:max-h-none'
            }`}
          >
            <AIPizarra
              hidePromptComposer
              compact
              lesson={aiLesson}
              visibleCount={aiVisibleCount}
              onNextStep={() => setAiVisibleCount((c) => Math.min(aiLesson.blocks.length, c + 1))}
              onPrevStep={() => setAiVisibleCount((c) => Math.max(1, c - 1))}
              onRestart={() => setAiVisibleCount(1)}
              onShowAll={() => setAiVisibleCount(aiLesson.blocks.length)}
              onClose={() => setShowAiDock(false)}
            />
          </div>
        )}
      </div>
    </div>
      )}
    </FocusExpandable>

      {/* Text / Sticky / Formula Modal */}
      <Modal
        open={Boolean(textModal)}
        onClose={() => setTextModal(null)}
        title={
          textModal?.mode === 'formula'
            ? 'Insertar fórmula KaTeX'
            : textModal?.mode === 'sticky'
            ? 'Nueva nota adhesiva'
            : 'Insertar bloque de texto'
        }
      >
        {textModal && (
          <form onSubmit={insertTextOrFormula} className="space-y-4">
            <textarea
              rows={3}
              required
              autoFocus
              value={textModal.value}
              onChange={(e) => setTextModal({ ...textModal, value: e.target.value })}
              placeholder={
                textModal.mode === 'formula'
                  ? 'Ej: x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'
                  : 'Escribe aquí tu texto...'
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            {textModal.mode === 'formula' && textModal.value.trim() && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-3">
                <p className="text-[11px] text-slate-400 mb-1">Vista previa:</p>
                <KaTeXMath latex={textModal.value} displayMode />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTextModal(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium"
              >
                Cancelar
              </button>
              <button type="submit" className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold">
                Insertar
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Table Modal */}
      <Modal open={tableModalOpen} onClose={() => setTableModalOpen(false)} title="Insertar tabla">
        <form onSubmit={insertTable} className="space-y-4">
          <p className="text-xs text-slate-500">
            Usa <code className="font-mono">|</code> para separar columnas y saltos de línea para filas (la primera fila es la cabecera).
          </p>
          <textarea
            rows={5}
            required
            value={tableInput}
            onChange={(e) => setTableInput(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTableModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button type="submit" className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold">
              Insertar tabla
            </button>
          </div>
        </form>
      </Modal>

      {/* Image Modal */}
      <Modal open={imageModalOpen} onClose={() => setImageModalOpen(false)} title="Insertar imagen en la pizarra">
        <form onSubmit={insertImage} className="space-y-4">
          <input
            type="url"
            required
            value={imageUrlInput}
            onChange={(e) => setImageUrlInput(e.target.value)}
            placeholder="https://... o /api/storage/..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImageModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button type="submit" className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold">
              Insertar imagen
            </button>
          </div>
        </form>
      </Modal>

      {/* Chart Modal */}
      <Modal open={chartModalOpen} onClose={() => setChartModalOpen(false)} title="Insertar gráfico SVG">
        <form onSubmit={insertChart} className="space-y-3">
          <input
            type="text"
            value={chartTitle}
            onChange={(e) => setChartTitle(e.target.value)}
            placeholder="Título del gráfico"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <textarea
            rows={4}
            value={chartPointsText}
            onChange={(e) => setChartPointsText(e.target.value)}
            placeholder="Puntos x,y uno por línea"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setChartModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button type="submit" className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold">
              Insertar gráfico
            </button>
          </div>
        </form>
      </Modal>

      {/* Diagram Modal */}
      <Modal open={diagramModalOpen} onClose={() => setDiagramModalOpen(false)} title="Insertar mapa o esquema">
        <form onSubmit={insertDiagram} className="space-y-3">
          <input
            type="text"
            value={diagramTitle}
            onChange={(e) => setDiagramTitle(e.target.value)}
            placeholder="Título del esquema"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={diagramNodesText}
            onChange={(e) => setDiagramNodesText(e.target.value)}
            placeholder="Nodo 1 -> Nodo 2 -> Nodo 3"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDiagramModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button type="submit" className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold">
              Insertar esquema
            </button>
          </div>
        </form>
      </Modal>

      {/* Snapshots Modal */}
      <Modal
        open={snapshotsOpen}
        onClose={() => setSnapshotsOpen(false)}
        title="Historial y versiones de la pizarra"
      >
        <div className="space-y-4">
          {canEdit && (
            <form onSubmit={saveSnapshot} className="flex gap-2">
              <input
                type="text"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder="Etiqueta de la copia..."
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 liquid-btn-primary rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar</span>
              </button>
            </form>
          )}

          {loadingSnapshots ? (
            <p className="text-xs text-slate-500">Cargando instantáneas…</p>
          ) : snapshots.length === 0 ? (
            <p className="text-xs text-slate-500">Aún no hay copias guardadas en esta sala.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {snapshots.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">{s.label}</p>
                    <p className="text-slate-500 tabular-nums">
                      v{s.version} · {s.creatorName || 'Sala'} ·{' '}
                      {new Date(s.createdAt).toLocaleString('es-ES')}
                    </p>
                  </div>
                  {isHostOrMod && (
                    <button
                      type="button"
                      onClick={() => void restoreSnapshot(s.id)}
                      className="rounded-lg ms-surface-inset px-2.5 py-1.5 font-medium text-blue-700 dark:text-blue-300"
                    >
                      Restaurar
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Confirm Clear Modal */}
      <Modal
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Limpiar toda la pizarra"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Se eliminarán los trazos y la pizarra IA actual del lienzo compartido. Antes de borrar, MyStudent guardará automáticamente una instantánea en el historial por si necesitas recuperarla.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmClearOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void clearBoardConfirmed()}
              className="rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-semibold"
            >
              Limpiar pizarra
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
