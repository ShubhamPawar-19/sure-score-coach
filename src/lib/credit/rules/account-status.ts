import type { GeneratedFinding, NormalizedAccount } from '../types.ts';

export function evaluateAccountStatusFindings(accounts: NormalizedAccount[]): {
  findings: GeneratedFinding[];
  activeAccounts: number;
  closedAccounts: number;
  settledOrWrittenOffAccounts: number;
} {
  const findings: GeneratedFinding[] = [];
  let activeAccounts = 0;
  let closedAccounts = 0;
  let settledOrWrittenOffAccounts = 0;

  for (const acc of accounts) {
    if (acc.accountStatus === 'active') activeAccounts += 1;
    if (acc.accountStatus === 'closed') closedAccounts += 1;

    if (acc.accountStatus === 'settled') {
      settledOrWrittenOffAccounts += 1;
      findings.push({
        findingType: 'settled_account',
        severity: 'medium',
        title: `Settled account status on ${acc.lenderName}`,
        description: `This account is marked "Settled" rather than "Closed". Settled usually indicates the lender accepted less than the total contractual amount due. Confirm your settlement letter and avoid third parties claiming they can erase accurate records for a fee.`,
        evidence: {
          metric: 'Account Status',
          value: 'Settled',
          accountIds: acc.id ? [acc.id] : [],
          lenders: [acc.lenderName],
        },
        confidence: 0.92,
        sourceFields: ['accountStatus'],
      });
    }

    if (acc.accountStatus === 'written_off' || acc.accountStatus === 'suit_filed') {
      settledOrWrittenOffAccounts += 1;
      findings.push({
        findingType: 'written_off_account',
        severity: 'high',
        title: `${acc.accountStatus === 'suit_filed' ? 'Suit-filed' : 'Written-off'} status on ${acc.lenderName}`,
        description: `This account carries a severe adverse status (${acc.accountStatus.replace('_', ' ')}). Obtain the latest statement from the lender to verify the reported amount and status before taking action.`,
        evidence: {
          metric: 'Account Status',
          value: acc.accountStatus.replace('_', ' '),
          balance: acc.outstandingBalance,
          accountIds: acc.id ? [acc.id] : [],
          lenders: [acc.lenderName],
        },
        confidence: 0.93,
        sourceFields: ['accountStatus', 'outstandingBalance'],
      });
    }
  }

  return {
    findings,
    activeAccounts,
    closedAccounts,
    settledOrWrittenOffAccounts,
  };
}
