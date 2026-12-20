import { formatINR } from '../normalize.ts';
import type { GeneratedFinding, NormalizedAccount } from '../types.ts';

export function evaluateOverdueFindings(accounts: NormalizedAccount[]): {
  findings: GeneratedFinding[];
  overdueAccounts: number;
  totalOverdueAmount: number | null;
} {
  const overdueList = accounts.filter((acc) => acc.overdueAmount !== null && acc.overdueAmount > 0);
  const findings: GeneratedFinding[] = [];

  if (overdueList.length === 0) {
    const anyKnownOverdueField = accounts.some((a) => a.overdueAmount !== null);
    return {
      findings,
      overdueAccounts: 0,
      totalOverdueAmount: anyKnownOverdueField ? 0 : null,
    };
  }

  const totalOverdue = overdueList.reduce((sum, a) => sum + (a.overdueAmount ?? 0), 0);

  for (const acc of overdueList) {
    findings.push({
      findingType: 'active_overdue_amount',
      severity: 'high',
      title: `Active overdue amount reported on ${acc.lenderName}`,
      description: `An overdue balance of ${formatINR(acc.overdueAmount)} is currently reported on this ${acc.accountType.replace('_', ' ')} account. Verify this balance directly with the lender before deciding on repayment or raising a dispute.`,
      evidence: {
        metric: 'Reported Overdue Amount',
        value: formatINR(acc.overdueAmount),
        balance: acc.outstandingBalance,
        accountIds: acc.id ? [acc.id] : [],
        lenders: [acc.lenderName],
        details: [
          `Account status: ${acc.accountStatus}`,
          acc.emiAmount !== null ? `Reported EMI: ${formatINR(acc.emiAmount)}` : 'EMI not reported',
        ],
      },
      confidence: 0.92,
      sourceFields: ['overdueAmount', 'accountStatus', 'outstandingBalance'],
    });
  }

  return {
    findings,
    overdueAccounts: overdueList.length,
    totalOverdueAmount: totalOverdue,
  };
}
