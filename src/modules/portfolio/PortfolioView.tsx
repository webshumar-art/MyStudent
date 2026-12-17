import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  Flag,
  FolderGit2,
  Globe,
  Image as ImageIcon,
  Layers,
  Link2,
  Lock,
  Pencil,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch, uploadFileToServer } from '../../lib/api.ts';
import { sanitizeSafeHttpOrAppUrl } from '../../lib/urlSafety.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { GlobalModal, ModalFormField } from '../../components/ui/GlobalModalSystem.tsx';

interface PortfolioViewProps {
  initialUserId?: string | null;
  initialToken?: string | null;
  onConsumedDeepLink?: () => void;
}

interface PortfolioRecord {
  id: string;
  userId: string;
  displayAlias: string;
  headline: string;
  bio: string;
  academicInterestsJson: string[];
  featuredSubjectsJson: string[];
  headerTheme: string;
  coverImageUrl: string | null;
  visibility: 'PRIVATE' | 'UNLISTED' | 'PUBLIC';
  publicRestrictions: boolean;
  showAchievements: boolean;
  showQuizzes: boolean;
  showResources: boolean;
  showTimeline: boolean;
}

interface PortfolioOwner {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  educationLevel: string | null;
  course: string | null;
  level: number;
  rankTitle: string;
}

interface PortfolioProject {
  id: string;
  title: string;
  summary: string;
  description: string;
  subjectName: string;
  status: string;
  visibility: string;
  coverImageUrl: string | null;
  attachmentUrlsJson: Array<{ name: string; url: string }>;
  externalLinksJson: Array<{ label: string; url: string }>;
  skillsJson: string[];
  isFeatured: boolean;
  createdAt: string;
}

interface PortfolioItem {
  id: string;
  itemType: string;
  title: string;
  description: string;
  subjectName: string;
  fileUrl: string | null;
  fileName: string | null;
  externalUrl: string | null;
  visibility: string;
  issuedBy: string;
  createdAt: string;
}

interface PortfolioSkill {
  id: string;
  name: string;
  category: string;
  level: string;
  evidenceType: string;
  evidenceId: string;
  evidenceLabel: string;
}

interface PortfolioLink {
  id: string;
  token: string;
  label: string;
  isRevoked: boolean;
  viewCount: number;
  expiresAt: string | null;
  createdAt: string;
}

interface PortfolioBundle {
  portfolio: PortfolioRecord;
  owner: PortfolioOwner | null;
  projects: PortfolioProject[];
  items: PortfolioItem[];
  skills: PortfolioSkill[];
  links: PortfolioLink[];
  showcases: {
    quizzes: Array<{ id: string; title: string; subject: string; playCount: number }>;
    resources: Array<{ id: string; title: string; subjectName: string; downloadsCount: number }>;
    achievements: Array<{ id: string; name: string; description: string; icon: string }>;
    quizArenaSummary: { matchesPlayed: number; wins: number };
  };
  timeline: Array<{ id: string; kind: string; title: string; subtitle: string; date: string }>;
  isOwner: boolean;
}

interface DiscoverPortfolioCard {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  course: string | null;
  level: number;
  headline: string;
  interests: string[];
  headerTheme: string;
}

const THEME_GRADIENTS: Record<string, string> = {
  'cobalt-glass': 'from-blue-600 via-indigo-600 to-cyan-500',
  'emerald-aurora': 'from-emerald-600 via-teal-600 to-cyan-500',
  'violet-cosmos': 'from-violet-600 via-purple-600 to-fuchsia-500',
  'amber-editorial': 'from-amber-500 via-orange-500 to-rose-500',
  'obsidian-studio': 'from-slate-800 via-slate-900 to-indigo-950',
};

const SKILL_LEVEL_LABELS: Record<string, string> = {
  EXPLORING: 'En progreso',
  COMPETENT: 'Competente',
  ADVANCED: 'Avanzado',
};

const ITEM_TYPE_LABELS: Record<string, string> = {
  WORK: 'Trabajo académico',
  CERTIFICATE: 'Certificado',
  QUIZ_SHOWCASE: 'Quiz destacado',
  RESOURCE_SHOWCASE: 'Recurso compartido',
  NOTE_SHOWCASE: 'Apunte clave',
};

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  initialUserId,
  initialToken,
  onConsumedDeepLink,
}) => {
  const { showToast } = useToast();

  const [bundle, setBundle] = useState<PortfolioBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewingExternal, setViewingExternal] = useState<{ userId?: string; token?: string } | null>(
    initialToken ? { token: initialToken } : initialUserId ? { userId: initialUserId } : null
  );

  const [tab, setTab] = useState<'OVERVIEW' | 'PROJECTS' | 'ITEMS' | 'SKILLS' | 'SETTINGS' | 'DISCOVER'>('OVERVIEW');

  // Discover state
  const [discoverList, setDiscoverList] = useState<DiscoverPortfolioCard[]>([]);
  const [discoverSearch, setDiscoverSearch] = useState('');
  const [loadingDiscover, setLoadingDiscover] = useState(false);

  // Project modal
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projTitle, setProjTitle] = useState('');
  const [projSubject, setProjSubject] = useState('General');
  const [projSummary, setProjSummary] = useState('');
  const [projDescription, setProjDescription] = useState('');
  const [projStatus, setProjStatus] = useState('IN_PROGRESS');
  const [projVisibility, setProjVisibility] = useState('INHERIT');
  const [projCoverUrl, setProjCoverUrl] = useState('');
  const [projExternalUrl, setProjExternalUrl] = useState('');
  const [projSkillsRaw, setProjSkillsRaw] = useState('');
  const [projFeatured, setProjFeatured] = useState(false);
  const [uploadingProjCover, setUploadingProjCover] = useState(false);
  const [savingProj, setSavingProj] = useState(false);

  // Item modal
  const [showItemModal, setShowItemModal] = useState(false);
  const [itemType, setItemType] = useState('WORK');
  const [itemTitle, setItemTitle] = useState('');
  const [itemSubject, setItemSubject] = useState('General');
  const [itemDescription, setItemDescription] = useState('');
  const [itemIssuedBy, setItemIssuedBy] = useState('');
  const [itemExternalUrl, setItemExternalUrl] = useState('');
  const [itemFileUrl, setItemFileUrl] = useState('');
  const [itemFileName, setItemFileName] = useState('');
  const [itemVisibility, setItemVisibility] = useState('INHERIT');
  const [uploadingItemFile, setUploadingItemFile] = useState(false);
  const [savingItem, setSavingItem] = useState(false);

  // Verified skill modal
  const [showSkillModal, setShowSkillModal] = useState(false);
  const [skillName, setSkillName] = useState('');
  const [skillCategory, setSkillCategory] = useState('Académica');
  const [skillLevel, setSkillLevel] = useState('COMPETENT');
  const [selectedEvidenceKey, setSelectedEvidenceKey] = useState('');
  const [savingSkill, setSavingSkill] = useState(false);

  // Settings & links state
  const [cfgAlias, setCfgAlias] = useState('');
  const [cfgHeadline, setCfgHeadline] = useState('');
  const [cfgBio, setCfgBio] = useState('');
  const [cfgInterests, setCfgInterests] = useState('');
  const [cfgSubjects, setCfgSubjects] = useState('');
  const [cfgTheme, setCfgTheme] = useState('cobalt-glass');
  const [cfgCoverUrl, setCfgCoverUrl] = useState('');
  const [cfgVisibility, setCfgVisibility] = useState<'PRIVATE' | 'UNLISTED' | 'PUBLIC'>('PRIVATE');
  const [cfgShowAchievements, setCfgShowAchievements] = useState(true);
  const [cfgShowQuizzes, setCfgShowQuizzes] = useState(true);
  const [cfgShowResources, setCfgShowResources] = useState(true);
  const [cfgShowTimeline, setCfgShowTimeline] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkDays, setLinkDays] = useState<string>('30');
  const [creatingLink, setCreatingLink] = useState(false);

  // Report modal (for viewing another user's portfolio)
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Contenido inapropiado');
  const [reportDetails, setReportDetails] = useState('');
  const [sendingReport, setSendingReport] = useState(false);

  const hydrateSettings = useCallback((p: PortfolioRecord) => {
    setCfgAlias(p.displayAlias || '');
    setCfgHeadline(p.headline || '');
    setCfgBio(p.bio || '');
    setCfgInterests((p.academicInterestsJson || []).join(', '));
    setCfgSubjects((p.featuredSubjectsJson || []).join(', '));
    setCfgTheme(p.headerTheme || 'cobalt-glass');
    setCfgCoverUrl(p.coverImageUrl || '');
    setCfgVisibility(p.visibility || 'PRIVATE');
    setCfgShowAchievements(p.showAchievements);
    setCfgShowQuizzes(p.showQuizzes);
    setCfgShowResources(p.showResources);
    setCfgShowTimeline(p.showTimeline);
  }, []);

  const fetchPortfolio = useCallback(
    async (target?: { userId?: string; token?: string } | null) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const endpoint = target?.token
          ? `/api/portfolio/shared/${encodeURIComponent(target.token)}`
          : target?.userId
            ? `/api/portfolio/view/${encodeURIComponent(target.userId)}`
            : '/api/portfolio/me';

        const res = await apiFetch<PortfolioBundle>(endpoint);
        setBundle(res);
        if (res.isOwner && !target) {
          hydrateSettings(res.portfolio);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'No se pudo cargar el portfolio.');
      } finally {
        setLoading(false);
      }
    },
    [hydrateSettings]
  );

  useEffect(() => {
    if (initialToken) {
      const target = { token: initialToken };
      setViewingExternal(target);
      setTab('OVERVIEW');
      void fetchPortfolio(target);
      onConsumedDeepLink?.();
    } else if (initialUserId) {
      const target = { userId: initialUserId };
      setViewingExternal(target);
      setTab('OVERVIEW');
      void fetchPortfolio(target);
      onConsumedDeepLink?.();
    } else {
      void fetchPortfolio(null);
    }
  }, [initialToken, initialUserId, fetchPortfolio, onConsumedDeepLink]);

  const loadDiscover = useCallback(async (search: string) => {
    setLoadingDiscover(true);
    try {
      const res = await apiFetch<{ portfolios: DiscoverPortfolioCard[] }>(
        `/api/portfolio/discover?search=${encodeURIComponent(search)}`
      );
      setDiscoverList(res.portfolios || []);
    } catch {
      showToast('No se pudieron cargar los portfolios públicos', 'error');
    } finally {
      setLoadingDiscover(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (tab === 'DISCOVER') {
      void loadDiscover(discoverSearch);
    }
  }, [tab, loadDiscover, discoverSearch]);

  const evidenceOptions = useMemo(() => {
    if (!bundle) return [];
    const list: Array<{ key: string; type: string; id: string; label: string }> = [];
    for (const p of bundle.projects) {
      list.push({ key: `PROJECT:${p.id}`, type: 'PROJECT', id: p.id, label: `Proyecto: ${p.title}` });
    }
    for (const i of bundle.items) {
      list.push({ key: `ITEM:${i.id}`, type: 'ITEM', id: i.id, label: `${ITEM_TYPE_LABELS[i.itemType] || 'Trabajo'}: ${i.title}` });
    }
    for (const q of bundle.showcases?.quizzes || []) {
      list.push({ key: `QUIZ:${q.id}`, type: 'QUIZ', id: q.id, label: `Quiz: ${q.title}` });
    }
    for (const r of bundle.showcases?.resources || []) {
      list.push({ key: `RESOURCE:${r.id}`, type: 'RESOURCE', id: r.id, label: `Recurso: ${r.title}` });
    }
    for (const a of bundle.showcases?.achievements || []) {
      list.push({ key: `ACHIEVEMENT:${a.id}`, type: 'ACHIEVEMENT', id: a.id, label: `Logro: ${a.name}` });
    }
    return list;
  }, [bundle]);

  const resetProjectForm = () => {
    setEditingProjectId(null);
    setProjTitle('');
    setProjSubject('General');
    setProjSummary('');
    setProjDescription('');
    setProjStatus('IN_PROGRESS');
    setProjVisibility('INHERIT');
    setProjCoverUrl('');
    setProjExternalUrl('');
    setProjSkillsRaw('');
    setProjFeatured(false);
  };

  const openEditProject = (p: PortfolioProject) => {
    setEditingProjectId(p.id);
    setProjTitle(p.title);
    setProjSubject(p.subjectName || 'General');
    setProjSummary(p.summary || '');
    setProjDescription(p.description || '');
    setProjStatus(p.status || 'IN_PROGRESS');
    setProjVisibility(p.visibility || 'INHERIT');
    setProjCoverUrl(p.coverImageUrl || '');
    setProjExternalUrl(p.externalLinksJson?.[0]?.url || '');
    setProjSkillsRaw((p.skillsJson || []).join(', '));
    setProjFeatured(Boolean(p.isFeatured));
    setShowProjectModal(true);
  };

  const handleUploadProjectCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProjCover(true);
    try {
      const uploaded = await uploadFileToServer(file, 'portfolio');
      setProjCoverUrl(uploaded.url);
      showToast('Portada subida correctamente', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al subir portada', 'error');
    } finally {
      setUploadingProjCover(false);
    }
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitle.trim()) return showToast('El título del proyecto es obligatorio', 'error');
    setSavingProj(true);
    try {
      const payload = {
        title: projTitle.trim(),
        subjectName: projSubject.trim() || 'General',
        summary: projSummary.trim(),
        description: projDescription.trim(),
        status: projStatus,
        visibility: projVisibility,
        coverImageUrl: projCoverUrl.trim() || null,
        externalLinks: projExternalUrl.trim() ? [{ label: 'Enlace del proyecto', url: projExternalUrl.trim() }] : [],
        skills: projSkillsRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        isFeatured: projFeatured,
      };
      if (editingProjectId) {
        await apiFetch(`/api/portfolio/projects/${editingProjectId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Proyecto actualizado', 'success');
      } else {
        await apiFetch('/api/portfolio/projects', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Proyecto guardado (+25 XP)', 'success');
      }
      setShowProjectModal(false);
      resetProjectForm();
      await fetchPortfolio(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar proyecto', 'error');
    } finally {
      setSavingProj(false);
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await apiFetch(`/api/portfolio/projects/${id}`, { method: 'DELETE' });
      showToast('Proyecto eliminado', 'info');
      await fetchPortfolio(null);
    } catch {
      showToast('No se pudo eliminar el proyecto', 'error');
    }
  };

  const handleUploadItemFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingItemFile(true);
    try {
      const uploaded = await uploadFileToServer(file, 'portfolio');
      setItemFileUrl(uploaded.url);
      setItemFileName(uploaded.fileName);
      showToast('Archivo adjuntado correctamente', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo subir el archivo', 'error');
    } finally {
      setUploadingItemFile(false);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemTitle.trim()) return showToast('El título es obligatorio', 'error');
    setSavingItem(true);
    try {
      await apiFetch('/api/portfolio/items', {
        method: 'POST',
        body: JSON.stringify({
          itemType,
          title: itemTitle.trim(),
          subjectName: itemSubject.trim() || 'General',
          description: itemDescription.trim(),
          issuedBy: itemIssuedBy.trim(),
          externalUrl: itemExternalUrl.trim() || null,
          fileUrl: itemFileUrl.trim() || null,
          fileName: itemFileName.trim() || null,
          visibility: itemVisibility,
        }),
      });
      showToast('Trabajo / certificado añadido', 'success');
      setShowItemModal(false);
      setItemTitle('');
      setItemDescription('');
      setItemIssuedBy('');
      setItemExternalUrl('');
      setItemFileUrl('');
      setItemFileName('');
      await fetchPortfolio(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el elemento', 'error');
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await apiFetch(`/api/portfolio/items/${id}`, { method: 'DELETE' });
      showToast('Elemento eliminado', 'info');
      await fetchPortfolio(null);
    } catch {
      showToast('No se pudo eliminar', 'error');
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim()) return showToast('Indica el nombre de la competencia', 'error');
    const chosen = evidenceOptions.find((ev) => ev.key === selectedEvidenceKey);
    if (!chosen) return showToast('Selecciona una evidencia verificable de tu portfolio', 'error');

    setSavingSkill(true);
    try {
      await apiFetch('/api/portfolio/skills', {
        method: 'POST',
        body: JSON.stringify({
          name: skillName.trim(),
          category: skillCategory.trim() || 'Académica',
          level: skillLevel,
          evidenceType: chosen.type,
          evidenceId: chosen.id,
          evidenceLabel: chosen.label,
        }),
      });
      showToast('Competencia verificada añadida', 'success');
      setShowSkillModal(false);
      setSkillName('');
      setSelectedEvidenceKey('');
      await fetchPortfolio(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al registrar competencia', 'error');
    } finally {
      setSavingSkill(false);
    }
  };

  const handleDeleteSkill = async (id: string) => {
    try {
      await apiFetch(`/api/portfolio/skills/${id}`, { method: 'DELETE' });
      showToast('Competencia eliminada', 'info');
      await fetchPortfolio(null);
    } catch {
      showToast('No se pudo eliminar', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiFetch('/api/portfolio/me', {
        method: 'PUT',
        body: JSON.stringify({
          displayAlias: cfgAlias.trim(),
          headline: cfgHeadline.trim(),
          bio: cfgBio.trim(),
          academicInterests: cfgInterests
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          featuredSubjects: cfgSubjects
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          headerTheme: cfgTheme,
          coverImageUrl: cfgCoverUrl.trim() || null,
          visibility: cfgVisibility,
          showAchievements: cfgShowAchievements,
          showQuizzes: cfgShowQuizzes,
          showResources: cfgShowResources,
          showTimeline: cfgShowTimeline,
        }),
      });
      showToast('Configuración de Portfolio guardada', 'success');
      await fetchPortfolio(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar configuración', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateLink = async () => {
    setCreatingLink(true);
    try {
      const days = Number(linkDays);
      const res = await apiFetch<{ link: PortfolioLink }>('/api/portfolio/links', {
        method: 'POST',
        body: JSON.stringify({
          label: linkLabel.trim() || 'Enlace compartido',
          expiresInDays: days > 0 ? days : undefined,
        }),
      });
      const fullUrl = `${window.location.origin}/?route=portfolio&token=${encodeURIComponent(res.link.token)}`;
      await navigator.clipboard?.writeText(fullUrl).catch(() => undefined);
      showToast('Enlace creado y copiado al portapapeles', 'success');
      setLinkLabel('');
      await fetchPortfolio(null);
    } catch {
      showToast('Error al crear enlace', 'error');
    } finally {
      setCreatingLink(false);
    }
  };

  const handleRevokeLink = async (linkId: string) => {
    try {
      await apiFetch(`/api/portfolio/links/${linkId}/revoke`, { method: 'POST' });
      showToast('Enlace revocado', 'info');
      await fetchPortfolio(null);
    } catch {
      showToast('No se pudo revocar el enlace', 'error');
    }
  };

  const handleCopyTokenUrl = async (token: string) => {
    const fullUrl = `${window.location.origin}/?route=portfolio&token=${encodeURIComponent(token)}`;
    await navigator.clipboard?.writeText(fullUrl).catch(() => undefined);
    showToast('Enlace copiado al portapapeles', 'success');
  };

  const handleSendReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle?.portfolio?.id) return;
    setSendingReport(true);
    try {
      await apiFetch('/api/portfolio/reports', {
        method: 'POST',
        body: JSON.stringify({
          portfolioId: bundle.portfolio.id,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      showToast('Reporte enviado al equipo de moderación', 'success');
      setShowReportModal(false);
      setReportDetails('');
    } catch {
      showToast('No se pudo enviar el reporte', 'error');
    } finally {
      setSendingReport(false);
    }
  };

  const handleOpenExternalPortfolio = (userId: string) => {
    const target = { userId };
    setViewingExternal(target);
    setTab('OVERVIEW');
    void fetchPortfolio(target);
  };

  const handleReturnToMyPortfolio = () => {
    setViewingExternal(null);
    setTab('OVERVIEW');
    void fetchPortfolio(null);
  };

  if (loading && !bundle) {
    return (
      <div className="min-h-[420px] flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-slate-500 font-medium">Cargando Portfolio Académico...</p>
      </div>
    );
  }

  if (errorMsg && !bundle) {
    return (
      <div className="max-w-xl mx-auto my-12 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center flex flex-col items-center gap-4">
        <Lock className="w-10 h-10 text-rose-500" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">No se pudo mostrar este portfolio</h2>
        <p className="text-sm text-slate-500">{errorMsg}</p>
        <button
          type="button"
          onClick={handleReturnToMyPortfolio}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver a mi Portfolio
        </button>
      </div>
    );
  }

  if (!bundle) return null;

  const { portfolio, owner, projects, items, skills, links, showcases, timeline, isOwner } = bundle;
  const isReadOnlyExternal = Boolean(viewingExternal) || !isOwner;
  const gradClass = THEME_GRADIENTS[portfolio.headerTheme] || THEME_GRADIENTS['cobalt-glass'];
  const safeCover = sanitizeSafeHttpOrAppUrl(portfolio.coverImageUrl);

  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto pb-10">
      {/* External Banner */}
      {isReadOnlyExternal && (
        <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-indigo-900 dark:text-indigo-200 font-medium">
            <UserCheck className="w-4 h-4 text-indigo-600" />
            <span>
              Viendo el portfolio de <strong>{owner?.displayName || portfolio.displayAlias}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            {!isOwner && (
              <button
                type="button"
                onClick={() => setShowReportModal(true)}
                className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1.5"
              >
                <Flag className="w-3.5 h-3.5" />
                Reportar
              </button>
            )}
            <button
              type="button"
              onClick={handleReturnToMyPortfolio}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver a mi portfolio
            </button>
          </div>
        </div>
      )}

      {/* Hero Header */}
      <div className={`relative rounded-3xl overflow-hidden bg-gradient-to-br ${gradClass} p-6 sm:p-8 text-white shadow-xl`}>
        {safeCover && (
          <img
            src={safeCover}
            alt="Portada de portfolio"
            className="absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-overlay"
          />
        )}
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center overflow-hidden shrink-0">
              {owner?.avatarUrl ? (
                <img src={sanitizeSafeHttpOrAppUrl(owner.avatarUrl) || ''} alt={owner.displayName} className="w-full h-full object-cover" />
              ) : (
                <span className="text-2xl font-black">{(owner?.displayName || 'M').slice(0, 1).toUpperCase()}</span>
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-bold uppercase tracking-wider">
                  Nivel {owner?.level || 1} · {owner?.rankTitle || 'Estudiante'}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-black/20 text-[11px] font-semibold flex items-center gap-1">
                  {portfolio.visibility === 'PUBLIC' ? <Globe className="w-3 h-3" /> : portfolio.visibility === 'UNLISTED' ? <Link2 className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                  {portfolio.visibility === 'PUBLIC' ? 'Público' : portfolio.visibility === 'UNLISTED' ? 'Solo por enlace' : 'Privado'}
                </span>
                {portfolio.publicRestrictions && (
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-500/80 text-[11px] font-bold">
                    Visibilidad pública restringida
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                {portfolio.displayAlias || owner?.displayName || 'Portfolio Académico'}
              </h1>
              <p className="text-sm sm:text-base text-white/90 mt-1 max-w-2xl">
                {portfolio.headline || 'Proyectos, evidencias y trayectoria académica en MyStudent'}
              </p>
              {portfolio.bio && <p className="text-xs sm:text-sm text-white/75 mt-2 max-w-2xl">{portfolio.bio}</p>}
              {portfolio.academicInterestsJson?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {portfolio.academicInterestsJson.map((tag) => (
                    <span key={tag} className="px-2.5 py-0.5 rounded-lg bg-white/15 text-[11px] font-medium">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-2xl bg-white/15 backdrop-blur-md px-3.5 py-2.5 text-center border border-white/15">
              <p className="text-xl font-extrabold">{projects.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-white/80">Proyectos</p>
            </div>
            <div className="rounded-2xl bg-white/15 backdrop-blur-md px-3.5 py-2.5 text-center border border-white/15">
              <p className="text-xl font-extrabold">{skills.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-white/80">Competencias</p>
            </div>
            <div className="rounded-2xl bg-white/15 backdrop-blur-md px-3.5 py-2.5 text-center border border-white/15">
              <p className="text-xl font-extrabold">{items.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-white/80">Certificados</p>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'OVERVIEW', label: 'Resumen', icon: Layers },
          { id: 'PROJECTS', label: `Proyectos (${projects.length})`, icon: FolderGit2 },
          { id: 'ITEMS', label: `Trabajos y Certificados (${items.length})`, icon: FileText },
          { id: 'SKILLS', label: `Competencias (${skills.length})`, icon: ShieldCheck },
          ...(!isReadOnlyExternal
            ? [
                { id: 'SETTINGS', label: 'Privacidad y Enlaces', icon: Settings },
                { id: 'DISCOVER', label: 'Explorar Comunidad', icon: Compass },
              ]
            : [{ id: 'DISCOVER', label: 'Explorar Comunidad', icon: Compass }]),
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-all ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB: OVERVIEW */}
      {tab === 'OVERVIEW' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 flex flex-col gap-6">
            {/* Featured Projects */}
            <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <FolderGit2 className="w-4 h-4 text-indigo-600" />
                  Proyectos Destacados
                </h2>
                {!isReadOnlyExternal && (
                  <button
                    type="button"
                    onClick={() => {
                      resetProjectForm();
                      setShowProjectModal(true);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-xs font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Añadir proyecto
                  </button>
                )}
              </div>

              {projects.length === 0 ? (
                <p className="text-sm text-slate-400 py-6 text-center">No hay proyectos visibles todavía.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {projects.slice(0, 4).map((p) => {
                    const pCover = sanitizeSafeHttpOrAppUrl(p.coverImageUrl);
                    return (
                      <div key={p.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col bg-slate-50/50 dark:bg-slate-950/40">
                        {pCover && <img src={pCover} alt={p.title} className="w-full h-28 object-cover" />}
                        <div className="p-4 flex-1 flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">
                              {p.subjectName}
                            </span>
                            {p.isFeatured && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />}
                          </div>
                          <h3 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">{p.title}</h3>
                          <p className="text-xs text-slate-500 line-clamp-2 flex-1">{p.summary || p.description}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Academic Showcases */}
            <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 flex flex-col gap-4">
              <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                Actividad Verificada en MyStudent
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 text-center">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {showcases.quizArenaSummary?.matchesPlayed || 0}
                  </p>
                  <p className="text-[11px] text-slate-500">Partidas Quiz Arena</p>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 text-center">
                  <p className="text-lg font-extrabold text-amber-500">
                    {showcases.quizArenaSummary?.wins || 0}
                  </p>
                  <p className="text-[11px] text-slate-500">Victorias</p>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 text-center">
                  <p className="text-lg font-extrabold text-indigo-600">{showcases.quizzes?.length || 0}</p>
                  <p className="text-[11px] text-slate-500">Quizzes Creados</p>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 text-center">
                  <p className="text-lg font-extrabold text-emerald-600">{showcases.resources?.length || 0}</p>
                  <p className="text-[11px] text-slate-500">Recursos Compartidos</p>
                </div>
              </div>

              {showcases.achievements?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-2">Logros destacados</p>
                  <div className="flex flex-wrap gap-2">
                    {showcases.achievements.slice(0, 8).map((ach) => (
                      <div
                        key={ach.id}
                        title={ach.description}
                        className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5"
                      >
                        <Award className="w-3.5 h-3.5" />
                        {ach.name}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Sidebar: Verified Skills + Timeline */}
          <div className="flex flex-col gap-6">
            <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Competencias Verificadas
                </h2>
                {!isReadOnlyExternal && (
                  <button
                    type="button"
                    onClick={() => setTab('SKILLS')}
                    className="text-xs text-indigo-600 font-semibold hover:underline"
                  >
                    Gestionar
                  </button>
                )}
              </div>
              {skills.length === 0 ? (
                <p className="text-xs text-slate-400">Sin competencias registradas aún.</p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {skills.slice(0, 6).map((sk) => (
                    <div key={sk.id} className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-slate-900 dark:text-white">{sk.name}</span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                          {SKILL_LEVEL_LABELS[sk.level] || sk.level}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                        {sk.evidenceLabel}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2 mb-3">
                <Clock className="w-4 h-4 text-sky-600" />
                Línea Temporal Académica
              </h2>
              {timeline.length === 0 ? (
                <p className="text-xs text-slate-400">Sin actividad reciente visible.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {timeline.slice(0, 7).map((ev) => (
                    <div key={ev.id} className="border-l-2 border-indigo-200 dark:border-indigo-800 pl-3 py-0.5">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{ev.title}</p>
                      <p className="text-[11px] text-slate-400">
                        {ev.subtitle} · {new Date(ev.date).toLocaleDateString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB: PROJECTS */}
      {tab === 'PROJECTS' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-lg text-slate-900 dark:text-white">Proyectos del Portfolio</h2>
            {!isReadOnlyExternal && (
              <button
                type="button"
                onClick={() => {
                  resetProjectForm();
                  setShowProjectModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Nuevo Proyecto
              </button>
            )}
          </div>

          {projects.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
              <Briefcase className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-500">Aún no hay proyectos en este portfolio.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {projects.map((p) => {
                const pCover = sanitizeSafeHttpOrAppUrl(p.coverImageUrl);
                const extUrl = sanitizeSafeHttpOrAppUrl(p.externalLinksJson?.[0]?.url);
                return (
                  <div key={p.id} className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
                    {pCover && <img src={pCover} alt={p.title} className="w-full h-40 object-cover" />}
                    <div className="p-5 flex-1 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-[11px] font-bold">
                            {p.subjectName}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                            {p.status === 'COMPLETED' ? 'Completado' : p.status === 'ARCHIVED' ? 'Archivado' : 'En curso'}
                          </span>
                        </div>
                        {p.isFeatured && <Star className="w-4 h-4 text-amber-500 fill-amber-500" />}
                      </div>

                      <h3 className="font-bold text-base text-slate-900 dark:text-white">{p.title}</h3>
                      {p.summary && <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{p.summary}</p>}
                      {p.description && <p className="text-xs text-slate-500 whitespace-pre-line">{p.description}</p>}

                      {p.skillsJson?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {p.skillsJson.map((sk) => (
                            <span key={sk} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                              {sk}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mt-auto pt-3 flex items-center justify-between border-t border-slate-100 dark:border-slate-800">
                        {extUrl ? (
                          <a
                            href={extUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Ver enlace
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-400">Visibilidad: {p.visibility}</span>
                        )}

                        {!isReadOnlyExternal && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditProject(p)}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                              title="Editar proyecto"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProject(p.id)}
                              className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500"
                              title="Eliminar proyecto"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: ITEMS (WORK & CERTIFICATES) */}
      {tab === 'ITEMS' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-lg text-slate-900 dark:text-white">Trabajos, Entregas y Certificados</h2>
            {!isReadOnlyExternal && (
              <button
                type="button"
                onClick={() => setShowItemModal(true)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Añadir Trabajo / Certificado
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
              <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-500">No hay trabajos ni certificados guardados todavía.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {items.map((it) => {
                const fileHref = sanitizeSafeHttpOrAppUrl(it.fileUrl);
                const extHref = sanitizeSafeHttpOrAppUrl(it.externalUrl);
                return (
                  <div key={it.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                        {ITEM_TYPE_LABELS[it.itemType] || it.itemType}
                      </span>
                      <span className="text-[11px] text-slate-400">{it.subjectName}</span>
                    </div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">{it.title}</h3>
                    {it.issuedBy && <p className="text-xs text-indigo-600 font-medium">Emitido por: {it.issuedBy}</p>}
                    {it.description && <p className="text-xs text-slate-500">{it.description}</p>}

                    <div className="mt-auto pt-3 flex items-center justify-between border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-3">
                        {fileHref && (
                          <a href={fileHref} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1">
                            <FileText className="w-3.5 h-3.5" /> {it.fileName || 'Archivo'}
                          </a>
                        )}
                        {extHref && (
                          <a href={extHref} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1">
                            <ExternalLink className="w-3.5 h-3.5" /> Enlace
                          </a>
                        )}
                      </div>
                      {!isReadOnlyExternal && (
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(it.id)}
                          className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500"
                          title="Eliminar"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: VERIFIED SKILLS */}
      {tab === 'SKILLS' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-lg text-slate-900 dark:text-white">Competencias Verificadas</h2>
              <p className="text-xs text-slate-500">Cada competencia debe vincularse a una evidencia real de tu portfolio.</p>
            </div>
            {!isReadOnlyExternal && (
              <button
                type="button"
                onClick={() => setShowSkillModal(true)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Registrar Competencia
              </button>
            )}
          </div>

          {skills.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
              <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-500">Registra habilidades vinculadas a tus proyectos, trabajos, quizzes o logros.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {skills.map((sk) => (
                <div key={sk.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-indigo-600">{sk.category}</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      {SKILL_LEVEL_LABELS[sk.level] || sk.level}
                    </span>
                  </div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">{sk.name}</h3>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="line-clamp-2">{sk.evidenceLabel}</span>
                  </div>
                  {!isReadOnlyExternal && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSkill(sk.id)}
                      className="self-end text-xs text-rose-500 hover:underline mt-1"
                    >
                      Eliminar
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: SETTINGS & SHARE LINKS */}
      {tab === 'SETTINGS' && !isReadOnlyExternal && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSaveSettings} className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col gap-4">
            <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <Settings className="w-4 h-4 text-indigo-600" />
              Personalización y Privacidad
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex flex-col gap-1">
                Nombre visible / Alias
                <input
                  type="text"
                  value={cfgAlias}
                  onChange={(e) => setCfgAlias(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </label>

              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex flex-col gap-1">
                Tema visual
                <select
                  value={cfgTheme}
                  onChange={(e) => setCfgTheme(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="cobalt-glass">Cobalt Glass</option>
                  <option value="emerald-aurora">Emerald Aurora</option>
                  <option value="violet-cosmos">Violet Cosmos</option>
                  <option value="amber-editorial">Amber Editorial</option>
                  <option value="obsidian-studio">Obsidian Studio</option>
                </select>
              </label>
            </div>

            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex flex-col gap-1">
              Titular académico
              <input
                type="text"
                value={cfgHeadline}
                onChange={(e) => setCfgHeadline(e.target.value)}
                placeholder="Ej. Estudiante de Bachillerato Científico · Apasionado por la Física"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </label>

            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex flex-col gap-1">
              Biografía / Presentación
              <textarea
                rows={3}
                value={cfgBio}
                onChange={(e) => setCfgBio(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex flex-col gap-1">
                Intereses (separados por coma)
                <input
                  type="text"
                  value={cfgInterests}
                  onChange={(e) => setCfgInterests(e.target.value)}
                  placeholder="Robótica, Debate, Química"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex flex-col gap-1">
                Visibilidad del Portfolio
                <select
                  value={cfgVisibility}
                  onChange={(e) => setCfgVisibility(e.target.value as 'PRIVATE' | 'UNLISTED' | 'PUBLIC')}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="PRIVATE">Privado (solo tú)</option>
                  <option value="UNLISTED">Solo con enlace compartido</option>
                  <option value="PUBLIC" disabled={portfolio.publicRestrictions}>
                    Público en Comunidad {portfolio.publicRestrictions ? '(Restringido por admin)' : ''}
                  </option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={cfgShowAchievements} onChange={(e) => setCfgShowAchievements(e.target.checked)} />
                Mostrar logros
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={cfgShowQuizzes} onChange={(e) => setCfgShowQuizzes(e.target.checked)} />
                Mostrar quizzes creados
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={cfgShowResources} onChange={(e) => setCfgShowResources(e.target.checked)} />
                Mostrar recursos compartidos
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={cfgShowTimeline} onChange={(e) => setCfgShowTimeline(e.target.checked)} />
                Mostrar línea temporal
              </label>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold"
            >
              {savingSettings ? 'Guardando...' : 'Guardar Configuración'}
            </button>
          </form>

          {/* Share Links */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col gap-4">
            <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <Share2 className="w-4 h-4 text-emerald-600" />
              Enlaces Compartidos Revocables
            </h2>
            <p className="text-xs text-slate-500">
              Genera enlaces privados con fecha de caducidad opcional para compartir tu portfolio con profesores, becas o familias.
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="Etiqueta (ej. Tutoría / Beca)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
              <select
                value={linkDays}
                onChange={(e) => setLinkDays(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="7">7 días</option>
                <option value="30">30 días</option>
                <option value="90">90 días</option>
                <option value="0">Sin caducidad</option>
              </select>
              <button
                type="button"
                onClick={handleCreateLink}
                disabled={creatingLink}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
              >
                {creatingLink ? 'Creando...' : 'Generar Enlace'}
              </button>
            </div>

            <div className="flex flex-col gap-2.5 max-h-80 overflow-y-auto">
              {links.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">No has creado enlaces todavía.</p>
              ) : (
                links.map((lk) => (
                  <div key={lk.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        {lk.label}
                        {lk.isRevoked && <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px]">Revocado</span>}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {lk.viewCount} visitas · {lk.expiresAt ? `Expira ${new Date(lk.expiresAt).toLocaleDateString()}` : 'Sin caducidad'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!lk.isRevoked && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCopyTokenUrl(lk.token)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1"
                          >
                            <Copy className="w-3 h-3" /> Copiar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeLink(lk.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold"
                          >
                            Revocar
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: DISCOVER PUBLIC PORTFOLIOS */}
      {tab === 'DISCOVER' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-bold text-lg text-slate-900 dark:text-white">Portfolios Públicos de la Comunidad</h2>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={discoverSearch}
                onChange={(e) => setDiscoverSearch(e.target.value)}
                placeholder="Buscar estudiante o interés..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
          </div>

          {loadingDiscover ? (
            <div className="py-12 text-center text-sm text-slate-400">Buscando portfolios públicos...</div>
          ) : discoverList.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
              <Compass className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-500">No se encontraron portfolios públicos con ese criterio.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {discoverList.map((card) => (
                <div key={card.id} className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 flex items-center justify-center font-bold text-indigo-700 overflow-hidden shrink-0">
                      {card.avatarUrl ? (
                        <img src={sanitizeSafeHttpOrAppUrl(card.avatarUrl) || ''} alt={card.displayName} className="w-full h-full object-cover" />
                      ) : (
                        card.displayName.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">{card.displayName}</h3>
                      <p className="text-[11px] text-slate-400">
                        Nivel {card.level} {card.course ? `· ${card.course}` : ''}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{card.headline || 'Portfolio Académico MyStudent'}</p>
                  {card.interests?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {card.interests.slice(0, 4).map((int) => (
                        <span key={int} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-500">
                          #{int}
                        </span>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenExternalPortfolio(card.userId)}
                    className="mt-auto w-full py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-xs font-semibold"
                  >
                    Ver portfolio
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: CREATE / EDIT PROJECT */}
      <GlobalModal
        open={showProjectModal}
        onClose={() => setShowProjectModal(false)}
        maxWidthClass="max-w-lg"
        icon={<FolderGit2 className="w-5 h-5" />}
        eyebrow="Mi Portfolio Académico"
        title={editingProjectId ? 'Editar Proyecto' : 'Nuevo Proyecto del Portfolio'}
        subtitle="Documenta tus logros, objetivos, habilidades y entregables."
        isDirty={Boolean(projTitle.trim() || projDescription.trim())}
      >
        <form onSubmit={handleSaveProject} className="flex flex-col gap-3">
          <ModalFormField label="Título del proyecto" required>
            <input
              type="text"
              value={projTitle}
              onChange={(e) => setProjTitle(e.target.value)}
              placeholder="Ej: Simulador de Óptica Física"
              className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              required
            />
          </ModalFormField>
          <div className="grid grid-cols-2 gap-2">
            <ModalFormField label="Asignatura">
              <input
                type="text"
                value={projSubject}
                onChange={(e) => setProjSubject(e.target.value)}
                placeholder="Asignatura"
                className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              />
            </ModalFormField>
            <ModalFormField label="Estado">
              <select
                value={projStatus}
                onChange={(e) => setProjStatus(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              >
                <option value="IN_PROGRESS">En curso</option>
                <option value="COMPLETED">Completado</option>
                <option value="ARCHIVED">Archivado</option>
              </select>
            </ModalFormField>
          </div>
          <ModalFormField label="Resumen corto">
            <input
              type="text"
              value={projSummary}
              onChange={(e) => setProjSummary(e.target.value)}
              placeholder="Resumen en una línea"
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>
          <ModalFormField label="Descripción detallada">
            <textarea
              rows={3}
              value={projDescription}
              onChange={(e) => setProjDescription(e.target.value)}
              placeholder="Objetivos, metodología y conclusiones..."
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>
          <ModalFormField label="Etiquetas y habilidades">
            <input
              type="text"
              value={projSkillsRaw}
              onChange={(e) => setProjSkillsRaw(e.target.value)}
              placeholder="Separadas por coma (ej. React, Análisis, Redacción)"
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>
          <ModalFormField label="Enlace externo opcional">
            <input
              type="url"
              value={projExternalUrl}
              onChange={(e) => setProjExternalUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>

          <div className="flex items-center justify-between gap-2 rounded-2xl border border-dashed ms-hairline p-3 text-xs">
            <span className="text-[var(--ms-text-muted)] truncate">{projCoverUrl ? 'Imagen de portada lista' : 'Portada opcional (máx 2 MB)'}</span>
            <label className="px-3 py-1.5 rounded-xl ms-surface font-semibold text-[var(--ms-text)] cursor-pointer flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5" />
              {uploadingProjCover ? 'Subiendo...' : 'Subir portada'}
              <input type="file" accept="image/*" className="hidden" onChange={handleUploadProjectCover} />
            </label>
          </div>

          <div className="flex items-center justify-between text-xs text-[var(--ms-text)]">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={projFeatured} onChange={(e) => setProjFeatured(e.target.checked)} />
              Destacar en el resumen
            </label>
            <select
              value={projVisibility}
              onChange={(e) => setProjVisibility(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl ms-surface-inset text-[var(--ms-text)]"
            >
              <option value="INHERIT">Heredar visibilidad</option>
              <option value="PUBLIC">Público</option>
              <option value="PRIVATE">Solo privado</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={savingProj}
            className="mt-2 py-2.5 rounded-xl liquid-btn-primary text-white text-sm font-semibold"
          >
            {savingProj ? 'Guardando...' : editingProjectId ? 'Guardar Cambios' : 'Crear Proyecto'}
          </button>
        </form>
      </GlobalModal>

      {/* MODAL: ADD ITEM (WORK / CERTIFICATE) */}
      <GlobalModal
        open={showItemModal}
        onClose={() => setShowItemModal(false)}
        maxWidthClass="max-w-lg"
        icon={<Award className="w-5 h-5" />}
        eyebrow="Evidencias académicas"
        title="Añadir Trabajo o Certificado"
        isDirty={Boolean(itemTitle.trim())}
      >
        <form onSubmit={handleAddItem} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <ModalFormField label="Tipo">
              <select
                value={itemType}
                onChange={(e) => setItemType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              >
                <option value="WORK">Trabajo académico</option>
                <option value="CERTIFICATE">Certificado / Diploma</option>
                <option value="NOTE_SHOWCASE">Apunte destacado</option>
              </select>
            </ModalFormField>
            <ModalFormField label="Asignatura">
              <input
                type="text"
                value={itemSubject}
                onChange={(e) => setItemSubject(e.target.value)}
                placeholder="Asignatura"
                className="w-full px-3 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              />
            </ModalFormField>
          </div>
          <ModalFormField label="Título" required>
            <input
              type="text"
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder="Ej: Diploma Olimpiada Matemática"
              className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              required
            />
          </ModalFormField>
          <ModalFormField label="Institución o docente emisor">
            <input
              type="text"
              value={itemIssuedBy}
              onChange={(e) => setItemIssuedBy(e.target.value)}
              placeholder="Opcional"
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>
          <ModalFormField label="Descripción breve">
            <textarea
              rows={2}
              value={itemDescription}
              onChange={(e) => setItemDescription(e.target.value)}
              placeholder="Descripción breve..."
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>
          <ModalFormField label="Enlace externo (opcional)">
            <input
              type="url"
              value={itemExternalUrl}
              onChange={(e) => setItemExternalUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-dashed ms-hairline p-3 text-xs">
            <span className="text-[var(--ms-text-muted)] truncate">{itemFileName || 'Adjuntar archivo (PDF/imagen, máx 2 MB)'}</span>
            <label className="px-3 py-1.5 rounded-xl ms-surface font-semibold text-[var(--ms-text)] cursor-pointer flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              {uploadingItemFile ? 'Subiendo...' : 'Subir archivo'}
              <input type="file" className="hidden" onChange={handleUploadItemFile} />
            </label>
          </div>
          <select
            value={itemVisibility}
            onChange={(e) => setItemVisibility(e.target.value)}
            className="px-3 py-2 rounded-xl ms-surface-inset text-xs text-[var(--ms-text)]"
          >
            <option value="INHERIT">Heredar visibilidad del portfolio</option>
            <option value="PUBLIC">Público</option>
            <option value="PRIVATE">Solo privado</option>
          </select>
          <button
            type="submit"
            disabled={savingItem}
            className="mt-1 py-2.5 rounded-xl liquid-btn-primary text-white text-sm font-semibold"
          >
            {savingItem ? 'Guardando...' : 'Guardar Elemento'}
          </button>
        </form>
      </GlobalModal>

      {/* MODAL: ADD VERIFIED SKILL */}
      <GlobalModal
        open={showSkillModal}
        onClose={() => setShowSkillModal(false)}
        maxWidthClass="max-w-md"
        icon={<ShieldCheck className="w-5 h-5" />}
        eyebrow="Competencias verificables"
        title="Registrar Competencia Verificada"
        isDirty={Boolean(skillName.trim())}
      >
        <form onSubmit={handleAddSkill} className="flex flex-col gap-3">
          <ModalFormField label="Competencia" required>
            <input
              type="text"
              value={skillName}
              onChange={(e) => setSkillName(e.target.value)}
              placeholder="Ej. Análisis de datos, Oratoria"
              className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              required
            />
          </ModalFormField>
          <div className="grid grid-cols-2 gap-2">
            <ModalFormField label="Categoría">
              <input
                type="text"
                value={skillCategory}
                onChange={(e) => setSkillCategory(e.target.value)}
                placeholder="Categoría"
                className="w-full px-3 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              />
            </ModalFormField>
            <ModalFormField label="Nivel">
              <select
                value={skillLevel}
                onChange={(e) => setSkillLevel(e.target.value)}
                className="w-full px-3 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              >
                <option value="EXPLORING">En progreso</option>
                <option value="COMPETENT">Competente</option>
                <option value="ADVANCED">Avanzado</option>
              </select>
            </ModalFormField>
          </div>

          <ModalFormField label="Evidencia verificable" required>
            {evidenceOptions.length === 0 ? (
              <p className="text-xs font-normal text-amber-700 dark:text-amber-300 bg-amber-500/10 p-3 rounded-xl">
                Primero crea al menos un proyecto, trabajo, quiz publicado, recurso o desbloquea un logro para vincular esta competencia.
              </p>
            ) : (
              <select
                value={selectedEvidenceKey}
                onChange={(e) => setSelectedEvidenceKey(e.target.value)}
                className="w-full px-3 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
                required
              >
                <option value="">Selecciona una evidencia...</option>
                {evidenceOptions.map((ev) => (
                  <option key={ev.key} value={ev.key}>
                    {ev.label}
                  </option>
                ))}
              </select>
            )}
          </ModalFormField>

          <button
            type="submit"
            disabled={savingSkill || evidenceOptions.length === 0}
            className="mt-1 py-2.5 rounded-xl liquid-btn-primary disabled:opacity-50 text-white text-sm font-semibold"
          >
            {savingSkill ? 'Verificando...' : 'Guardar Competencia'}
          </button>
        </form>
      </GlobalModal>

      {/* MODAL: REPORT PORTFOLIO */}
      <GlobalModal
        open={showReportModal}
        onClose={() => setShowReportModal(false)}
        maxWidthClass="max-w-md"
        icon={<Flag className="w-5 h-5 text-rose-500" />}
        eyebrow="Seguridad y moderación"
        title="Reportar Portfolio"
      >
        <form onSubmit={handleSendReport} className="flex flex-col gap-3">
          <ModalFormField label="Motivo del reporte">
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            >
              <option value="Contenido inapropiado">Contenido inapropiado</option>
              <option value="Plagio o suplantación">Plagio o suplantación</option>
              <option value="Enlaces externos inseguros">Enlaces externos inseguros</option>
              <option value="Spam">Spam</option>
            </select>
          </ModalFormField>
          <ModalFormField label="Detalles adicionales">
            <textarea
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Detalles adicionales para moderación..."
              className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>
          <button
            type="submit"
            disabled={sendingReport}
            className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
          >
            {sendingReport ? 'Enviando...' : 'Enviar Reporte'}
          </button>
        </form>
      </GlobalModal>
    </div>
  );
};
