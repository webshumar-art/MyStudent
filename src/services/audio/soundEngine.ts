export type EqPresetId = 'balanced' | 'warm' | 'clarity' | 'deep';

export type AmbientCategory = 'weather' | 'spaces' | 'neuro';

export interface AmbientLayerMeta {
  slug: string;
  label: string;
  shortDesc: string;
  category: AmbientCategory;
  categoryLabel: string;
  defaultIcon: string;
}

export const AMBIENT_LAYERS_CATALOG: AmbientLayerMeta[] = [
  // Clima y Agua
  {
    slug: 'rain-soft',
    label: 'Lluvia en ventana',
    shortDesc: 'Gotas suaves y constantes sobre cristal.',
    category: 'weather',
    categoryLabel: 'Clima y Agua',
    defaultIcon: 'cloud-rain',
  },
  {
    slug: 'thunder-distant',
    label: 'Tormenta lejana',
    shortDesc: 'Lluvia profunda con truenos distantes y suaves.',
    category: 'weather',
    categoryLabel: 'Clima y Agua',
    defaultIcon: 'cloud-lightning',
  },
  {
    slug: 'ocean-waves',
    label: 'Olas del mar',
    shortDesc: 'Vaivén rítmico de marea tranquila.',
    category: 'weather',
    categoryLabel: 'Clima y Agua',
    defaultIcon: 'waves',
  },
  {
    slug: 'river-stream',
    label: 'Arroyo de montaña',
    shortDesc: 'Agua corriente clara y fresca.',
    category: 'weather',
    categoryLabel: 'Clima y Agua',
    defaultIcon: 'droplets',
  },
  // Espacios y Naturaleza
  {
    slug: 'forest-birds',
    label: 'Bosque tranquilo',
    shortDesc: 'Hojas mecidas por el aire y aves lejanas.',
    category: 'spaces',
    categoryLabel: 'Espacios y Naturaleza',
    defaultIcon: 'trees',
  },
  {
    slug: 'fireplace',
    label: 'Chimenea acogedora',
    shortDesc: 'Calidez de brasas y suave crepitar de madera.',
    category: 'spaces',
    categoryLabel: 'Espacios y Naturaleza',
    defaultIcon: 'flame',
  },
  {
    slug: 'cafe-ambience',
    label: 'Cafetería de estudio',
    shortDesc: 'Ambiente cálido de mesa tranquila con tazas suaves.',
    category: 'spaces',
    categoryLabel: 'Espacios y Naturaleza',
    defaultIcon: 'coffee',
  },
  {
    slug: 'library-night',
    label: 'Biblioteca nocturna',
    shortDesc: 'Silencio cálido de sala y pasos de página sutiles.',
    category: 'spaces',
    categoryLabel: 'Espacios y Naturaleza',
    defaultIcon: 'book-open',
  },
  {
    slug: 'wind-breeze',
    label: 'Brisa nocturna',
    shortDesc: 'Corriente de aire suave y envolvente.',
    category: 'spaces',
    categoryLabel: 'Espacios y Naturaleza',
    defaultIcon: 'wind',
  },
  // Neuro-Focus y Ruido
  {
    slug: 'brown-noise',
    label: 'Ruido marrón cálido',
    shortDesc: 'Cobertura grave ideal para aislar ruidos externos.',
    category: 'neuro',
    categoryLabel: 'Neuro-Focus y Ruido',
    defaultIcon: 'radio',
  },
  {
    slug: 'pink-noise',
    label: 'Ruido rosa equilibrado',
    shortDesc: 'Sonido plano suave que reduce fatiga auditiva.',
    category: 'neuro',
    categoryLabel: 'Neuro-Focus y Ruido',
    defaultIcon: 'audio-lines',
  },
  {
    slug: 'alpha-binaural',
    label: 'Ondas Alfa 10Hz',
    shortDesc: 'Estado de flujo y calma atenta para leer y estudiar.',
    category: 'neuro',
    categoryLabel: 'Neuro-Focus y Ruido',
    defaultIcon: 'brain',
  },
  {
    slug: 'gamma-focus',
    label: 'Ondas Gamma 40Hz',
    shortDesc: 'Pulso de enfoque intenso y retención de memoria.',
    category: 'neuro',
    categoryLabel: 'Neuro-Focus y Ruido',
    defaultIcon: 'zap',
  },
  {
    slug: 'study-clock',
    label: 'Reloj analógico',
    shortDesc: 'Tic-tac suave que marca el ritmo de Pomodoro.',
    category: 'neuro',
    categoryLabel: 'Neuro-Focus y Ruido',
    defaultIcon: 'clock',
  },
];

// Map legacy 4 ambient layer slugs cleanly to the new engine layers
const LEGACY_AMBIENT_ALIASES: Record<string, string> = {
  'rain-library-window': 'rain-soft',
  'nature-forest-breeze': 'forest-birds',
  'ambient-deep-horizon': 'wind-breeze',
  'focus-alpha-waves': 'alpha-binaural',
};

export function resolveAmbientSlug(slug: string): string {
  return LEGACY_AMBIENT_ALIASES[slug] || slug;
}

export const EQ_PROFILES: Record<
  EqPresetId,
  { label: string; desc: string; lowDb: number; midDb: number; highDb: number }
> = {
  balanced: {
    label: 'Equilibrado',
    desc: 'Respuesta natural de estudio tal como fue diseñada.',
    lowDb: 0,
    midDb: 0,
    highDb: 0,
  },
  warm: {
    label: 'Lo-Fi Cálido',
    desc: 'Suaviza agudos y realza medios para sesiones nocturnas.',
    lowDb: 2.5,
    midDb: 1,
    highDb: -4.5,
  },
  clarity: {
    label: 'Lectura Clara',
    desc: 'Aire y definición suave en pianos y cuerdas sin graves molestos.',
    lowDb: -3,
    midDb: 2.5,
    highDb: 2,
  },
  deep: {
    label: 'Graves Profundos',
    desc: 'Base cálida y envolvente para inmersión prolongada.',
    lowDb: 5,
    midDb: -1,
    highDb: -2,
  },
};

type SynthStyle =
  | 'lofi'
  | 'piano'
  | 'classic'
  | 'ambient'
  | 'synth'
  | 'nature_piano'
  | 'binaural';

interface SynthTrackRecipe {
  style: SynthStyle;
  bpm: number;
  chords: number[][]; // MIDI note arrays
  melodyScale: number[]; // MIDI scale notes
  bassShift: number;
  binauralHz?: number;
  warmthCutoff: number;
  padMix: number;
  arpMix: number;
  drumMix: number;
}

const DEFAULT_RECIPE: SynthTrackRecipe = {
  style: 'lofi',
  bpm: 74,
  chords: [
    [53, 57, 60, 64], // Fmaj7
    [52, 55, 59, 62], // Em7
    [50, 53, 57, 60], // Dm7
    [48, 52, 55, 59], // Cmaj7
  ],
  melodyScale: [60, 62, 64, 67, 69, 72, 74, 76],
  bassShift: -12,
  warmthCutoff: 1450,
  padMix: 0.45,
  arpMix: 0.35,
  drumMix: 0.4,
};

const TRACK_RECIPES: Record<string, SynthTrackRecipe> = {
  'lofi-midnight-campus': DEFAULT_RECIPE,
  'lofi-sunlit-notebook': {
    style: 'lofi',
    bpm: 82,
    chords: [
      [55, 59, 62, 66], // Gmaj7
      [52, 55, 59, 62], // Em7
      [48, 52, 55, 59], // Cmaj7
      [50, 54, 57, 60], // D7
    ],
    melodyScale: [62, 64, 66, 67, 71, 74, 76, 79],
    bassShift: -12,
    warmthCutoff: 1750,
    padMix: 0.4,
    arpMix: 0.45,
    drumMix: 0.48,
  },
  'lofi-coffee-rain': {
    style: 'lofi',
    bpm: 72,
    chords: [
      [51, 55, 58, 62], // Ebmaj7
      [48, 51, 55, 58], // Cm7
      [53, 56, 60, 63], // Fm7
      [46, 50, 53, 57], // Bbmaj7
    ],
    melodyScale: [58, 60, 62, 63, 67, 70, 72, 74],
    bassShift: -12,
    warmthCutoff: 1300,
    padMix: 0.55,
    arpMix: 0.3,
    drumMix: 0.35,
  },
  'lofi-velvet-vinyl': {
    style: 'lofi',
    bpm: 78,
    chords: [
      [57, 60, 64, 67], // Am7
      [50, 53, 57, 60], // Dm7
      [55, 59, 62, 65], // G7
      [48, 52, 55, 59], // Cmaj7
    ],
    melodyScale: [60, 64, 65, 67, 69, 72, 74, 76],
    bassShift: -12,
    warmthCutoff: 1380,
    padMix: 0.5,
    arpMix: 0.38,
    drumMix: 0.42,
  },
  'piano-soft-nocturne': {
    style: 'piano',
    bpm: 64,
    chords: [
      [48, 55, 60, 64],
      [45, 52, 57, 60],
      [41, 48, 53, 57],
      [43, 50, 55, 59],
    ],
    melodyScale: [60, 62, 64, 67, 69, 71, 72, 76],
    bassShift: -12,
    warmthCutoff: 1950,
    padMix: 0.3,
    arpMix: 0.72,
    drumMix: 0,
  },
  'piano-felt-morning': {
    style: 'piano',
    bpm: 68,
    chords: [
      [53, 60, 65, 69],
      [50, 57, 62, 65],
      [46, 53, 58, 62],
      [48, 55, 60, 64],
    ],
    melodyScale: [60, 62, 65, 67, 69, 72, 74, 77],
    bassShift: -12,
    warmthCutoff: 1650,
    padMix: 0.35,
    arpMix: 0.65,
    drumMix: 0,
  },
  'piano-glass-etude': {
    style: 'piano',
    bpm: 76,
    chords: [
      [48, 55, 60, 64],
      [48, 57, 60, 65],
      [45, 52, 57, 60],
      [43, 50, 55, 59],
    ],
    melodyScale: [60, 64, 67, 69, 72, 74, 76, 79],
    bassShift: -12,
    warmthCutoff: 2200,
    padMix: 0.25,
    arpMix: 0.85,
    drumMix: 0,
  },
  'classic-warm-strings': {
    style: 'classic',
    bpm: 60,
    chords: [
      [50, 57, 62, 66], // D
      [45, 52, 57, 61], // A
      [47, 54, 59, 62], // Bm
      [43, 50, 55, 59], // G
    ],
    melodyScale: [62, 64, 66, 67, 69, 71, 74, 78],
    bassShift: -12,
    warmthCutoff: 1500,
    padMix: 0.85,
    arpMix: 0.4,
    drumMix: 0,
  },
  'classic-baroque-focus': {
    style: 'classic',
    bpm: 66,
    chords: [
      [57, 60, 64, 69], // Am
      [50, 53, 57, 62], // Dm
      [55, 59, 62, 67], // G
      [48, 52, 55, 60], // C
    ],
    melodyScale: [60, 62, 64, 65, 67, 69, 72, 76],
    bassShift: -12,
    warmthCutoff: 1700,
    padMix: 0.65,
    arpMix: 0.68,
    drumMix: 0,
  },
  'ambient-deep-horizon': {
    style: 'ambient',
    bpm: 56,
    chords: [
      [48, 55, 60, 67],
      [45, 52, 57, 64],
      [41, 48, 53, 60],
      [43, 50, 55, 62],
    ],
    melodyScale: [60, 62, 64, 67, 69, 72, 74],
    bassShift: -12,
    warmthCutoff: 950,
    padMix: 0.9,
    arpMix: 0.28,
    drumMix: 0,
  },
  'ambient-orbital-drift': {
    style: 'ambient',
    bpm: 52,
    chords: [
      [51, 58, 63, 70],
      [46, 53, 58, 65],
      [44, 51, 56, 63],
      [48, 55, 60, 67],
    ],
    melodyScale: [63, 65, 67, 70, 72, 75, 79],
    bassShift: -12,
    warmthCutoff: 880,
    padMix: 0.95,
    arpMix: 0.24,
    drumMix: 0,
  },
  'ambient-aurora-calm': {
    style: 'ambient',
    bpm: 58,
    chords: [
      [53, 60, 64, 69],
      [48, 55, 60, 64],
      [50, 57, 62, 65],
      [45, 52, 57, 60],
    ],
    melodyScale: [60, 64, 65, 67, 69, 72, 76],
    bassShift: -12,
    warmthCutoff: 1100,
    padMix: 0.88,
    arpMix: 0.36,
    drumMix: 0,
  },
  'energy-pomodoro-pulse': {
    style: 'synth',
    bpm: 108,
    chords: [
      [45, 52, 57, 60],
      [41, 48, 53, 57],
      [48, 55, 60, 64],
      [43, 50, 55, 59],
    ],
    melodyScale: [60, 64, 67, 69, 72, 74, 76, 79],
    bassShift: -12,
    warmthCutoff: 2100,
    padMix: 0.42,
    arpMix: 0.72,
    drumMix: 0.55,
  },
  'synth-deep-architecture': {
    style: 'synth',
    bpm: 96,
    chords: [
      [50, 57, 62, 65],
      [46, 53, 58, 62],
      [48, 55, 60, 64],
      [45, 52, 57, 60],
    ],
    melodyScale: [62, 65, 67, 69, 72, 74, 77],
    bassShift: -12,
    warmthCutoff: 1850,
    padMix: 0.52,
    arpMix: 0.66,
    drumMix: 0.42,
  },
  'synth-analog-sunrise': {
    style: 'synth',
    bpm: 90,
    chords: [
      [48, 55, 60, 64],
      [55, 59, 62, 67],
      [45, 52, 57, 60],
      [53, 57, 60, 64],
    ],
    melodyScale: [60, 62, 64, 67, 69, 72, 76],
    bassShift: -12,
    warmthCutoff: 1700,
    padMix: 0.6,
    arpMix: 0.54,
    drumMix: 0.34,
  },
  'rain-library-window': {
    style: 'nature_piano',
    bpm: 62,
    chords: [
      [50, 57, 62, 65],
      [48, 55, 60, 64],
      [46, 53, 58, 62],
      [45, 52, 57, 60],
    ],
    melodyScale: [60, 62, 65, 67, 69, 72, 74],
    bassShift: -12,
    warmthCutoff: 1350,
    padMix: 0.55,
    arpMix: 0.58,
    drumMix: 0,
  },
  'nature-forest-breeze': {
    style: 'nature_piano',
    bpm: 60,
    chords: [
      [55, 62, 66, 71],
      [52, 59, 64, 67],
      [48, 55, 60, 64],
      [50, 57, 62, 66],
    ],
    melodyScale: [62, 64, 67, 71, 74, 76, 79],
    bassShift: -12,
    warmthCutoff: 1450,
    padMix: 0.65,
    arpMix: 0.52,
    drumMix: 0,
  },
  'focus-alpha-waves': {
    style: 'binaural',
    bpm: 60,
    chords: [
      [48, 55, 60, 67],
      [45, 52, 57, 64],
      [50, 57, 62, 69],
      [43, 50, 55, 62],
    ],
    melodyScale: [60, 64, 67, 72, 74, 76],
    bassShift: -12,
    binauralHz: 10,
    warmthCutoff: 1050,
    padMix: 0.85,
    arpMix: 0.22,
    drumMix: 0,
  },
  'focus-gamma-memory': {
    style: 'binaural',
    bpm: 72,
    chords: [
      [50, 57, 62, 69],
      [48, 55, 60, 67],
      [45, 52, 57, 64],
      [48, 55, 60, 67],
    ],
    melodyScale: [62, 65, 69, 72, 74, 77],
    bassShift: -12,
    binauralHz: 40,
    warmthCutoff: 1200,
    padMix: 0.78,
    arpMix: 0.34,
    drumMix: 0,
  },
  'focus-theta-creativity': {
    style: 'binaural',
    bpm: 56,
    chords: [
      [53, 60, 65, 69],
      [48, 55, 60, 64],
      [46, 53, 58, 62],
      [50, 57, 62, 65],
    ],
    melodyScale: [60, 62, 65, 69, 72, 74],
    bassShift: -12,
    binauralHz: 6,
    warmthCutoff: 950,
    padMix: 0.88,
    arpMix: 0.2,
    drumMix: 0,
  },
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface ActiveAmbientNode {
  slug: string;
  gain: GainNode;
  cleanup: () => void;
}

export interface PlaybackStateCallbacks {
  onProgress?: (currentSec: number, durationSec: number) => void;
  onEnded?: () => void;
}

class StudioSoundEngine {
  private ctx: AudioContext | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;

  // Music signal path
  private musicPreGain: GainNode | null = null;
  private eqLow: BiquadFilterNode | null = null;
  private eqMid: BiquadFilterNode | null = null;
  private eqHigh: BiquadFilterNode | null = null;
  private musicOutGain: GainNode | null = null;
  private delayLeft: DelayNode | null = null;
  private delayRight: DelayNode | null = null;
  private delayWetGain: GainNode | null = null;

  // Ambient signal path
  private ambientMasterGain: GainNode | null = null;
  private activeAmbients = new Map<string, ActiveAmbientNode>();
  private noiseBuffers: { white?: AudioBuffer; pink?: AudioBuffer; brown?: AudioBuffer } = {};

  // Music playback state
  private isPlaying = false;
  private currentSlug = 'lofi-midnight-campus';
  private currentSourceUrl = 'synth://lofi-midnight-campus';
  private durationSec = 270;
  private virtualTimeSec = 0;
  private loopSingle = false;
  private eqPreset: EqPresetId = 'balanced';
  private musicVolume = 0.45;
  private masterAmbientVolume = 0.8;
  private duckMultiplier = 1;
  private voiceMuted = false;

  // Synth scheduler
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickPerfMs = 0;
  private nextStepTimeCtx = 0;
  private currentStepIndex = 0;
  private binauralNodes: { stop: () => void } | null = null;

  // Fallback HTMLAudioElement for external/static URLs
  private htmlAudio: HTMLAudioElement | null = null;
  private mediaSourceConnected = false;

  private callbacks: PlaybackStateCallbacks = {};

  public setCallbacks(cbs: PlaybackStateCallbacks) {
    this.callbacks = cbs;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      const ctx = new Ctx();
      this.ctx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 3;
      comp.attack.value = 0.01;
      comp.release.value = 0.25;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.82;
      this.freqBins = new Uint8Array(analyser.frequencyBinCount);

      comp.connect(analyser);
      analyser.connect(ctx.destination);

      this.masterCompressor = comp;
      this.analyser = analyser;

      // Music EQ chain
      const pre = ctx.createGain();
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 125;

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1100;
      mid.Q.value = 0.9;

      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 4600;

      const musicOut = ctx.createGain();
      musicOut.gain.value = 0;

      // Lush stereo feedback delay bus
      const dWet = ctx.createGain();
      dWet.gain.value = 0.28;
      const dL = ctx.createDelay(1.0);
      dL.delayTime.value = 0.36;
      const dR = ctx.createDelay(1.0);
      dR.delayTime.value = 0.52;
      const dFbL = ctx.createGain();
      dFbL.gain.value = 0.24;
      const dFbR = ctx.createGain();
      dFbR.gain.value = 0.22;
      const dLp = ctx.createBiquadFilter();
      dLp.type = 'lowpass';
      dLp.frequency.value = 1550;

      dWet.connect(dL);
      dWet.connect(dR);
      dL.connect(dFbL);
      dR.connect(dFbR);
      dFbL.connect(dR);
      dFbR.connect(dL);
      dL.connect(dLp);
      dR.connect(dLp);
      dLp.connect(musicOut);

      pre.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(musicOut);
      musicOut.connect(comp);

      this.musicPreGain = pre;
      this.eqLow = low;
      this.eqMid = mid;
      this.eqHigh = high;
      this.musicOutGain = musicOut;
      this.delayLeft = dL;
      this.delayRight = dR;
      this.delayWetGain = dWet;

      // Ambient master chain
      const ambOut = ctx.createGain();
      ambOut.gain.value = this.masterAmbientVolume;
      ambOut.connect(comp);
      this.ambientMasterGain = ambOut;

      this.applyEqToNodes();
      this.syncGains();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(kind: 'white' | 'pink' | 'brown'): AudioBuffer | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (this.noiseBuffers[kind]) return this.noiseBuffers[kind]!;

    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      if (kind === 'white') {
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      } else if (kind === 'pink') {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
          b6 = white * 0.115926;
        }
      } else {
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 2.6;
        }
        // Gentle crossfade end to start for seamless loop
        const fade = Math.min(4000, Math.floor(length * 0.04));
        for (let i = 0; i < fade; i++) {
          const t = i / fade;
          const endIdx = length - fade + i;
          data[endIdx] = data[endIdx] * (1 - t) + data[i] * t;
        }
      }
    }

    this.noiseBuffers[kind] = buffer;
    return buffer;
  }

  private applyEqToNodes() {
    if (!this.ctx || !this.eqLow || !this.eqMid || !this.eqHigh) return;
    const prof = EQ_PROFILES[this.eqPreset] || EQ_PROFILES.balanced;
    const now = this.ctx.currentTime;
    this.eqLow.gain.setTargetAtTime(prof.lowDb, now, 0.08);
    this.eqMid.gain.setTargetAtTime(prof.midDb, now, 0.08);
    this.eqHigh.gain.setTargetAtTime(prof.highDb, now, 0.08);
  }

  private syncGains() {
    if (this.ctx && this.musicOutGain) {
      const now = this.ctx.currentTime;
      const effMusic = this.voiceMuted || !this.isPlaying
        ? 0
        : Math.max(0, Math.min(1, this.musicVolume * this.duckMultiplier));
      this.musicOutGain.gain.setTargetAtTime(effMusic, now, 0.05);
    }
    if (this.ctx && this.ambientMasterGain) {
      const now = this.ctx.currentTime;
      const effAmb = this.voiceMuted
        ? 0
        : Math.max(0, Math.min(1, this.masterAmbientVolume * this.duckMultiplier));
      this.ambientMasterGain.gain.setTargetAtTime(effAmb, now, 0.06);
    }
    if (this.htmlAudio && !this.mediaSourceConnected) {
      this.htmlAudio.volume = this.voiceMuted
        ? 0
        : Math.max(0, Math.min(1, this.musicVolume * this.duckMultiplier));
    }
  }

  public setVolumes(opts: {
    musicVolume?: number;
    masterAmbientVolume?: number;
    duckMultiplier?: number;
    voiceMuted?: boolean;
  }) {
    if (opts.musicVolume !== undefined) {
      this.musicVolume = Math.max(0, Math.min(1, opts.musicVolume / 100));
    }
    if (opts.masterAmbientVolume !== undefined) {
      this.masterAmbientVolume = Math.max(0, Math.min(1, opts.masterAmbientVolume / 100));
    }
    if (opts.duckMultiplier !== undefined) {
      this.duckMultiplier = Math.max(0, Math.min(1, opts.duckMultiplier));
    }
    if (opts.voiceMuted !== undefined) {
      this.voiceMuted = opts.voiceMuted;
    }
    this.syncGains();
  }

  public setEqPreset(preset: EqPresetId) {
    this.eqPreset = preset;
    this.applyEqToNodes();
  }

  public setLoopSingle(loop: boolean) {
    this.loopSingle = loop;
    if (this.htmlAudio) this.htmlAudio.loop = loop;
  }

  public getProgress(): { currentSec: number; durationSec: number } {
    if (!this.isSynthSource(this.currentSourceUrl) && this.htmlAudio) {
      return {
        currentSec: Math.floor(this.htmlAudio.currentTime || 0),
        durationSec: Math.floor(this.htmlAudio.duration || this.durationSec || 0),
      };
    }
    return {
      currentSec: Math.min(this.durationSec, Math.floor(this.virtualTimeSec)),
      durationSec: this.durationSec,
    };
  }

  public getSpectrumBands(count = 16): number[] {
    if (!this.analyser || !this.freqBins) {
      return Array.from({ length: count }, () => 0);
    }
    this.analyser.getByteFrequencyData(this.freqBins);
    const out: number[] = [];
    const usable = Math.min(this.freqBins.length, 24);
    for (let i = 0; i < count; i++) {
      const idx = Math.floor((i / count) * usable);
      const val = (this.freqBins[idx] || 0) / 255;
      out.push(val);
    }
    return out;
  }

  private isSynthSource(url: string): boolean {
    return !url || url.startsWith('synth://');
  }

  public async loadAndPlayTrack(opts: {
    slug: string;
    sourceUrl: string;
    durationSeconds: number;
    autoPlay?: boolean;
  }): Promise<boolean> {
    const ctx = this.ensureContext();
    const isSameTrack =
      this.currentSlug === opts.slug && this.currentSourceUrl === opts.sourceUrl;

    this.currentSlug = opts.slug;
    this.currentSourceUrl = opts.sourceUrl;
    this.durationSec = Math.max(30, opts.durationSeconds || 240);

    if (!isSameTrack) {
      this.virtualTimeSec = 0;
      this.currentStepIndex = 0;
    }

    if (!this.isSynthSource(opts.sourceUrl)) {
      this.stopSynthScheduler();
      if (!this.htmlAudio && typeof window !== 'undefined') {
        const audio = new Audio();
        audio.crossOrigin = 'anonymous';
        audio.preload = 'auto';
        audio.onended = () => {
          if (this.loopSingle) {
            audio.currentTime = 0;
            void audio.play().catch(() => {});
          } else {
            this.callbacks.onEnded?.();
          }
        };
        audio.ontimeupdate = () => {
          this.callbacks.onProgress?.(
            Math.floor(audio.currentTime || 0),
            Math.floor(audio.duration || this.durationSec)
          );
        };
        this.htmlAudio = audio;
        if (ctx && this.musicPreGain && !this.mediaSourceConnected) {
          try {
            const srcNode = ctx.createMediaElementSource(audio);
            srcNode.connect(this.musicPreGain);
            this.mediaSourceConnected = true;
          } catch {
            this.mediaSourceConnected = false;
          }
        }
      }

      if (this.htmlAudio) {
        if (!this.htmlAudio.src.endsWith(opts.sourceUrl)) {
          this.htmlAudio.src = opts.sourceUrl;
        }
        this.htmlAudio.loop = this.loopSingle;
        if (opts.autoPlay !== false) {
          this.isPlaying = true;
          this.syncGains();
          try {
            await this.htmlAudio.play();
            return true;
          } catch {
            this.isPlaying = false;
            this.syncGains();
            return false;
          }
        }
      }
      return false;
    }

    // Synth track path
    if (this.htmlAudio) {
      this.htmlAudio.pause();
    }

    if (opts.autoPlay !== false && ctx) {
      this.isPlaying = true;
      this.syncGains();
      this.startSynthScheduler();
      return true;
    }
    return false;
  }

  public pauseMusic() {
    this.isPlaying = false;
    if (this.htmlAudio) this.htmlAudio.pause();
    this.stopSynthScheduler();
    this.syncGains();
  }

  public async resumeMusic(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!this.isSynthSource(this.currentSourceUrl) && this.htmlAudio) {
      this.isPlaying = true;
      this.syncGains();
      try {
        await this.htmlAudio.play();
        return true;
      } catch {
        this.isPlaying = false;
        this.syncGains();
        return false;
      }
    }
    if (!ctx) return false;
    this.isPlaying = true;
    this.syncGains();
    this.startSynthScheduler();
    return true;
  }

  public seekTo(seconds: number) {
    const clamped = Math.max(0, Math.min(this.durationSec - 1, seconds));
    if (!this.isSynthSource(this.currentSourceUrl) && this.htmlAudio) {
      this.htmlAudio.currentTime = clamped;
      this.callbacks.onProgress?.(
        Math.floor(clamped),
        Math.floor(this.htmlAudio.duration || this.durationSec)
      );
      return;
    }
    this.virtualTimeSec = clamped;
    const recipe = this.getRecipe(this.currentSlug);
    const stepDuration = 60 / recipe.bpm / 2; // eighth-note resolution
    this.currentStepIndex = Math.floor(clamped / stepDuration);
    this.callbacks.onProgress?.(Math.floor(clamped), this.durationSec);
  }

  private getRecipe(slug: string): SynthTrackRecipe {
    if (TRACK_RECIPES[slug]) return TRACK_RECIPES[slug];
    if (slug.includes('piano')) return TRACK_RECIPES['piano-soft-nocturne'];
    if (slug.includes('ambient')) return TRACK_RECIPES['ambient-deep-horizon'];
    if (slug.includes('gamma') || slug.includes('alpha') || slug.includes('focus')) {
      return TRACK_RECIPES['focus-alpha-waves'];
    }
    if (slug.includes('synth') || slug.includes('energy')) {
      return TRACK_RECIPES['synth-deep-architecture'];
    }
    return DEFAULT_RECIPE;
  }

  private startSynthScheduler() {
    this.stopSynthScheduler();
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.lastTickPerfMs = performance.now();
    this.nextStepTimeCtx = ctx.currentTime + 0.05;

    const recipe = this.getRecipe(this.currentSlug);
    if (recipe.binauralHz && this.musicPreGain) {
      this.startBinauralBed(recipe.binauralHz);
    }

    this.schedulerTimer = setInterval(() => {
      if (!this.isPlaying || !this.ctx) return;
      const nowPerf = performance.now();
      const deltaSec = Math.min(0.5, (nowPerf - this.lastTickPerfMs) / 1000);
      this.lastTickPerfMs = nowPerf;
      this.virtualTimeSec += deltaSec;

      if (this.virtualTimeSec >= this.durationSec) {
        if (this.loopSingle) {
          this.virtualTimeSec = 0;
          this.currentStepIndex = 0;
        } else {
          this.virtualTimeSec = this.durationSec;
          this.callbacks.onProgress?.(this.durationSec, this.durationSec);
          this.stopSynthScheduler();
          this.isPlaying = false;
          this.callbacks.onEnded?.();
          return;
        }
      }

      this.callbacks.onProgress?.(Math.floor(this.virtualTimeSec), this.durationSec);

      const activeRecipe = this.getRecipe(this.currentSlug);
      const stepDur = 60 / activeRecipe.bpm / 2; // 8th note
      while (this.nextStepTimeCtx < this.ctx.currentTime + 0.22) {
        this.scheduleMusicalStep(
          this.ctx,
          activeRecipe,
          this.currentStepIndex,
          this.nextStepTimeCtx,
          stepDur
        );
        this.nextStepTimeCtx += stepDur;
        this.currentStepIndex += 1;
      }
    }, 80);
  }

  private stopSynthScheduler() {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.binauralNodes) {
      this.binauralNodes.stop();
      this.binauralNodes = null;
    }
  }

  private startBinauralBed(beatHz: number) {
    if (this.binauralNodes) {
      this.binauralNodes.stop();
      this.binauralNodes = null;
    }
    const ctx = this.ctx;
    if (!ctx || !this.musicPreGain) return;

    const baseHz = 192;
    const oscL = ctx.createOscillator();
    const oscR = ctx.createOscillator();
    oscL.type = 'sine';
    oscR.type = 'sine';
    oscL.frequency.value = baseHz;
    oscR.frequency.value = baseHz + beatHz;

    const panL = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const panR = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const g = ctx.createGain();
    g.gain.value = 0.045;

    if (panL && panR) {
      panL.pan.value = -0.85;
      panR.pan.value = 0.85;
      oscL.connect(panL);
      panL.connect(g);
      oscR.connect(panR);
      panR.connect(g);
    } else {
      oscL.connect(g);
      oscR.connect(g);
    }

    g.connect(this.musicPreGain);
    oscL.start();
    oscR.start();

    this.binauralNodes = {
      stop: () => {
        try {
          oscL.stop();
          oscR.stop();
          oscL.disconnect();
          oscR.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      },
    };
  }

  private scheduleMusicalStep(
    ctx: AudioContext,
    recipe: SynthTrackRecipe,
    step: number,
    when: number,
    stepDur: number
  ) {
    if (!this.musicPreGain) return;

    const progress = this.durationSec > 0 ? this.virtualTimeSec / this.durationSec : 0;
    // Macro arrangement curve: intro -> theme A -> bridge -> climax -> outro
    const isIntro = progress < 0.1;
    const isOutro = progress > 0.94;
    const isBridge = progress >= 0.52 && progress <= 0.72;

    const stepInBar = step % 8; // 8 eighth notes per bar
    const barIndex = Math.floor(step / 8);
    const chordIdx =
      (barIndex + (isBridge ? 2 : 0)) % recipe.chords.length;
    const chord = recipe.chords[chordIdx];

    // 1. Warm chord pad on beat 1 of each bar (or every 2 bars for ambient)
    const padEveryBars = recipe.style === 'ambient' || recipe.style === 'binaural' ? 2 : 1;
    if (stepInBar === 0 && barIndex % padEveryBars === 0 && recipe.padMix > 0) {
      const holdDur = stepDur * 8 * padEveryBars * 0.96;
      const gainEach = (isOutro ? 0.045 : 0.085) * recipe.padMix;
      for (const midi of chord) {
        this.triggerPadVoice(ctx, midiToFreq(midi), when, holdDur, gainEach, recipe.warmthCutoff);
      }
    }

    // 2. Warm sub bass on step 0 and gentle syncopated step 5
    if (!isIntro && !isOutro && (stepInBar === 0 || (stepInBar === 5 && recipe.style !== 'ambient'))) {
      const rootMidi = chord[0] + recipe.bassShift;
      const bassGain = stepInBar === 0 ? 0.15 : 0.085;
      this.triggerBassVoice(ctx, midiToFreq(rootMidi), when, stepDur * 2.8, bassGain);
    }

    // 3. Expressive keys / piano / arpeggio motif (evolving with barIndex)
    const activeArp = recipe.arpMix * (isOutro ? 0.45 : isBridge ? 1.15 : 1);
    if (activeArp > 0.05) {
      const shouldPlayKey =
        recipe.style === 'piano'
          ? stepInBar % 2 === 0 || (barIndex % 2 === 1 && stepInBar === 3)
          : recipe.style === 'synth'
          ? stepInBar % 2 === 0 || stepInBar === 7
          : stepInBar === 0 || stepInBar === 2 || stepInBar === 4 || (barIndex % 3 !== 0 && stepInBar === 6);

      if (shouldPlayKey) {
        const scale = recipe.melodyScale;
        const seed = (barIndex * 7 + stepInBar * 3 + (isBridge ? 5 : 0)) % scale.length;
        const octaveOffset = isBridge && stepInBar === 4 ? 12 : 0;
        const noteFreq = midiToFreq(scale[seed] + octaveOffset);
        const vel = stepInBar === 0 ? 0.11 : 0.075;
        this.triggerFeltKey(
          ctx,
          noteFreq,
          when,
          stepDur * (recipe.style === 'piano' ? 3.2 : 2.1),
          vel * activeArp,
          recipe.warmthCutoff,
          stepInBar % 4 === 0
        );
      }
    }

    // 4. Soft Lo-Fi / Synth muted percussion
    if (!isIntro && !isOutro && recipe.drumMix > 0) {
      const dm = recipe.drumMix * (isBridge ? 0.55 : 1);
      if (stepInBar === 0 || (stepInBar === 3 && recipe.style === 'lofi')) {
        this.triggerSoftKick(ctx, when, (stepInBar === 0 ? 0.22 : 0.12) * dm);
      }
      if (stepInBar === 4) {
        this.triggerBrushSnare(ctx, when, 0.09 * dm);
      }
      if (stepInBar % 2 === 1) {
        this.triggerSoftHat(ctx, when, 0.032 * dm);
      }
    }
  }

  private triggerPadVoice(
    ctx: AudioContext,
    freq: number,
    when: number,
    dur: number,
    peak: number,
    cutoff: number
  ) {
    if (!this.musicPreGain) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, when);
    osc2.frequency.setValueAtTime(freq * 1.003, when);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(cutoff, 1200), when);

    const g = ctx.createGain();
    const attack = Math.min(0.65, dur * 0.25);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + attack);
    g.gain.setValueAtTime(peak * 0.85, Math.max(when + attack, when + dur - 0.55));
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.15);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(g);
    g.connect(this.musicPreGain);
    if (this.delayWetGain) g.connect(this.delayWetGain);

    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + dur + 0.2);
    osc2.stop(when + dur + 0.2);
  }

  private triggerFeltKey(
    ctx: AudioContext,
    freq: number,
    when: number,
    dur: number,
    peak: number,
    cutoff: number,
    sendDelay: boolean
  ) {
    if (!this.musicPreGain) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, when);
    osc2.frequency.setValueAtTime(freq * 2, when);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.22, when);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cutoff, when);
    lp.frequency.exponentialRampToValueAtTime(Math.max(420, cutoff * 0.42), when + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    osc1.connect(lp);
    osc2.connect(overtoneGain);
    overtoneGain.connect(lp);
    lp.connect(g);
    g.connect(this.musicPreGain);
    if (sendDelay && this.delayWetGain) {
      g.connect(this.delayWetGain);
    }

    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + dur + 0.05);
    osc2.stop(when + dur + 0.05);
  }

  private triggerBassVoice(
    ctx: AudioContext,
    freq: number,
    when: number,
    dur: number,
    peak: number
  ) {
    if (!this.musicPreGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, when);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(240, when);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.musicPreGain);
    osc.start(when);
    osc.stop(when + dur + 0.04);
  }

  private triggerSoftKick(ctx: AudioContext, when: number, peak: number) {
    if (!this.musicPreGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.14);

    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.22);

    osc.connect(g);
    g.connect(this.musicPreGain);
    osc.start(when);
    osc.stop(when + 0.24);
  }

  private triggerBrushSnare(ctx: AudioContext, when: number, peak: number) {
    if (!this.musicPreGain) return;
    const buf = this.getNoiseBuffer('pink');
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, when);
    bp.Q.value = 0.9;

    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.14);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.musicPreGain);
    src.start(when, Math.random() * 2, 0.16);
  }

  private triggerSoftHat(ctx: AudioContext, when: number, peak: number) {
    if (!this.musicPreGain) return;
    const buf = this.getNoiseBuffer('white');
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6200, when);

    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);

    src.connect(hp);
    hp.connect(g);
    g.connect(this.musicPreGain);
    src.start(when, Math.random() * 2, 0.06);
  }

  // ==================== AMBIENT 14-LAYER PROCEDURAL MIXER ====================

  public syncAmbientMix(
    mix: Record<string, number>,
    soloSlug: string | null = null
  ) {
    const resolvedLevels = new Map<string, number>();
    for (const [rawSlug, rawVal] of Object.entries(mix || {})) {
      const val = Math.max(0, Math.min(100, Number(rawVal) || 0));
      if (val <= 0) continue;
      const slug = resolveAmbientSlug(rawSlug);
      if (soloSlug && soloSlug !== slug) continue;
      resolvedLevels.set(slug, Math.max(resolvedLevels.get(slug) || 0, val));
    }

    // Stop layers no longer active
    for (const [slug, active] of this.activeAmbients.entries()) {
      if (!resolvedLevels.has(slug)) {
        active.cleanup();
        this.activeAmbients.delete(slug);
      }
    }

    if (resolvedLevels.size === 0) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.ambientMasterGain) return;

    for (const [slug, level] of resolvedLevels.entries()) {
      const targetGain = (level / 100) * 0.65;
      const existing = this.activeAmbients.get(slug);
      if (existing) {
        existing.gain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.06);
      } else {
        const created = this.createAmbientLayerNode(ctx, slug, targetGain);
        if (created) {
          this.activeAmbients.set(slug, created);
        }
      }
    }
  }

  public stopAllAmbients() {
    for (const active of this.activeAmbients.values()) {
      active.cleanup();
    }
    this.activeAmbients.clear();
  }

  private createAmbientLayerNode(
    ctx: AudioContext,
    slug: string,
    initialGain: number
  ): ActiveAmbientNode | null {
    if (!this.ambientMasterGain) return null;
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    out.gain.setTargetAtTime(initialGain, ctx.currentTime, 0.14);
    out.connect(this.ambientMasterGain);

    const stopFns: Array<() => void> = [];
    const intervals: Array<ReturnType<typeof setInterval>> = [];

    const startNoiseLoop = (
      kind: 'white' | 'pink' | 'brown',
      configureFilter: (src: AudioBufferSourceNode) => AudioNode
    ) => {
      const buf = this.getNoiseBuffer(kind);
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = buf.duration;
      const endNode = configureFilter(src);
      endNode.connect(out);
      src.start(0, Math.random() * 2);
      stopFns.push(() => {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // ignore
        }
      });
    };

    switch (slug) {
      case 'rain-soft': {
        startNoiseLoop('pink', (src) => {
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1150;
          bp.Q.value = 0.55;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 2800;
          src.connect(bp);
          bp.connect(lp);
          return lp;
        });
        break;
      }
      case 'thunder-distant': {
        startNoiseLoop('brown', (src) => {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 650;
          src.connect(lp);
          return lp;
        });
        const tInt = setInterval(() => {
          if (!this.ctx || Math.random() > 0.45) return;
          const buf = this.getNoiseBuffer('brown');
          if (!buf) return;
          const now = ctx.currentTime;
          const s = ctx.createBufferSource();
          s.buffer = buf;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(110, now);
          lp.frequency.exponentialRampToValueAtTime(48, now + 3.2);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.75, now + 0.55);
          g.gain.exponentialRampToValueAtTime(0.001, now + 4.0);
          s.connect(lp);
          lp.connect(g);
          g.connect(out);
          s.start(now, Math.random(), 4.1);
        }, 4200);
        intervals.push(tInt);
        break;
      }
      case 'ocean-waves': {
        startNoiseLoop('pink', (src) => {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 420;
          const lfo = ctx.createOscillator();
          lfo.type = 'sine';
          lfo.frequency.value = 0.11; // ~9s ocean tide cycle
          const lfoGain = ctx.createGain();
          lfoGain.gain.value = 280;
          lfo.connect(lfoGain);
          lfoGain.connect(lp.frequency);
          lfo.start();
          stopFns.push(() => {
            try {
              lfo.stop();
            } catch {
              // ignore
            }
          });
          src.connect(lp);
          return lp;
        });
        break;
      }
      case 'river-stream': {
        startNoiseLoop('pink', (src) => {
          const bp1 = ctx.createBiquadFilter();
          bp1.type = 'bandpass';
          bp1.frequency.value = 920;
          bp1.Q.value = 1.1;
          const lfo = ctx.createOscillator();
          lfo.frequency.value = 0.28;
          const lfoG = ctx.createGain();
          lfoG.gain.value = 240;
          lfo.connect(lfoG);
          lfoG.connect(bp1.frequency);
          lfo.start();
          stopFns.push(() => {
            try {
              lfo.stop();
            } catch {
              // ignore
            }
          });
          src.connect(bp1);
          return bp1;
        });
        break;
      }
      case 'forest-birds': {
        startNoiseLoop('pink', (src) => {
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 540;
          bp.Q.value = 0.8;
          const g = ctx.createGain();
          g.gain.value = 0.48;
          src.connect(bp);
          bp.connect(g);
          return g;
        });
        const bInt = setInterval(() => {
          if (!this.ctx || Math.random() > 0.55) return;
          const now = ctx.currentTime;
          const baseF = 1850 + Math.random() * 1100;
          for (let n = 0; n < 2; n++) {
            const t0 = now + n * 0.14;
            const osc = ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(baseF, t0);
            osc.frequency.exponentialRampToValueAtTime(baseF * 1.24, t0 + 0.06);
            osc.frequency.exponentialRampToValueAtTime(baseF * 0.94, t0 + 0.11);
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(0.05, t0 + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
            osc.connect(g);
            g.connect(out);
            osc.start(t0);
            osc.stop(t0 + 0.13);
          }
        }, 2800);
        intervals.push(bInt);
        break;
      }
      case 'fireplace': {
        startNoiseLoop('brown', (src) => {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 260;
          const g = ctx.createGain();
          g.gain.value = 0.85;
          src.connect(lp);
          lp.connect(g);
          return g;
        });
        const cInt = setInterval(() => {
          if (!this.ctx || Math.random() > 0.65) return;
          const buf = this.getNoiseBuffer('white');
          if (!buf) return;
          const now = ctx.currentTime + Math.random() * 0.25;
          const s = ctx.createBufferSource();
          s.buffer = buf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 2200 + Math.random() * 1800;
          bp.Q.value = 2.4;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.22 * Math.random() + 0.06, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
          s.connect(bp);
          bp.connect(g);
          g.connect(out);
          s.start(now, Math.random() * 2, 0.05);
        }, 320);
        intervals.push(cInt);
        break;
      }
      case 'cafe-ambience': {
        startNoiseLoop('pink', (src) => {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 720;
          const peak = ctx.createBiquadFilter();
          peak.type = 'peaking';
          peak.frequency.value = 380;
          peak.gain.value = 4;
          const lfo = ctx.createOscillator();
          lfo.frequency.value = 0.45;
          const lfoG = ctx.createGain();
          lfoG.gain.value = 110;
          lfo.connect(lfoG);
          lfoG.connect(lp.frequency);
          lfo.start();
          stopFns.push(() => {
            try {
              lfo.stop();
            } catch {
              // ignore
            }
          });
          src.connect(lp);
          lp.connect(peak);
          return peak;
        });
        const cupInt = setInterval(() => {
          if (!this.ctx || Math.random() > 0.32) return;
          const now = ctx.currentTime;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = 2850 + Math.random() * 700;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.03, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
          osc.connect(g);
          g.connect(out);
          osc.start(now);
          osc.stop(now + 0.15);
        }, 3600);
        intervals.push(cupInt);
        break;
      }
      case 'library-night': {
        startNoiseLoop('brown', (src) => {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 340;
          const g = ctx.createGain();
          g.gain.value = 0.52;
          src.connect(lp);
          lp.connect(g);
          return g;
        });
        const pageInt = setInterval(() => {
          if (!this.ctx || Math.random() > 0.35) return;
          const buf = this.getNoiseBuffer('pink');
          if (!buf) return;
          const now = ctx.currentTime;
          const s = ctx.createBufferSource();
          s.buffer = buf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1750;
          bp.Q.value = 1.2;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.09, now + 0.06);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
          s.connect(bp);
          bp.connect(g);
          g.connect(out);
          s.start(now, Math.random() * 2, 0.26);
        }, 4800);
        intervals.push(pageInt);
        break;
      }
      case 'wind-breeze': {
        startNoiseLoop('pink', (src) => {
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 410;
          bp.Q.value = 2.0;
          const lfo = ctx.createOscillator();
          lfo.frequency.value = 0.08;
          const lfoG = ctx.createGain();
          lfoG.gain.value = 180;
          lfo.connect(lfoG);
          lfoG.connect(bp.frequency);
          lfo.start();
          stopFns.push(() => {
            try {
              lfo.stop();
            } catch {
              // ignore
            }
          });
          src.connect(bp);
          return bp;
        });
        break;
      }
      case 'brown-noise': {
        startNoiseLoop('brown', (src) => {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 500;
          src.connect(lp);
          return lp;
        });
        break;
      }
      case 'pink-noise': {
        startNoiseLoop('pink', (src) => {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 2600;
          src.connect(lp);
          return lp;
        });
        break;
      }
      case 'alpha-binaural':
      case 'gamma-focus': {
        const diffHz = slug === 'gamma-focus' ? 40 : 10;
        const base = slug === 'gamma-focus' ? 210 : 184;
        const oscL = ctx.createOscillator();
        const oscR = ctx.createOscillator();
        const drone = ctx.createOscillator();
        oscL.type = 'sine';
        oscR.type = 'sine';
        drone.type = 'sine';
        oscL.frequency.value = base;
        oscR.frequency.value = base + diffHz;
        drone.frequency.value = base * 0.5;

        const dg = ctx.createGain();
        dg.gain.value = 0.08;
        const bg = ctx.createGain();
        bg.gain.value = 0.14;

        if (ctx.createStereoPanner) {
          const pL = ctx.createStereoPanner();
          const pR = ctx.createStereoPanner();
          pL.pan.value = -0.85;
          pR.pan.value = 0.85;
          oscL.connect(pL);
          pL.connect(bg);
          oscR.connect(pR);
          pR.connect(bg);
        } else {
          oscL.connect(bg);
          oscR.connect(bg);
        }

        drone.connect(dg);
        dg.connect(out);
        bg.connect(out);
        oscL.start();
        oscR.start();
        drone.start();
        stopFns.push(() => {
          try {
            oscL.stop();
            oscR.stop();
            drone.stop();
          } catch {
            // ignore
          }
        });
        break;
      }
      case 'study-clock': {
        let tickToggle = true;
        const cInt = setInterval(() => {
          if (!this.ctx) return;
          const now = ctx.currentTime;
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(tickToggle ? 920 : 720, now);
          osc.frequency.exponentialRampToValueAtTime(220, now + 0.025);
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 1400;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.18, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
          osc.connect(lp);
          lp.connect(g);
          g.connect(out);
          osc.start(now);
          osc.stop(now + 0.04);
          tickToggle = !tickToggle;
        }, 1000);
        intervals.push(cInt);
        break;
      }
      default: {
        startNoiseLoop('pink', (src) => {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 1200;
          src.connect(lp);
          return lp;
        });
        break;
      }
    }

    return {
      slug,
      gain: out,
      cleanup: () => {
        for (const iv of intervals) clearInterval(iv);
        for (const fn of stopFns) fn();
        try {
          out.disconnect();
        } catch {
          // ignore
        }
      },
    };
  }
}

export const soundEngine = new StudioSoundEngine();
