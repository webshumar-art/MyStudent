import { useCallback, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useGlobalActivities } from '../../services/activityPersistence/GlobalActivityManager.tsx';
import { StudyRoomsDiscoveryView } from './StudyRoomsDiscoveryView.tsx';
import { StudyRoomWorkspaceView } from './StudyRoomWorkspaceView.tsx';
import type { Subject } from '../../types/mystudent.ts';
import type { StudyRoomInvitationItem, StudyRoomSummary } from '../../types/studyRooms.ts';

interface StudyRoomsViewProps {
  initialRoomId?: string | null;
  initialJoinCode?: string | null;
  onConsumedDeepLink?: () => void;
}

export function StudyRoomsView({
  initialRoomId = null,
  initialJoinCode = null,
  onConsumedDeepLink,
}: StudyRoomsViewProps) {
  const { subscribeRealtime } = useAuth();
  const { showToast } = useToast();
  const {
    activeStudyRoomIds,
    lastFocusedStudyRoomId,
    setLastFocusedStudyRoomId,
    registerStudyRoom,
  } = useGlobalActivities();

  const [activeRoomId, setActiveRoomId] = useState<string | null>(
    () => initialRoomId || lastFocusedStudyRoomId || activeStudyRoomIds[0] || null
  );
  const [loading, setLoading] = useState(true);
  const [schemaRequired, setSchemaRequired] = useState(false);

  const [myRooms, setMyRooms] = useState<StudyRoomSummary[]>([]);
  const [previousPrivateRooms, setPreviousPrivateRooms] = useState<StudyRoomSummary[]>([]);
  const [publicRooms, setPublicRooms] = useState<StudyRoomSummary[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<StudyRoomInvitationItem[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);

  const [filters, setFilters] = useState({
    q: '',
    language: 'ALL',
    onlyAvailable: false,
  });

  const enterRoom = useCallback(
    (id: string) => {
      setActiveRoomId(id);
      setLastFocusedStudyRoomId(id);
      registerStudyRoom(id);
    },
    [registerStudyRoom, setLastFocusedStudyRoomId]
  );

  const loadDiscovery = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filters.q.trim()) qs.set('q', filters.q.trim());
      if (filters.language !== 'ALL') qs.set('language', filters.language);
      if (filters.onlyAvailable) qs.set('availableOnly', 'true');

      const [roomsRes, subjRes] = await Promise.all([
        apiFetch<{
          myRooms: StudyRoomSummary[];
          previousPrivateRooms?: StudyRoomSummary[];
          publicRooms: StudyRoomSummary[];
          pendingInvitations: StudyRoomInvitationItem[];
        }>(`/api/study-rooms?${qs.toString()}`),
        apiFetch<{ subjects: Subject[] }>('/api/academic/subjects').catch(() => ({ subjects: [] })),
      ]);

      setSchemaRequired(false);
      setMyRooms(roomsRes.myRooms || []);
      setPreviousPrivateRooms(roomsRes.previousPrivateRooms || []);
      setPublicRooms(roomsRes.publicRooms || []);
      setPendingInvitations(roomsRes.pendingInvitations || []);
      setSubjects(subjRes.subjects || []);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'STUDY_ROOMS_MIGRATION_REQUIRED') {
        setSchemaRequired(true);
      } else {
        showToast('No se pudieron cargar las salas de estudio.', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [filters, showToast]);

  useEffect(() => {
    if (!activeRoomId) {
      void loadDiscovery();
    }
  }, [activeRoomId, loadDiscovery]);

  // Restore active background room if recovery completes shortly after mounting
  useEffect(() => {
    if (!activeRoomId && !initialRoomId && !initialJoinCode && lastFocusedStudyRoomId) {
      setActiveRoomId(lastFocusedStudyRoomId);
    }
  }, [activeRoomId, initialJoinCode, initialRoomId, lastFocusedStudyRoomId]);

  // Real-time lobby refresh when invited, unbanned, readmitted, or room visibility/status changes
  useEffect(() => {
    const unsub = subscribeRealtime((evt) => {
      if (activeRoomId) return;
      if (evt.type === 'study_rooms:updated') {
        void loadDiscovery();
        return;
      }
      if (evt.type === 'notification:new') {
        const payload = (evt.payload || {}) as Record<string, unknown>;
        const nType = String(payload.type || '');
        if (nType.startsWith('STUDY_ROOM_')) {
          void loadDiscovery();
        }
      }
    });
    const onFocus = () => {
      if (!activeRoomId) void loadDiscovery();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
    };
  }, [activeRoomId, subscribeRealtime, loadDiscovery]);

  // Auto-join private room if user opened a deep link with ?roomCode=...
  useEffect(() => {
    if (!initialJoinCode) return;
    let active = true;
    const code = initialJoinCode;
    onConsumedDeepLink?.();

    apiFetch<{ roomId?: string; room?: StudyRoomSummary }>('/api/study-rooms/join-by-code', {
      method: 'POST',
      body: JSON.stringify({ code }),
    })
      .then((res) => {
        if (!active) return;
        const targetId = res.roomId || res.room?.id;
        if (targetId) {
          enterRoom(targetId);
          showToast('Has entrado a la sala mediante invitación.', 'success');
        }
      })
      .catch((err) => {
        if (!active) return;
        showToast(
          err instanceof Error ? err.message : 'No se pudo procesar el código de sala.',
          'error'
        );
      });

    return () => {
      active = false;
    };
  }, [initialJoinCode, onConsumedDeepLink, showToast, enterRoom]);

  useEffect(() => {
    if (initialRoomId) {
      enterRoom(initialRoomId);
      onConsumedDeepLink?.();
    }
  }, [initialRoomId, onConsumedDeepLink, enterRoom]);

  if (activeRoomId) {
    return (
      <StudyRoomWorkspaceView
        roomId={activeRoomId}
        onExitToLobby={() => {
          setActiveRoomId(null);
          setLastFocusedStudyRoomId(null);
          void loadDiscovery();
        }}
      />
    );
  }

  return (
    <StudyRoomsDiscoveryView
      loading={loading}
      schemaRequired={schemaRequired}
      myRooms={myRooms}
      previousPrivateRooms={previousPrivateRooms}
      publicRooms={publicRooms}
      pendingInvitations={pendingInvitations}
      subjects={subjects}
      onRefresh={loadDiscovery}
      onEnterRoom={enterRoom}
      filters={filters}
      onFiltersChange={setFilters}
    />
  );
}
