export type RecruitmentRole = 'MODERATOR' | 'ADMIN';

export type QuestionType =
  | 'SINGLE_CHOICE'
  | 'MULTIPLE_CHOICE'
  | 'TRUE_FALSE'
  | 'OPEN_TEXT'
  | 'CASE_STUDY'
  | 'SIMULATED_SCENARIO';

export type QuestionDifficulty = 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';

export interface EligibilityCheck {
  key: string;
  label: string;
  met: boolean;
  detail: string;
}

export interface RoleEligibility {
  targetRole: RecruitmentRole;
  enabled: boolean;
  eligible: boolean;
  blockingReasons: string[];
  checks: EligibilityCheck[];
}

export interface SnapshotQuestion {
  questionId: string;
  orderIndex: number;
  categoryId: string;
  categoryName: string;
  questionType: QuestionType;
  difficulty: QuestionDifficulty;
  prompt: string;
  scenarioContext: string;
  options: Array<{ id: string; text: string }>;
  points: number;
}

export interface CandidateAnswerItem {
  questionId: string;
  questionOrder: number;
  selectedOptionIds: string[];
  textAnswer: string;
  isFlagged: boolean;
  isCorrect?: boolean | null;
  pointsEarned?: number;
  maxPoints?: number;
  gradingStatus?: 'PENDING' | 'AUTO_GRADED' | 'MANUALLY_GRADED';
  reviewerFeedback?: string;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  earned: number;
  max: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  pendingCount: number;
}

export interface CandidateAttempt {
  id: string;
  applicationId: string;
  examId: string;
  examTitle: string;
  passingScorePercent: number;
  durationMinutes: number;
  targetRole: RecruitmentRole;
  attemptNumber: number;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_EXPIRED' | 'GRADED';
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  timeSpentSeconds: number;
  remainingSeconds: number;
  questionSnapshot: SnapshotQuestion[];
  answers: CandidateAnswerItem[];
  objectiveScore?: number;
  objectiveMaxScore?: number;
  manualScore?: number;
  manualMaxScore?: number;
  totalScore?: number;
  maxScore?: number;
  percentage?: number;
  evaluationStatus?: 'NOT_STARTED' | 'PENDING_MANUAL_REVIEW' | 'PARTIALLY_GRADED' | 'COMPLETED';
  passedThreshold?: boolean;
  categoryBreakdown?: CategoryBreakdownItem[];
  correctCount?: number;
  incorrectCount?: number;
  pendingManualCount?: number;
}

export interface CandidateApplication {
  id: string;
  userId: string;
  applicantUsername: string;
  targetRole: RecruitmentRole;
  status:
    | 'DRAFT'
    | 'SUBMITTED'
    | 'EXAM_PENDING'
    | 'EXAM_IN_PROGRESS'
    | 'UNDER_REVIEW'
    | 'INTERVIEW_REQUESTED'
    | 'APPROVED'
    | 'REJECTED'
    | 'WITHDRAWN';
  motivation: string;
  priorExperience: string;
  availability: string;
  platformKnowledge: string;
  handledSituations: string;
  readinessReasons: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  publicResolutionNote: string;
  assignedRoleAt: string | null;
  createdAt: string;
  updatedAt: string;
  timeline: Array<{
    id: string;
    decisionType: string;
    newStatus: string | null;
    message: string;
    createdAt: string;
  }>;
}

export interface AvailableExamSummary {
  id: string;
  title: string;
  description: string;
  targetRole: RecruitmentRole;
  questionCount: number;
  durationMinutes: number;
  passingScorePercent: number;
  maxAttempts: number;
  instructions: string;
}

export interface StaffTrainingModuleItem {
  id: string;
  slug: string;
  targetRole: 'MODERATOR' | 'ADMIN';
  title: string;
  summary: string;
  contentMarkdown: string;
  keyPoints: string[];
  practicalCases: Array<{ scenario: string; expectedAction: string }>;
  estimatedMinutes: number;
  displayOrder: number;
  progressStatus: 'NOT_STARTED' | 'STARTED' | 'COMPLETED';
  completedAt: string | null;
}

export interface RecruitmentPortalPayload {
  settings: {
    recruitmentEnabled: boolean;
    moderatorApplicationsEnabled: boolean;
    adminApplicationsEnabled: boolean;
    minAccountAgeDaysModerator: number;
    minAccountAgeDaysAdmin: number;
    minLevelModerator: number;
    minLevelAdmin: number;
    requireOnboardingCompleted: boolean;
    requireEmailVerified: boolean;
    cooldownDaysAfterRejection: number;
    extraRequirementsNote: string;
  };
  eligibility: {
    MODERATOR: RoleEligibility;
    ADMIN: RoleEligibility;
  };
  staffAccess: {
    canAccessPanel: boolean;
    isFullAdmin: boolean;
    canViewApplications: boolean;
    canGradeAttempts: boolean;
  };
  applications: CandidateApplication[];
  availableExams: AvailableExamSummary[];
  attempts: CandidateAttempt[];
  staffTraining?: {
    migration0015Applied: boolean;
    canAccessAdminTraining: boolean;
    modules: StaffTrainingModuleItem[];
    summary: {
      moderatorTotal: number;
      moderatorCompleted: number;
      adminTotal: number;
      adminCompleted: number;
    };
  };
}

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  SINGLE_CHOICE: 'Tipo test',
  MULTIPLE_CHOICE: 'Selección múltiple',
  TRUE_FALSE: 'Verdadero o falso',
  OPEN_TEXT: 'Pregunta de desarrollo',
  CASE_STUDY: 'Caso práctico',
  SIMULATED_SCENARIO: 'Situación real simulada',
};

export const DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = {
  BASIC: 'Básica',
  INTERMEDIATE: 'Intermedia',
  ADVANCED: 'Avanzada',
};

export const APPLICATION_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Borrador guardado',
  SUBMITTED: 'Enviada',
  EXAM_PENDING: 'Examen pendiente',
  EXAM_IN_PROGRESS: 'Examen en curso',
  UNDER_REVIEW: 'En revisión administrativa',
  INTERVIEW_REQUESTED: 'Entrevista / revisión solicitada',
  APPROVED: 'Aprobada',
  REJECTED: 'No seleccionada',
  WITHDRAWN: 'Retirada',
};
