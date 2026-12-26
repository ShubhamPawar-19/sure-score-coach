
import { evaluateAccountStatusFindings } from './rules/account-status.ts';
import { evaluateDataCompleteness } from './rules/data-completeness.ts';
import { evaluateEnquiryFindings } from './rules/enquiries.ts';
import { evaluateOverdueFindings } from './rules/overdue.ts';
import { evaluatePaymentHistoryFindings } from './rules/payment-history.ts';
import { evaluatePotentialErrors } from './rules/report-errors.ts';
import {
  calculateUtilization,
  evaluateUtilizationFindings,
} from './rules/utilization.ts';
import { generateRecommendationsFromFindings } from './recommendations/generate.ts';
import type {
  AnalysisSummary,
  GeneratedFinding,
  NormalizedReport,
} from './types.ts';

export interface RecommendationAffordability {
  status: 'available' | 'incomplete';
  affordableExtraRepayment: number | null;
}

const SEVERITY_ORDER: Record<string, number> = {
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

export function analyzeCreditReport(
  report: NormalizedReport,
  affordability?: RecommendationAffordability
): AnalysisSummary {
  const utilization = calculateUtilization(report.accounts);
  const utilizationFindings = evaluateUtilizationFindings(utilization);
  const overdueResult = evaluateOverdueFindings(report.accounts);
  const paymentResult = evaluatePaymentHistoryFindings(report.accounts);
  const enquiryResult = evaluateEnquiryFindings(
    report.enquiries,
    report.reportDate
  );
  const statusResult = evaluateAccountStatusFindings(report.accounts);
  const errorFindings = evaluatePotentialErrors(report.accounts);
  const completeness = evaluateDataCompleteness(report);

  const allFindings: GeneratedFinding[] = [
    ...overdueResult.findings,
    ...utilizationFindings,
    ...paymentResult.findings,
    ...statusResult.findings,
    ...errorFindings,
    ...enquiryResult.findings,
    ...completeness.findings,
  ].sort(
    (a, b) =>
      (SEVERITY_ORDER[b.severity] ?? 0) -
      (SEVERITY_ORDER[a.severity] ?? 0)
  );

  const recommendations = generateRecommendationsFromFindings(
    allFindings,
    completeness.dataQualityScore,
    utilization,
    affordability
  );

  return {
    score: report.score,
    bureau: report.bureau,
    reportDate: report.reportDate,
    utilization,
    activeAccounts: statusResult.activeAccounts,
    closedAccounts: statusResult.closedAccounts,
    overdueAccounts: overdueResult.overdueAccounts,
    totalOverdueAmount: overdueResult.totalOverdueAmount,
    historicalLateAccounts: paymentResult.historicalLateAccounts,
    settledOrWrittenOffAccounts: statusResult.settledOrWrittenOffAccounts,
    recentEnquiries90d: enquiryResult.recentEnquiries90d,
    totalEnquiries: report.enquiries.length,
    dataQualityScore: completeness.dataQualityScore,
    dataWarnings: completeness.warnings,
    findings: allFindings,
    recommendations,
  };
}
