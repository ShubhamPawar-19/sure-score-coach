import { z } from 'zod';

export const onboardingSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  ageRange: z.enum(['18-24', '25-34', '35-44', '45-54', '55+']).optional().nullable(),
  employmentCategory: z
    .enum(['salaried', 'self_employed', 'student', 'freelancer', 'other'])
    .optional()
    .nullable(),
  creditGoals: z.array(z.string().min(1).max(80)).min(1).max(5),
  consentDataProcessing: z.boolean().refine((v) => v === true, {
    message: 'Consent is required to process your credit profile.',
  }),
  consentAiExplanations: z.boolean().default(false),
  consentAnalytics: z.boolean().default(false),
});

export const paymentMonthSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  status: z.string().trim().min(1).max(16),
  dpd: z.number().int().min(0).max(999).nullable(),
});

export const manualAccountSchema = z.object({
  lenderName: z.string().trim().min(2).max(80),
  accountType: z.enum([
    'credit_card',
    'personal_loan',
    'home_loan',
    'auto_loan',
    'education_loan',
    'consumer_loan',
    'overdraft',
    'other',
  ]),
  accountStatus: z.enum(['active', 'closed', 'settled', 'written_off', 'suit_filed', 'unknown']),
  openedAt: z.string().trim().optional().nullable(),
  closedAt: z.string().trim().optional().nullable(),
  lastReportedAt: z.string().trim().optional().nullable(),
  creditLimit: z.number().int().min(0).max(1_000_000_000).optional().nullable(),
  sanctionedAmount: z.number().int().min(0).max(1_000_000_000).optional().nullable(),
  outstandingBalance: z.number().int().min(0).max(1_000_000_000).optional().nullable(),
  overdueAmount: z.number().int().min(0).max(1_000_000_000).optional().nullable(),
  emiAmount: z.number().int().min(0).max(100_000_000).optional().nullable(),
  paymentHistory: z
    .object({
      months: z.array(paymentMonthSchema).max(60),
      summaryNote: z.string().trim().max(300).optional(),
    })
    .optional()
    .nullable(),
  missedPaymentCount: z.number().int().min(0).max(120).optional().nullable(),
  maxDpd: z.number().int().min(0).max(999).optional().nullable(),
  ownershipType: z.enum(['individual', 'joint', 'guarantor', 'unknown']).default('individual'),
  accountRefMasked: z.string().trim().max(40).optional().nullable(),
});

export const manualEnquirySchema = z.object({
  lenderName: z.string().trim().min(2).max(80),
  enquiryType: z.enum(['hard', 'soft', 'unknown']).default('hard'),
  accountCategory: z.string().trim().max(60).optional().nullable(),
  enquiryDate: z.string().trim().optional().nullable(),
});

export const manualReportSchema = z.object({
  bureau: z.enum(['CIBIL', 'Experian', 'CRIF', 'Equifax', 'Unknown']).default('CIBIL'),
  reportDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  score: z.number().int().min(300).max(900).optional().nullable(),
  scoreRange: z.string().default('300-900'),
  accounts: z.array(manualAccountSchema).min(1).max(50),
  enquiries: z.array(manualEnquirySchema).max(50).default([]),
});

export const recommendationPatchSchema = z.object({
  status: z.enum(['not_started', 'in_progress', 'completed', 'dismissed']).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  completionEvidence: z.string().max(1000).optional().nullable(),
});

export const disputeCreateSchema = z.object({
  reportId: z.number().int().positive().optional().nullable(),
  accountId: z.number().int().positive().optional().nullable(),
  lenderName: z.string().trim().min(2).max(80),
  disputeType: z.enum([
    'incorrect_balance',
    'incorrect_overdue',
    'unrecognized_account',
    'incorrect_payment_history',
    'duplicate_account',
    'incorrect_status',
    'incorrect_personal_info',
    'other',
  ]),
  description: z.string().trim().min(10).max(2000),
  status: z
    .enum([
      'draft',
      'ready_to_submit',
      'submitted_externally',
      'under_review',
      'resolved',
      'rejected',
      'needs_additional_info',
    ])
    .optional(),
});

export const disputePatchSchema = z.object({
  status: z
    .enum([
      'draft',
      'ready_to_submit',
      'submitted_externally',
      'under_review',
      'resolved',
      'rejected',
      'needs_additional_info',
    ])
    .optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  resolution: z.string().trim().max(1000).optional().nullable(),
});

export const reminderCreateSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  reminderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reminderType: z.enum(['payment', 'action_plan', 'dispute_followup', 'report_review']),
});

export const reminderPatchSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  reminderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reminderType: z.enum(['payment', 'action_plan', 'dispute_followup', 'report_review']).optional(),
  status: z.enum(['pending', 'completed', 'dismissed']).optional(),
});

export const reminderSendSchema = z.object({
  channel: z.enum(['email', 'whatsapp']),
  recipient: z.string().trim().max(160).optional(),
});

export const profilePatchSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  employmentCategory: z
    .enum(['salaried', 'self_employed', 'student', 'freelancer', 'other'])
    .optional()
    .nullable(),
  creditGoals: z.array(z.string().trim().min(1).max(80)).max(5).optional(),
  notificationPrefs: z
    .object({
      inApp: z.boolean(),
      emailDigest: z.boolean(),
      paymentReminders: z.boolean(),
      disputeFollowups: z.boolean(),
    })
    .optional(),
});

const financialAmountSchema = z
  .number()
  .int()
  .min(0)
  .max(1_000_000_000_000)
  .nullable()
  .optional();

export const financialProfileUpsertSchema = z
  .object({
    monthlyNetIncome: financialAmountSchema,
    monthlyEssentialExpenses: financialAmountSchema,
    monthlyLoanEmis: financialAmountSchema,
    monthlyCreditCardMinimums: financialAmountSchema,
    monthlyOtherMandatoryPayments: financialAmountSchema,
    emergencySavings: financialAmountSchema,
    monthlySafetyReserve: financialAmountSchema,

    incomeType: z
      .enum(['salaried', 'self_employed', 'variable', 'other'])
      .nullable()
      .optional(),

    incomeStability: z
      .enum(['stable', 'variable', 'seasonal'])
      .nullable()
      .optional(),

    currency: z.literal('INR').optional(),
  })
  .strict()
  .refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    { message: 'Provide at least one financial profile field.' }
  );
export const creditHealthCheckSchema = z.object({
  sessionId: z.string().min(4).max(80).default('anon'),
  approximateScore: z.enum(['below_600', '600_679', '680_749', '750_plus', 'unsure']),
  activeCards: z.enum(['0', '1', '2_3', '4_plus']),
  mainConcern: z.enum([
    'high_utilization',
    'missed_payments',
    'possible_error',
    'many_enquiries',
    'general_improvement',
  ]),
  hasMissedPayments: z.enum(['yes_recent', 'yes_past', 'no', 'unsure']),
  knowsUtilization: z.enum(['under_30', '30_to_50', 'over_50', 'unsure']),
});
