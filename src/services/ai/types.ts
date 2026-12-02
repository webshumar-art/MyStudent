export type AIProviderKey = 'gemini' | 'openai';

export type AIOperationKey =
  | 'chat'
  | 'explain'
  | 'summarize_short'
  | 'summarize_full'
  | 'flashcards'
  | 'test'
  | 'homework'
  | 'study_plan'
  | 'diagnostic';

export type ThinkingEffort = 'low' | 'medium' | 'high';

export interface ResolvedDocumentInput {
  id: string;
  fileName: string;
  mimeType: string;
  extractedText: string;
  dataBase64?: string;
}

export interface AIChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface AIProviderGenerateInput {
  modelKey: string;
  systemInstruction: string;
  prompt: string;
  history?: AIChatHistoryItem[];
  documents?: ResolvedDocumentInput[];
  maxOutputTokens?: number;
  thinkingEffort?: ThinkingEffort;
  supportsThinking?: boolean;
  responseSchema?: unknown;
  jsonMode?: boolean;
  signal?: AbortSignal;
}

export interface AIProviderResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  finishReason?: string;
}

export interface AIStreamEvent {
  type: 'delta' | 'done';
  textDelta?: string;
  fullText?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface AIProviderAdapter {
  readonly providerKey: AIProviderKey;
  isConfigured(): boolean;
  generateText(input: AIProviderGenerateInput): Promise<AIProviderResult>;
  generateStream(
    input: AIProviderGenerateInput,
    onDelta: (delta: string) => void
  ): Promise<AIProviderResult>;
}

export interface AcademicContextSnapshot {
  educationLevel: string;
  course: string;
  subjects: Array<{ id: string; name: string; teacher: string }>;
  pendingTasks: Array<{ id: string; title: string; dueDate: string | null; priority: string; subjectName: string }>;
  upcomingExams: Array<{ id: string; title: string; examDate: string; syllabus: string; subjectName: string }>;
  weeklySchedule: Array<{ dayOfWeek: number; startTime: string; endTime: string; subjectName: string }>;
}

export type WhiteboardDiscipline =
  | 'MATH'
  | 'SCIENCE'
  | 'HUMANITIES'
  | 'LANGUAGE'
  | 'PROGRAMMING'
  | 'GENERAL';

export type WhiteboardBlock =
  | {
      id: string;
      type: 'text';
      title?: string;
      content: string;
    }
  | {
      id: string;
      type: 'formula';
      title?: string;
      latex: string;
      displayMode?: boolean;
      caption?: string;
    }
  | {
      id: string;
      type: 'operation';
      title: string;
      steps: Array<{
        label?: string;
        latex: string;
        note?: string;
      }>;
      resultLatex?: string;
    }
  | {
      id: string;
      type: 'step';
      stepNumber: number;
      title: string;
      explanation: string;
      latex?: string;
      tip?: string;
    }
  | {
      id: string;
      type: 'chart';
      chartType: 'line' | 'bar' | 'scatter' | 'function';
      title: string;
      xLabel: string;
      yLabel: string;
      points: Array<{
        x: number | string;
        y: number;
        label?: string;
      }>;
      caption?: string;
    }
  | {
      id: string;
      type: 'diagram';
      title: string;
      nodes: Array<{
        id: string;
        label: string;
        detail?: string;
      }>;
      edges: Array<{
        from: string;
        to: string;
        label?: string;
      }>;
    }
  | {
      id: string;
      type: 'code';
      title?: string;
      language: string;
      snippet: string;
      caption?: string;
    }
  | {
      id: string;
      type: 'conclusion';
      title?: string;
      result: string;
      resultLatex?: string;
      verification?: string;
      keyRule?: string;
    };

export interface WhiteboardLesson {
  title: string;
  subjectHint: string;
  discipline: WhiteboardDiscipline;
  summary: string;
  needsRetake?: boolean;
  retakeReason?: string;
  blocks: WhiteboardBlock[];
}

export type UnifiedAIIntent =
  | 'TUTOR'
  | 'WHITEBOARD'
  | 'SUMMARY'
  | 'FLASHCARDS'
  | 'TEST_EXAM_PREP'
  | 'STUDY_PLAN';

export type AIStructuredPayload =
  | {
      kind: 'WHITEBOARD';
      materialId?: string;
      lesson: WhiteboardLesson;
      modelUsed?: string;
    }
  | {
      kind: 'SUMMARY';
      material: Record<string, unknown>;
    }
  | {
      kind: 'FLASHCARDS';
      material: Record<string, unknown>;
    }
  | {
      kind: 'ASSESSMENT';
      assessment: Record<string, unknown>;
    }
  | {
      kind: 'STUDY_PLAN';
      plan: Record<string, unknown>;
    }
  | {
      kind: 'RETAKE_REQUIRED';
      reason: string;
    };
