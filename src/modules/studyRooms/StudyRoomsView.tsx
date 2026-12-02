import { useCallback, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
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
  const { showToast } = useToast();

  const [activeRoomId, setActiveRoomId] = useState<string | null>(initialRoomId || null);
  const [loading, setLoading] = useState(true);
  const [schemaRequired, setSchemaRequired] = useState(false);

  const [myRooms, setMyRooms] = useState<StudyRoomSummary[]>([]);
  const [publicRooms, setPublicRooms] = useState<StudyRoomSummary[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<StudyRoomInvitationItem[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);

  const [filters, setFilters] = useState({
    q: '',
    language: 'ALL',
    onlyAvailable: false,
  });

  const loadDiscovery = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filters.q.trim()) qs.set('q', filters.q.trim());
      if (filters.language !== 'ALL') qs.set('language', filters.language);
      if (filters.onlyAvailable) qs.set('onlyAvailable', 'true');

      const [roomsRes, subjRes] = await Promise.all([
        apiFetch<{
          myRooms: StudyRoomSummary[];
          publicRooms: StudyRoomSummary[];
          pendingInvitations: StudyRoomInvitationItem[];
        }>(`/api/study-rooms?${qs.toString()}`),
        apiFetch<{ subjects: Subject[] }>('/api/academic/subjects').catch(() => ({ subjects: [] })),
      ]);

      setSchemaRequired(false);
      setMyRooms(roomsRes.myRooms || []);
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

  // Auto-join private room if user opened a deep link with ?roomCode=...
  useEffect(() => {
    if (!initialJoinCode) return;
    let active = true;
    const code = initialJoinCode;
    onConsumedDeepLink?.();

    apiFetch<{ roomId: string }>('/api/study-rooms/join-by-code', {
      method: 'POST',
      body: JSON.stringify({ code }),
    })
      .then((res) => {
        if (!active) return;
        setActiveRoomId(res.roomId);
        showToast('Has entrado a la sala mediante invitación.', 'success');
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
  }, [initialJoinCode, onConsumedDeepLink, showToast]);

  useEffect(() => {
    if (initialRoomId) {
      setActiveRoomId(initialRoomId);
      onConsumedDeepLink?.();
    }
  }, [initialRoomId, onConsumedDeepLink]);

  if (activeRoomId) {
    return (
      <StudyRoomWorkspaceView
        roomId={activeRoomId}
        onExitToLobby={() => {
          setActiveRoomId(null);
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
      publicRooms={publicRooms}
      pendingInvitations={pendingInvitations}
      subjects={subjects}
      onRefresh={loadDiscovery}
      onEnterRoom={(id) => setActiveRoomId(id)}
      filters={filters}
      onFiltersChange={setFilters}
    />
  );
}
