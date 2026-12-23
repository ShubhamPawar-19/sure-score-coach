import { isRevolvingAccount } from '../normalize.ts';
import type { GeneratedFinding, NormalizedReport } from '../types.ts';

export function evaluateDataCompleteness(report: NormalizedReport): {
  findings: GeneratedFinding[];
  dataQualityScore: number;
  warnings: string[];
} {
  const warnings: string[] = [...report.dataQualityNotes];
  const findings: GeneratedFinding[] = [];

  let penalty = 0;

  if (report.score === null) {
    warnings.push('Credit score could not be identified in this report.');
    penalty += 15;
  }

  if (report.accounts.length === 0) {
    warnings.push('No credit accounts were extracted. Upload a clearer PDF or enter accounts manually.');
    penalty += 40;
  } else {
    const missingLimits = report.accounts.filter(
      (a) => isRevolvingAccount(a.accountType) && a.accountStatus === 'active' && (a.creditLimit === null || a.creditLimit <= 0)
    ).length;
    if (missingLimits > 0) {
      warnings.push(
        `${missingLimits} active revolving account${missingLimits === 1 ? ' is' : 's are'} missing a credit limit and excluded from utilization math.`
      );
      penalty += Math.min(20, missingLimits * 10);
    }

    const missingBalances = report.accounts.filter((a) => a.outstandingBalance === null).length;
    if (missingBalances > 0) {
      warnings.push(
        `${missingBalances} account${missingBalances === 1 ? ' is' : 's are'} missing an outstanding balance.`
      );
      penalty += Math.min(15, missingBalances * 5);
    }

    const missingDates = report.accounts.filter((a) => !a.openedAt).length;
    if (missingDates > 0) {
      warnings.push(`${missingDates} account${missingDates === 1 ? ' is' : 's are'} missing an opening date.`);
      penalty += Math.min(10, missingDates * 3);
    }
  }

  if (
  report.extractionConfidence !== null &&
  report.extractionConfidence < 0.7
) {
    warnings.push('Extraction confidence is below 70%. Please review and verify every account figure.');
    penalty += 15;
  }

  const dataQualityScore = Math.max(10, Math.min(100, 100 - penalty));

  if (warnings.length > 0 && report.accounts.length > 0) {
    findings.push({
      findingType: 'data_completeness_warning',
      severity: 'info',
      title: 'Some report details need verification',
      description: warnings.join(' '),
      evidence: {
        metric: 'Data Completeness',
        value: `${dataQualityScore}%`,
        details: warnings,
      },
      confidence: 0.9,
      sourceFields: ['extractionConfidence', 'creditLimit', 'outstandingBalance', 'openedAt'],
    });
  }

  return { findings, dataQualityScore, warnings };
}
