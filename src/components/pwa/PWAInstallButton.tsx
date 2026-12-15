import { useState } from 'react';
import { CheckCircle2, Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';
import { Modal } from '../ui/Modal.tsx';
import { PWAInstallGuide } from './PWAInstallGuide.tsx';
import { playUiSfx } from '../../services/sfx.ts';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export function PWAInstallButton({ variant = 'card' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    if (variant === 'compact') return null;
    return (
      <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-4 h-4" />
        <span>App instalada en este dispositivo</span>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center gap-1.5">
        {isInstallable ? (
          <button
            type="button"
            onClick={() => {
              playUiSfx('click');
              void install();
            }}
            className={
              variant === 'compact'
                ? 'inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-1.5 min-h-[36px] text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap'
                : 'inline-flex items-center gap-2 rounded-xl liquid-btn-primary px-4 py-2.5 min-h-[42px] text-xs font-semibold whitespace-nowrap'
            }
          >
            <Download className="w-3.5 h-3.5" />
            <span>Instalar App</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              playUiSfx('click');
              setShowGuideModal(true);
            }}
            className={
              variant === 'compact'
                ? 'inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap'
                : 'inline-flex items-center gap-2 rounded-xl ms-surface-inset px-4 py-2.5 min-h-[42px] text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap'
            }
          >
            <Smartphone className="w-3.5 h-3.5 text-blue-600" />
            <span>Cómo instalar App</span>
          </button>
        )}

        {isInstallable && variant === 'card' && (
          <button
            type="button"
            onClick={() => setShowGuideModal(true)}
            className="rounded-xl ms-surface-inset px-3 py-2.5 min-h-[42px] text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            Guía visual
          </button>
        )}
      </div>

      <Modal
        open={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        title="Instalar MyStudent como aplicación"
        subtitle="Guía animada para ordenador (PC/Mac), Android e iPhone / iPad"
        maxWidthClass="max-w-4xl"
      >
        <PWAInstallGuide compact />
      </Modal>
    </>
  );
}
