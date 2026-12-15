import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Copy,
  Edit2,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  GraduationCap,
  Heart,
  Link as LinkIcon,
  Lock,
  Plus,
  Search,
  Share2,
  Shield,
  Sparkles,
  Tag,
  Trash2,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';

interface PortfolioData {
  portfolio: {
    id: string;
    userId: string;
    alias: string;
    bio: string;
    interests: string[];
    visibility: 'PUBLIC' | 'UNLISTED' | 'PRIVATE';
    themeColor: string;
    isPublicAllowed: boolean;
  };
  studentProfile: {
    displayName: string;
    avatarUrl: string | null;
    educationLevel: string | null;
    level: number;
    equippedFrameId: string | null;
    equippedBadgeId: string | null;
  };
  projects: Array<{
    id: string;
    title: string;
    description: string;
    status: 'IN_PROGRESS' | 'COMPLETED' | 'ARCHIVED';
    coverUrl?: string;
    skillsUsed: string[];
    externalUrl?: string;
    createdAt: string;
  }>;
  items: Array<{
    id: string;
    title: string;
    description?: string;
    itemType: string;
    fileUrl?: string;
    subject?: string;
    createdAt: string;
  }>;
  skills: Array<{
    id: string;
    skillName: string;
    level: string;
    isVerified: boolean;
    evidenceType: string | null;
  }>;
  shareLinks?: Array<{
    id: string;
    token: string;
    title: string;
    expiresAt: string | null;
  }>;
  showcaseQuizzes?: Array<{
    id: string;
    title: string;
    categoryName: string;
  }>;
  showcaseResources?: Array<{
    id: string;
    title: string;
    resourceType: string;
    downloadsCount: number;
  }>;
}

export const PortfolioView: React.FC = () => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState<'MY_PORTFOLIO' | 'DISCOVER'>('MY_PORTFOLIO');
  const [data, setData] = useState<PortfolioData | null>(null);
  const [loading, setLoading] = useState(true);

  // Discover state
  const [discoverList, setDiscoverList] = useState<any[]>([]);
  const [discoverSearch, setDiscoverSearch] = useState('');

  // Modals
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [addProjectOpen, setAddProjectOpen] = useState(false);
  const [addSkillOpen, setAddSkillOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  // Form states
  const [formAlias, setFormAlias] = useState('');
  const [formBio, setFormBio] = useState('');
  const [formInterests, setFormInterests] = useState('');
  const [formVisibility, setFormVisibility] = useState<'PUBLIC' | 'UNLISTED' | 'PRIVATE'>('PRIVATE');

  // Project form
  const [projTitle, setProjTitle] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projStatus, setProjStatus] = useState<'IN_PROGRESS' | 'COMPLETED' | 'ARCHIVED'>('COMPLETED');
  const [projSkills, setProjSkills] = useState('');
  const [projUrl, setProjUrl] = useState('');

  // Skill form
  const [skillName, setSkillName] = useState('');
  const [skillLevel, setSkillLevel] = useState('INTERMEDIATE');

  // Fetch my portfolio
  const fetchMyPortfolio = useCallback(async () => {
    try {
      const res = await apiFetch<PortfolioData>('/api/portfolio/me');
      if (res && res.portfolio) {
        setData(res);
        setFormAlias(res.portfolio.alias || '');
        setFormBio(res.portfolio.bio || '');
        setFormInterests(Array.isArray(res.portfolio.interests) ? res.portfolio.interests.join(', ') : '');
        setFormVisibility(res.portfolio.visibility || 'PRIVATE');
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch discoverable portfolios
  const fetchDiscover = useCallback(async (q = '') => {
    try {
      const res = await apiFetch<{ portfolios: any[] }>(`/api/portfolio/discover?search=${encodeURIComponent(q)}`);
      if (res && Array.isArray(res.portfolios)) {
        setDiscoverList(res.portfolios);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchMyPortfolio();
  }, [fetchMyPortfolio]);

  useEffect(() => {
    if (activeTab === 'DISCOVER') {
      fetchDiscover(discoverSearch);
    }
  }, [activeTab, discoverSearch, fetchDiscover]);

  // Save portfolio settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const interestsArray = formInterests
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await apiFetch('/api/portfolio/me', {
        method: 'PUT',
        body: JSON.stringify({
          alias: formAlias.trim(),
          bio: formBio.trim(),
          interests: interestsArray,
          visibility: formVisibility,
        }),
      });

      addToast('Portfolio actualizado con éxito', 'success');
      setEditProfileOpen(false);
      fetchMyPortfolio();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al guardar';
      addToast(msg, 'error');
    }
  };

  // Add Project
  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitle.trim()) return;

    try {
      const skillsArray = projSkills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await apiFetch('/api/portfolio/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: projTitle.trim(),
          description: projDesc.trim(),
          status: projStatus,
          skillsUsed: skillsArray,
          externalUrl: projUrl.trim() || undefined,
        }),
      });

      addToast('Proyecto añadido al portfolio', 'success');
      setAddProjectOpen(false);
      setProjTitle('');
      setProjDesc('');
      setProjSkills('');
      setProjUrl('');
      fetchMyPortfolio();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al añadir proyecto';
      addToast(msg, 'error');
    }
  };

  // Delete project
  const handleDeleteProject = async (projId: string) => {
    try {
      await apiFetch(`/api/portfolio/projects/${projId}`, { method: 'DELETE' });
      addToast('Proyecto eliminado', 'info');
      fetchMyPortfolio();
    } catch {
      // ignore
    }
  };

  // Add Skill
  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim()) return;

    try {
      await apiFetch('/api/portfolio/skills', {
        method: 'POST',
        body: JSON.stringify({
          skillName: skillName.trim(),
          level: skillLevel,
        }),
      });

      addToast('Habilidad añadida', 'success');
      setAddSkillOpen(false);
      setSkillName('');
      fetchMyPortfolio();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al añadir habilidad';
      addToast(msg, 'error');
    }
  };

  // Delete skill
  const handleDeleteSkill = async (skillId: string) => {
    try {
      await apiFetch(`/api/portfolio/skills/${skillId}`, { method: 'DELETE' });
      fetchMyPortfolio();
    } catch {
      // ignore
    }
  };

  // Create share link
  const handleCreateShareLink = async () => {
    try {
      const res = await apiFetch<{ shareLink: { token: string } }>('/api/portfolio/share-links', {
        method: 'POST',
        body: JSON.stringify({ title: 'Enlace de acceso compartido' }),
      });
      if (res && res.shareLink) {
        const link = `${window.location.origin}/?route=portfolio&token=${res.shareLink.token}`;
        navigator.clipboard.writeText(link);
        addToast('¡Enlace temporal copiado al portapapeles!', 'success');
        fetchMyPortfolio();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al generar enlace';
      addToast(msg, 'error');
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const p = data?.portfolio;
  const profile = data?.studentProfile;
  const projects = data?.projects || [];
  const skills = data?.skills || [];

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6 px-4 py-6 sm:px-6">
      {/* Top Tabs */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('MY_PORTFOLIO')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'MY_PORTFOLIO'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Mi Portfolio Académico
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('DISCOVER')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'DISCOVER'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Explorar Portfolios
          </button>
        </div>

        {activeTab === 'MY_PORTFOLIO' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-all flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" />
              Compartir
            </button>
            <button
              type="button"
              onClick={() => setEditProfileOpen(true)}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-all shadow-sm flex items-center gap-1.5"
            >
              <Edit2 className="w-3.5 h-3.5" />
              Editar Perfil
            </button>
          </div>
        )}
      </div>

      {activeTab === 'MY_PORTFOLIO' ? (
        <div className="flex flex-col gap-6">
          {/* Profile Header Banner */}
          <div className="rounded-3xl p-6 sm:p-8 bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 text-white shadow-xl relative overflow-hidden flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="w-20 h-20 rounded-3xl bg-indigo-600 text-white flex items-center justify-center font-black text-2xl shadow-xl shrink-0">
                {profile?.displayName?.slice(0, 2).toUpperCase() || 'ST'}
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {p?.alias || profile?.displayName || 'Estudiante MyStudent'}
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-xs font-mono font-medium text-indigo-300 border border-white/15">
                    Nivel {profile?.level || 1}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-slate-300 max-w-lg leading-relaxed">
                  {p?.bio || 'Sin biografía añadida todavía. ¡Comparte tus metas académicas y proyectos!'}
                </p>

                {/* Interests tags */}
                {p?.interests && p.interests.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    {p.interests.map((tag, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-0.5 rounded-lg bg-white/10 text-indigo-200 text-xs font-medium"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Privacy indicator */}
            <div className="flex sm:flex-col items-center sm:items-end gap-2 text-xs font-mono text-slate-300 shrink-0">
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/10 border border-white/15">
                {p?.visibility === 'PUBLIC' ? (
                  <>
                    <Globe className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Público</span>
                  </>
                ) : p?.visibility === 'UNLISTED' ? (
                  <>
                    <LinkIcon className="w-3.5 h-3.5 text-amber-400" />
                    <span>Con Enlace</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    <span>Privado</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Bento Grid: Featured Projects & Skills */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Cols: Projects */}
            <div className="lg:col-span-2 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  <h2 className="font-bold text-base text-slate-900 dark:text-white">
                    Proyectos y Trabajos Académicos
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                    {projects.length}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setAddProjectOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition-colors flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Añadir Proyecto
                </button>
              </div>

              {projects.length === 0 ? (
                <div className="rounded-3xl p-8 bg-white/60 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-center flex flex-col items-center gap-2">
                  <Briefcase className="w-10 h-10 text-slate-400 mb-1" />
                  <p className="font-bold text-slate-800 dark:text-slate-200 text-sm">
                    No has añadido proyectos aún
                  </p>
                  <p className="text-xs text-slate-400 max-w-xs">
                    Muestra tus presentaciones, ensayos, investigaciones o código a la comunidad.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {projects.map((proj) => (
                    <div
                      key={proj.id}
                      className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3 group"
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase ${
                              proj.status === 'COMPLETED'
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                                : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {proj.status === 'COMPLETED' ? 'Completado' : 'En Curso'}
                          </span>

                          <button
                            type="button"
                            onClick={() => handleDeleteProject(proj.id)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <h3 className="font-bold text-base text-slate-900 dark:text-white line-clamp-1">
                          {proj.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {proj.description}
                        </p>

                        {proj.skillsUsed && proj.skillsUsed.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {proj.skillsUsed.map((sk, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-mono font-medium"
                              >
                                {sk}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {proj.externalUrl && (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                          <a
                            href={proj.externalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                          >
                            Ver enlace externo <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Right Col: Verifiable Skills & Showcases */}
            <div className="flex flex-col gap-6">
              {/* Skills */}
              <div className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-indigo-600" />
                    Habilidades Acreditadas
                  </h3>
                  <button
                    type="button"
                    onClick={() => setAddSkillOpen(true)}
                    className="p-1 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/60"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {skills.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">
                    Añade tus habilidades principales para destacar en tu portfolio.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((sk) => (
                      <div
                        key={sk.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
                      >
                        {sk.isVerified && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        )}
                        <span>{sk.skillName}</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteSkill(sk.id)}
                          className="text-slate-400 hover:text-rose-500 ml-0.5"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Quiz Arena Showcase */}
              {data?.showcaseQuizzes && data.showcaseQuizzes.length > 0 && (
                <div className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col gap-3">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-500" />
                    Quizzes Creados en Quiz Arena
                  </h3>
                  <div className="flex flex-col gap-2">
                    {data.showcaseQuizzes.map((q) => (
                      <div
                        key={q.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-xs flex items-center justify-between"
                      >
                        <span className="font-bold text-slate-800 dark:text-slate-200">{q.title}</span>
                        <span className="text-slate-400">{q.categoryName}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Discover Public Portfolios */
        <div className="flex flex-col gap-6">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={discoverSearch}
              onChange={(e) => setDiscoverSearch(e.target.value)}
              placeholder="Buscar por nombre, alias o intereses..."
              className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
            />
          </div>

          {discoverList.length === 0 ? (
            <div className="rounded-3xl p-10 bg-white/60 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-center flex flex-col items-center gap-2">
              <Globe className="w-10 h-10 text-slate-400 mb-1" />
              <p className="font-bold text-slate-800 dark:text-slate-200 text-sm">
                No se encontraron portfolios públicos
              </p>
              <p className="text-xs text-slate-400 max-w-xs">
                Sé de los primeros en hacer tu portfolio público desde la configuración de perfil.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {discoverList.map((item) => (
                <div
                  key={item.id}
                  className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white font-bold text-base flex items-center justify-center shrink-0">
                      {item.alias?.slice(0, 2).toUpperCase() || 'ST'}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {item.alias}
                      </span>
                      <span className="text-xs text-slate-500 truncate">
                        {item.bio || 'Estudiante'}
                      </span>
                    </div>
                  </div>

                  {item.interests && item.interests.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {item.interests.slice(0, 3).map((tag: string, idx: number) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-mono"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-400">{item.projectCount || 0} proyectos</span>
                    <button
                      type="button"
                      onClick={() => {
                        window.location.search = `?route=portfolio&user=${item.userId}`;
                      }}
                      className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                    >
                      Ver Perfil
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Edit Profile Modal */}
      {editProfileOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSettings}
            className="w-full max-w-md rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Editar Portfolio
              </h3>
              <button
                type="button"
                onClick={() => setEditProfileOpen(false)}
                className="p-1 rounded-xl text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Alias / Nombre Público
              </label>
              <input
                type="text"
                value={formAlias}
                onChange={(e) => setFormAlias(e.target.value)}
                placeholder="Ej: Alex García"
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Biografía
              </label>
              <textarea
                value={formBio}
                onChange={(e) => setFormBio(e.target.value)}
                placeholder="Cuéntale a la comunidad sobre ti y tus intereses..."
                rows={3}
                className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Intereses (separados por coma)
              </label>
              <input
                type="text"
                value={formInterests}
                onChange={(e) => setFormInterests(e.target.value)}
                placeholder="Física, Programación, Historia, Robótica"
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Privacidad del Portfolio
              </label>
              <select
                value={formVisibility}
                onChange={(e) => setFormVisibility(e.target.value as any)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              >
                <option value="PRIVATE">Privado (Solo tú puedes verlo)</option>
                <option value="UNLISTED">Con enlace (Solo quienes tengan el link)</option>
                <option value="PUBLIC">Público (Aparece en el explorador de MyStudent)</option>
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 mt-2">
              <button
                type="button"
                onClick={() => setEditProfileOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md"
              >
                Guardar Cambios
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Project Modal */}
      {addProjectOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddProject}
            className="w-full max-w-md rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Añadir Proyecto o Trabajo
              </h3>
              <button
                type="button"
                onClick={() => setAddProjectOpen(false)}
                className="p-1 rounded-xl text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Título del Proyecto *
              </label>
              <input
                type="text"
                value={projTitle}
                onChange={(e) => setProjTitle(e.target.value)}
                placeholder="Ej: Análisis del Cambio Climático"
                required
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Descripción
              </label>
              <textarea
                value={projDesc}
                onChange={(e) => setProjDesc(e.target.value)}
                placeholder="Qué investigaste, metodología y conclusiones..."
                rows={3}
                className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Habilidades aplicadas (separadas por coma)
              </label>
              <input
                type="text"
                value={projSkills}
                onChange={(e) => setProjSkills(e.target.value)}
                placeholder="Python, Estadística, Redacción científica"
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Enlace externo o repositorio (opcional)
              </label>
              <input
                type="url"
                value={projUrl}
                onChange={(e) => setProjUrl(e.target.value)}
                placeholder="https://..."
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 mt-2">
              <button
                type="button"
                onClick={() => setAddProjectOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md"
              >
                Añadir al Portfolio
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Skill Modal */}
      {addSkillOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddSkill}
            className="w-full max-w-sm rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Añadir Habilidad
              </h3>
              <button
                type="button"
                onClick={() => setAddSkillOpen(false)}
                className="p-1 rounded-xl text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Nombre de la Habilidad
              </label>
              <input
                type="text"
                value={skillName}
                onChange={(e) => setSkillName(e.target.value)}
                placeholder="Ej: Cálculo Diferencial"
                required
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 mt-2">
              <button
                type="button"
                onClick={() => setAddSkillOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md"
              >
                Añadir
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Share Links Modal */}
      {shareModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Share2 className="w-4 h-4 text-indigo-600" />
                Compartir Portfolio
              </h3>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="p-1 rounded-xl text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Genera un enlace revocable para compartir tu portfolio con profesores, evaluadores o compañeros, sin importar si tu visibilidad es privada.
            </p>

            <button
              type="button"
              onClick={handleCreateShareLink}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md flex items-center justify-center gap-2"
            >
              <LinkIcon className="w-4 h-4" />
              Crear Enlace Seguro y Copiar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
