export type PlanKey = 'FREE' | 'PLUS' | 'PRO';

export type SubscriptionStatus =
  | 'FREE'
  | 'ACTIVE'
  | 'TRIALING'
  | 'PAST_DUE'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'PENDING';

export type BillingInterval = 'NONE' | 'MONTHLY' | 'ANNUAL' | 'ONE_TIME_ANNUAL';

export type PaymentMethodType = 'none' | 'card' | 'bizum' | 'unknown';

export type PaymentStatus =
  | 'PENDING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED';

export interface PlanEntitlementFeatures {
  allowedOperations: string[];
  allowedModelTiers: string[];
  maxFlashcardsPerDeck: number;
  maxAssessmentQuestions: number;
  maxSavedDocuments: number;
  advancedAnalyticsEnabled: boolean;
  priorityFeaturesEnabled: boolean;
  highlights: string[];
}

export interface PlanLimitsView {
  planKey: PlanKey;
  displayName: string;
  monthlyCredits: number;
  dailyRequestLimit: number;
  perMinuteLimit: number;
  maxConcurrentRequests: number;
  maxFileBytes: number;
  maxFilesPerDay: number;
  enabled: boolean;
}

export interface PublicBillingPlan {
  planKey: PlanKey;
  name: string;
  tagline: string;
  description: string;
  badgeLabel: string;
  sortOrder: number;
  isActive: boolean;
  isPublic: boolean;
  purchasable: boolean;
  monthlyPriceCents: number | null;
  annualPriceCents: number | null;
  allowOneTimeAnnualBizum: boolean;
  limits: PlanLimitsView;
  features: PlanEntitlementFeatures;
}

export interface UserSubscriptionView {
  id: string | null;
  planKey: PlanKey;
  effectivePlanKey: PlanKey;
  billingInterval: BillingInterval;
  status: SubscriptionStatus;
  provider: string;
  paymentMethodType: PaymentMethodType;
  hasProviderCustomer: boolean;
  hasProviderSubscription: boolean;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
  endedAt: string | null;
  trialEndsAt: string | null;
  lastPaymentError: string;
}

export interface UserEntitlements {
  effectivePlanKey: PlanKey;
  subscription: UserSubscriptionView;
  limits: PlanLimitsView;
  features: PlanEntitlementFeatures;
  billingEnabled: boolean;
  testMode: boolean;
  bizumEnabled: boolean;
  schemaReady: boolean;
}

export interface StripeConfigDiagnostics {
  activeProvider: string;
  billingEnabled: boolean;
  testMode: boolean;
  stripeEnabled: boolean;
  bizumEnabled: boolean;
  bizumMode: string;
  secretKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  publishableKeyConfigured: boolean;
  isTestKey: boolean;
  modeMismatch: boolean;
  readyForCheckout: boolean;
  legalOwnerVerified: boolean;
  lastWebhookSyncAt: string | null;
  lastWebhookError: string;
}
