class GameSfxEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastStepAt = 0;

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  isEnabled() {
    return this.enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.08,
    endFreq?: number,
    delaySec = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playStep(sprinting: boolean) {
    const now = performance.now();
    const minInterval = sprinting ? 230 : 340;
    if (now - this.lastStepAt < minInterval) return;
    this.lastStepAt = now;
    this.playTone(sprinting ? 140 : 110, 0.06, 'triangle', 0.03, 65);
  }

  playTransform() {
    this.playTone(320, 0.14, 'triangle', 0.08, 640);
    this.playTone(540, 0.12, 'sine', 0.06, 780, 0.06);
  }

  playAbility() {
    this.playTone(440, 0.18, 'sine', 0.07, 880);
  }

  playTag() {
    this.playTone(523.25, 0.11, 'triangle', 0.1, 659.25);
    this.playTone(783.99, 0.2, 'sine', 0.09, 987.77, 0.08);
  }

  playCountdownTick() {
    this.playTone(680, 0.07, 'sine', 0.05, 580);
  }

  playVictory(won: boolean) {
    if (won) {
      this.playTone(523.25, 0.18, 'triangle', 0.09, undefined, 0);
      this.playTone(659.25, 0.18, 'triangle', 0.09, undefined, 0.11);
      this.playTone(783.99, 0.32, 'sine', 0.1, undefined, 0.22);
    } else {
      this.playTone(349.23, 0.22, 'sine', 0.07, 293.66, 0);
      this.playTone(261.63, 0.32, 'sine', 0.07, 220, 0.18);
    }
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

export const gameSfx = new GameSfxEngine();
