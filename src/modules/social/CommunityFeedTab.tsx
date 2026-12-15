import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CornerDownRight,
  Edit3,
  Flag,
  Globe,
  Heart,
  Image as ImageIcon,
  Lightbulb,
  Lock,
  MessageSquare,
  Paperclip,
  Send,
  Sparkles,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, uploadFileToServer } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { CreatorBadge } from '../../components/creator/CreatorBadge.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import type { CommunityPost, PostComment, ReactionType } from '../../types/mystudent.ts';

interface FeaturedHighlightItem {
  featuredId: string;
  postId: string;
  content: string;
  imageUrl: string | null;
  createdAt: string;
  featuredUntil: string | null;
  priorityBoost: number;
  author: {
    id: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
    creatorRank?: string | null;
  };
}

interface ScopeOption {
  id: string;
  name: string;
}

const REACTION_META: Array<{
  type: ReactionType;
  label: string;
  icon: React.ReactNode;
}> = [
  { type: 'LIKE', label: 'Me gusta', icon: <ThumbsUp className="w-3.5 h-3.5" /> },
  { type: 'LOVE', label: 'Me encanta', icon: <Heart className="w-3.5 h-3.5" /> },
  { type: 'INTERESTING', label: 'Interesante', icon: <Lightbulb className="w-3.5 h-3.5" /> },
  { type: 'USEFUL', label: 'Útil', icon: <Sparkles className="w-3.5 h-3.5" /> },
];

const SCOPE_LABELS: Record<CommunityPost['scopeType'], string> = {
  GLOBAL: 'Global',
  FRIENDS: 'Amigos',
  PRIVATE: 'Solo tú (Privada)',
  GROUP: 'Grupo',
  CLASS: 'Clase',
};

export function CommunityFeedTab({
  onReport,
}: {
  onReport: (target: { type: 'POST' | 'COMMENT'; id: string; label: string }) => void;
}) {
  const { profile, subscribeRealtime } = useAuth();
  const { showToast } = useToast();

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [featuredPosts, setFeaturedPosts] = useState<FeaturedHighlightItem[]>([]);
  const [groups, setGroups] = useState<ScopeOption[]>([]);
  const [classes, setClasses] = useState<ScopeOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [scopeFilter, setScopeFilter] = useState<'ALL' | 'GLOBAL' | 'FRIENDS' | 'GROUP' | 'CLASS' | 'PRIVATE'>('ALL');
  const [filterGroupId, setFilterGroupId] = useState('');
  const [filterClassId, setFilterClassId] = useState('');

  // Composer
  const [content, setContent] = useState('');
  const [postScope, setPostScope] = useState<'GLOBAL' | 'FRIENDS' | 'PRIVATE' | 'GROUP' | 'CLASS'>('GLOBAL');
  const [postGroupId, setPostGroupId] = useState('');
  const [postClassId, setPostClassId] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  // Comments UI state
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [replyingTo, setReplyingTo] = useState<Record<string, PostComment | null>>({});
  const [editingComment, setEditingComment] = useState<{ id: string; text: string } | null>(null);

  const loadFeed = useCallback(async () => {
    try {
      const params = new URLSearchParams({ scope: scopeFilter });
      if (scopeFilter === 'GROUP' && filterGroupId) params.set('groupId', filterGroupId);
      if (scopeFilter === 'CLASS' && filterClassId) params.set('classId', filterClassId);

      const res = await apiFetch<{ posts: CommunityPost[] }>(`/api/community/posts?${params.toString()}`);
      setPosts(res.posts);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar el muro.', 'error');
    } finally {
      setLoading(false);
    }
  }, [scopeFilter, filterGroupId, filterClassId, showToast]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    Promise.all([
      apiFetch<{ groups: Array<{ id: string; name: string }> }>('/api/social/groups').catch(() => ({ groups: [] })),
      apiFetch<{ classes: Array<{ id: string; name: string }> }>('/api/classes').catch(() => ({ classes: [] })),
      apiFetch<{ featuredPosts: FeaturedHighlightItem[] }>('/api/creator/featured-feed').catch(() => ({
        featuredPosts: [],
      })),
    ]).then(([gRes, cRes, fRes]) => {
      setGroups(gRes.groups);
      setClasses(cRes.classes);
      setFeaturedPosts(fRes.featuredPosts || []);
      if (gRes.groups.length > 0) setPostGroupId(gRes.groups[0].id);
      if (cRes.classes.length > 0) setPostClassId(cRes.classes[0].id);
    });
  }, []);

  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (
        ev.type === 'community:post' ||
        ev.type === 'community:comment' ||
        ev.type === 'community:reaction'
      ) {
        void loadFeed();
      }
    });
  }, [subscribeRealtime, loadFeed]);

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const res = await uploadFileToServer(f, 'groups');
      setImageUrl(res.url);
      showToast('Imagen adjuntada a la publicación.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error subiendo imagen.', 'error');
    }
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const res = await uploadFileToServer(f, 'notes');
      setAttachmentUrl(res.url);
      setAttachmentName(res.fileName);
      showToast('Archivo adjuntado.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error subiendo archivo.', 'error');
    }
  };

  const submitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() && !imageUrl && !attachmentUrl) return;
    setPosting(true);
    try {
      await apiFetch('/api/community/posts', {
        method: 'POST',
        body: JSON.stringify({
          scopeType: postScope,
          groupId: postScope === 'GROUP' ? postGroupId : null,
          classId: postScope === 'CLASS' ? postClassId : null,
          content: content.trim(),
          imageUrl,
          attachmentUrl,
          attachmentName,
        }),
      });
      setContent('');
      setImageUrl(null);
      setAttachmentUrl(null);
      setAttachmentName(null);
      showToast('Publicación creada.', 'success');
      await loadFeed();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo publicar.', 'error');
    } finally {
      setPosting(false);
    }
  };

  const deletePost = async (postId: string) => {
    try {
      await apiFetch(`/api/community/posts/${postId}`, { method: 'DELETE' });
      showToast('Publicación eliminada.', 'info');
      await loadFeed();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar.', 'error');
    }
  };

  const toggleReaction = async (postId: string, reactionType: ReactionType) => {
    try {
      await apiFetch(`/api/community/posts/${postId}/react`, {
        method: 'POST',
        body: JSON.stringify({ reactionType }),
      });
      await loadFeed();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo registrar la reacción.', 'error');
    }
  };

  const submitComment = async (postId: string) => {
    const draft = (commentDrafts[postId] || '').trim();
    if (!draft) return;
    const parent = replyingTo[postId];
    try {
      await apiFetch(`/api/community/posts/${postId}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          content: draft,
          parentCommentId: parent?.id || null,
        }),
      });
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
      setReplyingTo((prev) => ({ ...prev, [postId]: null }));
      setExpandedComments((prev) => ({ ...prev, [postId]: true }));
      await loadFeed();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo comentar.', 'error');
    }
  };

  const saveEditComment = async () => {
    if (!editingComment || !editingComment.text.trim()) return;
    try {
      await apiFetch(`/api/community/comments/${editingComment.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: editingComment.text.trim() }),
      });
      setEditingComment(null);
      showToast('Comentario actualizado.', 'success');
      await loadFeed();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo editar.', 'error');
    }
  };

  const deleteComment = async (commentId: string) => {
    try {
      await apiFetch(`/api/community/comments/${commentId}`, { method: 'DELETE' });
      showToast('Comentario eliminado.', 'info');
      await loadFeed();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar el comentario.', 'error');
    }
  };

  const isStaff = profile?.role === 'ADMIN' || profile?.role === 'MODERATOR';

  return (
    <div className="space-y-6">
      {/* Composer */}
      <form
        onSubmit={submitPost}
        className="ms-surface rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-start gap-3">
          <Avatar name={profile?.displayName || 'Estudiante'} src={profile?.avatarUrl} size="md" />
          <textarea
            rows={3}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Comparte una duda, recurso, resumen o avance académico con tu comunidad..."
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {(imageUrl || attachmentUrl) && (
          <div className="flex flex-wrap items-center gap-3 pl-12">
            {imageUrl && (
              <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                <img src={imageUrl} alt="Vista previa" className="h-20 w-28 object-cover" />
                <button
                  type="button"
                  onClick={() => setImageUrl(null)}
                  className="absolute top-1 right-1 rounded-full bg-slate-900/80 p-0.5 text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            {attachmentUrl && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs">
                <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                <span className="max-w-[200px] truncate">{attachmentName || 'Archivo adjunto'}</span>
                <button
                  type="button"
                  onClick={() => {
                    setAttachmentUrl(null);
                    setAttachmentName(null);
                  }}
                  className="text-slate-400 hover:text-red-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-52">
              <Select
                value={postScope}
                onChange={(val) => setPostScope(val as typeof postScope)}
                options={[
                  { value: 'GLOBAL', label: 'Público (Comunidad global)' },
                  { value: 'FRIENDS', label: 'Solo amigos' },
                  { value: 'GROUP', label: 'Grupo de estudio', disabled: groups.length === 0 },
                  { value: 'CLASS', label: 'Clase académica', disabled: classes.length === 0 },
                  { value: 'PRIVATE', label: 'Solo yo (Privada)' },
                ]}
              />
            </div>

            {postScope === 'GROUP' && groups.length > 0 && (
              <div className="w-44">
                <Select
                  value={postGroupId}
                  onChange={setPostGroupId}
                  options={groups.map((g) => ({ value: g.id, label: g.name }))}
                />
              </div>
            )}

            {postScope === 'CLASS' && classes.length > 0 && (
              <div className="w-44">
                <Select
                  value={postClassId}
                  onChange={setPostClassId}
                  options={classes.map((c) => ({ value: c.id, label: c.name }))}
                />
              </div>
            )}

            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Imagen</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleUploadImage}
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">
              <Paperclip className="w-3.5 h-3.5" />
              <span>Archivo</span>
              <input
                type="file"
                accept=".pdf,.txt,.md,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleUploadAttachment}
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={posting || (!content.trim() && !imageUrl && !attachmentUrl)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{posting ? 'Publicando...' : 'Publicar'}</span>
          </button>
        </div>
      </form>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
          {(
            [
              ['ALL', 'Todo visible'],
              ['GLOBAL', 'Global'],
              ['FRIENDS', 'Amigos'],
              ['GROUP', 'Grupos'],
              ['CLASS', 'Clases'],
              ['PRIVATE', 'Mis privadas'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setScopeFilter(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                scopeFilter === k
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {scopeFilter === 'GROUP' && groups.length > 0 && (
          <div className="w-48">
            <Select
              value={filterGroupId}
              onChange={setFilterGroupId}
              options={[
                { value: '', label: 'Todos mis grupos' },
                ...groups.map((g) => ({ value: g.id, label: g.name })),
              ]}
            />
          </div>
        )}

        {scopeFilter === 'CLASS' && classes.length > 0 && (
          <div className="w-48">
            <Select
              value={filterClassId}
              onChange={setFilterClassId}
              options={[
                { value: '', label: 'Todas mis clases' },
                ...classes.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </div>
        )}
      </div>

      {/* Featured Creator Showcase */}
      {featuredPosts.length > 0 && (
        <section className="ms-surface rounded-3xl p-4 sm:p-5 space-y-3 border border-blue-200/75 dark:border-blue-800/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Destacados Creator
              </h3>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Selección oficial de la comunidad
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {featuredPosts.map((fp) => (
              <div
                key={fp.featuredId}
                className="rounded-2xl ms-surface-inset p-3.5 space-y-2 border border-blue-100/80 dark:border-blue-900/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar name={fp.author.displayName} src={fp.author.avatarUrl} size="sm" />
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                        {fp.author.displayName}
                      </span>
                      <CreatorBadge rank={fp.author.creatorRank} size="xs" />
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                    {new Date(fp.createdAt).toLocaleDateString('es-ES')}
                  </span>
                </div>
                {fp.content && (
                  <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-3 whitespace-pre-wrap notranslate" translate="no">
                    {fp.content}
                  </p>
                )}
                {fp.imageUrl && (
                  <img
                    src={fp.imageUrl}
                    alt="Publicación destacada"
                    className="h-28 w-full rounded-xl object-cover border border-slate-100 dark:border-slate-800"
                  />
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Posts list */}
      {loading ? (
        <LoadingState rows={3} />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={<Globe className="w-5 h-5" />}
          title="No hay publicaciones en este muro todavía"
          description="Publica tu primer mensaje o cambia el filtro de visibilidad para explorar publicaciones de tus amigos, grupos o clases."
        />
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const isAuthor = post.authorId === profile?.id;
            const rootComments = post.comments.filter((c) => !c.parentCommentId);
            const repliesByParent = new Map<string, PostComment[]>();
            for (const c of post.comments) {
              if (c.parentCommentId) {
                const arr = repliesByParent.get(c.parentCommentId) || [];
                arr.push(c);
                repliesByParent.set(c.parentCommentId, arr);
              }
            }
            const commentsOpen = expandedComments[post.id] ?? post.comments.length <= 2;

            return (
              <article
                key={post.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={post.author?.displayName || 'Estudiante'}
                      src={post.author?.avatarUrl}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                          {post.author?.displayName || 'Estudiante'}
                        </p>
                        <CreatorBadge rank={post.author?.creatorRank} size="xs" />
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          {post.scopeType === 'PRIVATE' ? (
                            <Lock className="w-3 h-3" />
                          ) : post.scopeType === 'GLOBAL' ? (
                            <Globe className="w-3 h-3" />
                          ) : (
                            <Users className="w-3 h-3" />
                          )}
                          <span>
                            {post.scopeType === 'GROUP' && post.groupName ? (
                              <>
                                Grupo: <span className="notranslate" translate="no">{post.groupName}</span>
                              </>
                            ) : post.scopeType === 'CLASS' && post.className ? (
                              <>
                                Clase: <span className="notranslate" translate="no">{post.className}</span>
                              </>
                            ) : (
                              SCOPE_LABELS[post.scopeType]
                            )}
                          </span>
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        <span className="notranslate" translate="no">@{post.author?.username || 'usuario'}</span> ·{' '}
                        {new Date(post.createdAt).toLocaleString('es-ES', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!isAuthor && (
                      <button
                        type="button"
                        onClick={() =>
                          onReport({
                            type: 'POST',
                            id: post.id,
                            label: `Publicación de ${post.author?.displayName || 'usuario'}`,
                          })
                        }
                        title="Reportar publicación"
                        className="rounded-lg p-1.5 text-slate-400 hover:text-amber-600"
                      >
                        <Flag className="w-4 h-4" />
                      </button>
                    )}
                    {(isAuthor || isStaff) && (
                      <button
                        type="button"
                        onClick={() => deletePost(post.id)}
                        title="Eliminar publicación"
                        className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Body */}
                {post.content && (
                  <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed notranslate" translate="no">
                    {post.content}
                  </p>
                )}

                {post.imageUrl && (
                  <img
                    src={post.imageUrl}
                    alt="Adjunto de publicación"
                    className="max-h-96 w-full rounded-xl object-cover border border-slate-100 dark:border-slate-800"
                  />
                )}

                {post.attachmentUrl && (
                  <a
                    href={post.attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span className={post.attachmentName ? 'notranslate' : ''} translate={post.attachmentName ? 'no' : undefined}>
                      {post.attachmentName || 'Descargar adjunto'}
                    </span>
                  </a>
                )}

                {/* Reactions bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {REACTION_META.map((r) => {
                      const active = post.myReaction === r.type;
                      const count = post.reactionCounts[r.type] || 0;
                      return (
                        <button
                          key={r.type}
                          type="button"
                          onClick={() => toggleReaction(post.id, r.type)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {r.icon}
                          <span>{r.label}</span>
                          {count > 0 && <span className="font-mono tabular-nums">({count})</span>}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedComments((prev) => ({ ...prev, [post.id]: !commentsOpen }))
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{post.comments.length} comentarios</span>
                  </button>
                </div>

                {/* Comments */}
                {commentsOpen && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    {rootComments.map((c) => {
                      const replies = repliesByParent.get(c.id) || [];
                      return (
                        <div key={c.id} className="space-y-2">
                          <CommentRow
                            comment={c}
                            currentUserId={profile?.id || ''}
                            isStaff={isStaff}
                            editingComment={editingComment}
                            setEditingComment={setEditingComment}
                            onSaveEdit={saveEditComment}
                            onDelete={deleteComment}
                            onReply={(target) =>
                              setReplyingTo((prev) => ({ ...prev, [post.id]: target }))
                            }
                            onReport={() =>
                              onReport({
                                type: 'COMMENT',
                                id: c.id,
                                label: `Comentario de ${c.author?.displayName || 'usuario'}`,
                              })
                            }
                          />
                          {replies.length > 0 && (
                            <div className="pl-7 space-y-2 border-l-2 border-slate-100 dark:border-slate-800 ml-3">
                              {replies.map((rep) => (
                                <CommentRow
                                  key={rep.id}
                                  comment={rep}
                                  currentUserId={profile?.id || ''}
                                  isStaff={isStaff}
                                  editingComment={editingComment}
                                  setEditingComment={setEditingComment}
                                  onSaveEdit={saveEditComment}
                                  onDelete={deleteComment}
                                  onReply={() =>
                                    setReplyingTo((prev) => ({ ...prev, [post.id]: c }))
                                  }
                                  onReport={() =>
                                    onReport({
                                      type: 'COMMENT',
                                      id: rep.id,
                                      label: `Comentario de ${rep.author?.displayName || 'usuario'}`,
                                    })
                                  }
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Add comment */}
                    <div className="space-y-1.5">
                      {replyingTo[post.id] && (
                        <div className="flex items-center justify-between text-xs text-blue-600 bg-blue-50 dark:bg-blue-950/30 rounded-lg px-2.5 py-1">
                          <span className="inline-flex items-center gap-1">
                            <CornerDownRight className="w-3 h-3" />
                            Respondiendo a {replyingTo[post.id]?.author?.displayName || 'comentario'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setReplyingTo((prev) => ({ ...prev, [post.id]: null }))
                            }
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={commentDrafts[post.id] || ''}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              void submitComment(post.id);
                            }
                          }}
                          placeholder="Escribe un comentario..."
                          className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => submitComment(post.id)}
                          className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Enviar
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CommentRow({
  comment,
  currentUserId,
  isStaff,
  editingComment,
  setEditingComment,
  onSaveEdit,
  onDelete,
  onReply,
  onReport,
}: {
  comment: PostComment;
  currentUserId: string;
  isStaff: boolean;
  editingComment: { id: string; text: string } | null;
  setEditingComment: React.Dispatch<React.SetStateAction<{ id: string; text: string } | null>>;
  onSaveEdit: () => void;
  onDelete: (id: string) => void;
  onReply: (comment: PostComment) => void;
  onReport: () => void;
}) {
  const isOwner = comment.authorId === currentUserId;
  const isEditing = editingComment?.id === comment.id;

  return (
    <div className="flex items-start gap-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 p-2.5 text-xs">
      <Avatar name={comment.author?.displayName || 'U'} src={comment.author?.avatarUrl} size="sm" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
              <span className="notranslate" translate="no">{comment.author?.displayName || 'Estudiante'}</span>
            </p>
            <CreatorBadge rank={comment.author?.creatorRank} size="xs" showLabel={false} />
            <span className="font-normal text-slate-400">
              · {new Date(comment.createdAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}
              {comment.isEdited ? ' (editado)' : ''}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onReply(comment)}
              className="text-slate-400 hover:text-blue-600 px-1"
            >
              Responder
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={() => setEditingComment({ id: comment.id, text: comment.content })}
                className="text-slate-400 hover:text-slate-700 p-0.5"
                title="Editar"
              >
                <Edit3 className="w-3 h-3" />
              </button>
            )}
            {!isOwner && (
              <button
                type="button"
                onClick={onReport}
                className="text-slate-400 hover:text-amber-600 p-0.5"
                title="Reportar"
              >
                <Flag className="w-3 h-3" />
              </button>
            )}
            {(isOwner || isStaff) && (
              <button
                type="button"
                onClick={() => onDelete(comment.id)}
                className="text-slate-400 hover:text-red-600 p-0.5"
                title="Eliminar"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {isEditing ? (
          <div className="mt-1.5 flex gap-2">
            <input
              type="text"
              value={editingComment.text}
              onChange={(e) => setEditingComment({ id: comment.id, text: e.target.value })}
              className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
            />
            <button
              type="button"
              onClick={onSaveEdit}
              className="rounded bg-blue-600 px-2 py-1 text-xs font-medium text-white"
            >
              Guardar
            </button>
            <button
              type="button"
              onClick={() => setEditingComment(null)}
              className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <p className="mt-0.5 text-slate-600 dark:text-slate-300 whitespace-pre-wrap notranslate" translate="no">
            {comment.content}
          </p>
        )}
      </div>
    </div>
  );
}
