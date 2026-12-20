import { formatINR } from './normalize.ts';
import { calculateUtilization } from './rules/utilization.ts';
import type { NormalizedReport, ReportComparison } from './types.ts';

function accountKey(lenderName: string, accountType: string): string {
  return `${lenderName.toLowerCase().trim()}|${accountType}`;
}

export function compareReports(
  previous: NormalizedReport,
  latest: NormalizedReport
): ReportComparison {
  const prevUtil = calculateUtilization(previous.accounts).aggregateUtilization;
  const latestUtil = calculateUtilization(latest.accounts).aggregateUtilization;

  const prevOverdueCount = previous.accounts.filter((a) => (a.overdueAmount ?? 0) > 0).length;
  const latestOverdueCount = latest.accounts.filter((a) => (a.overdueAmount ?? 0) > 0).length;

  const prevOverdueAmt = previous.accounts.some((a) => a.overdueAmount !== null)
    ? previous.accounts.reduce((s, a) => s + (a.overdueAmount ?? 0), 0)
    : null;
  const latestOverdueAmt = latest.accounts.some((a) => a.overdueAmount !== null)
    ? latest.accounts.reduce((s, a) => s + (a.overdueAmount ?? 0), 0)
    : null;

  const prevMap = new Map(previous.accounts.map((a) => [accountKey(a.lenderName, a.accountType), a]));
  const latestMap = new Map(latest.accounts.map((a) => [accountKey(a.lenderName, a.accountType), a]));

  const addedAccounts: ReportComparison['addedAccounts'] = [];
  const removedAccounts: ReportComparison['removedAccounts'] = [];
  const changedBalances: ReportComparison['changedBalances'] = [];
  const changedStatuses: ReportComparison['changedStatuses'] = [];

  for (const [k, acc] of latestMap.entries()) {
    const oldAcc = prevMap.get(k);
    if (!oldAcc) {
      addedAccounts.push({
        lenderName: acc.lenderName,
        accountType: acc.accountType,
        accountStatus: acc.accountStatus,
      });
    } else {
      if (oldAcc.outstandingBalance !== acc.outstandingBalance) {
        const delta =
          oldAcc.outstandingBalance !== null && acc.outstandingBalance !== null
            ? acc.outstandingBalance - oldAcc.outstandingBalance
            : null;
        changedBalances.push({
          lenderName: acc.lenderName,
          accountType: acc.accountType,
          previousBalance: oldAcc.outstandingBalance,
          latestBalance: acc.outstandingBalance,
          delta,
        });
      }
      if (oldAcc.accountStatus !== acc.accountStatus) {
        changedStatuses.push({
          lenderName: acc.lenderName,
          accountType: acc.accountType,
          previousStatus: oldAcc.accountStatus,
          latestStatus: acc.accountStatus,
        });
      }
    }
  }

  for (const [k, acc] of prevMap.entries()) {
    if (!latestMap.has(k)) {
      removedAccounts.push({
        lenderName: acc.lenderName,
        accountType: acc.accountType,
        accountStatus: acc.accountStatus,
      });
    }
  }

  const prevEnqSet = new Set(
    previous.enquiries.map((e) => `${e.lenderName.toLowerCase()}|${e.enquiryDate ?? ''}`)
  );
  const newEnquiriesCount = latest.enquiries.filter(
    (e) => !prevEnqSet.has(`${e.lenderName.toLowerCase()}|${e.enquiryDate ?? ''}`)
  ).length;

  const scoreChange =
    previous.score !== null && latest.score !== null ? latest.score - previous.score : null;
  const utilizationChange =
    prevUtil !== null && latestUtil !== null ? Number((latestUtil - prevUtil).toFixed(2)) : null;
  const overdueAmountChange =
    prevOverdueAmt !== null && latestOverdueAmt !== null ? latestOverdueAmt - prevOverdueAmt : null;

  const observations: string[] = [];
  if (scoreChange !== null) {
    observations.push(
      `Reported credit score moved from ${previous.score} to ${latest.score} (${scoreChange >= 0 ? '+' : ''}${scoreChange} points) between these reports. Multiple factors may contribute; no single action is claimed as the sole cause.`
    );
  }
  if (utilizationChange !== null && utilizationChange !== 0) {
    observations.push(
      `Reported revolving utilization ${utilizationChange < 0 ? 'decreased' : 'increased'} from ${prevUtil}% to ${latestUtil}% between these reports.`
    );
  }
  if (changedBalances.length > 0) {
    const largest = [...changedBalances].sort((a, b) => Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0))[0];
    if (largest.delta !== null) {
      observations.push(
        `Largest balance change: ${largest.lenderName} moved from ${formatINR(largest.previousBalance)} to ${formatINR(largest.latestBalance)}.`
      );
    }
  }
  if (changedStatuses.length > 0) {
    observations.push(
      `${changedStatuses.length} account status change${changedStatuses.length === 1 ? '' : 's'} detected.`
    );
  }
  if (newEnquiriesCount > 0) {
    observations.push(`${newEnquiriesCount} newly listed credit enquir${newEnquiriesCount === 1 ? 'y' : 'ies'}.`);
  }

  return {
    previousReportDate: previous.reportDate,
    latestReportDate: latest.reportDate,
    scoreChange,
    utilizationChange,
    overdueAccountChange: latestOverdueCount - prevOverdueCount,
    overdueAmountChange,
    addedAccounts,
    removedAccounts,
    changedBalances,
    changedStatuses,
    newEnquiriesCount,
    observations,
  };
}
