export type VoiceProviderMode = 'openai_realtime' | 'gemini_live' | 'stt_tts_fallback';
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

export type VoiceActionName =
  | 'get_academic_summary'
  | 'get_upcoming_exams'
  | 'get_pending_tasks'
  | 'navigate_to_section'
  | 'create_task'
  | 'create_reminder'
  | 'create_note';

export interface VoicePrebuiltVoice {
  id: string;
  label: string;
  openaiVoice: string;
}

export interface VoiceToolProposal {
  proposalId: string;
  actionName: VoiceActionName;
  requiresConfirmation: boolean;
  summary: string;
  payload: Record<string, unknown>;
}

export interface VoiceContextSnapshot {
  route: string;
  subTab?: string;
  subjectId?: string | null;
  subjectName?: string | null;
  noteId?: string | null;
  noteTitle?: string | null;
  roomId?: string | null;
  roomName?: string | null;
  roomScope?: VoiceStudyRoomSubMode;
  language?: string;
  learningLanguage?: string;
  practiceMode?: boolean;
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

export interface VoiceCapabilities {
  openaiRealtime: boolean;
  geminiLive: boolean;
  groqStt: boolean;
  sttTtsFallback: boolean;
}

export interface VoiceConfigResponse {
  enabled: boolean;
  systemConfig: {
    enabled: boolean;
    defaultProvider: VoiceProviderPreference;
    allowedProviders: VoiceProviderMode[];
    maxSessionMinutes: number;
    creditCostPerTurn: number;
    allowStudyRoomShared: boolean;
    saveTranscriptsByDefault: boolean;
  };
  capabilities: VoiceCapabilities;
  voices: VoicePrebuiltVoice[];
  preferences: VoicePreferencesState;
  credits: {
    allowed: boolean;
    creditsRemaining: number;
    planKey: string;
    creditCostPerTurn: number;
    reason?: string;
  };
}

export interface VoiceSessionRecord {
  id: string;
  userId: string;
  roomId: string | null;
  scope: VoiceScope;
  roomSubMode?: VoiceStudyRoomSubMode;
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
  metadataJson?: Record<string, unknown>;
}

export interface VoiceTranscriptMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  transcript: string;
  interrupted?: boolean;
  createdAt: string;
  actionName?: string;
  actionStatus?: string;
}

export interface CreateVoiceSessionResponse {
  session: VoiceSessionRecord;
  systemInstruction: string;
  ephemeralRealtime?: {
    clientSecret: string;
    expiresAt: number | null;
    model: string;
  };
  wsPath: string;
  creditsRemaining: number;
  creditCostPerTurn: number;
  fallbackNotice?: string;
}
