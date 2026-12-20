import { formatINR } from '../normalize.ts';
import type { GeneratedFinding, NormalizedAccount } from '../types.ts';

export function evaluatePotentialErrors(accounts: NormalizedAccount[]): GeneratedFinding[] {
  const findings: GeneratedFinding[] = [];

  // 1. Potential duplicate accounts (same lender + same type + matching opening date or balance)
  const seen = new Map<string, NormalizedAccount[]>();
  for (const acc of accounts) {
    const key = `${acc.lenderName.toLowerCase().trim()}|${acc.accountType}|${acc.openedAt ?? 'unknown'}`;
    const list = seen.get(key) ?? [];
    list.push(acc);
    seen.set(key, list);
  }
  for (const [, group] of seen.entries()) {
    if (group.length > 1) {
      findings.push({
        findingType: 'potential_duplicate_account',
        severity: 'medium',
        title: `Possible duplicate entry for ${group[0].lenderName}`,
        description: `Two or more entries share the same lender, account type (${group[0].accountType.replace('_', ' ')}), and opening date. This may be a reporting duplication or two genuinely separate facilities — please verify against your lender statements.`,
        evidence: {
          metric: 'Potential Duplicate',
          value: `${group.length} matching entries`,
          accountIds: group.map((g) => g.id).filter((id): id is number => id !== undefined),
          lenders: [group[0].lenderName],
          details: [
            `Account type: ${group[0].accountType.replace('_', ' ')}`,
            `Opened on: ${group[0].openedAt ?? 'Unknown'}`,
          ],
        },
        confidence: 0.72,
        sourceFields: ['lenderName', 'accountType', 'openedAt'],
      });
    }
  }

  // 2. Closed account still showing non-zero balance or overdue
  for (const acc of accounts) {
    if (
      acc.accountStatus === 'closed' &&
      ((acc.outstandingBalance !== null && acc.outstandingBalance > 0) ||
        (acc.overdueAmount !== null && acc.overdueAmount > 0))
    ) {
      const flaggedAmount =
        acc.outstandingBalance !== null && acc.outstandingBalance > 0
          ? acc.outstandingBalance
          : acc.overdueAmount;
      findings.push({
        findingType: 'inconsistent_closed_balance',
        severity: 'medium',
        title: `Closed account shows remaining balance on ${acc.lenderName}`,
        description: `This account is marked "Closed", yet the extracted report shows a non-zero balance (${formatINR(flaggedAmount)}) or overdue amount. This is a potential reporting discrepancy that warrants checking your closure letter and latest statement.`,
        evidence: {
          metric: 'Status / Balance Mismatch',
          value: formatINR(flaggedAmount),
          balance: acc.outstandingBalance,
          accountIds: acc.id ? [acc.id] : [],
          lenders: [acc.lenderName],
          details: [
            'Reported status: closed',
            `Reported balance: ${formatINR(acc.outstandingBalance)}`,
            acc.closedAt ? `Closure date: ${acc.closedAt}` : 'Closure date not reported',
          ],
        },
        confidence: 0.8,
        sourceFields: ['accountStatus', 'outstandingBalance', 'overdueAmount'],
      });
    }

    // 3. Active account with closedAt date or zero balance requiring closure verification
    if (
      acc.accountStatus === 'active' &&
      acc.closedAt !== null
    ) {
      findings.push({
        findingType: 'closure_status_verification',
        severity: 'medium',
        title: `Verify closure status on ${acc.lenderName}`,
        description: `This account is listed as "Active" but includes a closure date (${acc.closedAt}). If you closed this facility, you may need to verify with the lender and submit a bureau update request with your No Objection / closure certificate.`,
        evidence: {
          metric: 'Closure Date Verification',
          value: acc.closedAt,
          accountIds: acc.id ? [acc.id] : [],
          lenders: [acc.lenderName],
          details: ['Reported status: active', `Closure date present: ${acc.closedAt}`],
        },
        confidence: 0.84,
        sourceFields: ['accountStatus', 'closedAt'],
      });
    }

    // 4. Loan where outstanding exceeds sanctioned amount significantly
    if (
      acc.sanctionedAmount !== null &&
      acc.sanctionedAmount > 0 &&
      acc.outstandingBalance !== null &&
      acc.outstandingBalance > acc.sanctionedAmount * 1.15 &&
      acc.accountType !== 'credit_card'
    ) {
      findings.push({
        findingType: 'balance_exceeds_sanctioned',
        severity: 'medium',
        title: `Balance exceeds sanctioned amount on ${acc.lenderName}`,
        description: `The reported balance (${formatINR(acc.outstandingBalance)}) exceeds the sanctioned amount (${formatINR(acc.sanctionedAmount)}) by more than 15%. Accrued interest, fees, or a data entry error could explain this — confirm with your lender statement.`,
        evidence: {
          metric: 'Balance vs Sanctioned',
          value: `${formatINR(acc.outstandingBalance)} / ${formatINR(acc.sanctionedAmount)}`,
          balance: acc.outstandingBalance,
          limit: acc.sanctionedAmount,
          accountIds: acc.id ? [acc.id] : [],
          lenders: [acc.lenderName],
          details: [
            `Sanctioned amount: ${formatINR(acc.sanctionedAmount)}`,
            `Reported balance: ${formatINR(acc.outstandingBalance)}`,
          ],
        },
        confidence: 0.78,
        sourceFields: ['sanctionedAmount', 'outstandingBalance'],
      });
    }
  }

  return findings;
}
