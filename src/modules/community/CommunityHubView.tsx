import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { MessageSquare, Presentation, School, Sparkles, Users } from 'lucide-react';
import { LoadingState } from '../../components/ui/LoadingState.tsx';

const SocialView = lazy(() =>
  import('../social/SocialView.tsx').then((m) => ({ default: m.SocialView }))
);
const ClassesView = lazy(() =>
  import('../classes/ClassesView.tsx').then((m) => ({ default: m.ClassesView }))
);
const MessagesView = lazy(() =>
  import('../social/MessagesView.tsx').then((m) => ({ default: m.MessagesView }))
);

export type CommunitySectionId = 'social' | 'network' | 'classes' | 'messages';

function resolveCommunityTab(subTab?: string): CommunitySectionId {
  if (subTab === 'network' || subTab === 'friends' || subTab === 'groups') return 'network';
  if (subTab === 'classes') return 'classes';
  if (subTab === 'messages') return 'messages';
  return 'social';
}

interface CommunityHubViewProps {
  activeSubTab?: string;
  initialConversationId?: string | null;
  onSubTabChange?: (subTab: CommunitySectionId) => void;
  onOpenConversation?: (convId: string) => void;
}

export function CommunityHubView({
  activeSubTab,
  initialConversationId,
  onSubTabChange,
  onOpenConversation,
}: CommunityHubViewProps) {
  const [section, setSection] = useState<CommunitySectionId>(() => resolveCommunityTab(activeSubTab));
  const [convId, setConvId] = useState<string | null>(initialConversationId || null);

  useEffect(() => {
    setSection(resolveCommunityTab(activeSubTab));
  }, [activeSubTab]);

  useEffect(() => {
    if (initialConversationId) {
      setConvId(initialConversationId);
    }
  }, [initialConversationId]);

  const switchSection = (next: CommunitySectionId) => {
    setSection(next);
    onSubTabChange?.(next);
  };

  const tabs: Array<{ id: CommunitySectionId; label: string; icon: ReactNode }> = [
    { id: 'social', label: 'Actividad', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'network', label: 'Amigos y Grupos', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'classes', label: 'Clases', icon: <School className="w-3.5 h-3.5" /> },
    { id: 'messages', label: 'Mensajes', icon: <MessageSquare className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Secciones de Comunidad"
          className="flex items-center gap-1.5 overflow-x-auto p-1.5 rounded-2xl glass-panel"
        >
          {tabs.map((t) => {
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchSection(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'liquid-btn-primary text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-blue-50/75 dark:hover:bg-slate-800/75 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent('mystudent:navigate', {
                detail: { route: 'study', subTab: 'study_rooms' },
              })
            )
          }
          className="glass-control inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-2xl text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Presentation className="w-3.5 h-3.5" />
          <span>Ir a Study Rooms</span>
        </button>
      </div>

      <Suspense fallback={<LoadingState rows={4} variant="workspace" label="Cargando comunidad..." />}>
        {(section === 'social' || section === 'network') && (
          <SocialView
            mode={section === 'network' ? 'network' : 'activity'}
            embedded
            onOpenConversation={(nextConvId) => {
              setConvId(nextConvId);
              onOpenConversation?.(nextConvId);
              switchSection('messages');
            }}
          />
        )}
        {section === 'classes' && <ClassesView />}
        {section === 'messages' && <MessagesView initialConversationId={convId} />}
      </Suspense>
    </div>
  );
}
