import type { AiExplanationPayload, FindingEvidence, NotificationPrefs, PaymentHistoryPayload, SupportingDocumentMeta } from '../db/schema.ts';
import type { AnalysisSummary, ReportComparison } from '../lib/credit/types.ts';

export interface UserRecord {
  id: number;
  uid: string;
  email: string;
  name: string | null;
}

export interface UserProfileRecord {
  id: number;
  userId: number;
  firstName: string | null;
  ageRange: string | null;
  employmentCategory: string | null;
  creditGoals: string[];
  onboardingCompletedAt: string | null;
  isDemoMode: boolean;
  notificationPrefs: NotificationPrefs;
}

export interface ConsentRecord {
  id: number;
  consentType: string;
  granted: boolean;
  version: string;
  grantedAt: string;
  revokedAt: string | null;
}

export interface CreditReportRow {
  id: number;
  userId: number;
  bureau: string;
  reportDate: string | null;
  uploadedFileId: string | null;
  originalFileName: string | null;
  uploadMethod: 'pdf' | 'demo' | 'manual' | string;
  extractionStatus: string;
  extractionConfidence: number | null;
  score: number | null;
  scoreRange: string;
  reportIdentifier: string | null;
  isDemo: boolean;
  dataQualityNotes: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CreditAccountRow {
  id: number;
  reportId: number;
  lenderName: string;
  accountType: string;
  accountStatus: string;
  openedAt: string | null;
  closedAt: string | null;
  creditLimit: number | null;
  sanctionedAmount: number | null;
  outstandingBalance: number | null;
  overdueAmount: number | null;
  emiAmount: number | null;
  lastReportedAt: string | null;
  paymentHistory: PaymentHistoryPayload | null;
  missedPaymentCount: number | null;
  maxDpd: number | null;
  ownershipType: string;
  accountRefMasked: string | null;
}

export interface CreditEnquiryRow {
  id: number;
  reportId: number;
  lenderName: string;
  enquiryType: string;
  accountCategory: string | null;
  enquiryDate: string | null;
}

export interface CreditFindingRow {
  id: number;
  reportId: number;
  findingType: string;
  severity: 'high' | 'medium' | 'low' | 'info' | string;
  title: string;
  description: string;
  evidence: FindingEvidence;
  confidence: number;
  sourceFields: string[];
  aiExplanation: AiExplanationPayload | null;
  status: string;
  createdAt: string;
}

export interface RecommendationRow {
  id: number;
  reportId: number;
  findingId: number | null;
  title: string;
  description: string;
  whyItMatters: string;
  priority: 'high' | 'medium' | 'low' | string;
  category: string;
  difficulty: string;
  estimatedEffort: string;
  expectedOutcome: string;
  limitations: string[];
  completionCriteria: string;
  actionSteps: string[];
  status: 'not_started' | 'in_progress' | 'completed' | 'dismissed' | string;
  isCurrent: boolean;
  dueDate: string | null;
  notes: string | null;
  completionEvidence: string | null;
  completedAt: string | null;
  updatedAt: string;
}

export interface DisputeRow {
  id: number;
  reportId: number | null;
  accountId: number | null;
  lenderName: string;
  disputeType: string;
  description: string;
  supportingDocuments: SupportingDocumentMeta[];
  status: string;
  bureauReferenceUrl: string | null;
  disputeSummary: string | null;
  resolution: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DisputePrefill {
  accountId?: number | null;
  lenderName?: string;
  disputeType?: string;
  description?: string;
}

export interface ReminderRow {
  id: number;
  title: string;
  description: string | null;
  reminderDate: string;
  reminderType: 'payment' | 'action_plan' | 'dispute_followup' | 'report_review' | string;
  status: 'pending' | 'completed' | 'dismissed' | string;
  createdAt: string;
}

export interface SnapshotRow {
  id: number;
  reportId: number;
  score: number | null;
  utilization: number | null;
  activeAccounts: number;
  overdueAccounts: number;
  totalRevolvingLimit: number | null;
  totalRevolvingBalance: number | null;
  recentEnquiries: number;
  isDemo: boolean;
  snapshotDate: string;
}

export interface NotificationRow {
  id: number;
  title: string;
  message: string;
  type: string;
  readAt: string | null;
  createdAt: string;
}

export interface DashboardPayload {
  hasReport: boolean;
  latestReport: CreditReportRow | null;
  reportsCount?: number;
  pendingReviewCount?: number;
  analysis: AnalysisSummary | null;
  findings: CreditFindingRow[];
  accounts?: CreditAccountRow[];
  enquiries?: CreditEnquiryRow[];
  recommendations: RecommendationRow[];
  actionStats: {
    total: number;
    completed: number;
    inProgress: number;
    notStarted: number;
    overdue: number;
    completionPercent: number;
  };
  snapshots: SnapshotRow[];
  disputes: DisputeRow[];
  reminders: ReminderRow[];
  notifications: NotificationRow[];
  recentActivity: Array<{ id: string; type: string; title: string; date: string; detail: string }>;
  comparison: ReportComparison | null;
}

export interface ChannelIntegrationStatus {
  configured: boolean;
  readyToSend: boolean;
  envKey: string;
  message: string;
}

export interface ExternalChannelsStatus {
  email: ChannelIntegrationStatus;
  whatsapp: ChannelIntegrationStatus;
}

export interface RuntimeConfig {
  demoOnlyMode?: boolean;
  maxUploadBytes: number;
  maxUploadLabel: string;
  geminiModel: string;
  storage?: {
    provider: 'local' | 'supabase';
    privateOnly: true;
    configured: boolean;
    bucket?: string;
    ephemeralInProduction?: boolean;
    warning?: string;
    message: string;
  };
  integrations: {
    ai: {
      configured: boolean;
      model: string;
      mode: 'live' | 'deterministic_fallback';
      message: string;
    };
    email: ChannelIntegrationStatus;
    whatsapp: ChannelIntegrationStatus;
  };
}

export type AppRoute =
  | '/'
  | '/credit-health-check'
  | '/about'
  | '/privacy'
  | '/terms'
  | '/dashboard'
  | '/credit-health'
  | '/reports'
  | '/action-plan'
  | '/disputes'
  | '/progress'
  | '/reminders'
  | '/settings';
