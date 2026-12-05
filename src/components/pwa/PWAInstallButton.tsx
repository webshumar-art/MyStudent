import { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';
import { Modal } from '../ui/Modal.tsx';
import { playUiSfx } from '../../services/sfx.ts';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export function PWAInstallButton({ variant = 'card' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'compact') return null;
    return (
      <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-4 h-4" />
        <span>App instalada en este dispositivo</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          playUiSfx('click');
          void install();
        }}
        className={
          variant === 'compact'
            ? 'inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-1.5 min-h-[36px] text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap'
            : 'inline-flex items-center gap-2 rounded-xl liquid-btn-primary px-4 py-2.5 min-h-[42px] text-xs font-semibold whitespace-nowrap'
        }
      >
        <Download className="w-3.5 h-3.5" />
        <span>Instalar MyStudent</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            playUiSfx('click');
            setShowIOSGuide(true);
          }}
          className={
            variant === 'compact'
              ? 'inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap'
              : 'inline-flex items-center gap-2 rounded-xl glass-control px-4 py-2.5 min-h-[42px] text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap'
          }
        >
          <Smartphone className="w-3.5 h-3.5 text-blue-600" />
          <span>Instalar en iPhone / iPad</span>
        </button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Instalar MyStudent en iOS"
          subtitle="Acceso directo a pantalla completa en iPhone o iPad"
          maxWidthClass="max-w-md"
        >
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
            <p className="flex items-start gap-2.5">
              <span className="font-mono font-bold text-blue-600">1.</span>
              <span>
                Pulsa el botón <strong className="inline-flex items-center gap-1 text-slate-900 dark:text-white"><Share className="w-3.5 h-3.5" /> Compartir</strong> en la barra inferior o superior de Safari.
              </span>
            </p>
            <p className="flex items-start gap-2.5">
              <span className="font-mono font-bold text-blue-600">2.</span>
              <span>
                Desplázate y selecciona <strong className="text-slate-900 dark:text-white">Añadir a pantalla de inicio</strong>.
              </span>
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full rounded-xl bg-slate-900 dark:bg-blue-600 text-white py-2.5 text-xs font-semibold"
            >
              Entendido
            </button>
          </div>
        </Modal>
      </>
    );
  }

  if (variant === 'compact') return null;

  return (
    <p className="text-xs text-slate-500 dark:text-slate-400">
      Puedes instalar MyStudent desde el menú de tu navegador («Instalar aplicación» o «Añadir a pantalla de inicio»).
    </p>
  );
}
