import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  Flag,
  KeyRound,
  Link2,
  MessageSquare,
  Plus,
  Search,
  Share2,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, uploadFileToServer } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { ShareResourceModal } from '../../components/ui/ShareResourceModal.tsx';
import { CommunityFeedTab } from './CommunityFeedTab.tsx';
import { PollsSection } from './PollsSection.tsx';
import { EventsSection } from './EventsSection.tsx';
import { InvitationsTab } from './InvitationsTab.tsx';

interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  educationLevel: string;
  course: string;
  level: number;
  xp: number;
  rankTitle: string;
}

interface StudyGroupSummary {
  id: string;
  name: string;
  description: string;
  imageUrl: string | null;
  conversationId: string | null;
  myRole: string;
  memberCount: number;
}

export function SocialView({
  onOpenConversation,
  mode = 'all',
  embedded = false,
}: {
  onOpenConversation: (convId: string) => void;
  mode?: 'activity' | 'network' | 'all';
  embedded?: boolean;
}) {
  const { showToast } = useToast();

  const [shareGroupModal, setShareGroupModal] = useState<StudyGroupSummary | null>(null);
  const [loading, setLoading] = useState(true);

  // Friends & search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicUser[]>([]);
  const [friends, setFriends] = useState<Array<{ friendshipId: string; user: PublicUser | null }>>([]);
  const [incoming, setIncoming] = useState<Array<{ friendshipId: string; user: PublicUser | null }>>([]);
  const [outgoing, setOutgoing] = useState<Array<{ friendshipId: string; user: PublicUser | null }>>([]);
  const [viewedProfile, setViewedProfile] = useState<{
    profile: PublicUser;
    achievements: Array<{ id: string; name: string; description: string }>;
  } | null>(null);

  // Report modal
  const [reportTarget, setReportTarget] = useState<{ type: string; id: string; label: string } | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');

  // Groups
  const [groups, setGroups] = useState<StudyGroupSummary[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<{
    group: StudyGroupSummary;
    myRole: string;
    members: Array<{ profileId: string; displayName: string; username: string; avatarUrl: string | null; role: string; level: number }>;
    invitations: Array<{ id: string; code: string; isRevoked: boolean }>;
  } | null>(null);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [joinGroupOpen, setJoinGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupImgUrl, setGroupImgUrl] = useState<string | null>(null);
  const [groupJoinCode, setGroupJoinCode] = useState('');

  const loadSocial = useCallback(async () => {
    try {
      const [friendsRes, usersRes, groupsRes] = await Promise.all([
        apiFetch<{
          friends: Array<{ friendshipId: string; user: PublicUser | null }>;
          incomingRequests: Array<{ friendshipId: string; user: PublicUser | null }>;
          outgoingRequests: Array<{ friendshipId: string; user: PublicUser | null }>;
        }>('/api/social/friends'),
        apiFetch<{ users: PublicUser[] }>('/api/social/users/search'),
        apiFetch<{ groups: StudyGroupSummary[] }>('/api/social/groups'),
      ]);
      setFriends(friendsRes.friends);
      setIncoming(friendsRes.incomingRequests);
      setOutgoing(friendsRes.outgoingRequests);
      setSearchResults(usersRes.users);
      setGroups(groupsRes.groups);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error cargando comunidad.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadSocial();
  }, [loadSocial]);

  const runSearch = async (q: string) => {
    setSearchQuery(q);
    try {
      const res = await apiFetch<{ users: PublicUser[] }>(
        `/api/social/users/search?q=${encodeURIComponent(q)}`
      );
      setSearchResults(res.users);
    } catch {
      // ignore transient
    }
  };

  const openPublicProfile = async (userId: string) => {
    try {
      const res = await apiFetch<{
        profile: PublicUser;
        achievements: Array<{ id: string; name: string; description: string }>;
      }>(`/api/social/users/${userId}`);
      setViewedProfile(res);
    } catch {
      showToast('No se pudo cargar el perfil público.', 'error');
    }
  };

  const sendFriendRequest = async (targetUserId: string) => {
    try {
      await apiFetch('/api/social/friends/request', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      showToast('Solicitud de amistad enviada.', 'success');
      loadSocial();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.', 'error');
    }
  };

  const respondRequest = async (id: string, action: 'ACCEPT' | 'REJECT') => {
    try {
      await apiFetch(`/api/social/friends/${id}/respond`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      showToast(action === 'ACCEPT' ? 'Amigo añadido.' : 'Solicitud rechazada.', 'info');
      loadSocial();
    } catch {
      showToast('No se pudo responder.', 'error');
    }
  };

  const removeFriendship = async (id: string) => {
    try {
      await apiFetch(`/api/social/friends/${id}`, { method: 'DELETE' });
      showToast('Relación eliminada.', 'info');
      loadSocial();
    } catch {
      showToast('No se pudo eliminar.', 'error');
    }
  };

  const startDirectChat = async (targetUserId: string) => {
    try {
      const res = await apiFetch<{ conversation: { id: string } }>('/api/social/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      onOpenConversation(res.conversation.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo abrir el chat.', 'error');
    }
  };

  const blockUser = async (targetUserId: string) => {
    try {
      await apiFetch('/api/social/blocks', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      showToast('Usuario bloqueado.', 'info');
      setViewedProfile(null);
      loadSocial();
    } catch {
      showToast('No se pudo bloquear al usuario.', 'error');
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    try {
      await apiFetch('/api/social/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: reportTarget.type,
          targetId: reportTarget.id,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      showToast('Reporte enviado al equipo de moderación.', 'success');
      setReportTarget(null);
      setReportReason('');
      setReportDetails('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar el reporte.', 'error');
    }
  };

  // Group handlers
  const handleGroupImg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const res = await uploadFileToServer(f, 'groups');
      setGroupImgUrl(res.url);
      showToast('Imagen subida.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error subiendo imagen.', 'error');
    }
  };

  const createGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ group: StudyGroupSummary; invitation: { code: string } }>(
        '/api/social/groups',
        {
          method: 'POST',
          body: JSON.stringify({ name: groupName, description: groupDesc, imageUrl: groupImgUrl }),
        }
      );
      showToast(`Grupo creado. Código: ${res.invitation.code}`, 'success');
      setCreateGroupOpen(false);
      setGroupName('');
      setGroupDesc('');
      setGroupImgUrl(null);
      await loadSocial();
      loadGroupDetail(res.group.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el grupo.', 'error');
    }
  };

  const joinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ group: StudyGroupSummary }>('/api/social/groups/join', {
        method: 'POST',
        body: JSON.stringify({ code: groupJoinCode.trim().toUpperCase() }),
      });
      showToast(`Te has unido a ${res.group.name}.`, 'success');
      setJoinGroupOpen(false);
      setGroupJoinCode('');
      await loadSocial();
      loadGroupDetail(res.group.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Código no válido.', 'error');
    }
  };

  const loadGroupDetail = async (id: string) => {
    try {
      const res = await apiFetch<typeof selectedGroup>(`/api/social/groups/${id}`);
      setSelectedGroup(res);
    } catch {
      showToast('No se pudo cargar el grupo.', 'error');
    }
  };

  const leaveOrDeleteGroup = async (grp: StudyGroupSummary, isOwner: boolean) => {
    try {
      if (isOwner) {
        await apiFetch(`/api/social/groups/${grp.id}`, { method: 'DELETE' });
        showToast('Grupo eliminado.', 'info');
      } else {
        await apiFetch(`/api/social/groups/${grp.id}/leave`, { method: 'POST' });
        showToast('Has salido del grupo.', 'info');
      }
      setSelectedGroup(null);
      loadSocial();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operación no permitida.', 'error');
    }
  };

  const revokeGroupInvite = async (groupId: string, invId: string) => {
    try {
      await apiFetch(`/api/social/groups/${groupId}/invitations/${invId}/revoke`, {
        method: 'PATCH',
      });
      showToast('Invitación del grupo revocada.', 'info');
      await loadGroupDetail(groupId);
    } catch {
      showToast('No se pudo revocar la invitación.', 'error');
    }
  };

  if (loading) return <LoadingState rows={4} />;

  const friendIdSet = new Set(friends.map((f) => f.user?.id).filter(Boolean));
  const pendingOutSet = new Set(outgoing.map((o) => o.user?.id).filter(Boolean));

  const showActivity = mode === 'activity' || mode === 'all';
  const showNetwork = mode === 'network' || mode === 'all';

  return (
    <div className="space-y-8">
      {!embedded && (
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Comunidad estudiantil
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Conecta con otros estudiantes, participa en encuestas y eventos o colabora en grupos de estudio.
          </p>
        </div>
      )}

      {showActivity && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 min-w-0">
            <CommunityFeedTab onReport={(target) => setReportTarget(target)} />
          </div>
          <div className="lg:col-span-5 space-y-6 min-w-0">
            <section className="glass-panel rounded-3xl p-5">
              <PollsSection />
            </section>
            <section className="glass-panel rounded-3xl p-5">
              <EventsSection />
            </section>
          </div>
        </div>
      )}

      {showNetwork && (
        <div className="space-y-8">
          {/* 1. Amigos y directorio de estudiantes */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  Amigos y directorio de estudiantes
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Encuentra compañeros de tu centro o curso y gestiona tus solicitudes.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {friends.length} amigos{incoming.length > 0 ? ` · ${incoming.length} solicitudes` : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-4">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => runSearch(e.target.value)}
                    placeholder="Buscar estudiantes por nombre, @usuario o curso..."
                    className="glass-control w-full rounded-2xl pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>

                {searchResults.length === 0 ? (
                  <EmptyState
                    icon={<Users className="w-5 h-5" />}
                    title="No hay otros estudiantes registrados aún"
                    description="Cuando más estudiantes se registren en MyStudent aparecerán aquí para conectar."
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {searchResults.map((u) => {
                      const isFriend = friendIdSet.has(u.id);
                      const isPending = pendingOutSet.has(u.id);
                      return (
                        <div
                          key={u.id}
                          className="glass-panel liquid-card-interactive rounded-2xl p-4 flex flex-col justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => openPublicProfile(u.id)}
                            className="flex items-center gap-3 text-left"
                          >
                            <Avatar name={u.displayName} src={u.avatarUrl} size="lg" />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {u.displayName}
                              </p>
                              <p className="text-xs text-slate-500 truncate">@{u.username}</p>
                              <p className="text-xs text-slate-400 truncate tabular-nums">
                                {u.educationLevel} · {u.course} · Nv. {u.level}
                              </p>
                            </div>
                          </button>
                          <div className="flex items-center gap-2 pt-2.5 border-t border-slate-200/60 dark:border-slate-800/70">
                            {isFriend ? (
                              <button
                                type="button"
                                onClick={() => startDirectChat(u.id)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 px-3 py-2 text-xs font-semibold text-white dark:text-slate-900 whitespace-nowrap"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Mensaje</span>
                              </button>
                            ) : isPending ? (
                              <span className="flex-1 text-center text-xs text-slate-400 py-1.5">
                                Solicitud enviada
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => sendFriendRequest(u.id)}
                                className="liquid-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-white whitespace-nowrap"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                <span>Añadir amigo</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openPublicProfile(u.id)}
                              className="glass-control rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              Ver perfil
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 space-y-5">
                {incoming.length > 0 && (
                  <section className="glass-panel rounded-3xl p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Solicitudes recibidas ({incoming.length})
                    </h3>
                    <div className="space-y-2.5">
                      {incoming.map(
                        (req) =>
                          req.user && (
                            <div key={req.friendshipId} className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Avatar name={req.user.displayName} src={req.user.avatarUrl} size="md" />
                                <div className="min-w-0">
                                  <p className="text-sm font-medium truncate">{req.user.displayName}</p>
                                  <p className="text-xs text-slate-400 truncate">@{req.user.username}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => respondRequest(req.friendshipId, 'ACCEPT')}
                                  className="rounded-xl bg-emerald-600 p-2 text-white hover:bg-emerald-700"
                                  title="Aceptar"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => respondRequest(req.friendshipId, 'REJECT')}
                                  className="glass-control rounded-xl p-2 text-slate-500 hover:text-red-600"
                                  title="Rechazar"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )
                      )}
                    </div>
                  </section>
                )}

                <section className="glass-panel rounded-3xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Mis amigos ({friends.length})
                  </h3>
                  {friends.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      Todavía no tienes amigos añadidos. Envía solicitudes desde el directorio.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                      {friends.map(
                        (f) =>
                          f.user && (
                            <div key={f.friendshipId} className="py-2.5 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => openPublicProfile(f.user!.id)}
                                className="flex items-center gap-2.5 min-w-0 text-left"
                              >
                                <Avatar name={f.user.displayName} src={f.user.avatarUrl} size="md" />
                                <div className="min-w-0">
                                  <p className="text-sm font-medium truncate">{f.user.displayName}</p>
                                  <p className="text-xs text-slate-400 truncate tabular-nums">
                                    @{f.user.username} · Nv. {f.user.level}
                                  </p>
                                </div>
                              </button>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => startDirectChat(f.user!.id)}
                                  className="rounded-xl p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                                  title="Enviar mensaje"
                                >
                                  <MessageSquare className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeFriendship(f.friendshipId)}
                                  className="rounded-xl p-2 text-slate-400 hover:text-red-600"
                                  title="Eliminar amigo"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          )
                      )}
                    </div>
                  )}

                  {outgoing.length > 0 && (
                    <div className="pt-3 border-t border-slate-200/60 dark:border-slate-800/70 space-y-2">
                      <p className="text-xs font-medium text-slate-400">Solicitudes enviadas</p>
                      {outgoing.map(
                        (o) =>
                          o.user && (
                            <div key={o.friendshipId} className="flex items-center justify-between text-xs">
                              <span className="text-slate-600 dark:text-slate-300">
                                {o.user.displayName} (@{o.user.username})
                              </span>
                              <button
                                type="button"
                                onClick={() => removeFriendship(o.friendshipId)}
                                className="text-slate-400 hover:text-red-600"
                              >
                                Cancelar
                              </button>
                            </div>
                          )
                      )}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </section>

          {/* 2. Grupos de estudio */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  Grupos de estudio
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Organiza equipos por tema o proyecto con chat, encuestas y eventos propios.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setJoinGroupOpen(true)}
                  className="glass-control inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Unirse con código</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCreateGroupOpen(true)}
                  className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold text-white whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Crear grupo de estudio</span>
                </button>
              </div>
            </div>

            {groups.length === 0 ? (
              <EmptyState
                icon={<UserCheck className="w-5 h-5" />}
                title="No perteneces a ningún grupo de estudio"
                description="Crea un grupo independiente de tus clases para chatear y preparar proyectos o exámenes en equipo."
                actionLabel="Crear grupo de estudio"
                onAction={() => setCreateGroupOpen(true)}
              />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-4 space-y-3">
                  {groups.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => loadGroupDetail(g.id)}
                      className={`glass-panel liquid-card-interactive w-full text-left rounded-2xl p-4 flex items-center gap-3 transition-all ${
                        selectedGroup?.group.id === g.id
                          ? 'ring-2 ring-blue-500/70 bg-blue-50/50 dark:bg-blue-950/30'
                          : ''
                      }`}
                    >
                      <Avatar name={g.name} src={g.imageUrl} size="lg" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {g.name}
                        </p>
                        <p className="text-xs text-slate-500 truncate tabular-nums">
                          {g.memberCount} miembros · {g.myRole === 'OWNER' ? 'Propietario' : 'Miembro'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="lg:col-span-8">
                  {!selectedGroup ? (
                    <div className="glass-panel rounded-3xl border border-dashed border-slate-300/70 dark:border-slate-700/70 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                      Selecciona un grupo de estudio para ver sus miembros, invitaciones, encuestas y eventos en un mismo panel.
                    </div>
                  ) : (
                    <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-6">
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/60 dark:border-slate-800/70 pb-4">
                        <div className="flex items-center gap-3">
                          <Avatar
                            name={selectedGroup.group.name}
                            src={selectedGroup.group.imageUrl}
                            size="lg"
                          />
                          <div>
                            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                              {selectedGroup.group.name}
                            </h3>
                            <p className="text-xs text-slate-500">
                              {selectedGroup.group.description || 'Grupo de estudio'}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShareGroupModal(selectedGroup.group)}
                            className="glass-control inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>Compartir enlace</span>
                          </button>
                          {selectedGroup.group.conversationId && (
                            <button
                              type="button"
                              onClick={() => onOpenConversation(selectedGroup.group.conversationId!)}
                              className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>Abrir chat grupal</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              leaveOrDeleteGroup(
                                selectedGroup.group,
                                selectedGroup.myRole === 'OWNER'
                              )
                            }
                            className="glass-control rounded-xl px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            {selectedGroup.myRole === 'OWNER' ? 'Eliminar grupo' : 'Salir'}
                          </button>
                        </div>
                      </div>

                      {selectedGroup.invitations.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Códigos e invitaciones al grupo
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {selectedGroup.invitations.map((inv) => (
                              <div
                                key={inv.id}
                                className="glass-control flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs"
                              >
                                <span
                                  className={`font-mono font-semibold ${
                                    inv.isRevoked ? 'line-through text-slate-400' : ''
                                  }`}
                                >
                                  {inv.code}
                                </span>
                                {inv.isRevoked ? (
                                  <span className="text-red-500">Revocado</span>
                                ) : (
                                  <div className="flex items-center gap-2.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const url = `${window.location.origin}/?invite=${encodeURIComponent(
                                          inv.code
                                        )}`;
                                        navigator.clipboard.writeText(url);
                                        showToast('Enlace directo copiado.', 'success');
                                      }}
                                      className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                                    >
                                      <Link2 className="w-3.5 h-3.5" />
                                      <span>Enlace</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(inv.code);
                                        showToast('Código copiado.', 'success');
                                      }}
                                      className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:underline"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>Copiar</span>
                                    </button>
                                    {(selectedGroup.myRole === 'OWNER' ||
                                      selectedGroup.myRole === 'ADMIN') && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          revokeGroupInvite(selectedGroup.group.id, inv.id)
                                        }
                                        className="text-red-500 hover:underline"
                                      >
                                        Revocar
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Miembros ({selectedGroup.members.length})
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {selectedGroup.members.map((m) => (
                            <div
                              key={m.profileId}
                              className="glass-control rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold truncate">{m.displayName}</p>
                                  <p className="text-[11px] text-slate-400 truncate">@{m.username}</p>
                                </div>
                              </div>
                              <span className="text-[11px] text-slate-500 shrink-0">
                                {m.role === 'OWNER' ? 'Propietario' : 'Miembro'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                        <div className="min-w-0">
                          <PollsSection fixedScopeType="GROUP" fixedScopeId={selectedGroup.group.id} />
                        </div>
                        <div className="min-w-0">
                          <EventsSection fixedScopeType="GROUP" fixedScopeId={selectedGroup.group.id} />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 3. Invitaciones personales y enlaces */}
          <section className="glass-panel rounded-3xl p-5 sm:p-6">
            <InvitationsTab />
          </section>
        </div>
      )}

      {/* Public Profile Modal */}
      <Modal
        open={Boolean(viewedProfile)}
        onClose={() => setViewedProfile(null)}
        title="Perfil de estudiante"
      >
        {viewedProfile && (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <Avatar
                name={viewedProfile.profile.displayName}
                src={viewedProfile.profile.avatarUrl}
                size="xl"
              />
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {viewedProfile.profile.displayName}
                </h3>
                <p className="text-xs text-slate-500">
                  @{viewedProfile.profile.username} · {viewedProfile.profile.educationLevel} ·{' '}
                  {viewedProfile.profile.course}
                </p>
                <p className="mt-1 text-xs font-semibold text-blue-600">
                  Nivel {viewedProfile.profile.level} · {viewedProfile.profile.rankTitle} ·{' '}
                  {viewedProfile.profile.xp} XP
                </p>
              </div>
            </div>

            {viewedProfile.profile.bio && (
              <p className="text-sm text-slate-600 dark:text-slate-300">{viewedProfile.profile.bio}</p>
            )}

            <div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Logros desbloqueados ({viewedProfile.achievements.length})
              </p>
              {viewedProfile.achievements.length === 0 ? (
                <p className="text-xs text-slate-400">Todavía no ha desbloqueado logros.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {viewedProfile.achievements.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-xs"
                    >
                      <p className="font-semibold">{a.name}</p>
                      <p className="text-slate-500">{a.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => blockUser(viewedProfile.profile.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 hover:text-red-600"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Bloquear</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportTarget({
                      type: 'USER',
                      id: viewedProfile.profile.id,
                      label: viewedProfile.profile.displayName,
                    });
                    setViewedProfile(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 hover:text-amber-600"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Reportar</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const id = viewedProfile.profile.id;
                  setViewedProfile(null);
                  startDirectChat(id);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Enviar mensaje</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Report Modal */}
      <Modal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title={`Reportar: ${reportTarget?.label || ''}`}
      >
        <form onSubmit={submitReport} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Motivo del reporte</label>
            <input
              type="text"
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Comportamiento inapropiado, spam, etc."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Detalles adicionales</label>
            <textarea
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportTarget(null)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              Enviar reporte
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Group Modal */}
      <Modal
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        title="Nuevo grupo de estudio"
      >
        <form onSubmit={createGroup} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Nombre del grupo</label>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Repaso Selectividad Física"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Descripción</label>
            <textarea
              rows={2}
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium">
              <Upload className="w-3.5 h-3.5" />
              <span>{groupImgUrl ? 'Imagen cargada' : 'Subir imagen opcional'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleGroupImg}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateGroupOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Crear grupo
            </button>
          </div>
        </form>
      </Modal>

      {/* Join Group Modal */}
      <Modal open={joinGroupOpen} onClose={() => setJoinGroupOpen(false)} title="Unirse a grupo">
        <form onSubmit={joinGroup} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Código de invitación</label>
            <input
              type="text"
              required
              value={groupJoinCode}
              onChange={(e) => setGroupJoinCode(e.target.value)}
              placeholder="GRP-A1B2C3"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono uppercase"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setJoinGroupOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Unirse
            </button>
          </div>
        </form>
      </Modal>
      {/* Share Group Modal */}
      {shareGroupModal && (
        <ShareResourceModal
          open={Boolean(shareGroupModal)}
          onClose={() => setShareGroupModal(null)}
          resourceType="GROUP"
          resourceId={shareGroupModal.id}
          resourceTitle={shareGroupModal.name}
        />
      )}
    </div>
  );
}
