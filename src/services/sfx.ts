export type UiSfxEvent =
  | 'click'
  | 'toggle'
  | 'complete'
  | 'notification'
  | 'achievement'
  | 'levelUp'
  | 'pomodoroDone'
  | 'aiReady'
  | 'whiteboardOpen';

const SFX_PREF_KEY = 'mystudent_sfx_prefs';

interface SfxPrefs {
  enabled: boolean;
  volume: number; // 0..100
}

let cachedPrefs: SfxPrefs = (() => {
  try {
    const raw = localStorage.getItem(SFX_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SfxPrefs>;
      return {
        enabled: parsed.enabled !== false,
        volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(100, parsed.volume)) : 40,
      };
    }
  } catch {
    // ignore storage restriction
  }
  return { enabled: true, volume: 40 };
})();

let sharedAudioCtx: AudioContext | null = null;
let lastPlayedAt = 0;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function configureUiSfx(prefs: Partial<SfxPrefs>) {
  cachedPrefs = {
    enabled: prefs.enabled ?? cachedPrefs.enabled,
    volume:
      typeof prefs.volume === 'number'
        ? Math.max(0, Math.min(100, prefs.volume))
        : cachedPrefs.volume,
  };
  try {
    localStorage.setItem(SFX_PREF_KEY, JSON.stringify(cachedPrefs));
  } catch {
    // ignore
  }
}

export function getUiSfxPrefs(): SfxPrefs {
  return cachedPrefs;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType = 'sine'
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0005, gainPeak), now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playUiSfx(event: UiSfxEvent) {
  if (!cachedPrefs.enabled || cachedPrefs.volume <= 0) return;

  const nowMs = Date.now();
  if (event === 'click' && nowMs - lastPlayedAt < 45) return;
  lastPlayedAt = nowMs;

  const ctx = getAudioCtx();
  if (!ctx) return;

  const master = (cachedPrefs.volume / 100) * 0.14;

  switch (event) {
    case 'click':
      playTone(ctx, 520, 0, 0.055, master * 0.45, 'sine');
      break;
    case 'toggle':
      playTone(ctx, 440, 0, 0.05, master * 0.45, 'sine');
      playTone(ctx, 620, 0.035, 0.06, master * 0.4, 'sine');
      break;
    case 'complete':
      playTone(ctx, 523.25, 0, 0.1, master * 0.65, 'triangle');
      playTone(ctx, 659.25, 0.065, 0.13, master * 0.7, 'triangle');
      break;
    case 'notification':
      playTone(ctx, 587.33, 0, 0.11, master * 0.65, 'sine');
      playTone(ctx, 783.99, 0.08, 0.16, master * 0.6, 'sine');
      break;
    case 'achievement':
      playTone(ctx, 523.25, 0, 0.11, master * 0.7, 'triangle');
      playTone(ctx, 659.25, 0.075, 0.11, master * 0.7, 'triangle');
      playTone(ctx, 783.99, 0.15, 0.22, master * 0.8, 'triangle');
      break;
    case 'levelUp':
      playTone(ctx, 440.0, 0, 0.1, master * 0.7, 'triangle');
      playTone(ctx, 554.37, 0.075, 0.1, master * 0.7, 'triangle');
      playTone(ctx, 659.25, 0.15, 0.12, master * 0.75, 'triangle');
      playTone(ctx, 880.0, 0.23, 0.26, master * 0.85, 'sine');
      break;
    case 'pomodoroDone':
      playTone(ctx, 659.25, 0, 0.18, master * 0.75, 'sine');
      playTone(ctx, 523.25, 0.16, 0.18, master * 0.65, 'sine');
      playTone(ctx, 783.99, 0.34, 0.28, master * 0.8, 'sine');
      break;
    case 'aiReady':
      playTone(ctx, 493.88, 0, 0.08, master * 0.5, 'sine');
      playTone(ctx, 739.99, 0.07, 0.14, master * 0.55, 'sine');
      break;
    case 'whiteboardOpen':
      playTone(ctx, 466.16, 0, 0.09, master * 0.45, 'sine');
      playTone(ctx, 587.33, 0.06, 0.12, master * 0.5, 'sine');
      break;
  }
}
