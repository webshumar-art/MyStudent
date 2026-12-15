import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Crop,
  Image as ImageIcon,
  RotateCw,
  Sliders,
  VideoOff,
  RefreshCw,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal.tsx';

interface HomeworkCameraModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void | Promise<void>;
  title?: string;
  subtitle?: string;
}

type CropRatio = 'ORIGINAL' | '4:3' | '1:1';

export function HomeworkCameraModal({
  open,
  onClose,
  onCapture,
  title = 'Fotografiar ejercicio o pizarra',
  subtitle = 'Captura directa con cámara o elige una fotografía de tu galería y ajústala antes de analizar.',
}: HomeworkCameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [rawImageUrl, setRawImageUrl] = useState<string | null>(null);
  const [rotationDeg, setRotationDeg] = useState<0 | 90 | 180 | 270>(0);
  const [enhanceContrast, setEnhanceContrast] = useState(true);
  const [cropRatio, setCropRatio] = useState<CropRatio>('ORIGINAL');
  const [submitting, setSubmitting] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Este navegador o contexto no permite acceso directo a la cámara. Usa "Elegir foto o cámara móvil".'
      );
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraActive(true);
    } catch {
      setCameraError(
        'No se pudo iniciar la cámara (permiso denegado o sin cámara disponible). Puedes subir una foto directamente.'
      );
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setRawImageUrl(null);
      setRotationDeg(0);
      setCropRatio('ORIGINAL');
      setEnhanceContrast(true);
      setCameraError(null);
      return;
    }
    if (!rawImageUrl) {
      void startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open, rawImageUrl, startCamera, stopCamera]);

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCamera();
    setRotationDeg(0);
    setRawImageUrl(dataUrl);
  };

  const handleFilePick = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        stopCamera();
        setRotationDeg(0);
        setRawImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  // Render adjusted preview canvas whenever rawImageUrl, rotationDeg, enhanceContrast, or cropRatio changes
  useEffect(() => {
    if (!rawImageUrl) return;
    const img = new Image();
    img.onload = () => {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const swapDims = rotationDeg === 90 || rotationDeg === 270;
      const rotW = swapDims ? img.height : img.width;
      const rotH = swapDims ? img.width : img.height;

      // Determine crop box in rotated space
      let targetW = rotW;
      let targetH = rotH;
      if (cropRatio === '4:3') {
        const want = 4 / 3;
        if (rotW / rotH > want) targetW = Math.round(rotH * want);
        else targetH = Math.round(rotW / want);
      } else if (cropRatio === '1:1') {
        const side = Math.min(rotW, rotH);
        targetW = side;
        targetH = side;
      }

      // Cap max dimension at 1600px to keep file crisp and under upload size limit
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(targetW, targetH));
      const outW = Math.max(1, Math.round(targetW * scale));
      const outH = Math.max(1, Math.round(targetH * scale));

      canvas.width = outW;
      canvas.height = outH;

      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      if (enhanceContrast) {
        ctx.filter = 'contrast(1.16) brightness(1.03) saturate(0.95)';
      }
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      ctx.drawImage(
        img,
        -(img.width * scale) / 2,
        -(img.height * scale) / 2,
        img.width * scale,
        img.height * scale
      );
      ctx.restore();
    };
    img.src = rawImageUrl;
  }, [rawImageUrl, rotationDeg, enhanceContrast, cropRatio]);

  const handleConfirm = async () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    setSubmitting(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
      );
      if (!blob) throw new Error('No se pudo procesar la imagen.');
      const file = new File([blob], `captura_ejercicio_${Date.now()}.jpg`, {
        type: 'image/jpeg',
      });
      await onCapture(file);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={title} subtitle={subtitle} maxWidthClass="max-w-2xl">
      <div className="space-y-4">
        {!rawImageUrl ? (
          <>
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`h-full w-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
              />
              {!cameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-300 gap-3">
                  <VideoOff className="w-8 h-8 text-slate-400" />
                  <p className="text-sm max-w-sm">
                    {cameraError || 'Activando cámara...'}
                  </p>
                </div>
              )}
              {cameraActive && (
                <div className="pointer-events-none absolute inset-4 rounded-xl border border-white/30" />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 px-4 py-2.5 min-h-[44px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0">
                <ImageIcon className="w-4 h-4" />
                <span>Elegir foto o cámara móvil</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFilePick(f);
                    e.target.value = '';
                  }}
                />
              </label>

              {cameraActive ? (
                <button
                  type="button"
                  onClick={handleCaptureFrame}
                  className="liquid-btn-primary inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 min-h-[44px] text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Camera className="w-4 h-4" />
                  <span>Capturar fotografía</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white dark:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Reintentar cámara</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-3 flex items-center justify-center max-h-[55vh] overflow-hidden">
              <canvas
                ref={previewCanvasRef}
                className="max-h-[48vh] max-w-full rounded-xl object-contain shadow-sm"
              />
            </div>

            {/* Adjustment Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl ms-surface-inset p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setRotationDeg((prev) => (((prev + 90) % 360) as 0 | 90 | 180 | 270))
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 min-h-[44px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotar 90°</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEnhanceContrast((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 min-h-[44px] text-xs font-medium liquid-elastic whitespace-nowrap shrink-0 ${
                    enhanceContrast
                      ? 'liquid-btn-primary text-white'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Contraste nitidez</span>
                </button>

                <div className="inline-flex items-center gap-1 rounded-xl bg-slate-200/60 dark:bg-slate-800/80 p-1">
                  <Crop className="w-3.5 h-3.5 text-slate-500 ml-1.5" />
                  {(['ORIGINAL', '4:3', '1:1'] as CropRatio[]).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setCropRatio(ratio)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                        cropRatio === ratio
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {ratio === 'ORIGINAL' ? 'Original' : ratio}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    setRawImageUrl(null);
                    setRotationDeg(0);
                  }}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 min-h-[44px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Repetir foto
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirm()}
                  className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 min-h-[44px] text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Check className="w-4 h-4" />
                  <span>{submitting ? 'Procesando...' : 'Usar esta imagen'}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
