import { apiFetch, getAuthToken } from '../lib/api.ts';
import type { VoiceAudioEngine } from './VoiceAudioEngine.ts';
import type {
  CreateVoiceSessionResponse,
  VoiceContextSnapshot,
  VoiceProviderMode,
  VoiceToolProposal,
  VoiceUiState,
} from './types.ts';

export interface VoiceClientCallbacks {
  onState: (state: VoiceUiState, detail?: string) => void;
  onUserTranscript: (text: string, final: boolean, turnId?: string) => void;
  onAssistantTranscript: (text: string, final: boolean, turnId?: string) => void;
  onToolProposal: (proposal: VoiceToolProposal) => void;
  onNavigateRequest?: (route: string, subTab?: string) => void;
  onTurnDone: (info: { turnId: string; creditsRemaining?: number; creditsCharged?: number }) => void;
  onProviderChanged: (providerKey: VoiceProviderMode, modelKey: string, notice?: string) => void;
  onError: (message: string) => void;
}

export class VoiceRealtimeClient {
  private audioEngine: VoiceAudioEngine;
  private callbacks: VoiceClientCallbacks;
  private sessionMeta: CreateVoiceSessionResponse | null = null;
  private activeProvider: VoiceProviderMode = 'stt_tts_fallback';
  private speechRate = 1.0;
  private autoPlayAudio = true;

  private ws: WebSocket | null = null;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;

  private rtcUserBuffer = '';
  private rtcAssistantBuffer = '';
  private fallbackHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  private disposed = false;

  constructor(audioEngine: VoiceAudioEngine, callbacks: VoiceClientCallbacks) {
    this.audioEngine = audioEngine;
    this.callbacks = callbacks;
  }

  public updatePlaybackPrefs(opts: { speechRate?: number; autoPlayAudio?: boolean }) {
    if (opts.speechRate !== undefined) this.speechRate = opts.speechRate;
    if (opts.autoPlayAudio !== undefined) this.autoPlayAudio = opts.autoPlayAudio;
  }

  public getSessionId(): string | null {
    return this.sessionMeta?.session.id || null;
  }

  public async connect(
    sessionData: CreateVoiceSessionResponse,
    opts: {
      micStream?: MediaStream | null;
      speechRate: number;
      autoPlayAudio: boolean;
    }
  ): Promise<void> {
    this.disposed = false;
    this.sessionMeta = sessionData;
    this.activeProvider = sessionData.session.providerKey;
    this.speechRate = opts.speechRate;
    this.autoPlayAudio = opts.autoPlayAudio;
    this.fallbackHistory = [];

    if (sessionData.session.providerKey === 'openai_realtime' && sessionData.ephemeralRealtime?.clientSecret) {
      try {
        await this.connectOpenAIRealtime(sessionData, opts.micStream || null);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo conectar WebRTC Realtime.';
        this.activeProvider = 'stt_tts_fallback';
        this.callbacks.onProviderChanged(
          'stt_tts_fallback',
          'gemini-4-hydrogen',
          `${msg} Conmutado a modo voz estándar.`
        );
        await this.connectGatewayWebSocket(sessionData);
        return;
      }
    }

    await this.connectGatewayWebSocket(sessionData);
  }

  private async connectOpenAIRealtime(
    sessionData: CreateVoiceSessionResponse,
    micStream: MediaStream | null
  ): Promise<void> {
    const ephemeral = sessionData.ephemeralRealtime!;
    const pc = new RTCPeerConnection();
    this.pc = pc;

    if (micStream) {
      for (const track of micStream.getAudioTracks()) {
        pc.addTrack(track, micStream);
      }
    }

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (remoteStream) {
        this.audioEngine.attachRemoteMediaStream(remoteStream);
      }
    };

    const dc = pc.createDataChannel('oai-events');
    this.dc = dc;

    dc.onopen = () => {
      this.callbacks.onState('listening');
    };

    dc.onmessage = (evt) => {
      try {
        const payload = JSON.parse(String(evt.data || '{}')) as Record<string, unknown>;
        this.handleOpenAIEvent(payload);
      } catch {
        // ignore malformed event
      }
    };

    dc.onclose = () => {
      if (!this.disposed) {
        this.callbacks.onState('idle');
      }
    };

    const offer = await pc.createOffer({ offerToReceiveAudio: true });
    await pc.setLocalDescription(offer);

    const sdpRes = await fetch(
      `https://api.openai.com/v1/realtime?model=${encodeURIComponent(ephemeral.model)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ephemeral.clientSecret}`,
          'Content-Type': 'application/sdp',
        },
        body: offer.sdp,
      }
    );

    if (!sdpRes.ok) {
      throw new Error(`OpenAI Realtime WebRTC rechazó la conexión (${sdpRes.status}).`);
    }

    const answerSdp = await sdpRes.text();
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    this.callbacks.onState('listening');
  }

  private handleOpenAIEvent(evt: Record<string, unknown>): void {
    const type = String(evt.type || '');
    if (type === 'input_audio_buffer.speech_started') {
      this.audioEngine.interruptPlayback();
      this.callbacks.onState('listening');
      return;
    }

    if (type === 'conversation.item.input_audio_transcription.completed') {
      const transcript = String(evt.transcript || '').trim();
      if (transcript) {
        this.rtcUserBuffer = transcript;
        this.callbacks.onUserTranscript(transcript, true);
      }
      this.callbacks.onState('thinking');
      return;
    }

    if (type === 'response.audio_transcript.delta') {
      const delta = String(evt.delta || '');
      this.rtcAssistantBuffer += delta;
      this.callbacks.onState('speaking');
      this.callbacks.onAssistantTranscript(this.rtcAssistantBuffer, false);
      return;
    }

    if (type === 'response.audio_transcript.done') {
      const finalText = String(evt.transcript || this.rtcAssistantBuffer).trim();
      this.rtcAssistantBuffer = finalText;
      if (finalText) {
        this.callbacks.onAssistantTranscript(finalText, true);
      }
      return;
    }

    if (type === 'response.function_call_arguments.done') {
      const name = String(evt.name || '') as VoiceToolProposal['actionName'];
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(String(evt.arguments || '{}')) as Record<string, unknown>;
      } catch {
        args = {};
      }
      if (name === 'navigate_to_section' && typeof args.route === 'string') {
        this.callbacks.onNavigateRequest?.(args.route, typeof args.subTab === 'string' ? args.subTab : undefined);
      } else if (name) {
        this.callbacks.onToolProposal({
          proposalId: String(evt.call_id || Date.now()),
          actionName: name,
          requiresConfirmation: ['create_task', 'create_reminder', 'create_note'].includes(name),
          summary: String(args.title || args.name || `Acción: ${name}`),
          payload: args,
        });
      }
      return;
    }

    if (type === 'response.done') {
      const sessionId = this.sessionMeta?.session.id;
      const resp = (evt.response || {}) as {
        id?: string;
        status?: string;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const turnId = resp.id || String(Date.now());
      const userTranscript = this.rtcUserBuffer.trim();
      const assistantTranscript = this.rtcAssistantBuffer.trim();
      const interrupted = resp.status === 'cancelled';

      this.rtcUserBuffer = '';
      this.rtcAssistantBuffer = '';

      if (sessionId && (userTranscript || assistantTranscript)) {
        void apiFetch<{ creditsCharged?: number; creditsRemaining?: number }>(
          `/api/voice/sessions/${encodeURIComponent(sessionId)}/turns`,
          {
            method: 'POST',
            body: JSON.stringify({
              turnId,
              userTranscript,
              assistantTranscript,
              inputTokens: resp.usage?.input_tokens || 0,
              outputTokens: resp.usage?.output_tokens || 0,
              interrupted,
            }),
          }
        )
          .then((settled) => {
            this.callbacks.onTurnDone({
              turnId,
              creditsCharged: settled.creditsCharged,
              creditsRemaining: settled.creditsRemaining,
            });
          })
          .catch(() => {});
      }
      this.callbacks.onState('listening');
    }
  }

  private async connectGatewayWebSocket(sessionData: CreateVoiceSessionResponse): Promise<void> {
    const token = getAuthToken();
    if (!token) {
      throw new Error('Sesión de usuario no autenticada.');
    }

    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProto}//${window.location.host}${sessionData.wsPath || '/ws/voice'}`;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      let resolved = false;

      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          reject(new Error('Tiempo de espera agotado al conectar con MyStudent Voice.'));
        }
      }, 9000);

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token, sessionId: sessionData.session.id }));
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data || '{}')) as Record<string, unknown>;
        } catch {
          return;
        }
        const msgType = String(msg.type || '');

        if (msgType === 'ready') {
          if (!resolved) {
            resolved = true;
            clearTimeout(timer);
            resolve();
          }
          const providerKey = String(msg.providerKey || this.activeProvider) as VoiceProviderMode;
          const modelKey = String(msg.modelKey || sessionData.session.modelKey);
          this.activeProvider = providerKey;
          this.callbacks.onProviderChanged(providerKey, modelKey, sessionData.fallbackNotice);
          this.callbacks.onState('listening');
          return;
        }

        if (msgType === 'state') {
          this.callbacks.onState(
            String(msg.state || 'listening') as VoiceUiState,
            typeof msg.detail === 'string' ? msg.detail : undefined
          );
          return;
        }

        if (msgType === 'transcript:user') {
          const text = String(msg.text || '');
          const isFinal = Boolean(msg.final);
          if (isFinal && text.trim()) {
            this.fallbackHistory.push({ role: 'user', content: text.trim() });
          }
          this.callbacks.onUserTranscript(text, isFinal, typeof msg.turnId === 'string' ? msg.turnId : undefined);
          return;
        }

        if (msgType === 'transcript:assistant') {
          const text = String(msg.text || '');
          const isFinal = Boolean(msg.final);
          if (isFinal && text.trim()) {
            this.fallbackHistory.push({ role: 'assistant', content: text.trim() });
          }
          this.callbacks.onAssistantTranscript(
            text,
            isFinal,
            typeof msg.turnId === 'string' ? msg.turnId : undefined
          );
          return;
        }

        if (msgType === 'audio:chunk') {
          const b64 = String(msg.data || '');
          const mime = String(msg.mimeType || 'audio/pcm;rate=24000');
          if (b64 && this.autoPlayAudio) {
            if (mime.includes('audio/pcm')) {
              void this.audioEngine.playPcm24kBase64(b64, Number(msg.sampleRate || 24000), this.speechRate);
            } else {
              void this.audioEngine.playEncodedAudioBase64(b64, this.speechRate);
            }
          }
          return;
        }

        if (msgType === 'action:proposal' && msg.proposal) {
          this.callbacks.onToolProposal(msg.proposal as VoiceToolProposal);
          return;
        }

        if (msgType === 'action:result') {
          const actionName = String(msg.actionName || '');
          const result = (msg.result || {}) as { navigateTo?: { route?: string; subTab?: string } };
          if (actionName === 'navigate_to_section' && result.navigateTo?.route) {
            this.callbacks.onNavigateRequest?.(result.navigateTo.route, result.navigateTo.subTab);
          }
          return;
        }

        if (msgType === 'interrupted') {
          this.audioEngine.interruptPlayback();
          this.callbacks.onState('listening');
          return;
        }

        if (msgType === 'turn:done') {
          this.callbacks.onTurnDone({
            turnId: String(msg.turnId || ''),
            creditsCharged: typeof msg.creditsCharged === 'number' ? msg.creditsCharged : undefined,
            creditsRemaining:
              typeof msg.creditsRemaining === 'number' ? msg.creditsRemaining : undefined,
          });
          return;
        }

        if (msgType === 'fallback') {
          const toProvider = String(msg.toProvider || 'stt_tts_fallback') as VoiceProviderMode;
          this.activeProvider = toProvider;
          this.callbacks.onProviderChanged(
            toProvider,
            toProvider === 'stt_tts_fallback' ? 'gemini-4-hydrogen' : 'gemini-4-live',
            typeof msg.reason === 'string' ? msg.reason : undefined
          );
          return;
        }

        if (msgType === 'error') {
          const errMessage = String(msg.message || 'Error en la sesión de voz.');
          if (!resolved) {
            resolved = true;
            clearTimeout(timer);
            reject(new Error(errMessage));
          } else {
            this.callbacks.onError(errMessage);
          }
        }
      };

      ws.onerror = () => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timer);
          reject(new Error('No se pudo abrir el canal WebSocket de voz.'));
        }
      };

      ws.onclose = () => {
        if (!this.disposed && resolved) {
          this.callbacks.onState('idle');
        }
      };
    });
  }

  public sendPcmChunk(base64: string): void {
    if (this.activeProvider === 'gemini_live' && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'audio:chunk', data: base64, mimeType: 'audio/pcm;rate=16000' }));
    }
  }

  public commitAudioInput(): void {
    if (this.activeProvider === 'gemini_live' && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'audio:commit' }));
    }
  }

  public async sendFallbackAudioSnippet(
    audioWavBase64: string,
    context: VoiceContextSnapshot,
    language: string,
    voiceName: string
  ): Promise<void> {
    this.callbacks.onState('thinking');
    try {
      const res = await apiFetch<{
        turnId: string;
        userTranscript: string;
        assistantTranscript: string;
        audioBase64: string | null;
        audioMimeType: string | null;
        creditsCharged?: number;
        creditsRemaining?: number;
      }>('/api/voice/turn', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: this.sessionMeta?.session.id,
          audioBase64: audioWavBase64,
          mimeType: 'audio/wav',
          language,
          voiceName,
          history: this.fallbackHistory.slice(-8),
          context,
        }),
      });
      if (res.userTranscript) {
        this.fallbackHistory.push({ role: 'user', content: res.userTranscript });
        this.callbacks.onUserTranscript(res.userTranscript, true, res.turnId);
      }
      if (res.assistantTranscript) {
        this.fallbackHistory.push({ role: 'assistant', content: res.assistantTranscript });
        this.callbacks.onAssistantTranscript(res.assistantTranscript, true, res.turnId);
      }
      if (this.autoPlayAudio) {
        this.callbacks.onState('speaking');
        if (res.audioBase64) {
          await this.audioEngine.playEncodedAudioBase64(res.audioBase64, this.speechRate, () => {
            this.callbacks.onState('listening');
          });
        } else if (res.assistantTranscript) {
          this.audioEngine.speakBrowserText(res.assistantTranscript, language, this.speechRate, () => {
            this.callbacks.onState('listening');
          });
        }
      } else {
        this.callbacks.onState('listening');
      }
      this.callbacks.onTurnDone({
        turnId: res.turnId,
        creditsCharged: res.creditsCharged,
        creditsRemaining: res.creditsRemaining,
      });
    } catch (err) {
      this.callbacks.onError(
        err instanceof Error ? err.message : 'No se pudo procesar el turno de voz.'
      );
      this.callbacks.onState('error');
    }
  }

  public async sendTextTurn(
    text: string,
    context: VoiceContextSnapshot,
    language: string,
    voiceName: string
  ): Promise<void> {
    const clean = text.trim();
    if (!clean) return;

    if (this.activeProvider === 'openai_realtime' && this.dc && this.dc.readyState === 'open') {
      this.rtcUserBuffer = clean;
      this.callbacks.onUserTranscript(clean, true);
      this.callbacks.onState('thinking');
      this.dc.send(
        JSON.stringify({
          type: 'conversation.item.create',
          item: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: clean }],
          },
        })
      );
      this.dc.send(JSON.stringify({ type: 'response.create' }));
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'text:send', text: clean }));
      return;
    }

    this.callbacks.onUserTranscript(clean, true);
    this.callbacks.onState('thinking');
    try {
      const res = await apiFetch<{
        turnId: string;
        assistantTranscript: string;
        audioBase64: string | null;
        creditsCharged?: number;
        creditsRemaining?: number;
      }>('/api/voice/turn', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: this.sessionMeta?.session.id,
          text: clean,
          language,
          voiceName,
          history: this.fallbackHistory.slice(-8),
          context,
        }),
      });
      this.fallbackHistory.push({ role: 'user', content: clean });
      if (res.assistantTranscript) {
        this.fallbackHistory.push({ role: 'assistant', content: res.assistantTranscript });
        this.callbacks.onAssistantTranscript(res.assistantTranscript, true, res.turnId);
      }
      if (this.autoPlayAudio && res.assistantTranscript) {
        this.callbacks.onState('speaking');
        if (res.audioBase64) {
          await this.audioEngine.playEncodedAudioBase64(res.audioBase64, this.speechRate, () => {
            this.callbacks.onState('listening');
          });
        } else {
          this.audioEngine.speakBrowserText(res.assistantTranscript, language, this.speechRate, () => {
            this.callbacks.onState('listening');
          });
        }
      } else {
        this.callbacks.onState('listening');
      }
      this.callbacks.onTurnDone({
        turnId: res.turnId,
        creditsCharged: res.creditsCharged,
        creditsRemaining: res.creditsRemaining,
      });
    } catch (err) {
      this.callbacks.onError(err instanceof Error ? err.message : 'Error enviando mensaje por voz.');
      this.callbacks.onState('error');
    }
  }

  public interrupt(): void {
    this.audioEngine.interruptPlayback();
    if (this.activeProvider === 'openai_realtime' && this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify({ type: 'response.cancel' }));
    } else if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'control:interrupt', reason: 'user_barge_in' }));
    }
    this.callbacks.onState('listening');
  }

  public sendContextUpdate(context: VoiceContextSnapshot): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'context:update', context }));
    }
  }

  public close(): void {
    this.disposed = true;
    this.audioEngine.interruptPlayback();
    if (this.dc) {
      try {
        this.dc.close();
      } catch {
        // ignore
      }
      this.dc = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
