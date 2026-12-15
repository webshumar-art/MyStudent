function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function downsampleFloat32ToInt16(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Int16Array {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < outLength) {
    const nextOffsetBuffer = Math.min(input.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i += 1) {
      accum += input[i];
      count += 1;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }

  return out;
}

export function encodeInt16ChunksToWavBase64(chunks: Int16Array[], sampleRate = 16000): string {
  const totalSamples = chunks.reduce((acc, c) => acc + c.length, 0);
  const dataBytes = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i += 1) {
      view.setInt16(offset, chunk[i], true);
      offset += 2;
    }
  }

  return bytesToBase64(new Uint8Array(buffer));
}

export interface MicCaptureCallbacks {
  noiseSuppression?: boolean;
  vadSensitivity?: number;
  onPcm16kChunk?: (base64: string, pcm: Int16Array) => void;
  onMicLevel?: (level: number) => void;
  onSpeechActivity?: (speaking: boolean) => void;
}

export class VoiceAudioEngine {
  private audioCtx: AudioContext | null = null;
  private outputGain: GainNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private remoteAudioEl: HTMLAudioElement | null = null;

  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micProcessor: ScriptProcessorNode | null = null;
  private micMuteGain: GainNode | null = null;
  private micPaused = false;
  private outputMuted = false;

  private recordedPcmChunks: Int16Array[] = [];
  private recordingSnippet = false;
  private isSpeakingVad = false;
  private lastVoiceTs = 0;
  private vadSensitivity = 0.55;
  private callbacks: MicCaptureCallbacks = {};

  private levelRafId: number | null = null;
  private onOutputLevelCb: ((level: number) => void) | null = null;

  public async unlock(): Promise<void> {
    if (typeof window === 'undefined') return;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.audioCtx = new Ctx();
      this.outputGain = this.audioCtx.createGain();
      this.outputGain.gain.value = this.outputMuted ? 0 : 1;
      this.outputAnalyser = this.audioCtx.createAnalyser();
      this.outputAnalyser.fftSize = 64;
      this.outputGain.connect(this.outputAnalyser);
      this.outputAnalyser.connect(this.audioCtx.destination);
    }
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }
  }

  public setOutputLevelListener(cb: ((level: number) => void) | null): void {
    this.onOutputLevelCb = cb;
    if (this.levelRafId !== null) {
      cancelAnimationFrame(this.levelRafId);
      this.levelRafId = null;
    }
    if (!cb) return;

    const data = new Uint8Array(32);
    const tick = () => {
      if (this.outputAnalyser && this.activeSources.size > 0) {
        this.outputAnalyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        const normalized = Math.min(1, sum / (data.length * 140));
        this.onOutputLevelCb?.(normalized);
      } else {
        this.onOutputLevelCb?.(0);
      }
      this.levelRafId = requestAnimationFrame(tick);
    };
    this.levelRafId = requestAnimationFrame(tick);
  }

  public setOutputMuted(muted: boolean): void {
    this.outputMuted = muted;
    if (this.outputGain && this.audioCtx) {
      this.outputGain.gain.setValueAtTime(muted ? 0 : 1, this.audioCtx.currentTime);
    }
    if (this.remoteAudioEl) {
      this.remoteAudioEl.muted = muted;
    }
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public attachRemoteMediaStream(stream: MediaStream): void {
    if (typeof document === 'undefined') return;
    if (!this.remoteAudioEl) {
      this.remoteAudioEl = document.createElement('audio');
      this.remoteAudioEl.autoplay = true;
      this.remoteAudioEl.setAttribute('playsinline', 'true');
      this.remoteAudioEl.style.display = 'none';
      document.body.appendChild(this.remoteAudioEl);
    }
    this.remoteAudioEl.muted = this.outputMuted;
    this.remoteAudioEl.srcObject = stream;
    void this.remoteAudioEl.play().catch(() => {});
  }

  public async startMicrophone(opts: MicCaptureCallbacks = {}): Promise<MediaStream> {
    await this.unlock();
    this.callbacks = opts;
    this.vadSensitivity = opts.vadSensitivity ?? 0.55;

    if (this.micStream) {
      this.micPaused = false;
      return this.micStream;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Tu navegador no permite captura de micrófono.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: opts.noiseSuppression !== false,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    this.micStream = stream;
    this.micPaused = false;

    if (this.audioCtx) {
      this.micSource = this.audioCtx.createMediaStreamSource(stream);
      this.micProcessor = this.audioCtx.createScriptProcessor(4096, 1, 1);
      this.micMuteGain = this.audioCtx.createGain();
      this.micMuteGain.gain.value = 0;

      this.micProcessor.onaudioprocess = (event) => {
        if (this.micPaused || !this.audioCtx) {
          this.callbacks.onMicLevel?.(0);
          return;
        }
        const floatData = event.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < floatData.length; i += 1) {
          sumSq += floatData[i] * floatData[i];
        }
        const rms = Math.sqrt(sumSq / Math.max(1, floatData.length));
        const normalizedLevel = Math.min(1, rms * 6.5);
        this.callbacks.onMicLevel?.(normalizedLevel);

        const vadThreshold = Math.max(0.012, 0.08 - this.vadSensitivity * 0.06);
        const now = performance.now();
        if (rms >= vadThreshold) {
          this.lastVoiceTs = now;
          if (!this.isSpeakingVad) {
            this.isSpeakingVad = true;
            this.callbacks.onSpeechActivity?.(true);
          }
        } else if (this.isSpeakingVad && now - this.lastVoiceTs > 950) {
          this.isSpeakingVad = false;
          this.callbacks.onSpeechActivity?.(false);
        }

        const pcm16 = downsampleFloat32ToInt16(floatData, this.audioCtx.sampleRate, 16000);
        if (this.recordingSnippet) {
          this.recordedPcmChunks.push(pcm16);
        }
        if (this.callbacks.onPcm16kChunk) {
          const base64 = bytesToBase64(new Uint8Array(pcm16.buffer));
          this.callbacks.onPcm16kChunk(base64, pcm16);
        }
      };

      this.micSource.connect(this.micProcessor);
      this.micProcessor.connect(this.micMuteGain);
      this.micMuteGain.connect(this.audioCtx.destination);
    }

    return stream;
  }

  public updateCaptureOptions(patch: Partial<MicCaptureCallbacks>): void {
    this.callbacks = { ...this.callbacks, ...patch };
    if (patch.vadSensitivity !== undefined) {
      this.vadSensitivity = patch.vadSensitivity;
    }
  }

  public setMicPaused(paused: boolean): void {
    this.micPaused = paused;
    if (this.micStream) {
      for (const track of this.micStream.getAudioTracks()) {
        track.enabled = !paused;
      }
    }
    if (paused) {
      this.isSpeakingVad = false;
      this.callbacks.onMicLevel?.(0);
    }
  }

  public startSnippetCapture(): void {
    this.recordedPcmChunks = [];
    this.recordingSnippet = true;
  }

  public finishSnippetCaptureWavBase64(): string | null {
    this.recordingSnippet = false;
    if (this.recordedPcmChunks.length === 0) return null;
    const chunks = this.recordedPcmChunks;
    this.recordedPcmChunks = [];
    const totalSamples = chunks.reduce((acc, c) => acc + c.length, 0);
    // Discard ultra-short clicks (<150ms at 16kHz)
    if (totalSamples < 2400) return null;
    return encodeInt16ChunksToWavBase64(chunks, 16000);
  }

  public stopMicrophone(): void {
    this.recordingSnippet = false;
    this.recordedPcmChunks = [];
    this.isSpeakingVad = false;
    if (this.micProcessor) {
      this.micProcessor.onaudioprocess = null;
      try {
        this.micProcessor.disconnect();
      } catch {
        // ignore
      }
      this.micProcessor = null;
    }
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
    }
    if (this.micMuteGain) {
      try {
        this.micMuteGain.disconnect();
      } catch {
        // ignore
      }
      this.micMuteGain = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
    this.callbacks.onMicLevel?.(0);
  }

  public async playPcm24kBase64(
    base64: string,
    sampleRate = 24000,
    playbackRate = 1.0
  ): Promise<void> {
    if (!base64 || this.outputMuted) return;
    await this.unlock();
    if (!this.audioCtx || !this.outputGain) return;

    const bytes = base64ToBytes(base64);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount <= 0) return;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const floatBuf = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      floatBuf[i] = view.getInt16(i * 2, true) / 32768;
    }

    const audioBuffer = this.audioCtx.createBuffer(1, sampleCount, sampleRate);
    audioBuffer.copyToChannel(floatBuf, 0);

    const source = this.audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = Math.max(0.75, Math.min(1.4, playbackRate));
    source.connect(this.outputGain);

    const now = this.audioCtx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + audioBuffer.duration / source.playbackRate.value;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
    };
    source.start(startAt);
  }

  public async playEncodedAudioBase64(
    base64: string,
    playbackRate = 1.0,
    onEnded?: () => void
  ): Promise<void> {
    if (!base64 || this.outputMuted) {
      onEnded?.();
      return;
    }
    await this.unlock();
    if (!this.audioCtx || !this.outputGain) {
      onEnded?.();
      return;
    }

    try {
      const bytes = base64ToBytes(base64);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const decoded = await this.audioCtx.decodeAudioData(copy.buffer);
      const source = this.audioCtx.createBufferSource();
      source.buffer = decoded;
      source.playbackRate.value = Math.max(0.75, Math.min(1.4, playbackRate));
      source.connect(this.outputGain);

      const now = this.audioCtx.currentTime;
      const startAt = Math.max(now + 0.01, this.nextStartTime);
      this.nextStartTime = startAt + decoded.duration / source.playbackRate.value;

      this.activeSources.add(source);
      source.onended = () => {
        this.activeSources.delete(source);
        if (this.activeSources.size === 0) onEnded?.();
      };
      source.start(startAt);
    } catch {
      onEnded?.();
    }
  }

  public speakBrowserText(text: string, lang = 'es-ES', rate = 1.0, onEnd?: () => void): void {
    if (this.outputMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onEnd?.();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang.includes('-') ? lang : lang === 'en' ? 'en-US' : lang === 'ca' ? 'ca-ES' : 'es-ES';
      utter.rate = Math.max(0.75, Math.min(1.4, rate));
      utter.onend = () => onEnd?.();
      utter.onerror = () => onEnd?.();
      window.speechSynthesis.speak(utter);
    } catch {
      onEnd?.();
    }
  }

  public interruptPlayback(): void {
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.onOutputLevelCb?.(0);
  }

  public dispose(): void {
    this.interruptPlayback();
    this.stopMicrophone();
    this.setOutputLevelListener(null);
    if (this.remoteAudioEl) {
      this.remoteAudioEl.srcObject = null;
      this.remoteAudioEl.remove();
      this.remoteAudioEl = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
