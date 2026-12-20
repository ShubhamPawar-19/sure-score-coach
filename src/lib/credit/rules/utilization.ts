import { formatINR, isRevolvingAccount } from '../normalize.ts';
import type { GeneratedFinding, NormalizedAccount, UtilizationMetrics } from '../types.ts';

export const UTILIZATION_BANDS = {
  lowerMax: 30,
  moderateMax: 50,
  elevatedMax: 75,
} as const;

export function classifyUtilizationBand(
  pct: number | null
): 'lower' | 'moderate' | 'elevated' | 'high' | 'unknown' {
  if (pct === null || !Number.isFinite(pct)) return 'unknown';
  if (pct < UTILIZATION_BANDS.lowerMax) return 'lower';
  if (pct < UTILIZATION_BANDS.moderateMax) return 'moderate';
  if (pct <= UTILIZATION_BANDS.elevatedMax) return 'elevated';
  return 'high';
}

export function calculateUtilization(accounts: NormalizedAccount[]): UtilizationMetrics {
  const activeRevolving = accounts.filter(
    (acc) => isRevolvingAccount(acc.accountType) && acc.accountStatus === 'active'
  );

  let totalLimit = 0;
  let totalBalance = 0;
  let pairedAccounts = 0;
  let accountsMissingLimit = 0;
  let accountsMissingBalance = 0;

  const perAccount = activeRevolving.map((acc) => {
    const validLimit = acc.creditLimit !== null && acc.creditLimit > 0 ? acc.creditLimit : null;
    const validBalance =
      acc.outstandingBalance !== null && acc.outstandingBalance >= 0 ? acc.outstandingBalance : null;

    if (validLimit === null) accountsMissingLimit += 1;
    if (validBalance === null) accountsMissingBalance += 1;

    let utilization: number | null = null;
    if (validLimit !== null && validBalance !== null) {
      utilization = Number(((validBalance / validLimit) * 100).toFixed(2));
      totalLimit += validLimit;
      totalBalance += validBalance;
      pairedAccounts += 1;
    }

    return {
      accountId: acc.id,
      lenderName: acc.lenderName,
      accountType: acc.accountType,
      creditLimit: validLimit,
      outstandingBalance: validBalance,
      utilization,
      band: classifyUtilizationBand(utilization),
    };
  });

  const aggregateUtilization =
    pairedAccounts > 0 && totalLimit > 0
      ? Number(((totalBalance / totalLimit) * 100).toFixed(2))
      : null;

  return {
    totalRevolvingLimit: pairedAccounts > 0 ? totalLimit : null,
    totalRevolvingBalance: pairedAccounts > 0 ? totalBalance : null,
    aggregateUtilization,
    band: classifyUtilizationBand(aggregateUtilization),
    accountsAnalyzed: pairedAccounts,
    accountsMissingLimit,
    accountsMissingBalance,
    perAccount,
  };
}

export function evaluateUtilizationFindings(metrics: UtilizationMetrics): GeneratedFinding[] {
  const findings: GeneratedFinding[] = [];

  if (metrics.aggregateUtilization !== null && metrics.aggregateUtilization >= UTILIZATION_BANDS.lowerMax) {
    const isHigh = metrics.band === 'high';
    const isElevated = metrics.band === 'elevated';
    const highCards = metrics.perAccount.filter(
      (a) => a.utilization !== null && a.utilization > UTILIZATION_BANDS.elevatedMax
    );
    const benchmarkBalance =
      metrics.totalRevolvingLimit !== null
        ? Math.floor(metrics.totalRevolvingLimit * (UTILIZATION_BANDS.lowerMax / 100))
        : null;
    const gapToThirty =
      benchmarkBalance !== null && metrics.totalRevolvingBalance !== null
        ? Math.max(0, metrics.totalRevolvingBalance - benchmarkBalance)
        : null;

    const detailLines = [
      ...highCards.map(
        (c) =>
          `${c.lenderName}: ${formatINR(c.outstandingBalance)} of ${formatINR(c.creditLimit)} (${c.utilization}%)`
      ),
      ...(gapToThirty !== null && gapToThirty > 0 && benchmarkBalance !== null
        ? [
            `Informational 30% benchmark on ${formatINR(metrics.totalRevolvingLimit)} limit: ${formatINR(benchmarkBalance)} (approx. ${formatINR(gapToThirty)} above 30%)`,
          ]
        : []),
    ];

    findings.push({
      findingType: isHigh
        ? 'high_utilization'
        : isElevated
          ? 'elevated_utilization'
          : 'moderate_utilization',
      severity: isHigh ? 'high' : isElevated ? 'medium' : 'low',
      title: isHigh
        ? 'High revolving credit utilization'
        : isElevated
          ? 'Elevated revolving credit utilization'
          : 'Moderate revolving credit utilization',
      description: `Your reported active revolving balance is ${formatINR(metrics.totalRevolvingBalance)} against a combined reported limit of ${formatINR(metrics.totalRevolvingLimit)} (${metrics.aggregateUtilization}%). Product guidance treats under 30% as lower utilization; bureaus apply their own confidential scoring formulas.`,
      evidence: {
        metric: 'Revolving Credit Utilization',
        value: `${metrics.aggregateUtilization}%`,
        balance: metrics.totalRevolvingBalance,
        limit: metrics.totalRevolvingLimit,
        utilizationPercent: metrics.aggregateUtilization,
        band: metrics.band,
        accountIds: metrics.perAccount.map((a) => a.accountId).filter((id): id is number => id !== undefined),
        lenders: metrics.perAccount.map((a) => a.lenderName),
        details: detailLines,
      },
      confidence: metrics.accountsMissingLimit === 0 && metrics.accountsMissingBalance === 0 ? 0.94 : 0.72,
      sourceFields: ['creditLimit', 'outstandingBalance', 'accountType', 'accountStatus'],
    });
  }

  // Flag individual card concentration even when aggregate is lower
  if (metrics.band === 'lower' || metrics.band === 'moderate') {
    for (const card of metrics.perAccount) {
      if (card.utilization !== null && card.utilization > UTILIZATION_BANDS.elevatedMax) {
        findings.push({
          findingType: 'single_card_high_utilization',
          severity: 'medium',
          title: `High utilization on ${card.lenderName}`,
          description: `${card.lenderName} shows ${card.utilization}% reported utilization (${formatINR(card.outstandingBalance)} of ${formatINR(card.creditLimit)}). Even when overall utilization looks balanced, a heavily used individual card can weigh on credit health.`,
          evidence: {
            metric: 'Single-Card Utilization',
            value: `${card.utilization}%`,
            balance: card.outstandingBalance,
            limit: card.creditLimit,
            utilizationPercent: card.utilization,
            band: card.band,
            accountIds: card.accountId ? [card.accountId] : [],
            lenders: [card.lenderName],
          },
          confidence: 0.9,
          sourceFields: ['creditLimit', 'outstandingBalance', 'lenderName'],
        });
      }
    }
  }

  return findings;
}
