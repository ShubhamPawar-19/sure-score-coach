import type {
  GeneratedFinding,
  GeneratedRecommendation,
  PriorityLevel,
  UtilizationMetrics,
} from '../types.ts';

interface RecommendationAffordability {
  status: 'available' | 'incomplete';
  affordableExtraRepayment: number | null;
}

const PRIORITY_WEIGHT: Record<PriorityLevel, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

const CATEGORY_WEIGHT: Record<string, number> = {
  overdue: 100,
  report_accuracy: 90,
  utilization: 85,
  payment_history: 75,
  account_status: 65,
  enquiries: 55,
  data_quality: 40,
  monitoring: 20,
};

function getAffordabilityGuidance(
  affordability?: RecommendationAffordability
): string | null {
  if (!affordability) return null;

  if (
    affordability.status !== 'available' ||
    affordability.affordableExtraRepayment === null
  ) {
    return 'Complete your financial profile to calculate a safe monthly additional repayment capacity. Do not assume an extra repayment amount until your budget has been assessed.';
  }

  const amount = affordability.affordableExtraRepayment;

  if (amount === 0) {
    return 'Your current budget has no additional repayment capacity after essential expenses, mandatory payments, and your safety reserve. Prioritize all contractual minimum payments and avoid committing to extra repayments.';
  }

  return `Based on your current financial profile, your estimated maximum additional repayment capacity is ₹${amount.toLocaleString('en-IN')} per month after essential expenses, mandatory payments, and your safety reserve. Treat this as a ceiling, not a required payment, and reassess it if your circumstances change.`;
}

export function generateRecommendationsFromFindings(
  findings: GeneratedFinding[],
  dataQualityScore: number,
  utilization?: UtilizationMetrics,
  affordability?: RecommendationAffordability
): GeneratedRecommendation[] {
  const recs: GeneratedRecommendation[] = [];
  const lowConfidenceMode = dataQualityScore < 55;
  const emittedCardUtilLenders = new Set<string>();

  const affordabilityGuidance =
  getAffordabilityGuidance(affordability);

  findings.forEach((finding, index) => {
    switch (finding.findingType) {
      case 'active_overdue_amount': {
        const lender = finding.evidence.lenders?.[0] ?? 'this lender';
        recs.push({
          findingIndex: index,
          findingType: finding.findingType,
          title: `Resolve or verify overdue balance with ${lender}`,
          description: `Confirm the reported overdue amount of ${finding.evidence.value ?? 'the listed balance'} directly on your latest lender statement and plan an affordable payment or dispute if inaccurate.`,
          whyItMatters:
            'Active overdue amounts are among the strongest negative signals in a credit profile because they reflect unpaid contractual obligations.',
          priority: 'high',
          category: 'overdue',
          difficulty: 'challenging',
          estimatedEffort: '1–2 weeks to verify and set up a plan',
          expectedOutcome:
            'Bringing a genuinely overdue account current stops ongoing delinquency reporting. Past delayed months may still remain visible historically.',
          limitations: [
            'Never take another high-cost loan solely to clear an overdue balance without assessing affordability.',
            'Exact score effects and bureau update timelines depend on lender reporting cycles.',
          ],
          completionCriteria:
            'Statement verified with lender and either an affordable repayment arrangement is active or a dispute reference is recorded.',
          actionSteps: [
            `Download your latest statement from ${lender} or contact their official customer desk.`,
            'Verify whether the reported overdue figure matches your actual due amount.',
            'If accurate, review your monthly budget and contact the lender to arrange an affordable payment.',
            'If inaccurate, gather payment proofs and raise a dispute through the Disputes workflow.',
          ],
        });
        break;
      }

      case 'high_utilization':
      case 'elevated_utilization':
      case 'moderate_utilization': {
        const pct = finding.evidence.utilizationPercent ?? null;
        const limit =
          typeof finding.evidence.limit === 'number' && Number.isFinite(finding.evidence.limit)
            ? finding.evidence.limit
            : null;
        const balance =
          typeof finding.evidence.balance === 'number' && Number.isFinite(finding.evidence.balance)
            ? finding.evidence.balance
            : null;
        const benchmark = limit !== null ? Math.floor(limit * 0.3) : null;
        const approxReduction =
          benchmark !== null && balance !== null && balance > benchmark
            ? balance - benchmark
            : null;

        const cardsAboveBenchmark = (utilization?.perAccount ?? [])
          .filter(
            (card) =>
              card.creditLimit !== null &&
              card.creditLimit > 0 &&
              card.outstandingBalance !== null &&
              card.outstandingBalance >= 0 &&
              card.utilization !== null &&
              card.utilization >= 30
          )
          .sort((a, b) => (b.utilization ?? 0) - (a.utilization ?? 0));

        if (cardsAboveBenchmark.length > 0) {
          for (const card of cardsAboveBenchmark) {
            const cardKey = card.lenderName.trim().toLowerCase();
            if (emittedCardUtilLenders.has(cardKey)) continue;
            emittedCardUtilLenders.add(cardKey);

            const cardLimit = card.creditLimit!;
            const cardBalance = card.outstandingBalance!;
            const cardPct = card.utilization!;
            const cardBenchmark = Math.floor(cardLimit * 0.3);
            const cardGap = Math.max(0, cardBalance - cardBenchmark);
            const isCardElevatedOrHigh = cardPct > 50;
            const isCardHigh = cardPct > 75;

            recs.push({
              findingIndex: index,
              findingType: finding.findingType,
              title: isCardElevatedOrHigh
                ? `Lower balance on ${card.lenderName} (${cardPct}%)`
                : `Trim balance on ${card.lenderName} (${cardPct}%)`,
              description: `${card.lenderName} shows ${cardPct}% utilization (₹${cardBalance.toLocaleString('en-IN')} of ₹${cardLimit.toLocaleString('en-IN')} limit). Lowering this card by roughly ₹${cardGap.toLocaleString('en-IN')} brings it near the 30% informational benchmark (₹${cardBenchmark.toLocaleString('en-IN')}). Combined revolving utilization is ${pct !== null ? `${pct}%` : 'elevated'}.${affordabilityGuidance ? ` ${affordabilityGuidance}` : ''}`,
              whyItMatters:
                'Individual cards with high reported balances weigh on revolving credit health. Product guidance treats under 30% per card as lower utilization; bureaus apply confidential formulas.',
              priority: isCardElevatedOrHigh ? 'high' : 'medium',
              category: 'utilization',
              difficulty: isCardHigh ? 'challenging' : 'moderate',
              estimatedEffort: isCardHigh ? '1–3 billing cycles' : '1–2 billing cycles',
              expectedOutcome:
                'A lower reported statement balance on this card may ease utilization over future lender reporting cycles. No specific point gain is guaranteed.',
              limitations: [
                'Avoid borrowing from expensive sources just to pay down this card.',
                'Do not apply for multiple new credit cards solely to manipulate utilization.',
                'Statement generation dates determine the balance sent to bureaus.',
              ],
              completionCriteria: `An affordable paydown plan is set for ${card.lenderName} and your next statement reflects a lower balance.`,
              actionSteps: [
                `Check the current outstanding balance and statement date on ${card.lenderName}.`,
                `Pause non-essential discretionary spending on ${card.lenderName} while reducing the balance.`,
                `Set an affordable monthly paydown target toward the ₹${cardBenchmark.toLocaleString('en-IN')} (30%) benchmark.`,
                ...(affordabilityGuidance ? [affordabilityGuidance] : []),
                `Verify the updated balance on your next credit report after ${card.lenderName} reports it.`,
              ],
            });
          }
          break;
        }

        const highDetail = finding.evidence.details?.find((d) => !d.startsWith('Informational '));
        const topCardHint = highDetail ? ` Highest-usage card flagged: ${highDetail}.` : '';
        const benchmarkHint =
          approxReduction !== null && benchmark !== null
            ? ` Reaching the 30% informational benchmark on your reported limit would mean lowering combined reported balances by roughly ₹${approxReduction.toLocaleString('en-IN')} over affordable cycles.`
            : '';
        const isHigh = finding.findingType === 'high_utilization';
        const isElevated = finding.findingType === 'elevated_utilization';
        recs.push({
          findingIndex: index,
          findingType: finding.findingType,
          title: isHigh || isElevated
            ? 'Reduce your revolving credit card utilization'
            : 'Keep credit card utilization comfortable',
          description: `Your reported active revolving balance is ${pct !== null ? `${pct}%` : 'above 30%'} of your combined reported credit limits.${benchmarkHint}${topCardHint}${affordabilityGuidance ? ` ${affordabilityGuidance}` : ''}`,
          whyItMatters:
            'A high revolving balance relative to available limits signals heavier reliance on short-term credit. Product guidance treats under 30% as lower utilization.',
          priority: isHigh ? 'high' : isElevated ? 'high' : 'medium',
          category: 'utilization',
          difficulty: isHigh ? 'challenging' : 'moderate',
          estimatedEffort: '1–3 billing cycles',
          expectedOutcome:
            'Lower reported statement balances may help reduce credit utilization over future bureau reporting cycles. No specific point gain is guaranteed.',
          limitations: [
            'Avoid borrowing from expensive sources just to pay down cards.',
            'Do not apply for multiple new credit cards solely to manipulate utilization.',
            'Individual card limits and statement generation dates influence what gets reported.',
          ],
          completionCriteria:
            'An affordable repayment schedule is set and your next credit report reflects a lower reported revolving balance.',
          actionSteps: [
            'Review the current outstanding balance on each active credit card.',
            'Set an affordable monthly repayment target focused on the highest-utilization card first.',
            'Pause non-essential discretionary spending on heavily used revolving cards.',
            'Check your next statement and compare the newly reported balance after the lender reports it.',
          ],
        });
        break;
      }

      case 'single_card_high_utilization': {
        const lender = finding.evidence.lenders?.[0] ?? 'your card';
        const cardKey = lender.trim().toLowerCase();
        if (emittedCardUtilLenders.has(cardKey)) break;
        emittedCardUtilLenders.add(cardKey);
        const cardLimit =
          typeof finding.evidence.limit === 'number' && Number.isFinite(finding.evidence.limit)
            ? finding.evidence.limit
            : null;
        const cardBalance =
          typeof finding.evidence.balance === 'number' && Number.isFinite(finding.evidence.balance)
            ? finding.evidence.balance
            : null;
        const cardBenchmark = cardLimit !== null ? Math.floor(cardLimit * 0.3) : null;
        const cardGap =
          cardBenchmark !== null && cardBalance !== null && cardBalance > cardBenchmark
            ? cardBalance - cardBenchmark
            : null;
        const gapHint =
          cardGap !== null && cardBenchmark !== null
            ? ` Lowering this card by roughly ₹${cardGap.toLocaleString('en-IN')} moves it near the 30% benchmark (₹${cardBenchmark.toLocaleString('en-IN')}).`
            : '';
        recs.push({
          findingIndex: index,
          findingType: finding.findingType,
          title: `Ease balance concentration on ${lender}`,
          description: `Spread essential planned spending or prioritize affordable repayments on ${lender}, which carries over 75% of its individual limit.${gapHint}${affordabilityGuidance ? ` ${affordabilityGuidance}` : ''}`,
          whyItMatters:
            'Even when combined utilization is moderate, maxing out one card can still be flagged in lender risk assessments.',
          priority: 'medium',
          category: 'utilization',
          difficulty: 'moderate',
          estimatedEffort: '1–2 billing cycles',
          expectedOutcome:
            'More balanced utilization across your existing cards without opening new credit lines.',
          limitations: [
            'Closing older cards reduces total available limit and can raise utilization unexpectedly.',
          ],
          completionCriteria: `Statement balance on ${lender} verified below prior reported level.`,
          actionSteps: [
            `Review recent statement charges on ${lender}.`,
            'Prioritize paying down what fits comfortably within your budget before the statement generation date.',
            ...(affordabilityGuidance ? [affordabilityGuidance] : []),
            'Review next cycle reporting to confirm the updated balance.',
          ],
        });
        break;
      }

      case 'historical_missed_payment': {
        const lender = finding.evidence.lenders?.[0] ?? 'the account';
        recs.push({
          findingIndex: index,
          findingType: finding.findingType,
          title: `Prevent future missed payments on ${lender}`,
          description: `This account shows past payment delay(s) while currently showing no overdue balance. Consistent on-time payments going forward are the most reliable step.`,
          whyItMatters:
            'Payment regularity forms a core part of long-term credit history. Older delays remain part of historical records but matter less as clean months accumulate.',
          priority: finding.severity === 'high' ? 'high' : 'medium',
          category: 'payment_history',
          difficulty: 'easy',
          estimatedEffort: '15–30 minutes to configure safeguards',
          expectedOutcome:
            'Reduces the chance of future accidental missed payments through reminders or suitable autopay.',
          limitations: [
            'Making current payments does not automatically delete accurate historical late-payment entries.',
            'Only enable autopay when you expect sufficient account balance on the due date.',
          ],
          completionCriteria:
            'Payment reminder or verified autopay is active, and the historical entry has been checked against your past statement.',
          actionSteps: [
            `Verify the exact past month flagged on ${lender} against your bank or card statement.`,
            'If you paid on time and the record appears wrong, prepare proof and raise a dispute.',
            'Set a monthly payment reminder 3–5 days before the due date.',
            'Maintain a consistent on-time schedule across all active obligations.',
          ],
        });
        break;
      }

      case 'multiple_recent_enquiries': {
        recs.push({
          findingIndex: index,
          findingType: finding.findingType,
          title: 'Pause unnecessary new credit applications',
          description: `${finding.evidence.enquiryCount ?? 'Multiple'} credit enquiries appear in the recent 90-day window. Review each one and avoid unnecessary new applications while focusing on existing accounts.`,
          whyItMatters:
            'Frequent credit applications within a short period can look like urgent borrowing demand to some lenders.',
          priority: 'medium',
          category: 'enquiries',
          difficulty: 'easy',
          estimatedEffort: '20 minutes to review enquiries',
          expectedOutcome:
            'Allows recent enquiries to age naturally and prevents avoidable hard checks.',
          limitations: [
            'Not every credit enquiry automatically lowers a credit score.',
            'If you did not authorize an enquiry, verify it with the listed lender before disputing.',
          ],
          completionCriteria:
            'All listed enquiries have been reviewed and recognized (or flagged for follow-up).',
          actionSteps: [
            'Review the lender name and date for each recent enquiry.',
            'Confirm which applications you genuinely authorized.',
            'Pause non-essential loan or card applications for the next few months.',
            'Contact any unrecognized lender to request clarification.',
          ],
        });
        break;
      }

      case 'closure_status_verification':
      case 'potential_duplicate_account':
      case 'inconsistent_closed_balance':
      case 'balance_exceeds_sanctioned': {
        const lender = finding.evidence.lenders?.[0] ?? 'the affected account';
        const formattedVal =
          finding.evidence.value !== undefined && finding.evidence.value !== null
            ? String(finding.evidence.value)
            : null;
        const tailoredMeta: Record<string, { title: string; docPrompt: string; comparePrompt: string }> = {
          potential_duplicate_account: {
            title: `Check possible duplicate entry for ${lender}`,
            docPrompt: `Collect loan account numbers / sanction letters from ${lender} to confirm whether two separate facilities exist.`,
            comparePrompt: 'Compare account reference numbers, opening dates, and EMI schedules side by side.',
          },
          closure_status_verification: {
            title: `Confirm closure status update for ${lender}`,
            docPrompt: `Gather your No Objection Certificate (NOC) or closure letter from ${lender}${formattedVal ? ` showing closure around ${formattedVal}` : ''}.`,
            comparePrompt: 'Verify whether the lender reported the closure date without updating the status from Active to Closed.',
          },
          inconsistent_closed_balance: {
            title: `Verify ${formattedVal ?? 'remaining'} balance on closed ${lender} account`,
            docPrompt: `Collect your final payment receipt and zero-balance closure statement from ${lender}.`,
            comparePrompt: `Confirm whether the ${formattedVal ?? 'reported'} balance is a stale pre-closure snapshot or genuine pending charge.`,
          },
          balance_exceeds_sanctioned: {
            title: `Verify balance above sanctioned limit on ${lender}`,
            docPrompt: `Download the full loan ledger and interest/fee breakup statement from ${lender}.`,
            comparePrompt: 'Check whether accrued interest/penalties explain the balance or if an erroneous amount was reported.',
          },
        };
        const meta = tailoredMeta[finding.findingType];
        recs.push({
          findingIndex: index,
          findingType: finding.findingType,
          title: meta?.title ?? `Verify potential reporting discrepancy on ${lender}`,
          description: `${finding.description}`,
          whyItMatters:
            'Inaccurate statuses, duplicate entries, or stale balances can misrepresent your true obligations to lenders.',
          priority: lowConfidenceMode ? 'medium' : 'high',
          category: 'report_accuracy',
          difficulty: 'moderate',
          estimatedEffort: '30–60 minutes plus lender/bureau turnaround',
          expectedOutcome:
            'If confirmed inaccurate and corrected by the lender/bureau, your credit report will reflect accurate account information.',
          limitations: [
            'Automated flags indicate potential anomalies, not confirmed bureau errors.',
            'Sure Score Coach does not directly submit disputes to bureaus without an authorized integration.',
          ],
          completionCriteria:
            'Supporting document checked and either confirmed accurate or drafted in Disputes for official submission.',
          actionSteps: [
            meta?.docPrompt ?? `Collect your latest account statement, payment receipt, or closure letter from ${lender}.`,
            meta?.comparePrompt ?? 'Compare the reported status, balance, and closure date line by line.',
            'If a discrepancy is confirmed, open Disputes to draft a structured summary and store proof privately.',
            'Submit through the official lender desk and CIBIL/bureau dispute portal and track the reference.',
          ],
        });
        break;
      }

      case 'settled_account':
      case 'written_off_account': {
        const lender = finding.evidence.lenders?.[0] ?? 'this account';
        recs.push({
          findingIndex: index,
          findingType: finding.findingType,
          title: `Review adverse status documentation for ${lender}`,
          description: `Check the exact status (${finding.evidence.value ?? 'adverse'}) against your lender correspondence and keep all settlement or closure paperwork safe.`,
          whyItMatters:
            'Lenders distinguish between a "Closed" (paid in full) account and a "Settled" or "Written-off" status when underwriting future credit.',
          priority: finding.findingType === 'written_off_account' ? 'high' : 'medium',
          category: 'account_status',
          difficulty: 'challenging',
          estimatedEffort: '1–2 weeks to gather documents',
          expectedOutcome:
            'Ensures you have verified clarity on the account status and avoids misleading credit-repair schemes.',
          limitations: [
            'Avoid unauthorized third parties promising to erase accurate settled or written-off records.',
            'Consider consulting a qualified financial counsellor if negotiating unresolved balances.',
          ],
          completionCriteria:
            'Status verified against official lender documentation and next steps recorded.',
          actionSteps: [
            `Request the current account status letter or ledger statement from ${lender}.`,
            'Confirm whether the status accurately matches your agreement.',
            'If paid in full but marked settled, prepare a correction request with proof.',
            'If accurate, focus on maintaining strong on-time payments on active accounts.',
          ],
        });
        break;
      }

      case 'data_completeness_warning': {
        recs.push({
          findingIndex: index,
          findingType: finding.findingType,
          title: 'Review and fill in missing report fields',
          description:
            'Some fields such as credit limits, dates, or balances could not be extracted reliably. Completing them gives you more trustworthy insights.',
          whyItMatters:
            'Missing credit limits or balances are never silently treated as zero, so filling them in improves calculation accuracy.',
          priority: 'medium',
          category: 'data_quality',
          difficulty: 'easy',
          estimatedEffort: '10 minutes',
          expectedOutcome: 'Higher confidence credit health indicators across all sections.',
          limitations: ['Only enter verified figures directly from your official credit report.'],
          completionCriteria: 'Extracted fields reviewed and updated from your original report PDF.',
          actionSteps: [
            'Open your report in My Reports.',
            'Check any account marked with missing credit limit, balance, or date.',
            'Update missing details or re-upload a text-selectable bureau PDF.',
          ],
        });
        break;
      }

      default:
        break;
    }
  });

  // Always offer a preventive monitoring recommendation if list is short
  if (recs.length === 0) {
    recs.push({
      findingIndex: null,
      findingType: null,
      title: 'Continue monitoring your credit report periodically',
      description:
        'No major issues were detected in the available data. Reviewing your report every few months helps spot unexpected enquiries or reporting mistakes early.',
      whyItMatters:
        'Preventive monitoring protects against identity misuse and silent reporting mismatches before you apply for major credit.',
      priority: 'low',
      category: 'monitoring',
      difficulty: 'easy',
      estimatedEffort: '10 minutes per quarter',
      expectedOutcome: 'Ongoing awareness of changes in your credit accounts and enquiries.',
      limitations: ['Verify any missing data fields from your original bureau PDF.'],
      completionCriteria: 'Quarterly report review reminder scheduled.',
      actionSteps: [
        'Set a reminder to check your credit report in 90 days.',
        'Keep existing accounts paid on time and avoid unnecessary applications.',
      ],
    });
  }

  return recs.sort((a, b) => {
    const pDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    if (pDiff !== 0) return pDiff;
    return (CATEGORY_WEIGHT[b.category] ?? 0) - (CATEGORY_WEIGHT[a.category] ?? 0);
  });
}
