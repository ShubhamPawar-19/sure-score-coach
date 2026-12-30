import type { GeneratedFinding, NormalizedAccount } from '../types.ts';

export function evaluatePaymentHistoryFindings(accounts: NormalizedAccount[]): {
  findings: GeneratedFinding[];
  historicalLateAccounts: number;
} {
  const findings: GeneratedFinding[] = [];
  const lateAccounts: NormalizedAccount[] = [];
  const unknownPaymentAccounts: NormalizedAccount[] = [];

  for (const acc of accounts) {
    const hasCurrentOverdue = acc.overdueAmount !== null && acc.overdueAmount > 0;
    const missed = acc.missedPaymentCount;
    const maxDpd = acc.maxDpd;

    if ((missed ?? 0) > 0 || (maxDpd ?? 0) > 0) {
      lateAccounts.push(acc);

      if (!hasCurrentOverdue) {
        findings.push({
          findingType: 'historical_missed_payment',
          severity: (missed ?? 0) >= 2 || (maxDpd ?? 0) >= 60 ? 'high' : 'medium',
          title: `Historical late payment reported on ${acc.lenderName}`,
          description: `This account shows ${(missed ?? 0) > 0 ? `${missed} reported late payment${missed === 1 ? '' : 's'}` : 'a past delay'}${(maxDpd ?? 0) > 0 ? ` (peak ${maxDpd} days past due)` : ''}, while current overdue balance is reported as cleared or zero. Note that paying current balances on time helps build future history, but does not automatically erase accurate historical late-payment entries.`,
          evidence: {
            metric: 'Historical Payment Irregularity',
            value: (missed ?? 0) > 0 ? `${missed} late month(s)` : `${maxDpd} DPD peak`,
            accountIds: acc.id ? [acc.id] : [],
            lenders: [acc.lenderName],
            details: [
              `Account status: ${acc.accountStatus}`,
              `Current overdue reported: ${acc.overdueAmount === null ? 'Unknown' : `₹${acc.overdueAmount}`}`,
              (maxDpd ?? 0) > 0
                ? `Maximum reported days past due: ${maxDpd}`
                : 'No numeric DPD provided',
            ],
          },
          confidence: 0.88,
          sourceFields: ['paymentHistory', 'missedPaymentCount', 'maxDpd', 'overdueAmount'],
        });
      }
    } else if (missed === null || maxDpd === null) {
      unknownPaymentAccounts.push(acc);
    }
  }

  if (unknownPaymentAccounts.length > 0) {
    findings.push({
      findingType: 'missing_payment_history',
      severity: 'info',
      title: 'Payment history incomplete on one or more accounts',
      description: `${unknownPaymentAccounts.length} account${unknownPaymentAccounts.length === 1 ? ' has' : 's have'} missing or incomplete payment history information. This does not indicate missed payments; the available data is insufficient to confirm a complete payment history.`,
      evidence: {
        metric: 'Incomplete Payment History',
        value: unknownPaymentAccounts.length,
        lenders: unknownPaymentAccounts.map((a) => a.lenderName),
      },
      confidence: 0.65,
      sourceFields: ['paymentHistory', 'missedPaymentCount', 'maxDpd'],
    });
  }

  return { findings, historicalLateAccounts: lateAccounts.length };
}