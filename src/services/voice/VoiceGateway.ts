import crypto from 'crypto';
import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Session } from '@google/genai';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { getOrCreateProfile } from '../../middleware/auth.ts';
import { verifySupabaseToken } from '../supabase-admin.ts';
import { executeGatewayText } from '../ai/AIGateway.ts';
import { openGeminiLiveSession, synthesizeSpeechWithProvider } from './GeminiLiveVoiceBridge.ts';
import { buildVoiceContextAndPrompt } from './VoiceContextResolver.ts';
import {
  appendVoiceTranscriptMessage,
  closeVoiceSession,
  getRuntimeVoiceSession,
  touchRuntimeVoiceSession,
  updateRuntimeSessionProvider,
} from './VoiceSessionManager.ts';
import {
  logVoiceProviderEvent,
  precheckVoiceCredits,
  recordAndChargeVoiceTurn,
} from './VoiceUsageManager.ts';
import type { VoiceWsClientMessage, VoiceWsServerMessage } from './types.ts';

export const VOICE_WS_PATH = '/ws/voice';
const AUTH_TIMEOUT_MS = 6_000;
const IDLE_TIMEOUT_MS = 10 * 60_000;
const HEARTBEAT_INTERVAL_MS = 25_000;
const MAX_PAYLOAD_BYTES = 512 * 1024;

interface VoiceClientSocket extends WebSocket {
  isAlive: boolean;
  userId?: string;
  sessionId?: string;
  liveSession?: Session | null;
  liveReady: boolean;
  useFallback: boolean;
  currentTurnId: string;
  userTranscriptBuffer: string;
  assistantTranscriptBuffer: string;
  hasEmittedAudioForTurn: boolean;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  lastActivityAt: number;
  closing: boolean;
}

const attachedServers = new WeakMap<HttpServer, WebSocketServer>();

function sendFrame(ws: WebSocket, msg: VoiceWsServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function asText(raw: RawData): string {
  if (Array.isArray(raw)) return Buffer.concat(raw).toString('utf8');
  if (raw instanceof ArrayBuffer) return Buffer.from(raw).toString('utf8');
  return Buffer.from(raw).toString('utf8');
}

function rejectUpgrade(socket: import('node:stream').Duplex, status: number, text: string): void {
  if (socket.destroyed) return;
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

export function attachVoiceWebSocketServer(httpServer: HttpServer): WebSocketServer {
  const existing = attachedServers.get(httpServer);
  if (existing) return existing;

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
  });
  attachedServers.set(httpServer, wss);

  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const client of wss.clients as Set<VoiceClientSocket>) {
      if (!client.isAlive || now - client.lastActivityAt > IDLE_TIMEOUT_MS) {
        try {
          client.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      client.isAlive = false;
      try {
        client.ping();
      } catch {
        // ignore
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();

  wss.on('close', () => {
    clearInterval(heartbeatTimer);
  });

  httpServer.on('upgrade', (request: IncomingMessage, socket, head) => {
    let parsed: URL;
    try {
      parsed = new URL(request.url || '/', 'http://localhost');
    } catch {
      return;
    }
    if (parsed.pathname !== VOICE_WS_PATH) return;

    // Never accept auth tokens via query string
    if (parsed.searchParams.has('token')) {
      rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (rawWs: WebSocket) => {
    const ws = rawWs as VoiceClientSocket;
    ws.isAlive = true;
    ws.liveReady = false;
    ws.useFallback = false;
    ws.currentTurnId = crypto.randomUUID();
    ws.userTranscriptBuffer = '';
    ws.assistantTranscriptBuffer = '';
    ws.hasEmittedAudioForTurn = false;
    ws.history = [];
    ws.lastActivityAt = Date.now();
    ws.closing = false;

    const closeAll = () => {
      if (ws.closing) return;
      ws.closing = true;
      if (ws.liveSession) {
        try {
          ws.liveSession.close();
        } catch {
          // ignore
        }
        ws.liveSession = null;
      }
      if (ws.userId && ws.sessionId) {
        void closeVoiceSession(ws.userId, ws.sessionId).catch(() => {});
      }
    };

    const settleCompletedTurn = async () => {
      if (!ws.userId || !ws.sessionId) return;
      const turnId = ws.currentTurnId;
      const userText = ws.userTranscriptBuffer.trim();
      const assistantText = ws.assistantTranscriptBuffer.trim();
      const hadOutput = Boolean(assistantText || ws.hasEmittedAudioForTurn);

      ws.currentTurnId = crypto.randomUUID();
      ws.userTranscriptBuffer = '';
      ws.assistantTranscriptBuffer = '';
      ws.hasEmittedAudioForTurn = false;

      if (userText) {
        ws.history.push({ role: 'user', content: userText });
        void appendVoiceTranscriptMessage({
          sessionId: ws.sessionId,
          userId: ws.userId,
          role: 'user',
          transcript: userText,
        });
      }
      if (assistantText) {
        ws.history.push({ role: 'assistant', content: assistantText });
        void appendVoiceTranscriptMessage({
          sessionId: ws.sessionId,
          userId: ws.userId,
          role: 'assistant',
          transcript: assistantText,
        });
      }
      if (ws.history.length > 16) {
        ws.history = ws.history.slice(-16);
      }

      if (!hadOutput) {
        sendFrame(ws, { type: 'turn:done', turnId });
        return;
      }

      try {
        const runtime = getRuntimeVoiceSession(ws.sessionId);
        const settled = await recordAndChargeVoiceTurn({
          userId: ws.userId,
          sessionId: ws.sessionId,
          roomId: runtime?.session.roomId || null,
          providerKey: runtime?.session.providerKey || 'gemini_live',
          modelKey: runtime?.session.modelKey || 'gemini-4-live',
          turnId,
          inputTokens: Math.ceil(userText.length / 4),
          outputTokens: Math.ceil(assistantText.length / 4),
          fallbackUsed: ws.useFallback,
        });
        sendFrame(ws, {
          type: 'turn:done',
          turnId,
          creditsCharged: settled.creditsCharged,
          creditsRemaining: settled.creditsRemaining,
        });
      } catch (err) {
        sendFrame(ws, {
          type: 'error',
          code: 'INSUFFICIENT_CREDITS',
          message: err instanceof Error ? err.message : 'Créditos insuficientes.',
        });
      }
    };

    const connectGeminiLiveForSession = async (sessionId: string, userId: string) => {
      const runtime = getRuntimeVoiceSession(sessionId);
      if (!runtime) {
        throw new Error('Sesión de voz no encontrada o caducada.');
      }
      const session = await openGeminiLiveSession({
        userId,
        voiceName: runtime.session.voiceName,
        systemInstruction: runtime.systemInstruction,
        callbacks: {
          onAudioChunk: (data, mimeType) => {
            ws.hasEmittedAudioForTurn = true;
            sendFrame(ws, { type: 'state', state: 'speaking' });
            sendFrame(ws, { type: 'audio:chunk', data, mimeType, sampleRate: 24000 });
          },
          onInputTranscript: (text, isFinal) => {
            ws.userTranscriptBuffer = isFinal
              ? `${ws.userTranscriptBuffer} ${text}`.trim()
              : `${ws.userTranscriptBuffer} ${text}`.trim();
            sendFrame(ws, {
              type: 'transcript:user',
              text: ws.userTranscriptBuffer,
              final: isFinal,
              turnId: ws.currentTurnId,
            });
          },
          onOutputTranscript: (text, isFinal) => {
            ws.assistantTranscriptBuffer = `${ws.assistantTranscriptBuffer}${text}`;
            sendFrame(ws, {
              type: 'transcript:assistant',
              text: ws.assistantTranscriptBuffer,
              delta: text,
              final: isFinal,
              turnId: ws.currentTurnId,
            });
          },
          onToolProposal: (proposal) => {
            sendFrame(ws, { type: 'action:proposal', proposal });
          },
          onTurnComplete: () => {
            void settleCompletedTurn().then(() => {
              sendFrame(ws, { type: 'state', state: 'listening' });
            });
          },
          onInterrupted: () => {
            const partial = ws.assistantTranscriptBuffer.trim();
            if (partial && ws.userId && ws.sessionId) {
              void appendVoiceTranscriptMessage({
                sessionId: ws.sessionId,
                userId: ws.userId,
                role: 'assistant',
                transcript: partial,
                interrupted: true,
              });
            }
            ws.assistantTranscriptBuffer = '';
            ws.hasEmittedAudioForTurn = false;
            ws.currentTurnId = crypto.randomUUID();
            sendFrame(ws, { type: 'interrupted', reason: 'barge_in' });
            sendFrame(ws, { type: 'state', state: 'listening' });
          },
          onError: (code, message) => {
            void logVoiceProviderEvent({
              sessionId: ws.sessionId,
              userId: ws.userId,
              providerKey: 'gemini_live',
              eventType: 'ERROR',
              errorCode: code,
              errorMessage: message,
            });
            if (!ws.useFallback) {
              ws.useFallback = true;
              ws.liveReady = false;
              if (ws.sessionId) {
                updateRuntimeSessionProvider(ws.sessionId, 'stt_tts_fallback', 'gemini-4-hydrogen');
              }
              sendFrame(ws, {
                type: 'fallback',
                fromProvider: 'gemini_live',
                toProvider: 'stt_tts_fallback',
                reason: message,
              });
              sendFrame(ws, { type: 'state', state: 'listening' });
            }
          },
          onClose: () => {
            ws.liveSession = null;
            ws.liveReady = false;
          },
        },
      });
      ws.liveSession = session;
      ws.liveReady = true;
    };

    const runFallbackTextTurn = async (text: string, turnId: string) => {
      if (!ws.userId || !ws.sessionId) return;
      const clean = text.trim();
      if (!clean) return;
      const runtime = getRuntimeVoiceSession(ws.sessionId);

      sendFrame(ws, { type: 'state', state: 'thinking' });
      sendFrame(ws, { type: 'transcript:user', text: clean, final: true, turnId });

      const pre = await precheckVoiceCredits(ws.userId);
      if (!pre.allowed) {
        sendFrame(ws, {
          type: 'error',
          code: 'INSUFFICIENT_CREDITS',
          message: pre.reason || 'Sin créditos suficientes.',
        });
        sendFrame(ws, { type: 'state', state: 'error', detail: pre.reason });
        return;
      }

      try {
        const result = await executeGatewayText({
          meta: {
            userId: ws.userId,
            roomId: runtime?.session.roomId || undefined,
            scope: runtime?.session.scope || 'PERSONAL',
            operationKey: 'voice_turn',
            idempotencyKey: `voice-ws-fallback:${ws.sessionId}:${turnId}`,
            skipCreditCharge: true,
          },
          systemInstruction:
            runtime?.systemInstruction ||
            'Eres MyStudent Voice, tutor educativo por voz. Responde de forma concisa y natural.',
          prompt: clean,
          history: ws.history.slice(-8),
          maxOutputTokens: 500,
        });

        const answer = result.text.trim();
        ws.userTranscriptBuffer = clean;
        ws.assistantTranscriptBuffer = answer;
        sendFrame(ws, {
          type: 'transcript:assistant',
          text: answer,
          final: true,
          turnId,
        });

        const tts = await synthesizeSpeechWithProvider({
          text: answer,
          voiceName: runtime?.session.voiceName || 'Zephyr',
        });
        if (tts.audioBase64 && tts.mimeType) {
          ws.hasEmittedAudioForTurn = true;
          sendFrame(ws, { type: 'state', state: 'speaking' });
          sendFrame(ws, {
            type: 'audio:chunk',
            data: tts.audioBase64,
            mimeType: tts.mimeType,
            sampleRate: 24000,
          });
        }
        await settleCompletedTurn();
        sendFrame(ws, { type: 'state', state: 'listening' });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'No se pudo responder por voz.';
        sendFrame(ws, { type: 'error', code: 'VOICE_TURN_ERROR', message });
        sendFrame(ws, { type: 'state', state: 'error', detail: message });
      }
    };

    const authTimeout = setTimeout(() => {
      if (!ws.userId) {
        sendFrame(ws, { type: 'error', code: 'AUTH_TIMEOUT', message: 'Tiempo de autenticación agotado.' });
        ws.close();
      }
    }, AUTH_TIMEOUT_MS);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw: RawData) => {
      ws.lastActivityAt = Date.now();
      let msg: VoiceWsClientMessage | null = null;
      try {
        msg = JSON.parse(asText(raw)) as VoiceWsClientMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        sendFrame(ws, { type: 'pong' });
        return;
      }

      if (msg.type === 'auth') {
        void (async () => {
          clearTimeout(authTimeout);
          try {
            const sbUser = await verifySupabaseToken(String(msg.token || '').trim());
            if (!sbUser) {
              sendFrame(ws, { type: 'error', code: 'UNAUTHORIZED', message: 'Token inválido.' });
              ws.close();
              return;
            }
            const meta = (sbUser.user_metadata || {}) as Record<string, unknown>;
            const profile = await getOrCreateProfile(
              sbUser.id,
              sbUser.email || '',
              meta,
              Boolean(sbUser.email_confirmed_at)
            );
            const runtime = getRuntimeVoiceSession(String(msg.sessionId || ''));
            if (!runtime || runtime.session.userId !== profile.id) {
              sendFrame(ws, {
                type: 'error',
                code: 'SESSION_NOT_FOUND',
                message: 'Sesión de voz no encontrada o no autorizada.',
              });
              ws.close();
              return;
            }

            ws.userId = profile.id;
            ws.sessionId = runtime.session.id;
            sendFrame(ws, { type: 'state', state: 'connecting' });

            if (runtime.session.providerKey === 'gemini_live') {
              try {
                await connectGeminiLiveForSession(runtime.session.id, profile.id);
              } catch (err) {
                ws.useFallback = true;
                updateRuntimeSessionProvider(runtime.session.id, 'stt_tts_fallback', 'gemini-4-hydrogen');
                const reason = err instanceof Error ? err.message : 'Gemini Live no disponible.';
                sendFrame(ws, {
                  type: 'fallback',
                  fromProvider: 'gemini_live',
                  toProvider: 'stt_tts_fallback',
                  reason,
                });
              }
            } else {
              ws.useFallback = true;
            }

            sendFrame(ws, {
              type: 'ready',
              sessionId: runtime.session.id,
              providerKey: ws.useFallback ? 'stt_tts_fallback' : runtime.session.providerKey,
              modelKey: ws.useFallback ? 'gemini-4-hydrogen' : runtime.session.modelKey,
            });
            sendFrame(ws, { type: 'state', state: 'listening' });
          } catch (err) {
            sendFrame(ws, {
              type: 'error',
              code: 'AUTH_FAILED',
              message: err instanceof Error ? err.message : 'Error de autenticación de voz.',
            });
            ws.close();
          }
        })();
        return;
      }

      if (!ws.userId || !ws.sessionId) {
        sendFrame(ws, { type: 'error', code: 'UNAUTHENTICATED', message: 'Autentícate primero.' });
        return;
      }
      touchRuntimeVoiceSession(ws.sessionId);

      if (msg.type === 'audio:chunk') {
        if (ws.liveSession && ws.liveReady && !ws.useFallback && msg.data) {
          try {
            ws.liveSession.sendRealtimeInput({
              audio: {
                data: msg.data,
                mimeType: msg.mimeType || 'audio/pcm;rate=16000',
              },
            });
          } catch {
            // ignore transient stream error
          }
        }
        return;
      }

      if (msg.type === 'audio:commit') {
        if (ws.liveSession && ws.liveReady && !ws.useFallback) {
          try {
            ws.liveSession.sendRealtimeInput({ audioStreamEnd: true });
          } catch {
            // ignore
          }
        }
        return;
      }

      if (msg.type === 'text:send') {
        const turnId = msg.turnId || crypto.randomUUID();
        ws.currentTurnId = turnId;
        if (ws.liveSession && ws.liveReady && !ws.useFallback) {
          ws.userTranscriptBuffer = msg.text;
          sendFrame(ws, { type: 'transcript:user', text: msg.text, final: true, turnId });
          sendFrame(ws, { type: 'state', state: 'thinking' });
          try {
            ws.liveSession.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: msg.text }] }],
              turnComplete: true,
            });
          } catch {
            void runFallbackTextTurn(msg.text, turnId);
          }
        } else {
          void runFallbackTextTurn(msg.text, turnId);
        }
        return;
      }

      if (msg.type === 'control:interrupt') {
        ws.assistantTranscriptBuffer = '';
        ws.hasEmittedAudioForTurn = false;
        ws.currentTurnId = crypto.randomUUID();
        sendFrame(ws, { type: 'interrupted', reason: msg.reason || 'user_barge_in' });
        sendFrame(ws, { type: 'state', state: 'listening' });
        return;
      }

      if (msg.type === 'context:update') {
        void (async () => {
          if (!ws.userId || !ws.sessionId) return;
          const runtime = getRuntimeVoiceSession(ws.sessionId);
          if (!runtime) return;
          runtime.context = { ...runtime.context, ...msg.context };
          const updated = await buildVoiceContextAndPrompt({
            userId: ws.userId,
            context: runtime.context,
            language: runtime.session.language,
          });
          runtime.systemInstruction = updated.systemInstruction;
          if (ws.liveSession && ws.liveReady && !ws.useFallback) {
            try {
              ws.liveSession.sendClientContent({
                turns: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: `[Actualización silenciosa de contexto: ${updated.contextSummary.slice(
                          0,
                          800
                        )}]`,
                      },
                    ],
                  },
                ],
                turnComplete: false,
              });
            } catch {
              // ignore
            }
          }
        })();
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      closeAll();
    });

    ws.on('error', () => {
      clearTimeout(authTimeout);
      closeAll();
    });
  });

  return wss;
}
