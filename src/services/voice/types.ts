export const VOICE_PROVIDER_MODES = [
  'openai_realtime',
  'gemini_live',
  'stt_tts_fallback',
] as const;

export type VoiceProviderMode = (typeof VOICE_PROVIDER_MODES)[number];
export type VoiceProviderPreference = 'auto' | VoiceProviderMode;

export type VoiceScope = 'PERSONAL' | 'STUDY_ROOM';
export type VoiceStudyRoomSubMode = 'PRIVATE' | 'SHARED';
export type VoiceInputMode = 'VAD' | 'PUSH_TO_TALK' | 'CONTINUOUS';

export type VoiceUiState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'interrupted'
  | 'error';

export const VOICE_PREBUILT_VOICES = [
  { id: 'Zephyr', label: 'Zephyr (Clara y equilibrada)', openaiVoice: 'alloy' },
  { id: 'Puck', label: 'Puck (Dinámica y cercana)', openaiVoice: 'verse' },
  { id: 'Kore', label: 'Kore (Serena y didáctica)', openaiVoice: 'sage' },
  { id: 'Charon', label: 'Charon (Grave y pausada)', openaiVoice: 'ash' },
  { id: 'Fenrir', label: 'Fenrir (Firme y directa)', openaiVoice: 'ballad' },
] as const;

export type VoiceActionName =
  | 'get_academic_summary'
  | 'get_upcoming_exams'
  | 'get_pending_tasks'
  | 'navigate_to_section'
  | 'create_task'
  | 'create_reminder'
  | 'create_note';

export const MUTATING_VOICE_ACTIONS = new Set<string>([
  'create_task',
  'create_reminder',
  'create_note',
]);

export interface VoiceToolProposal {
  proposalId: string;
  actionName: VoiceActionName;
  requiresConfirmation: boolean;
  summary: string;
  payload: Record<string, unknown>;
}

export interface VoiceContextInput {
  route?: string;
  subTab?: string;
  subjectId?: string | null;
  noteId?: string | null;
  roomId?: string | null;
  roomScope?: VoiceStudyRoomSubMode;
  language?: string;
  learningLanguage?: string;
  practiceMode?: boolean;
}

export interface VoiceSystemConfigState {
  schemaReady: boolean;
  enabled: boolean;
  defaultProvider: VoiceProviderPreference;
  allowedProviders: VoiceProviderMode[];
  maxSessionMinutes: number;
  creditCostPerTurn: number;
  creditCostPerMinute: number;
  allowStudyRoomShared: boolean;
  saveTranscriptsByDefault: boolean;
  retentionDays: number;
  updatedAt: string;
}

export interface VoicePreferencesState {
  enabled: boolean;
  preferredProvider: VoiceProviderPreference;
  preferredVoice: string;
  speechRate: number;
  vadSensitivity: number;
  inputMode: VoiceInputMode;
  autoPlayAudio: boolean;
  saveTranscripts: boolean;
  noiseSuppression: boolean;
  languageOverride: string;
}

export interface VoiceSessionRecord {
  id: string;
  userId: string;
  roomId: string | null;
  scope: VoiceScope;
  roomSubMode: VoiceStudyRoomSubMode;
  providerKey: VoiceProviderMode;
  modelKey: string;
  mode: VoiceInputMode;
  language: string;
  voiceName: string;
  status: 'ACTIVE' | 'CLOSED' | 'ERROR';
  contextRoute: string;
  contextSubjectId: string | null;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  turnsCount: number;
  creditsCharged: number;
  metadataJson: Record<string, unknown>;
}

export type VoiceWsClientMessage =
  | { type: 'auth'; token: string; sessionId: string }
  | { type: 'audio:chunk'; data: string; mimeType?: string }
  | { type: 'audio:commit'; turnId?: string }
  | { type: 'text:send'; text: string; turnId?: string }
  | { type: 'control:interrupt'; reason?: string }
  | { type: 'context:update'; context: VoiceContextInput }
  | { type: 'ping' };

export type VoiceWsServerMessage =
  | { type: 'ready'; sessionId: string; providerKey: VoiceProviderMode; modelKey: string }
  | { type: 'state'; state: VoiceUiState; detail?: string }
  | { type: 'transcript:user'; text: string; final: boolean; turnId?: string }
  | { type: 'transcript:assistant'; text: string; delta?: string; final: boolean; turnId?: string }
  | { type: 'audio:chunk'; data: string; mimeType: string; sampleRate: number }
  | { type: 'action:proposal'; proposal: VoiceToolProposal }
  | { type: 'action:result'; actionName: string; result: unknown }
  | { type: 'turn:done'; turnId: string; creditsRemaining?: number; creditsCharged?: number }
  | { type: 'interrupted'; reason?: string }
  | { type: 'fallback'; fromProvider: VoiceProviderMode; toProvider: VoiceProviderMode; reason: string }
  | { type: 'error'; code: string; message: string }
  | { type: 'pong' };
