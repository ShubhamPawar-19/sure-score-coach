import type { GeneratedFinding, NormalizedEnquiry } from '../types.ts';

function parseValidIsoDate(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date.getTime();
}

export function evaluateEnquiryFindings(
  enquiries: NormalizedEnquiry[],
  referenceDateStr: string | null
): {
  findings: GeneratedFinding[];
  recentEnquiries90d: number;
} {
  const findings: GeneratedFinding[] = [];

  const refTime = parseValidIsoDate(referenceDateStr);

  // Without a valid report date, we cannot establish which enquiries
  // occurred within the preceding 90 days.
  if (refTime === null) {
    return {
      findings,
      recentEnquiries90d: 0,
    };
  }

  const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;

  const recentHard = enquiries.filter((eq) => {
    // Unknown enquiry types must not be assumed to be hard enquiries.
    if (eq.enquiryType !== 'hard') return false;

    const eqTime = parseValidIsoDate(eq.enquiryDate);

    if (eqTime === null) return false;

    const diff = refTime - eqTime;

    return diff >= 0 && diff <= ninetyDaysMs;
  });

  const missingDates = enquiries.filter((eq) => !eq.enquiryDate).length;

  if (recentHard.length >= 3) {
    const uniqueLenders = Array.from(
      new Set(recentHard.map((e) => e.lenderName))
    );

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
          (e) =>
            `${e.enquiryDate ?? 'Date unknown'} · ${e.lenderName} (${e.accountCategory ?? 'Credit'})`
        ),
      },
      confidence: missingDates === 0 ? 0.9 : 0.72,
      sourceFields: [
        'enquiries.enquiryDate',
        'enquiries.lenderName',
        'enquiries.enquiryType',
      ],
    });
  }

  return {
    findings,
    recentEnquiries90d: recentHard.length,
  };
}