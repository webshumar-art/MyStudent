import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  Copy,
  Flag,
  FolderOpen,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  PenTool,
  Plus,
  Presentation,
  Settings,
  Shield,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useVoiceMode } from '../../voice/VoiceProvider.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import { type RoomRealtimeEvent, type VoicePeerInfo } from './useRoomRealtime.ts';
import {
  backgroundConnectionManager,
  type StudyRoomConnectionSnapshot,
  type StudyRoomHydrationData,
} from '../../services/activityPersistence/BackgroundConnectionManager.ts';
import { useGlobalActivities } from '../../services/activityPersistence/GlobalActivityManager.tsx';
import { StudyRoomWhiteboard } from './StudyRoomWhiteboard.tsx';
import { StudyRoomChatTabs } from './StudyRoomChatTabs.tsx';
import { StudyRoomToolsDrawer } from './StudyRoomToolsDrawer.tsx';
import { StudyRoomVoiceBar } from './StudyRoomVoiceBar.tsx';
import type {
  RoomPublicMember,
  StudyRoomAIMessageItem,
  StudyRoomChallengeItem,
  StudyRoomInvitationItem,
  StudyRoomMaterialItem,
  StudyRoomMessageItem,
  StudyRoomSummary,
  StudyRoomTaskItem,
  StudyRoomTimerState,
  StudyRoomWhiteboardSnapshot,
  StudyRoomWhiteboardState,
  WhiteboardEditMode,
} from '../../types/studyRooms.ts';

function parseRealtimeWhiteboardPayload(
  p: Record<string, unknown>
): StudyRoomWhiteboardState | null {
  if (p.state && typeof p.state === 'object') {
    return p.state as StudyRoomWhiteboardState;
  }
  if (typeof p.version === 'number' && Array.isArray(p.elementsJson)) {
    return {
      roomId: String(p.roomId || ''),
      version: p.version,
      elementsJson: p.elementsJson as StudyRoomWhiteboardState['elementsJson'],
      aiBlocksJson: (p.aiBlocksJson as StudyRoomWhiteboardState['aiBlocksJson']) ?? null,
      viewportJson: (p.viewportJson as StudyRoomWhiteboardState['viewportJson']) || {
        x: 0,
        y: 0,
        zoom: 1,
      },
      updatedBy: p.updatedBy ? String(p.updatedBy) : null,
      updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
    };
  }
  return null;
}

interface RoomHydrationResponse {
  room: StudyRoomSummary;
  members: RoomPublicMember[];
  whiteboard: StudyRoomWhiteboardState;
  snapshots: StudyRoomWhiteboardSnapshot[];
  messages: StudyRoomMessageItem[];
  aiMessages: StudyRoomAIMessageItem[];
  materials: StudyRoomMaterialItem[];
  challenges: StudyRoomChallengeItem[];
  tasks: StudyRoomTaskItem[];
  timer: StudyRoomTimerState | null;
  invitations: StudyRoomInvitationItem[];
  friends: Array<{
    id: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
  }>;
  voicePeers: VoicePeerInfo[];
}

interface StudyRoomWorkspaceViewProps {
  roomId: string;
  onExitToLobby: () => void;
}

export function StudyRoomWorkspaceView({ roomId, onExitToLobby }: StudyRoomWorkspaceViewProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const { openVoiceModal } = useVoiceMode();
  const { registerStudyRoom, leaveStudyRoom } = useGlobalActivities();

  const [connSnap, setConnSnap] = useState<StudyRoomConnectionSnapshot>(() => {
    const uid = profile?.id || '';
    return backgroundConnectionManager.ensureStudyRoom(roomId, uid).getSnapshot();
  });
  const loading = connSnap.loading;
  const data = connSnap.data;
  const [hasMoreMessages, setHasMoreMessages] = useState(true);

  // Desktop center/side tabs vs Mobile bottom switcher (Screen sharing intentionally omitted)
  const [desktopCenterTab, setDesktopCenterTab] = useState<'whiteboard' | 'tools'>('whiteboard');
  const [toolsSubTab, setToolsSubTab] = useState<'materials' | 'challenges' | 'tasks'>('materials');
  const [sideTab, setSideTab] = useState<'chat' | 'ai' | 'members'>('chat');
  const [mobileTab, setMobileTab] = useState<'whiteboard' | 'chat' | 'ai' | 'tools' | 'members'>(
    'whiteboard'
  );
  const [forcedAiIntentRequest, setForcedAiIntentRequest] = useState<{
    intent: 'TUTOR' | 'WHITEBOARD' | 'SUMMARY' | 'PROPOSE_CHALLENGE' | 'PROPOSE_TASKS';
    nonce: number;
  } | null>(null);

  // External realtime whiteboard sync state
  const [wbSyncState, setWbSyncState] = useState<StudyRoomWhiteboardState | null>(null);
  const [wbClearedNonce, setWbClearedNonce] = useState(0);
  const [peerAiStatus, setPeerAiStatus] = useState<{
    status: string;
    detail?: string;
    requesterName?: string;
  } | null>(null);
  const [peerAiStreamingText, setPeerAiStreamingText] = useState('');

  // Modals
  const [inviteOpen, setInviteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reportModal, setReportModal] = useState<{
    targetType: 'STUDY_ROOM' | 'STUDY_ROOM_MESSAGE' | 'STUDY_ROOM_MATERIAL' | 'USER';
    targetId: string;
    label: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Editable room settings state
  const [editName, setEditName] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editVisibility, setEditVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [editLockJoins, setEditLockJoins] = useState(false);
  const [editMaxParticipants, setEditMaxParticipants] = useState(12);
  const [editAllowVoice, setEditAllowVoice] = useState(true);
  const [editAllowChallenges, setEditAllowChallenges] = useState(true);
  const [editAllowMaterials, setEditAllowMaterials] = useState(true);
  const [editAllowTasks, setEditAllowTasks] = useState(true);
  const [editWbMode, setEditWbMode] = useState<WhiteboardEditMode>('ALL');
  const [savingSettings, setSavingSettings] = useState(false);

  const signalHandlersRef = useRef<Set<(evt: RoomRealtimeEvent) => void>>(new Set());

  const registerSignalHandler = useCallback((handler: (evt: RoomRealtimeEvent) => void) => {
    signalHandlersRef.current.add(handler);
    return () => {
      signalHandlersRef.current.delete(handler);
    };
  }, []);

  const setData = useCallback(
    (
      updater:
        | RoomHydrationResponse
        | null
        | ((prev: RoomHydrationResponse | null) => RoomHydrationResponse | null)
    ) => {
      const session = backgroundConnectionManager.getStudyRoom(roomId);
      if (!session) return;
      session.setCachedData(
        updater as
          | StudyRoomHydrationData
          | null
          | ((prev: StudyRoomHydrationData | null) => StudyRoomHydrationData | null)
      );
    },
    [roomId]
  );

  const hydrateRoom = useCallback(async () => {
    const uid = profile?.id || '';
    const session = backgroundConnectionManager.ensureStudyRoom(roomId, uid);
    const res = await session.hydrate({ silent: Boolean(session.getSnapshot().data) });
    if (!res) {
      if (!session.getSnapshot().data) {
        showToast(session.getSnapshot().loadError || 'No se pudo abrir la sala.', 'error');
        onExitToLobby();
      }
      return;
    }
    setHasMoreMessages((res.messages?.length || 0) >= 45);
    setEditName(res.room.name);
    setEditTopic(res.room.topic);
    setEditVisibility(res.room.visibility);
    setEditLockJoins(res.room.lockNewJoins);
    setEditMaxParticipants(res.room.maxParticipants);
    setEditAllowVoice(res.room.allowVoice);
    setEditAllowChallenges(res.room.allowChallenges);
    setEditAllowMaterials(res.room.allowParticipantMaterials);
    setEditAllowTasks(res.room.allowParticipantTasks);
    setEditWbMode(res.room.whiteboardEditMode);
    registerStudyRoom(roomId, { title: res.room.name, subtitle: res.room.subjectLabel });
  }, [roomId, profile?.id, registerStudyRoom, showToast, onExitToLobby]);

  useEffect(() => {
    const uid = profile?.id || '';
    const session = backgroundConnectionManager.ensureStudyRoom(roomId, uid);
    const snap = session.getSnapshot();
    if (snap.data) {
      setConnSnap(snap);
      setHasMoreMessages((snap.data.messages?.length || 0) >= 45);
      setEditName(snap.data.room.name);
      setEditTopic(snap.data.room.topic);
      setEditVisibility(snap.data.room.visibility);
      setEditLockJoins(snap.data.room.lockNewJoins);
      setEditMaxParticipants(snap.data.room.maxParticipants);
      setEditAllowVoice(snap.data.room.allowVoice);
      setEditAllowChallenges(snap.data.room.allowChallenges);
      setEditAllowMaterials(snap.data.room.allowParticipantMaterials);
      setEditAllowTasks(snap.data.room.allowParticipantTasks);
      setEditWbMode(snap.data.room.whiteboardEditMode);
      registerStudyRoom(roomId, {
        title: snap.data.room.name,
        subtitle: snap.data.room.subjectLabel,
      });
    } else {
      void hydrateRoom();
    }
    const unsub = session.subscribeState((nextSnap) => {
      setConnSnap(nextSnap);
    });
    return () => {
      unsub();
    };
  }, [roomId, profile?.id, hydrateRoom, registerStudyRoom]);

  const handleRealtimeEvent = useCallback(
    (evt: RoomRealtimeEvent) => {
      for (const fn of signalHandlersRef.current) {
        fn(evt);
      }

      const p = (evt.payload || {}) as Record<string, unknown>;
      switch (evt.type) {
        case 'room:chat:new': {
          const msg = p.message as StudyRoomMessageItem | undefined;
          if (!msg) break;
          setData((prev) => {
            if (!prev) return prev;
            if (prev.messages.some((m) => m.id === msg.id)) return prev;
            return { ...prev, messages: [...prev.messages, msg] };
          });
          break;
        }
        case 'room:chat:reaction': {
          const msgId = String(p.messageId || '');
          const reactions = (p.reactionsJson || {}) as Record<string, string[]>;
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  messages: prev.messages.map((m) =>
                    m.id === msgId ? { ...m, reactionsJson: reactions } : m
                  ),
                }
              : prev
          );
          break;
        }
        case 'room:chat:pin': {
          const msgId = String(p.messageId || '');
          const isPinned = Boolean(p.isPinned);
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  messages: prev.messages.map((m) => (m.id === msgId ? { ...m, isPinned } : m)),
                }
              : prev
          );
          break;
        }
        case 'room:chat:deleted': {
          const msgId = String(p.messageId || '');
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  messages: prev.messages.map((m) =>
                    m.id === msgId ? { ...m, isDeleted: true, content: '[Mensaje eliminado]' } : m
                  ),
                }
              : prev
          );
          break;
        }
        case 'room:wb:update': {
          const state = parseRealtimeWhiteboardPayload(p);
          if (state) {
            setWbSyncState(state);
            setData((prev) => (prev ? { ...prev, whiteboard: state } : prev));
          }
          break;
        }
        case 'room:wb:cleared': {
          setWbClearedNonce((n) => n + 1);
          const state = parseRealtimeWhiteboardPayload(p);
          if (state) {
            setWbSyncState(state);
            setData((prev) => (prev ? { ...prev, whiteboard: state } : prev));
          }
          break;
        }
        case 'room:ai:user_message': {
          const msg = p.message as StudyRoomAIMessageItem | undefined;
          if (!msg) break;
          setData((prev) => {
            if (!prev) return prev;
            if (prev.aiMessages.some((m) => m.id === msg.id)) return prev;
            return { ...prev, aiMessages: [...prev.aiMessages, msg] };
          });
          break;
        }
        case 'room:ai:status': {
          const requesterId = String(p.requesterUserId || '');
          if (requesterId && requesterId === profile?.id) break;
          setPeerAiStatus({
            status: String(p.status || 'PROCESSING'),
            detail: typeof p.detail === 'string' ? p.detail : undefined,
            requesterName: typeof p.requesterName === 'string' ? p.requesterName : undefined,
          });
          break;
        }
        case 'room:ai:delta': {
          const delta = typeof p.delta === 'string' ? p.delta : '';
          if (delta) {
            setPeerAiStreamingText((prev) => prev + delta);
          }
          break;
        }
        case 'room:ai:done': {
          setPeerAiStatus(null);
          setPeerAiStreamingText('');
          const msg = p.message as StudyRoomAIMessageItem | undefined;
          if (msg) {
            setData((prev) => {
              if (!prev) return prev;
              if (prev.aiMessages.some((m) => m.id === msg.id)) return prev;
              return { ...prev, aiMessages: [...prev.aiMessages, msg] };
            });
          } else {
            void apiFetch<{ messages: StudyRoomAIMessageItem[] }>(
              `/api/study-rooms/${roomId}/ai/messages`
            )
              .then((r) => {
                setData((prev) => (prev ? { ...prev, aiMessages: r.messages || [] } : prev));
              })
              .catch(() => {});
          }
          break;
        }
        case 'room:ai:error': {
          setPeerAiStatus(null);
          setPeerAiStreamingText('');
          break;
        }
        case 'room:ai:message': {
          void apiFetch<{ messages: StudyRoomAIMessageItem[] }>(
            `/api/study-rooms/${roomId}/ai/messages`
          )
            .then((r) => {
              setData((prev) => (prev ? { ...prev, aiMessages: r.messages || [] } : prev));
            })
            .catch(() => {});
          break;
        }
        case 'room:timer:update': {
          const timer = p.timer as StudyRoomTimerState | undefined;
          if (timer) {
            setData((prev) => (prev ? { ...prev, timer } : prev));
          }
          break;
        }
        case 'room:settings:updated': {
          const updatedRoom = p.room as StudyRoomSummary | undefined;
          if (updatedRoom) {
            setData((prev) => (prev ? { ...prev, room: updatedRoom } : prev));
          }
          break;
        }
        case 'room:members:updated':
        case 'room:material:added':
        case 'room:material:deleted':
        case 'room:materials:updated':
        case 'room:challenge:updated':
        case 'room:tasks:updated': {
          void hydrateRoom();
          break;
        }
        case 'room:kicked': {
          showToast(String(p.reason || 'Has salido o sido retirado de esta sala.'), 'error');
          onExitToLobby();
          break;
        }
        case 'room:moderated': {
          const st = String(p.status || '');
          if (st === 'DISABLED') {
            showToast('Esta sala ha sido deshabilitada por moderación.', 'error');
            onExitToLobby();
          } else {
            void hydrateRoom();
          }
          break;
        }
        default:
          break;
      }
    },
    [roomId, profile?.id, hydrateRoom, onExitToLobby, showToast]
  );

  useEffect(() => {
    const uid = profile?.id || '';
    const session = backgroundConnectionManager.ensureStudyRoom(roomId, uid);
    return session.subscribeEvents(handleRealtimeEvent);
  }, [roomId, profile?.id, handleRealtimeEvent]);

  const realtime = useMemo(() => {
    const sendCursor = (x: number, y: number, tool?: string) => {
      backgroundConnectionManager.getStudyRoom(roomId)?.sendCursor(x, y, tool);
    };
    const sendEphemeralStroke = (
      strokeId: string,
      color: string,
      strokeWidth: number,
      points: Array<{ x: number; y: number }>,
      ended = false
    ) => {
      backgroundConnectionManager
        .getStudyRoom(roomId)
        ?.sendEphemeralStroke(strokeId, color, strokeWidth, points, ended);
    };
    const sendTyping = (isTyping: boolean) => {
      backgroundConnectionManager.getStudyRoom(roomId)?.sendTyping(isTyping);
    };
    const sendWebRtcSignal = (type: string, payload: Record<string, unknown>) => {
      return (
        backgroundConnectionManager.getStudyRoom(roomId)?.sendWebRtcSignal(type, payload) ?? false
      );
    };
    return {
      status: connSnap.status,
      onlineUserIds: connSnap.onlineUserIds,
      voicePeers: connSnap.voicePeers,
      hasVoicePeersUpdate: connSnap.hasVoicePeersUpdate,
      typingUsers: connSnap.typingUsers,
      remoteCursors: connSnap.remoteCursors,
      ephemeralStrokes: connSnap.ephemeralStrokes,
      sendCursor,
      sendEphemeralStroke,
      sendTyping,
      sendWebRtcSignal,
    };
  }, [connSnap, roomId]);

  const activeMembers = useMemo(
    () => (data?.members || []).filter((m) => m.status === 'ACTIVE'),
    [data?.members]
  );
  const excludedMembers = useMemo(
    () => (data?.members || []).filter((m) => m.status === 'BANNED' || m.status === 'KICKED'),
    [data?.members]
  );
  const leftMembers = useMemo(
    () => (data?.members || []).filter((m) => m.status === 'LEFT'),
    [data?.members]
  );

  const myMember = useMemo(
    () => activeMembers.find((m) => m.userId === profile?.id) || null,
    [activeMembers, profile?.id]
  );

  const isHostOrMod = myMember?.role === 'OWNER' || myMember?.role === 'MODERATOR';
  const canEditWhiteboard = useMemo(() => {
    if (!data?.room || !myMember) return false;
    if (isHostOrMod) return true;
    if (data.room.whiteboardEditMode === 'HOSTS_ONLY') return false;
    if (data.room.whiteboardEditMode === 'SELECTED') return Boolean(myMember.canEditWhiteboard);
    return true;
  }, [data?.room, myMember, isHostOrMod]);

  const loadOlderMessages = async () => {
    if (!data || data.messages.length === 0) return;
    const oldest = data.messages[0].createdAt;
    try {
      const res = await apiFetch<{ messages: StudyRoomMessageItem[] }>(
        `/api/study-rooms/${roomId}/messages?before=${encodeURIComponent(oldest)}`
      );
      const older = res.messages || [];
      setHasMoreMessages(older.length >= 40);
      setData((prev) => {
        if (!prev) return prev;
        const existingIds = new Set(prev.messages.map((m) => m.id));
        const uniqueOlder = older.filter((m) => !existingIds.has(m.id));
        return { ...prev, messages: [...uniqueOlder, ...prev.messages] };
      });
    } catch {
      showToast('No se pudieron cargar mensajes anteriores.', 'error');
    }
  };

  const leaveRoomPermanently = async () => {
    try {
      await leaveStudyRoom(roomId);
      showToast('Has salido de la sala de estudio.', 'info');
      onExitToLobby();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo salir de la sala.', 'error');
    }
  };

  const saveRoomSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiFetch(`/api/study-rooms/${roomId}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          topic: editTopic.trim(),
          visibility: editVisibility,
          lockNewJoins: editLockJoins,
          maxParticipants: editMaxParticipants,
          allowVoice: editAllowVoice,
          allowChallenges: editAllowChallenges,
          allowParticipantMaterials: editAllowMaterials,
          allowParticipantTasks: editAllowTasks,
          whiteboardEditMode: editWbMode,
        }),
      });
      setSettingsOpen(false);
      showToast('Ajustes de la sala actualizados.', 'success');
      await hydrateRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar ajustes.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const moderateMember = async (
    targetUserId: string,
    action: 'set_role' | 'toggle_whiteboard' | 'mute_voice' | 'kick' | 'ban' | 'unban' | 'readmit',
    extra?: Record<string, unknown>
  ) => {
    try {
      await apiFetch(`/api/study-rooms/${roomId}/members/${targetUserId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, ...extra }),
      });
      showToast('Permisos de participante actualizados.', 'success');
      await hydrateRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Acción no permitida.', 'error');
    }
  };

  const createInvitationCode = async () => {
    try {
      const res = await apiFetch<{ invitation: StudyRoomInvitationItem }>(
        `/api/study-rooms/${roomId}/invitations`,
        {
          method: 'POST',
          body: JSON.stringify({ maxUses: 25, expiresHours: 168 }),
        }
      );
      setData((prev) =>
        prev ? { ...prev, invitations: [res.invitation, ...(prev.invitations || [])] } : prev
      );
      showToast(`Código generado: ${res.invitation.inviteCode}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo generar código.', 'error');
    }
  };

  const inviteFriendDirectly = async (friendId: string) => {
    try {
      await apiFetch(`/api/study-rooms/${roomId}/invite-friend`, {
        method: 'POST',
        body: JSON.stringify({ friendId }),
      });
      showToast('Invitación enviada al estudiante.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo invitar.', 'error');
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportModal || reportReason.trim().length < 3) return;
    setSubmittingReport(true);
    try {
      await apiFetch(`/api/study-rooms/${roomId}/report`, {
        method: 'POST',
        body: JSON.stringify({
          targetType: reportModal.targetType,
          targetId: reportModal.targetId,
          reason: reportReason.trim(),
          details: reportDetails.trim(),
        }),
      });
      setReportModal(null);
      setReportReason('');
      setReportDetails('');
      showToast('Reporte enviado al equipo de moderación.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar el reporte.', 'error');
    } finally {
      setSubmittingReport(false);
    }
  };

  if (loading || !data || !profile) {
    return <LoadingState rows={4} variant="workspace" label="Conectando a la sala de estudio..." />;
  }

  const { room, whiteboard, messages, aiMessages, materials, challenges, tasks, timer, invitations, friends } =
    data;

  const onlineIdsSet = new Set(realtime.onlineUserIds);
  const voicePeers = realtime.hasVoicePeersUpdate
    ? realtime.voicePeers
    : data.voicePeers || [];

  const chatTabsNode = (
    <StudyRoomChatTabs
      roomId={roomId}
      currentUserId={profile.id}
      isHostOrMod={isHostOrMod}
      allowChallenges={room.allowChallenges}
      activeSubTab={sideTab === 'ai' ? 'ai' : 'chat'}
      onSwitchSubTab={(sub) => {
        setSideTab(sub);
        setMobileTab(sub);
      }}
      messages={messages}
      hasMoreMessages={hasMoreMessages}
      onLoadOlderMessages={loadOlderMessages}
      onMessageCreated={(msg) =>
        setData((prev) =>
          prev && !prev.messages.some((m) => m.id === msg.id)
            ? { ...prev, messages: [...prev.messages, msg] }
            : prev
        )
      }
      onMessageReacted={(messageId, reactionsJson) =>
        setData((prev) =>
          prev
            ? {
                ...prev,
                messages: prev.messages.map((m) =>
                  m.id === messageId ? { ...m, reactionsJson } : m
                ),
              }
            : prev
        )
      }
      onMessagePinned={(messageId, isPinned) =>
        setData((prev) =>
          prev
            ? {
                ...prev,
                messages: prev.messages.map((m) => (m.id === messageId ? { ...m, isPinned } : m)),
              }
            : prev
        )
      }
      onMessageDeleted={(messageId) =>
        setData((prev) =>
          prev
            ? {
                ...prev,
                messages: prev.messages.map((m) =>
                  m.id === messageId ? { ...m, isDeleted: true, content: '[Mensaje eliminado]' } : m
                ),
              }
            : prev
        )
      }
      onReportMessage={(msgId, preview) =>
        setReportModal({
          targetType: 'STUDY_ROOM_MESSAGE',
          targetId: msgId,
          label: preview,
        })
      }
      typingUsers={realtime.typingUsers}
      onSendTyping={realtime.sendTyping}
      materials={materials}
      aiMessages={aiMessages}
      onAiMessageAppended={(msg) =>
        setData((prev) => {
          if (!prev) return prev;
          if (prev.aiMessages.some((m) => m.id === msg.id)) return prev;
          return { ...prev, aiMessages: [...prev.aiMessages, msg] };
        })
      }
      onAiWhiteboardWritten={() => {
        void hydrateRoom();
        setDesktopCenterTab('whiteboard');
        setMobileTab('whiteboard');
      }}
      onRoomChallengesOrTasksCreated={() => {
        void hydrateRoom();
      }}
      forcedAiIntentRequest={forcedAiIntentRequest}
      peerAiStatus={peerAiStatus}
      peerAiStreamingText={peerAiStreamingText}
    />
  );

  const membersPanelNode = (
    <div className="rounded-3xl ms-surface border border-slate-200/80 dark:border-slate-700/80 p-4 space-y-4 overflow-y-auto max-h-[540px]">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
          Participantes ({activeMembers.length}/{room.maxParticipants})
        </h3>
        {(room.visibility === 'PUBLIC' || isHostOrMod) && (
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Invitar</span>
          </button>
        )}
      </div>

      <div className="divide-y divide-slate-200/60 dark:divide-white/10">
        {activeMembers.map((m) => {
          const isOnline =
            m.userId === profile.id || onlineIdsSet.has(m.userId) || m.presence === 'ONLINE';
          const canModTarget = isHostOrMod && m.userId !== profile.id && m.role !== 'OWNER';

          return (
            <div key={m.memberId} className="py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-white truncate">
                    {m.displayName}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {m.role === 'OWNER'
                      ? 'Anfitrión'
                      : m.role === 'MODERATOR'
                      ? 'Moderador'
                      : 'Miembro'}{' '}
                    · Nv. {m.level} ·{' '}
                    <span className={isOnline ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
                      {isOnline ? 'En línea' : 'Desconectado'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {canModTarget && room.whiteboardEditMode === 'SELECTED' && (
                  <button
                    type="button"
                    onClick={() =>
                      void moderateMember(m.userId, 'toggle_whiteboard', {
                        canEditWhiteboard: !m.canEditWhiteboard,
                      })
                    }
                    title={
                      m.canEditWhiteboard
                        ? 'Revocar permiso de pizarra'
                        : 'Permitir dibujar en pizarra'
                    }
                    className={`p-1.5 rounded-lg ${
                      m.canEditWhiteboard
                        ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/40'
                        : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <PenTool className="w-3.5 h-3.5" />
                  </button>
                )}

                {canModTarget && (
                  <button
                    type="button"
                    onClick={() =>
                      void moderateMember(m.userId, 'mute_voice', {
                        muted: !m.voiceMutedByMod,
                      })
                    }
                    title={m.voiceMutedByMod ? 'Quitar silencio de mod' : 'Silenciar voz'}
                    className={`p-1.5 rounded-lg ${
                      m.voiceMutedByMod
                        ? 'text-red-600 bg-red-50 dark:bg-red-950/40'
                        : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <MicOff className="w-3.5 h-3.5" />
                  </button>
                )}

                {myMember?.role === 'OWNER' && m.userId !== profile.id && (
                  <button
                    type="button"
                    onClick={() =>
                      void moderateMember(m.userId, 'set_role', {
                        role: m.role === 'MODERATOR' ? 'MEMBER' : 'MODERATOR',
                      })
                    }
                    title={
                      m.role === 'MODERATOR' ? 'Quitar moderador' : 'Hacer moderador'
                    }
                    className={`p-1.5 rounded-lg ${
                      m.role === 'MODERATOR'
                        ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/40'
                        : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                  </button>
                )}

                {canModTarget && (
                  <>
                    <button
                      type="button"
                      onClick={() => void moderateMember(m.userId, 'kick')}
                      title="Expulsar de la sala"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void moderateMember(m.userId, 'ban')}
                      title="Vetar permanentemente de esta sala"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                    >
                      <Ban className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {m.userId !== profile.id && (
                  <button
                    type="button"
                    onClick={() =>
                      setReportModal({
                        targetType: 'USER',
                        targetId: m.userId,
                        label: m.displayName,
                      })
                    }
                    title="Reportar usuario"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {isHostOrMod && excludedMembers.length > 0 && (
        <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Expulsados y vetados ({excludedMembers.length})
          </p>
          {excludedMembers.map((bm) => (
            <div
              key={bm.memberId}
              className="rounded-xl border border-slate-200/70 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {bm.displayName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {bm.status === 'BANNED' ? 'Vetado' : 'Expulsado'}
                    {bm.bannedReason ? ` · ${bm.bannedReason}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void moderateMember(bm.userId, 'readmit')}
                    className="rounded-lg bg-blue-600 text-white px-2.5 py-1 text-[11px] font-semibold hover:bg-blue-700"
                  >
                    Readmitir
                  </button>
                  <button
                    type="button"
                    onClick={() => void moderateMember(bm.userId, 'unban')}
                    className="rounded-lg border border-slate-300 dark:border-slate-600 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Permitir entrar
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {isHostOrMod && leftMembers.length > 0 && (
        <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Salieron anteriormente ({leftMembers.length})
          </p>
          {leftMembers.map((lm) => (
            <div key={lm.memberId} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 truncate">{lm.displayName}</span>
              <button
                type="button"
                onClick={() => void moderateMember(lm.userId, 'readmit')}
                className="text-blue-600 dark:text-blue-400 hover:underline font-medium shrink-0"
              >
                Readmitir
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Top Room Header Bar */}
      <header className="rounded-3xl ms-surface px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExitToLobby}
            className="rounded-xl ms-surface-inset p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 dark:text-slate-200"
            title="Volver al listado de salas"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-blue-300">
                {room.visibility === 'PRIVATE' ? (
                  <Lock className="w-3 h-3" />
                ) : (
                  <Globe className="w-3 h-3" />
                )}
                <span>{room.visibility === 'PRIVATE' ? 'Privada' : 'Pública'}</span>
              </span>
              <span>·</span>
              <span>{room.subjectLabel}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                {realtime.status === 'CONNECTED' ? (
                  <Wifi className="w-3 h-3 text-emerald-600" />
                ) : (
                  <WifiOff className="w-3 h-3 text-amber-600" />
                )}
                <span>
                  {realtime.status === 'CONNECTED'
                    ? 'Sincronizada'
                    : realtime.status === 'RECONNECTING'
                    ? 'Reconectando…'
                    : 'Sin conexión'}
                </span>
              </span>
            </div>
            <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
              {room.name}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              openVoiceModal({
                roomId: room.id,
                roomName: room.name,
                roomScope: 'PRIVATE',
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-xs font-medium text-blue-700 dark:text-blue-300"
            title="Abrir tutor de voz privado en esta sala"
          >
            <Mic className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Voz IA privada</span>
          </button>

          {isHostOrMod && room.allowVoice && (
            <button
              type="button"
              onClick={() =>
                openVoiceModal({
                  roomId: room.id,
                  roomName: room.name,
                  roomScope: 'SHARED',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-xs font-medium text-emerald-700 dark:text-emerald-300"
              title="Iniciar asistente de voz compartido para la sala"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Voz IA sala</span>
            </button>
          )}

          {(room.visibility === 'PUBLIC' || isHostOrMod) && (
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <UserPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span className="hidden sm:inline">Invitar</span>
            </button>
          )}

          {isHostOrMod && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ajustes</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setReportModal({
                targetType: 'STUDY_ROOM',
                targetId: room.id,
                label: room.name,
              })
            }
            className="rounded-xl ms-surface-inset p-2 min-h-[40px] text-slate-500 hover:text-amber-600"
            title="Reportar sala"
          >
            <ShieldAlert className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void leaveRoomPermanently()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-3 py-2 min-h-[40px] text-xs font-semibold text-red-700 dark:text-red-300"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Salir</span>
          </button>
        </div>
      </header>

      {/* Voice Audio Bar (persists globally via VoiceCallContext) */}
      <StudyRoomVoiceBar
        roomId={roomId}
        roomName={room.name}
        subjectLabel={room.subjectLabel}
        currentUserId={profile.id}
        allowVoice={room.allowVoice}
        voiceMutedByMod={Boolean(myMember?.voiceMutedByMod)}
        realtimeConnected={realtime.status === 'CONNECTED'}
        voicePeers={voicePeers}
      />

      {/* Mobile Workspace Tabs (5 clean tabs) */}
      <div className="lg:hidden grid grid-cols-5 gap-1 rounded-2xl ms-surface-inset p-1">
        {[
          { id: 'whiteboard' as const, label: 'Pizarra', icon: <Presentation className="w-4 h-4" /> },
          { id: 'chat' as const, label: 'Chat', icon: <MessageSquare className="w-4 h-4" /> },
          { id: 'ai' as const, label: 'IA', icon: <Sparkles className="w-4 h-4" /> },
          { id: 'tools' as const, label: 'Extras', icon: <FolderOpen className="w-4 h-4" /> },
          { id: 'members' as const, label: 'Grupo', icon: <Users className="w-4 h-4" /> },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setMobileTab(item.id);
              if (item.id === 'chat' || item.id === 'ai') setSideTab(item.id);
              if (item.id === 'whiteboard' || item.id === 'tools') {
                setDesktopCenterTab(item.id);
              }
            }}
            className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 min-h-[46px] text-[11px] font-medium transition-colors ${
              mobileTab === item.id
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* UNIFIED SINGLE-MOUNT COLLABORATIVE WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Main Collaborative Stage (Whiteboard + Tools) */}
        <div className="lg:col-span-8 space-y-3">
          <div className="hidden lg:inline-flex rounded-2xl ms-surface-inset p-1 gap-1">
            <button
              type="button"
              onClick={() => {
                setDesktopCenterTab('whiteboard');
                setMobileTab('whiteboard');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                desktopCenterTab === 'whiteboard'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800'
              }`}
            >
              <Presentation className="w-3.5 h-3.5" />
              <span>Pizarra colaborativa</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDesktopCenterTab('tools');
                setMobileTab('tools');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                desktopCenterTab === 'tools'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Materiales, Retos y Pomodoro</span>
            </button>
          </div>

          <div
            className={`${mobileTab === 'whiteboard' ? 'block' : 'hidden'} ${
              desktopCenterTab === 'whiteboard' ? 'lg:block' : 'lg:hidden'
            }`}
          >
            <StudyRoomWhiteboard
              roomId={roomId}
              currentUserId={profile.id}
              currentUserName={profile.displayName}
              canEdit={canEditWhiteboard}
              isHostOrMod={isHostOrMod}
              whiteboardEditMode={room.whiteboardEditMode}
              initialState={whiteboard}
              remoteCursors={realtime.remoteCursors}
              ephemeralStrokes={realtime.ephemeralStrokes}
              onSendCursor={realtime.sendCursor}
              onSendEphemeralStroke={realtime.sendEphemeralStroke}
              onAskAiExplainOnBoard={() => {
                setSideTab('ai');
                setMobileTab('ai');
                setForcedAiIntentRequest({ intent: 'WHITEBOARD', nonce: Date.now() });
              }}
              externalSyncState={wbSyncState}
              externalClearedNonce={wbClearedNonce}
              onStateSynced={(syncedWb) =>
                setData((prev) => (prev ? { ...prev, whiteboard: syncedWb } : prev))
              }
            />
          </div>

          <div
            className={`${mobileTab === 'tools' ? 'block' : 'hidden'} ${
              desktopCenterTab === 'tools' ? 'lg:block' : 'lg:hidden'
            }`}
          >
            <StudyRoomToolsDrawer
              roomId={roomId}
              currentUserId={profile.id}
              isHostOrMod={isHostOrMod}
              allowChallenges={room.allowChallenges}
              allowParticipantMaterials={room.allowParticipantMaterials}
              allowParticipantTasks={room.allowParticipantTasks}
              members={data.members}
              materials={materials}
              challenges={challenges}
              tasks={tasks}
              timer={timer}
              activeSubTab={toolsSubTab}
              onSwitchSubTab={setToolsSubTab}
              onRefreshRoom={hydrateRoom}
              onAskAiAboutMaterial={() => {
                setSideTab('ai');
                setMobileTab('ai');
                setForcedAiIntentRequest({ intent: 'TUTOR', nonce: Date.now() });
              }}
              onReportTarget={(tt, id, label) =>
                setReportModal({ targetType: tt, targetId: id, label })
              }
            />
          </div>
        </div>

        {/* Right Side Panel (Chat / AI / Participants) */}
        <div className="lg:col-span-4 space-y-3 lg:h-[640px] flex flex-col">
          <div className="hidden lg:flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setSideTab((prev) => (prev === 'members' ? 'chat' : 'members'))}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                sideTab === 'members'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'ms-surface-inset text-slate-700 dark:text-slate-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span className="tabular-nums">Grupo ({activeMembers.length})</span>
            </button>
          </div>

          <div
            className={`${
              mobileTab === 'chat' || mobileTab === 'ai' ? 'block h-[520px]' : 'hidden'
            } ${sideTab !== 'members' ? 'lg:block lg:flex-1 lg:min-h-0' : 'lg:hidden'}`}
          >
            {chatTabsNode}
          </div>

          <div
            className={`${mobileTab === 'members' ? 'block' : 'hidden'} ${
              sideTab === 'members' ? 'lg:block lg:flex-1 lg:min-h-0' : 'lg:hidden'
            }`}
          >
            {membersPanelNode}
          </div>
        </div>
      </div>

      {/* Invite Friends & Codes Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invitar compañeros a la sala"
      >
        <div className="space-y-5 text-xs">
          {isHostOrMod && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                  <span>Códigos y enlaces de invitación</span>
                </p>
                <button
                  type="button"
                  onClick={() => void createInvitationCode()}
                  className="inline-flex items-center gap-1 liquid-btn-primary rounded-lg px-3 py-1.5 font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Generar código</span>
                </button>
              </div>

              {invitations.length === 0 ? (
                <p className="text-slate-400">Genera un código para compartirlo con tu grupo.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-40 overflow-y-auto">
                  {invitations.map((inv) => {
                    const shareLink = `${window.location.origin}/?roomCode=${encodeURIComponent(
                      inv.inviteCode
                    )}`;
                    return (
                      <div key={inv.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-mono font-bold text-slate-900 dark:text-white">
                            {inv.inviteCode}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            Usos: {inv.useCount}
                            {inv.maxUses ? `/${inv.maxUses}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(shareLink);
                            setCopiedCode(inv.inviteCode);
                            setTimeout(() => setCopiedCode(null), 2000);
                            showToast('Enlace de invitación copiado.', 'success');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg ms-surface-inset px-2.5 py-1.5 font-medium"
                        >
                          {copiedCode === inv.inviteCode ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>Copiar enlace</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2 border-t border-slate-200/70 dark:border-white/10 pt-3">
            <p className="font-semibold text-slate-900 dark:text-white">
              Invitar a tus amigos en MyStudent
            </p>
            {friends.length === 0 ? (
              <p className="text-slate-400">Aún no tienes amigos añadidos en Social.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                {friends.map((fr) => {
                  const alreadyIn = activeMembers.some((m) => m.userId === fr.id);
                  return (
                    <div key={fr.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar name={fr.displayName} src={fr.avatarUrl} size="sm" />
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {fr.displayName}
                        </span>
                      </div>
                      {alreadyIn ? (
                        <span className="text-[11px] text-emerald-600">Ya en la sala</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void inviteFriendDirectly(fr.id)}
                          className="rounded-lg ms-surface-inset px-3 py-1.5 font-medium text-blue-700 dark:text-blue-300"
                        >
                          Invitar
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Room Settings Modal */}
      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Configuración y permisos de la sala"
      >
        <form onSubmit={saveRoomSettings} className="space-y-3 text-xs">
          <div className="space-y-1">
            <label className="font-medium text-slate-700 dark:text-slate-200">Nombre de sala</label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>

          <div className="space-y-1">
            <label className="font-medium text-slate-700 dark:text-slate-200">Tema de estudio</label>
            <input
              type="text"
              value={editTopic}
              onChange={(e) => setEditTopic(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Visibilidad"
              value={editVisibility}
              onChange={(val) => setEditVisibility(val as 'PUBLIC' | 'PRIVATE')}
              options={[
                { value: 'PUBLIC', label: 'Pública' },
                { value: 'PRIVATE', label: 'Privada' },
              ]}
            />
            <div className="space-y-1">
              <label className="font-medium text-slate-700 dark:text-slate-200">Aforo máximo</label>
              <input
                type="number"
                min={2}
                max={50}
                value={editMaxParticipants}
                onChange={(e) => setEditMaxParticipants(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          </div>

          <Select
            label="Edición en pizarra"
            value={editWbMode}
            onChange={(val) => setEditWbMode(val as WhiteboardEditMode)}
            options={[
              { value: 'ALL', label: 'Todos los participantes' },
              { value: 'SELECTED', label: 'Solo miembros autorizados' },
              { value: 'HOSTS_ONLY', label: 'Solo anfitrión y moderadores' },
            ]}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editLockJoins}
                onChange={(e) => setEditLockJoins(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Cerrar nuevos ingresos</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editAllowVoice}
                onChange={(e) => setEditAllowVoice(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Audio en tiempo real</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editAllowChallenges}
                onChange={(e) => setEditAllowChallenges(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Retos colaborativos</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editAllowMaterials}
                onChange={(e) => setEditAllowMaterials(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Materiales de participantes</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editAllowTasks}
                onChange={(e) => setEditAllowTasks(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Tareas compartidas</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingSettings}
              className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold disabled:opacity-50"
            >
              {savingSettings ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Safety Report Modal */}
      <Modal
        open={Boolean(reportModal)}
        onClose={() => setReportModal(null)}
        title="Reportar comportamiento o contenido"
      >
        {reportModal && (
          <form onSubmit={submitReport} className="space-y-3 text-xs">
            <p className="text-slate-500">
              Elemento reportado: <strong>{reportModal.label}</strong>
            </p>
            <input
              type="text"
              required
              minLength={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Motivo breve (ej. spam, lenguaje inapropiado...)"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
            <textarea
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Detalles adicionales opcionales..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportModal(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 font-semibold"
              >
                {submittingReport ? 'Enviando…' : 'Enviar reporte'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
