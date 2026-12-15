export type AIToolTab =
  | 'chat'
  | 'whiteboard'
  | 'summarize'
  | 'flashcards'
  | 'assessments'
  | 'homework'
  | 'study_plan'
  | 'documents';

export type UnifiedAIIntent =
  | 'TUTOR'
  | 'WHITEBOARD'
  | 'SUMMARY'
  | 'FLASHCARDS'
  | 'TEST_EXAM_PREP'
  | 'STUDY_PLAN';

export type AIStorageMode = 'PERMANENT' | 'TEMPORARY';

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

export interface AIOperationMeta {
  operationKey: string;
  displayName: string;
  description: string;
  enabled: boolean;
  creditCost: number;
  rateLimitPerMin: number;
}

export interface AICreditTransactionItem {
  id: string;
  delta: number;
  balanceAfter: number;
  txType: string;
  operationKey: string;
  reason: string;
  createdAt: string;
}

export interface AICreditsOverview {
  balance: {
    planKey: string;
    monthlyAllowance: number;
    creditsRemaining: number;
    creditsUsedCycle: number;
    cycleRenewsAt: string;
    temporaryLockUntil: string | null;
    lockReason: string;
  };
  planLimits: {
    planKey: string;
    displayName: string;
    monthlyCredits: number;
    dailyRequestLimit: number;
    perMinuteLimit: number;
    maxConcurrentRequests: number;
    maxFileBytes: number;
    maxFilesPerDay: number;
  };
  requestsToday: number;
  recentTransactions: AICreditTransactionItem[];
}

export interface AIDocumentItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  subjectId: string | null;
  status?: string;
  storageMode?: AIStorageMode;
  expiresAt?: string | null;
  batchId?: string | null;
  retentionExpiresAt?: string | null;
  createdAt: string;
}

export interface AISubjectOption {
  id: string;
  name: string;
  color: string;
}

export interface AINoteOption {
  id: string;
  title: string;
  category: string;
  subjectId: string | null;
}

export interface AIExamOption {
  id: string;
  title: string;
  examDate: string;
  subjectId: string | null;
}

export interface AIConversationItem {
  id: string;
  subjectId: string | null;
  title: string;
  mode: string;
  lastMessageAt: string;
  createdAt: string;
}

export interface AIMessageItem {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  attachmentIds: string[];
  attachmentNames: string[];
  modelUsed: string;
  operationKey: string;
  intent?: UnifiedAIIntent;
  structuredPayload?: Record<string, unknown> | null;
  creditsCharged: number;
  status: 'COMPLETED' | 'STOPPED' | 'ERROR';
  errorMessage?: string;
  createdAt: string;
}

export interface AIGeneratedMaterialItem {
  id: string;
  subjectId: string | null;
  sourceDocumentId: string | null;
  materialType: 'SUMMARY' | 'FLASHCARDS' | 'HOMEWORK' | 'WHITEBOARD';
  title: string;
  payload: Record<string, unknown>;
  linkedNoteId: string | null;
  createdAt: string;
}

export interface AIFlashcardProgressItem {
  id: string;
  materialId: string;
  cardIndex: number;
  ease: 'EASY' | 'NORMAL' | 'HARD';
  mastered: boolean;
  repetitions: number;
  nextReviewAt: string;
}

export interface AIAssessmentQuestion {
  index: number;
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'FILL_BLANK' | 'ESSAY' | 'PRACTICAL';
  prompt: string;
  options: string[];
  concept: string;
  correctAnswer?: string;
  explanation?: string;
}

export interface AIAssessmentItem {
  id: string;
  subjectId: string | null;
  kind: 'TEST' | 'DIAGNOSTIC';
  title: string;
  topic: string;
  difficulty: string;
  practiceWithSolutions: boolean;
  questionsJson: AIAssessmentQuestion[];
  answersJson: Record<string, string>;
  feedbackJson: Record<
    string,
    { isCorrect: boolean; score: number; feedback: string; correctAnswer: string; explanation: string }
  >;
  scorePercent: number | null;
  weakConcepts: string[];
  recommendations: string;
  status: 'IN_PROGRESS' | 'SUBMITTED';
  completedAt: string | null;
  createdAt: string;
}

export interface AIStudyPlanSession {
  id: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  subjectName: string;
  topic: string;
  technique: string;
  completed: boolean;
  syncedEventId?: string | null;
}

export interface AIStudyPlanItem {
  id: string;
  subjectId: string | null;
  title: string;
  goal: string;
  horizon: string;
  examDate: string | null;
  hoursPerDay: number;
  sessionsJson: AIStudyPlanSession[];
  progressPercent: number;
  createdAt: string;
}

export interface AIOverviewResponse {
  credits: AICreditsOverview;
  usage: {
    monthTotals: { requests: number; inputTokens: number; outputTokens: number; creditsUsed: number };
    byOperation: Array<{ operationKey: string; requests: number; creditsUsed: number }>;
  };
  operations: AIOperationMeta[];
  providersReady: boolean;
  emergencyStop: boolean;
  retentionDays: number;
  subjects: AISubjectOption[];
  notes: AINoteOption[];
  exams: AIExamOption[];
  documents: AIDocumentItem[];
}
