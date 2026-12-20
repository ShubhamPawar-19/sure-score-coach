import type { GeneratedFinding, NormalizedEnquiry } from '../types.ts';

export function evaluateEnquiryFindings(
  enquiries: NormalizedEnquiry[],
  referenceDateStr: string
): {
  findings: GeneratedFinding[];
  recentEnquiries90d: number;
} {
  const findings: GeneratedFinding[] = [];
  const refTime = Date.parse(referenceDateStr) || Date.now();
  const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;

  const recentHard = enquiries.filter((eq) => {
    if (eq.enquiryType === 'soft') return false;
    if (!eq.enquiryDate) return false;
    const eqTime = Date.parse(eq.enquiryDate);
    if (Number.isNaN(eqTime)) return false;
    const diff = refTime - eqTime;
    return diff >= 0 && diff <= ninetyDaysMs;
  });

  const missingDates = enquiries.filter((eq) => !eq.enquiryDate).length;

  if (recentHard.length >= 3) {
    const uniqueLenders = Array.from(new Set(recentHard.map((e) => e.lenderName)));
    findings.push({
      findingType: 'multiple_recent_enquiries',
      severity: recentHard.length >= 5 ? 'high' : 'medium',
      title: `${recentHard.length} credit enquiries within 90 days`,
      description: `Your report lists ${recentHard.length} credit enquiries across ${uniqueLenders.length} lender${uniqueLenders.length === 1 ? '' : 's'} within the last 90 days relative to the report date. Multiple hard enquiries in a short window can signal active credit seeking, though not every enquiry reduces a score.`,
      evidence: {
        metric: 'Recent Hard Enquiries (90d)',
        value: recentHard.length,
        enquiryCount: recentHard.length,
        windowDays: 90,
        lenders: uniqueLenders,
        details: recentHard.map(
          (e) => `${e.enquiryDate ?? 'Date unknown'} · ${e.lenderName} (${e.accountCategory ?? 'Credit'})`
        ),
      },
      confidence: missingDates === 0 ? 0.9 : 0.72,
      sourceFields: ['enquiries.enquiryDate', 'enquiries.lenderName', 'enquiries.enquiryType'],
    });
  }

  return {
    findings,
    recentEnquiries90d: recentHard.length,
  };
}
