import {
  Behavior,
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import { getGroqConfig } from '../ai/providers/groqConfig.ts';
import { resolveVoiceToolProposal } from './VoiceContextResolver.ts';
import { mapVoiceToOpenAI, sanitizeVoiceName } from './VoiceSessionManager.ts';
import type { VoiceActionName, VoiceToolProposal } from './types.ts';

let cachedApiKey = '';
let cachedLiveAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;
let cachedStdAi: GoogleGenAI | null = null;

function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

export function getLiveAiClient(): GoogleGenAI | null {
  const key = getGeminiApiKey();
  if (!key) return null;
  if (cachedLiveAi && cachedApiKey === key) return cachedLiveAi;
  cachedApiKey = key;
  // Live API (BidiGenerateContent) requires v1beta (@google/genai >= 3.0 defaults to v1)
  cachedLiveAi = new GoogleGenAI({
    apiKey: key,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedTtsAi = new GoogleGenAI({
    apiKey: key,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedStdAi = new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return cachedLiveAi;
}

export function getTtsAiClient(): GoogleGenAI | null {
  getLiveAiClient();
  return cachedTtsAi;
}

export function getStandardAiClient(): GoogleGenAI | null {
  getLiveAiClient();
  return cachedStdAi;
}

const VOICE_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_academic_summary',
    description: 'Obtiene el resumen académico del alumno (asignaturas, tareas y exámenes próximos).',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        subjectId: { type: Type.STRING, description: 'ID opcional de asignatura.' },
      },
    },
  },
  {
    name: 'get_pending_tasks',
    description: 'Lista las tareas pendientes actuales del estudiante.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_upcoming_exams',
    description: 'Lista los próximos exámenes del estudiante.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'create_task',
    description:
      'Propone crear una nueva tarea en la agenda del estudiante. Siempre requiere confirmación explícita en pantalla antes de guardarse.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Título de la tarea.' },
        dueDate: { type: Type.STRING, description: 'Fecha límite ISO opcional (YYYY-MM-DD).' },
        priority: { type: Type.STRING, description: 'LOW, MEDIUM o HIGH.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_reminder',
    description:
      'Propone crear un recordatorio de estudio. Siempre requiere confirmación explícita antes de guardarse.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Título del recordatorio.' },
        remindAt: { type: Type.STRING, description: 'Fecha/hora ISO opcional.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_note',
    description:
      'Propone guardar un apunte o resumen de la conversación. Siempre requiere confirmación explícita.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Título del apunte.' },
        content: { type: Type.STRING, description: 'Contenido del apunte.' },
      },
      required: ['title', 'content'],
    },
  },
];

export interface GeminiLiveCallbacks {
  onAudioChunk: (base64Pcm: string, mimeType: string) => void;
  onInputTranscript: (text: string, isFinal: boolean) => void;
  onOutputTranscript: (text: string, isFinal: boolean) => void;
  onToolProposal: (proposal: VoiceToolProposal) => void;
  onTurnComplete: () => void;
  onInterrupted: () => void;
  onError: (code: string, message: string) => void;
  onClose: () => void;
}

export async function openGeminiLiveSession(params: {
  userId: string;
  voiceName: string;
  systemInstruction: string;
  callbacks: GeminiLiveCallbacks;
}): Promise<Session> {
  const liveAi = getLiveAiClient();
  if (!liveAi) {
    const err = new Error('GEMINI_API_KEY no configurada para Gemini Live.') as Error & {
      code?: string;
    };
    err.code = 'PROVIDER_NOT_CONFIGURED';
    throw err;
  }

  let closed = false;
  let sessionRef: Session | null = null;

  const session = await liveAi.live.connect({
    model: 'gemini-4-live',
    config: {
      responseModalities: [Modality.AUDIO],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: sanitizeVoiceName(params.voiceName),
          },
        },
      },
      systemInstruction: params.systemInstruction,
      tools: [{ functionDeclarations: VOICE_TOOL_DECLARATIONS }],
    },
    callbacks: {
      onmessage: (message: LiveServerMessage) => {
        if (closed) return;

        const serverContent = message.serverContent;
        if (serverContent?.interrupted) {
          params.callbacks.onInterrupted();
        }

        const inTrans = serverContent?.inputTranscription?.text;
        if (inTrans) {
          params.callbacks.onInputTranscript(
            inTrans,
            Boolean(serverContent.inputTranscription?.finished)
          );
        }

        const outTrans = serverContent?.outputTranscription?.text;
        if (outTrans) {
          params.callbacks.onOutputTranscript(
            outTrans,
            Boolean(serverContent.outputTranscription?.finished)
          );
        }

        const parts = serverContent?.modelTurn?.parts || [];
        for (const part of parts) {
          if (part.inlineData?.data) {
            params.callbacks.onAudioChunk(
              part.inlineData.data,
              part.inlineData.mimeType || 'audio/pcm;rate=24000'
            );
          } else if (part.text) {
            params.callbacks.onOutputTranscript(part.text, false);
          }
        }

        if (message.toolCall?.functionCalls && message.toolCall.functionCalls.length > 0) {
          void (async () => {
            const responses: Array<{ id?: string; name: string; response: Record<string, unknown> }> = [];
            for (const call of message.toolCall!.functionCalls || []) {
              const actionName = String(call.name || '') as VoiceActionName;
              const args = (call.args || {}) as Record<string, unknown>;
              try {
                const resolved = await resolveVoiceToolProposal({
                  userId: params.userId,
                  actionName,
                  args,
                });
                if (resolved.requiresConfirmation && resolved.proposal) {
                  params.callbacks.onToolProposal(resolved.proposal);
                  responses.push({
                    id: call.id,
                    name: actionName,
                    response: {
                      status: 'AWAITING_USER_CONFIRMATION',
                      message:
                        'He mostrado una tarjeta de confirmación al estudiante para que apruebe o cancele esta acción.',
                    },
                  });
                } else {
                  responses.push({
                    id: call.id,
                    name: actionName,
                    response: { result: resolved.result ?? { ok: true } },
                  });
                }
              } catch (err) {
                responses.push({
                  id: call.id,
                  name: actionName,
                  response: {
                    error: err instanceof Error ? err.message : 'No se pudo ejecutar la herramienta.',
                  },
                });
              }
            }

            if (sessionRef && !closed && responses.length > 0) {
              try {
                sessionRef.sendToolResponse({ functionResponses: responses });
              } catch {
                // ignore closed socket
              }
            }
          })();
        }

        if (serverContent?.turnComplete || serverContent?.generationComplete) {
          params.callbacks.onTurnComplete();
        }
      },
      onerror: (errEvent) => {
        if (closed) return;
        const msg =
          errEvent && typeof errEvent === 'object' && 'message' in errEvent
            ? String((errEvent as { message?: unknown }).message || 'Error en Gemini Live')
            : 'Error de conexión con Gemini Live.';
        params.callbacks.onError('GEMINI_LIVE_ERROR', msg);
      },
      onclose: () => {
        if (closed) return;
        closed = true;
        params.callbacks.onClose();
      },
    },
  });

  sessionRef = session;
  return session;
}

export async function transcribeAudioWithProvider(params: {
  audioBase64: string;
  mimeType?: string;
  language?: string;
}): Promise<{ text: string; provider: 'groq' | 'openai' | 'gemini' }> {
  const mimeType = params.mimeType || 'audio/webm';
  const groqCfg = getGroqConfig();

  // 1. Try Groq Whisper if configured (ultra-fast STT)
  if (groqCfg.apiKey) {
    try {
      const buf = Buffer.from(params.audioBase64, 'base64');
      const ext = mimeType.includes('wav') ? 'wav' : mimeType.includes('mp4') ? 'm4a' : 'webm';
      const form = new FormData();
      form.append('file', new Blob([buf], { type: mimeType }), `voice.${ext}`);
      form.append('model', 'whisper-large-v3-turbo');
      if (params.language && params.language !== 'auto') {
        form.append('language', params.language.slice(0, 2));
      }
      const sttUrl = groqCfg.endpoint.replace(/\/chat\/completions$/, '/audio/transcriptions');
      const res = await fetch(sttUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${groqCfg.apiKey}` },
        body: form,
      });
      if (res.ok) {
        const json = (await res.json()) as { text?: string };
        if (json.text?.trim()) {
          return { text: json.text.trim(), provider: 'groq' };
        }
      }
    } catch {
      // fall through
    }
  }

  // 2. Try OpenAI Transcription if configured
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (openaiKey) {
    try {
      const buf = Buffer.from(params.audioBase64, 'base64');
      const ext = mimeType.includes('wav') ? 'wav' : 'webm';
      const form = new FormData();
      form.append('file', new Blob([buf], { type: mimeType }), `voice.${ext}`);
      form.append('model', 'gpt-4o-mini-transcribe');
      const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${openaiKey}` },
        body: form,
      });
      if (res.ok) {
        const json = (await res.json()) as { text?: string };
        if (json.text?.trim()) {
          return { text: json.text.trim(), provider: 'openai' };
        }
      }
    } catch {
      // fall through
    }
  }

  // 3. Gemini 3.5 Transcribe
  const stdAi = getStandardAiClient();
  if (stdAi) {
    const response = await stdAi.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          { inlineData: { mimeType, data: params.audioBase64 } },
          {
            text: `Transcribe accurately what the student said${
              params.language && params.language !== 'auto' ? ` (language hint: ${params.language})` : ''
            }. Return only the spoken words.`,
          },
        ],
      },
    });
    return { text: (response.text || '').trim(), provider: 'gemini' };
  }

  const err = new Error('Ningún proveedor de transcripción de audio está configurado.') as Error & {
    code?: string;
  };
  err.code = 'STT_UNAVAILABLE';
  throw err;
}

export async function synthesizeSpeechWithProvider(params: {
  text: string;
  voiceName?: string;
}): Promise<{
  audioBase64?: string;
  mimeType?: string;
  provider: 'gemini_tts' | 'openai_tts' | 'browser_speech';
}> {
  const cleanText = params.text.trim().slice(0, 1800);
  if (!cleanText) return { provider: 'browser_speech' };

  const ttsAi = getTtsAiClient();
  if (ttsAi) {
    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [{ text: cleanText }],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: sanitizeVoiceName(params.voiceName) },
            },
          },
        } as never,
      });
      const audioBase64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (audioBase64) {
        return {
          audioBase64,
          mimeType: 'audio/wav',
          provider: 'gemini_tts',
        };
      }
    } catch {
      // fall through to OpenAI TTS or browser speech
    }
  }

  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (openaiKey) {
    try {
      const res = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini-tts',
          voice: mapVoiceToOpenAI(params.voiceName || 'Zephyr'),
          input: cleanText,
          response_format: 'mp3',
        }),
      });
      if (res.ok) {
        const arrBuf = await res.arrayBuffer();
        return {
          audioBase64: Buffer.from(arrBuf).toString('base64'),
          mimeType: 'audio/mpeg',
          provider: 'openai_tts',
        };
      }
    } catch {
      // fall through
    }
  }

  return { provider: 'browser_speech' };
}
