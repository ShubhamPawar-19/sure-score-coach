export type BureauName = 'CIBIL' | 'Experian' | 'CRIF' | 'Equifax' | 'Unknown';

export type AccountType =
  | 'credit_card'
  | 'personal_loan'
  | 'home_loan'
  | 'auto_loan'
  | 'education_loan'
  | 'consumer_loan'
  | 'overdraft'
  | 'other';

export type AccountStatus =
  | 'active'
  | 'closed'
  | 'settled'
  | 'written_off'
  | 'suit_filed'
  | 'unknown';

export type OwnershipType = 'individual' | 'joint' | 'guarantor' | 'unknown';

export type FindingSeverity = 'high' | 'medium' | 'low' | 'info';

export type PriorityLevel = 'high' | 'medium' | 'low';

export interface PaymentMonth {
  month: string; // YYYY-MM
  status: string; // STD, 000, 030, 060, 090, SMA, DBT, LSS, XXX
  dpd: number | null;
}

export interface NormalizedAccount {
  id?: number;
  lenderName: string;
  accountType: AccountType;
  accountStatus: AccountStatus;
  openedAt: string | null;
  closedAt: string | null;
  creditLimit: number | null;
  sanctionedAmount: number | null;
  outstandingBalance: number | null;
  overdueAmount: number | null;
  emiAmount: number | null;
  lastReportedAt: string | null;
  paymentHistory: { months: PaymentMonth[]; summaryNote?: string } | null;
  missedPaymentCount: number | null;
  maxDpd: number | null;
  ownershipType: OwnershipType;
  accountRefMasked: string | null;
}

export interface NormalizedEnquiry {
  id?: number;
  lenderName: string;
  enquiryType: 'hard' | 'soft' | 'unknown';
  accountCategory: string | null;
  enquiryDate: string | null;
}

export interface NormalizedReport {
  id?: number;
  bureau: BureauName;
  reportDate: string | null; // YYYY-MM-DD; null when unavailable
  score: number | null;
  scoreRange: string;
  reportIdentifier: string | null;
  extractionConfidence: number | null;
  accounts: NormalizedAccount[];
  enquiries: NormalizedEnquiry[];
  dataQualityNotes: string[];
  isDemo?: boolean;
}

export interface UtilizationMetrics {
  totalRevolvingLimit: number | null;
  totalRevolvingBalance: number | null;
  aggregateUtilization: number | null; // 0..100+
  band: 'lower' | 'moderate' | 'elevated' | 'high' | 'unknown';
  accountsAnalyzed: number;
  accountsMissingLimit: number;
  accountsMissingBalance: number;
  perAccount: Array<{
    accountId?: number;
    lenderName: string;
    accountType: AccountType;
    creditLimit: number | null;
    outstandingBalance: number | null;
    utilization: number | null;
    band: 'lower' | 'moderate' | 'elevated' | 'high' | 'unknown';
  }>;
}

export interface GeneratedFinding {
  findingType: string;
  severity: FindingSeverity;
  title: string;
  description: string;
  evidence: {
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
  };
  confidence: number; // 0..1
  sourceFields: string[];
}

export interface GeneratedRecommendation {
  findingIndex: number | null;
  findingType: string | null;
  title: string;
  description: string;
  whyItMatters: string;
  priority: PriorityLevel;
  category:
    | 'utilization'
    | 'payment_history'
    | 'overdue'
    | 'enquiries'
    | 'account_status'
    | 'report_accuracy'
    | 'data_quality'
    | 'monitoring';
  difficulty: 'easy' | 'moderate' | 'challenging';
  estimatedEffort: string;
  expectedOutcome: string;
  limitations: string[];
  completionCriteria: string;
  actionSteps: string[];
}

export interface AnalysisSummary {
  score: number | null;
  bureau: BureauName;
  reportDate: string | null;
  utilization: UtilizationMetrics;
  activeAccounts: number;
  closedAccounts: number;
  overdueAccounts: number;
  totalOverdueAmount: number | null;
  historicalLateAccounts: number;
  settledOrWrittenOffAccounts: number;
  recentEnquiries90d: number;
  totalEnquiries: number;
  dataQualityScore: number; // 0..100 informational completeness score
  dataWarnings: string[];
  findings: GeneratedFinding[];
  recommendations: GeneratedRecommendation[];
}

export interface ReportComparison {
  previousReportDate: string | null;
  latestReportDate: string | null;
  scoreChange: number | null;
  utilizationChange: number | null;
  overdueAccountChange: number;
  overdueAmountChange: number | null;
  addedAccounts: Array<{ lenderName: string; accountType: string; accountStatus: string }>;
  removedAccounts: Array<{ lenderName: string; accountType: string; accountStatus: string }>;
  changedBalances: Array<{
    lenderName: string;
    accountType: string;
    previousBalance: number | null;
    latestBalance: number | null;
    delta: number | null;
  }>;
  changedStatuses: Array<{
    lenderName: string;
    accountType: string;
    previousStatus: string;
    latestStatus: string;
  }>;
  newEnquiriesCount: number;
  observations: string[];
}
