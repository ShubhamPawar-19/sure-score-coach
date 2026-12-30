import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface PaymentMonthRecord {
  month: string; // e.g. "2026-10"
  status: string; // e.g. "STD" | "000" | "030" | "060" | "090" | "SMA" | "DBT" | "LSS" | "XXX"
  dpd: number | null;
}

export interface PaymentHistoryPayload {
  months: PaymentMonthRecord[];
  summaryNote?: string;
}

export interface FindingEvidence {
  metric?: string;
  value?: string | number | null;
  limit?: string | number | null;
  balance?: string | number | null;
  utilizationPercent?: number | null;
  band?: string;
  accountIds?: number[];
  lenders?: string[];
  enquiryCount?: number;
  windowDays?: number;
  details?: string[];
}

export interface AiExplanationPayload {
  summary: string;
  whyItMatters: string;
  recommendedActions: string[];
  confidence: 'high' | 'medium' | 'low';
  limitations: string[];
  source: 'gemini' | 'deterministic_fallback';
  generatedAt: string;
}

export interface SupportingDocumentMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface NotificationPrefs {
  inApp: boolean;
  emailDigest: boolean;
  paymentReminders: boolean;
  disputeFollowups: boolean;
}

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    name: text('name'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('users_uid_idx').on(t.uid)]
);

export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  firstName: text('first_name'),
  ageRange: text('age_range'),
  employmentCategory: text('employment_category'),
  creditGoals: jsonb('credit_goals').$type<string[]>().default([]).notNull(),
  onboardingCompletedAt: timestamp('onboarding_completed_at'),
  isDemoMode: boolean('is_demo_mode').default(false).notNull(),
  notificationPrefs: jsonb('notification_prefs')
    .$type<NotificationPrefs>()
    .default({
      inApp: true,
      emailDigest: false,
      paymentReminders: true,
      disputeFollowups: true,
    })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const financialProfiles = pgTable(
  'financial_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),

    // All amounts are whole INR amounts. Null means "not provided".
    monthlyNetIncome: bigint('monthly_net_income', { mode: 'number' }),
    monthlyEssentialExpenses: bigint('monthly_essential_expenses', { mode: 'number' }),
    monthlyLoanEmis: bigint('monthly_loan_emis', { mode: 'number' }),
    monthlyCreditCardMinimums: bigint('monthly_credit_card_minimums', { mode: 'number' }),
    monthlyOtherMandatoryPayments: bigint('monthly_other_mandatory_payments', { mode: 'number' }),
    emergencySavings: bigint('emergency_savings', { mode: 'number' }),
    monthlySafetyReserve: bigint('monthly_safety_reserve', { mode: 'number' }),

    incomeType: text('income_type'), // salaried | self_employed | variable | other
    incomeStability: text('income_stability'), // stable | variable | seasonal

    currency: text('currency').default('INR').notNull(),
    lastReviewedAt: timestamp('last_reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('financial_profiles_user_idx').on(t.userId)]
);

export const creditReports = pgTable(
  'credit_reports',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    bureau: text('bureau').notNull(), // CIBIL | Experian | CRIF | Equifax | Unknown
    reportDate: text('report_date'), // YYYY-MM-DD; null when unavailable
    uploadedFileId: text('uploaded_file_id'),
    originalFileName: text('original_file_name'),
    fileHash: text('file_hash'),
    uploadMethod: text('upload_method').notNull(), // pdf | demo | manual
    extractionStatus: text('extraction_status').notNull(), // uploaded | processing | review_required | completed | failed
    extractionConfidence: real('extraction_confidence'),
    score: integer('score'),
    scoreRange: text('score_range').default('300-900').notNull(),
    reportIdentifier: text('report_identifier'),
    isDemo: boolean('is_demo').default(false).notNull(),
    dataQualityNotes: jsonb('data_quality_notes').$type<string[]>().default([]).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('reports_user_idx').on(t.userId)]
);

export const creditAccounts = pgTable(
  'credit_accounts',
  {
    id: serial('id').primaryKey(),
    reportId: integer('report_id')
      .references(() => creditReports.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    lenderName: text('lender_name').notNull(),
    accountType: text('account_type').notNull(), // credit_card | personal_loan | home_loan | auto_loan | education_loan | consumer_loan | overdraft | other
    accountStatus: text('account_status').notNull(), // active | closed | settled | written_off | suit_filed | unknown
    openedAt: text('opened_at'),
    closedAt: text('closed_at'),
    creditLimit: bigint('credit_limit', { mode: 'number' }),
    sanctionedAmount: bigint('sanctioned_amount', { mode: 'number' }),
    outstandingBalance: bigint('outstanding_balance', { mode: 'number' }),
    overdueAmount: bigint('overdue_amount', { mode: 'number' }),
    emiAmount: bigint('emi_amount', { mode: 'number' }),
    lastReportedAt: text('last_reported_at'),
    paymentHistory: jsonb('payment_history').$type<PaymentHistoryPayload | null>(),
    missedPaymentCount: integer('missed_payment_count'),
    maxDpd: integer('max_dpd'),
    ownershipType: text('ownership_type').default('individual').notNull(),
    accountRefMasked: text('account_ref_masked'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('accounts_report_idx').on(t.reportId), index('accounts_user_idx').on(t.userId)]
);

export const creditEnquiries = pgTable(
  'credit_enquiries',
  {
    id: serial('id').primaryKey(),
    reportId: integer('report_id')
      .references(() => creditReports.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    lenderName: text('lender_name').notNull(),
    enquiryType: text('enquiry_type').default('hard').notNull(), // hard | soft | unknown
    accountCategory: text('account_category'),
    enquiryDate: text('enquiry_date'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('enquiries_report_idx').on(t.reportId)]
);

export const creditFindings = pgTable(
  'credit_findings',
  {
    id: serial('id').primaryKey(),
    reportId: integer('report_id')
      .references(() => creditReports.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    findingType: text('finding_type').notNull(),
    severity: text('severity').notNull(), // high | medium | low | info
    title: text('title').notNull(),
    description: text('description').notNull(),
    evidence: jsonb('evidence').$type<FindingEvidence>().notNull(),
    confidence: real('confidence').notNull(),
    sourceFields: jsonb('source_fields').$type<string[]>().default([]).notNull(),
    aiExplanation: jsonb('ai_explanation').$type<AiExplanationPayload | null>(),
    status: text('status').default('open').notNull(), // open | acknowledged | resolved | dismissed
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('findings_report_idx').on(t.reportId), index('findings_user_idx').on(t.userId)]
);

export const recommendations = pgTable(
  'recommendations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reportId: integer('report_id')
      .references(() => creditReports.id, { onDelete: 'cascade' })
      .notNull(),
    findingId: integer('finding_id').references(() => creditFindings.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    whyItMatters: text('why_it_matters').notNull(),
    priority: text('priority').notNull(), // high | medium | low
    category: text('category').notNull(),
    difficulty: text('difficulty').default('moderate').notNull(), // easy | moderate | challenging
    estimatedEffort: text('estimated_effort').notNull(),
    expectedOutcome: text('expected_outcome').notNull(),
    limitations: jsonb('limitations').$type<string[]>().default([]).notNull(),
    completionCriteria: text('completion_criteria').notNull(),
    actionSteps: jsonb('action_steps').$type<string[]>().default([]).notNull(),
    status: text('status').default('not_started').notNull(), // not_started | in_progress | completed | dismissed
    isCurrent: boolean('is_current').default(true).notNull(),
    dueDate: text('due_date'),
    notes: text('notes'),
    completionEvidence: text('completion_evidence'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('recommendations_user_idx').on(t.userId), index('recommendations_report_idx').on(t.reportId)]
);

export const userActions = pgTable(
  'user_actions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    recommendationId: integer('recommendation_id').references(() => recommendations.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    status: text('status').default('not_started').notNull(),
    dueDate: text('due_date'),
    completedAt: timestamp('completed_at'),
    completionEvidence: text('completion_evidence'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('actions_user_idx').on(t.userId)]
);

export const disputes = pgTable(
  'disputes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reportId: integer('report_id').references(() => creditReports.id, { onDelete: 'set null' }),
    accountId: integer('account_id').references(() => creditAccounts.id, { onDelete: 'set null' }),
    lenderName: text('lender_name').notNull(),
    disputeType: text('dispute_type').notNull(),
    description: text('description').notNull(),
    supportingDocuments: jsonb('supporting_documents')
      .$type<SupportingDocumentMeta[]>()
      .default([])
      .notNull(),
    status: text('status').default('draft').notNull(),
    bureauReferenceUrl: text('bureau_reference_url'),
    disputeSummary: text('dispute_summary'),
    resolution: text('resolution'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('disputes_user_idx').on(t.userId)]
);

export const reminders = pgTable(
  'reminders',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description'),
    reminderDate: text('reminder_date').notNull(), // YYYY-MM-DD
    reminderType: text('reminder_type').notNull(), // payment | action_plan | dispute_followup | report_review
    status: text('status').default('pending').notNull(), // pending | completed | dismissed
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('reminders_user_idx').on(t.userId)]
);

export const creditProgressSnapshots = pgTable(
  'credit_progress_snapshots',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reportId: integer('report_id')
      .references(() => creditReports.id, { onDelete: 'cascade' })
      .notNull(),
    score: integer('score'),
    utilization: real('utilization'),
    activeAccounts: integer('active_accounts').default(0).notNull(),
    overdueAccounts: integer('overdue_accounts').default(0).notNull(),
    totalRevolvingLimit: bigint('total_revolving_limit', { mode: 'number' }),
    totalRevolvingBalance: bigint('total_revolving_balance', { mode: 'number' }),
    recentEnquiries: integer('recent_enquiries').default(0).notNull(),
    isDemo: boolean('is_demo').default(false).notNull(),
    snapshotDate: text('snapshot_date').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('snapshots_user_idx').on(t.userId)]
);

export const consentRecords = pgTable(
  'consent_records',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    consentType: text('consent_type').notNull(),
    granted: boolean('granted').notNull(),
    version: text('version').notNull(),
    grantedAt: timestamp('granted_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
  },
  (t) => [index('consent_user_idx').on(t.userId)]
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    type: text('type').default('info').notNull(),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('notifications_user_idx').on(t.userId)]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('audit_user_idx').on(t.userId)]
);

export const assessmentEvents = pgTable('assessment_events', {
  id: serial('id').primaryKey(),
  sessionId: text('session_id').notNull(),
  eventName: text('event_name').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
