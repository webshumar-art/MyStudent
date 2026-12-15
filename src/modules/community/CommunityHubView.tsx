import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { Gamepad2, MessageSquare, Presentation, School, Sparkles, Users } from 'lucide-react';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { BlurFade } from '../../components/ui/MotionEffects.tsx';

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
  modulesEnabled?: Record<string, boolean>;
  initialConversationId?: string | null;
  onSubTabChange?: (subTab: CommunitySectionId) => void;
  onOpenConversation?: (convId: string) => void;
}

export function CommunityHubView({
  activeSubTab,
  modulesEnabled,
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

  const mod = modulesEnabled || {};
  const tabs: Array<{ id: CommunitySectionId; label: string; icon: ReactNode }> = (
    [
      {
        id: 'social' as CommunitySectionId,
        label: 'Actividad',
        icon: <Sparkles className="w-3.5 h-3.5" />,
        enabled: mod.social !== false,
      },
      {
        id: 'network' as CommunitySectionId,
        label: 'Amigos y Grupos',
        icon: <Users className="w-3.5 h-3.5" />,
        enabled: mod.social !== false,
      },
      {
        id: 'classes' as CommunitySectionId,
        label: 'Clases',
        icon: <School className="w-3.5 h-3.5" />,
        enabled: mod.classes !== false,
      },
      {
        id: 'messages' as CommunitySectionId,
        label: 'Mensajes',
        icon: <MessageSquare className="w-3.5 h-3.5" />,
        enabled: mod.messages !== false,
      },
    ] as const
  ).filter((t) => t.enabled);

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((t) => t.id === section)) {
      setSection(tabs[0].id);
    }
  }, [tabs, section]);

  return (
    <BlurFade className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b ms-hairline pb-0.5">
        <nav
          aria-label="Secciones de Comunidad"
          className="flex items-center gap-1 overflow-x-auto"
        >
          {tabs.map((t) => {
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchSection(t.id)}
                className={`relative inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[42px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[var(--ms-electric)]'
                    : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {active && (
                  <motion.span
                    layoutId="community-hub-underline"
                    className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-[var(--ms-electric)]"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2 pb-1.5">
          {mod.party !== false && (
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('mystudent:navigate', {
                    detail: { route: 'party' },
                  })
                )
              }
              className="ms-surface-inset inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold text-amber-600 dark:text-amber-300 hover:border-amber-400/40 whitespace-nowrap shrink-0"
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>MyStudent Party</span>
            </button>
          )}

          {mod.studyRooms !== false && (
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('mystudent:navigate', {
                    detail: { route: 'study', subTab: 'study_rooms' },
                  })
                )
              }
              className="ms-surface-inset inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold text-[var(--ms-electric)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap shrink-0"
            >
              <Presentation className="w-3.5 h-3.5" />
              <span>Ir a Study Rooms</span>
            </button>
          )}
        </div>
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
    </BlurFade>
  );
}
