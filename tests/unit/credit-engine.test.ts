import { describe, expect, it } from 'vitest';
import { analyzeCreditReport } from '../../src/lib/credit/analyze.ts';
import { compareReports } from '../../src/lib/credit/compare.ts';
import { DEMO_LATEST_REPORT, DEMO_PREVIOUS_REPORT } from '../../src/lib/credit/demo-data.ts';
import { normalizeAccount, normalizeReport, parseNullableNumber } from '../../src/lib/credit/normalize.ts';
import { calculateUtilization } from '../../src/lib/credit/rules/utilization.ts';
import { evaluatePaymentHistoryFindings } from '../../src/lib/credit/rules/payment-history.ts';
import { evaluateOverdueFindings } from '../../src/lib/credit/rules/overdue.ts';
import { evaluateEnquiryFindings } from '../../src/lib/credit/rules/enquiries.ts';
import { evaluatePotentialErrors } from '../../src/lib/credit/rules/report-errors.ts';

describe('Credit utilization calculations', () => {
  it('calculates exact Rahul Sharma demo revolving utilization (61.33%) excluding personal loan', () => {
    const metrics = calculateUtilization(DEMO_LATEST_REPORT.accounts);
    expect(metrics.totalRevolvingLimit).toBe(150000);
    expect(metrics.totalRevolvingBalance).toBe(92000);
    expect(metrics.aggregateUtilization).toBe(61.33);
    expect(metrics.band).toBe('elevated');
    expect(metrics.accountsAnalyzed).toBe(2);
  });

  it('handles single credit card accurately', () => {
    const metrics = calculateUtilization([
      normalizeAccount({
        lenderName: 'Test Bank',
        accountType: 'credit_card',
        accountStatus: 'active',
        creditLimit: 80000,
        outstandingBalance: 16000,
      }),
    ]);
    expect(metrics.aggregateUtilization).toBe(20);
    expect(metrics.band).toBe('lower');
  });

  it('excludes zero or missing credit limits without returning NaN or Infinity', () => {
    const metrics = calculateUtilization([
      normalizeAccount({
        lenderName: 'Zero Limit Card',
        accountType: 'credit_card',
        accountStatus: 'active',
        creditLimit: 0,
        outstandingBalance: 12000,
      }),
      normalizeAccount({
        lenderName: 'Null Limit Card',
        accountType: 'credit_card',
        accountStatus: 'active',
        creditLimit: null,
        outstandingBalance: 5000,
      }),
    ]);
    expect(metrics.aggregateUtilization).toBeNull();
    expect(metrics.band).toBe('unknown');
    expect(metrics.accountsMissingLimit).toBe(2);
  });

  it('excludes non-revolving loans and preserves negative/invalid number rejection', () => {
    expect(parseNullableNumber(-5000)).toBeNull();
    expect(parseNullableNumber('N/A')).toBeNull();
    expect(parseNullableNumber('₹1,25,000')).toBe(125000);

    const metrics = calculateUtilization([
      normalizeAccount({
        lenderName: 'Home Loan Bank',
        accountType: 'home_loan',
        accountStatus: 'active',
        sanctionedAmount: 5000000,
        outstandingBalance: 4200000,
      }),
    ]);
    expect(metrics.aggregateUtilization).toBeNull();
    expect(metrics.accountsAnalyzed).toBe(0);
  });
});

describe('Payment history & overdue rules', () => {
  it('distinguishes historical missed payments from active overdue amounts', () => {
    const accounts = [
      normalizeAccount({
        lenderName: 'Example Bank',
        accountType: 'credit_card',
        accountStatus: 'active',
        overdueAmount: 0,
        missedPaymentCount: 1,
        maxDpd: 30,
      }),
    ];
    const overdue = evaluateOverdueFindings(accounts);
    const history = evaluatePaymentHistoryFindings(accounts);

    expect(overdue.overdueAccounts).toBe(0);
    expect(history.historicalLateAccounts).toBe(1);
    expect(history.findings[0].findingType).toBe('historical_missed_payment');
    expect(history.findings[0].description.toLowerCase()).toContain('does not automatically erase');
  });

    it('computes zero missed payments and zero DPD for complete STD history', () => {
    const account = normalizeAccount({
      lenderName: 'Standard History Bank',
      accountType: 'credit_card',
      accountStatus: 'active',
      paymentHistory: {
        months: [
          { month: '2026-10', status: 'STD', dpd: 0 },
          { month: '2026-11', status: 'STD', dpd: 0 },
          { month: '2026-12', status: 'STD', dpd: 0 },
        ],
      },
    });

    expect(account.missedPaymentCount).toBe(0);
    expect(account.maxDpd).toBe(0);
  });

  it('keeps summary values unknown when payment history contains CLOSED months', () => {
    const account = normalizeAccount({
      lenderName: 'Closed Loan Bank',
      accountType: 'personal_loan',
      accountStatus: 'closed',
      paymentHistory: {
        months: [
          { month: '2026-10', status: 'CLOSED', dpd: null },
          { month: '2026-11', status: 'CLOSED', dpd: null },
          { month: '2026-12', status: 'STD', dpd: 0 },
        ],
      },
    });

    expect(account.missedPaymentCount).toBeNull();
    expect(account.maxDpd).toBeNull();
  });

  it('keeps summary values unknown when payment history contains XXX months', () => {
    const account = normalizeAccount({
      lenderName: 'Incomplete History Bank',
      accountType: 'credit_card',
      accountStatus: 'active',
      paymentHistory: {
        months: [
          { month: '2026-10', status: 'STD', dpd: 0 },
          { month: '2026-11', status: 'XXX', dpd: null },
          { month: '2026-12', status: 'STD', dpd: 0 },
        ],
      },
    });

    expect(account.missedPaymentCount).toBeNull();
    expect(account.maxDpd).toBeNull();
  });

  it('flags incomplete payment history without reporting a false late payment', () => {
    const account = normalizeAccount({
      lenderName: 'Unknown History Bank',
      accountType: 'personal_loan',
      accountStatus: 'closed',
      paymentHistory: {
        months: [
          { month: '2026-10', status: 'CLOSED', dpd: null },
          { month: '2026-11', status: 'CLOSED', dpd: null },
        ],
      },
    });

    const history = evaluatePaymentHistoryFindings([account]);

    expect(history.historicalLateAccounts).toBe(0);
    expect(history.findings).toHaveLength(1);
    expect(history.findings[0].findingType).toBe('missing_payment_history');
    expect(history.findings[0].description).toContain('does not indicate missed payments');
  });

  it('flags active overdue balances as high severity', () => {
    const accounts = [
      normalizeAccount({
        lenderName: 'Active Overdue Bank',
        accountType: 'personal_loan',
        accountStatus: 'active',
        overdueAmount: 14500,
        missedPaymentCount: 2,
      }),
    ];
    const overdue = evaluateOverdueFindings(accounts);
    expect(overdue.overdueAccounts).toBe(1);
    expect(overdue.totalOverdueAmount).toBe(14500);
    expect(overdue.findings[0].severity).toBe('high');
  });
});

describe('Enquiries & potential error detection', () => {
  it('counts only recent hard enquiries within 90 days of report date', () => {
    const res = evaluateEnquiryFindings(
      [
        { lenderName: 'A', enquiryType: 'hard', accountCategory: 'Card', enquiryDate: '2026-12-01' },
        { lenderName: 'B', enquiryType: 'hard', accountCategory: 'Loan', enquiryDate: '2026-11-15' },
        { lenderName: 'C', enquiryType: 'hard', accountCategory: 'Card', enquiryDate: '2026-10-10' },
        { lenderName: 'Old', enquiryType: 'hard', accountCategory: 'Loan', enquiryDate: '2025-05-01' },
        { lenderName: 'Soft', enquiryType: 'soft', accountCategory: 'Check', enquiryDate: '2026-12-05' },
      ],
      '2026-12-10'
    );
    expect(res.recentEnquiries90d).toBe(3);
    expect(res.findings[0].findingType).toBe('multiple_recent_enquiries');
  });

  it('detects active account with closure date as needing verification', () => {
    const errors = evaluatePotentialErrors(DEMO_LATEST_REPORT.accounts);
    expect(errors.some((e) => e.findingType === 'closure_status_verification')).toBe(true);
  });
});

describe('Full report analysis & comparison', () => {
  it('generates prioritized recommendations without irresponsible borrowing advice', () => {
    const result = analyzeCreditReport(DEMO_LATEST_REPORT);
    expect(result.score).toBe(642);
    expect(result.utilization.aggregateUtilization).toBe(61.33);
    expect(result.overdueAccounts).toBe(0);
    expect(result.recentEnquiries90d).toBe(3);
    expect(result.recommendations.length).toBeGreaterThanOrEqual(3);
    expect(result.recommendations.some((r) => r.priority === 'high')).toBe(true);
  });

  it('preserves unknown extraction confidence instead of inventing a percentage', () => {
  const missing = normalizeReport({
    bureau: 'CIBIL',
    score: 750,
    accounts: [],
  });

  const explicitNull = normalizeReport({
    bureau: 'CIBIL',
    extractionConfidence: null,
    accounts: [],
  });

  const zero = normalizeReport({
    bureau: 'CIBIL',
    extractionConfidence: 0,
    accounts: [],
  });

  const valid = normalizeReport({
    bureau: 'CIBIL',
    extractionConfidence: 0.85,
    accounts: [],
  });

  expect(missing.extractionConfidence).toBeNull();
  expect(explicitNull.extractionConfidence).toBeNull();
  expect(zero.extractionConfidence).toBe(0);
  expect(valid.extractionConfidence).toBe(0.85);
});

  it('compares two reports factually without single-cause claims', () => {
    const diff = compareReports(DEMO_PREVIOUS_REPORT, DEMO_LATEST_REPORT);
    expect(diff.scoreChange).toBe(14);
    expect(diff.utilizationChange).not.toBeNull();
    expect(diff.utilizationChange!).toBeLessThan(0);
    expect(diff.changedBalances.length).toBeGreaterThan(0);
  });

  it('preserves unknown score when out of range or missing', () => {
    const r = normalizeReport({ bureau: 'CIBIL', score: 1200, accounts: [] });
    expect(r.score).toBeNull();
  });

  it('splits high utilization into account-specific tasks with concrete rupee guidance', () => {
    const r = normalizeReport({
      bureau: 'CIBIL',
      reportDate: '2026-12-10',
      score: 668,
      extractionConfidence: 0.94,
      accounts: [
        { lenderName: 'HDFC Millennia', accountType: 'credit_card', accountStatus: 'active', creditLimit: 100000, outstandingBalance: 88000, overdueAmount: 0, missedPaymentCount: 0 },
        { lenderName: 'ICICI Amazon Pay', accountType: 'credit_card', accountStatus: 'active', creditLimit: 60000, outstandingBalance: 42000, overdueAmount: 0, missedPaymentCount: 0 },
      ],
    });
    const res = analyzeCreditReport(r);
    expect(res.utilization.aggregateUtilization).toBe(81.25);
    expect(res.findings[0].evidence.details?.some((d) => d.includes('₹82,000'))).toBe(true);
    const utilRecs = res.recommendations.filter((rec) => rec.category === 'utilization');
    expect(utilRecs).toHaveLength(2);
    expect(utilRecs[0].title).toBe('Lower balance on HDFC Millennia (88%)');
    expect(utilRecs[0].description).toContain('₹58,000');
    expect(utilRecs[1].title).toBe('Lower balance on ICICI Amazon Pay (70%)');
    expect(utilRecs[1].description).toContain('₹24,000');

    const demo = analyzeCreditReport(DEMO_LATEST_REPORT);
    const demoUtilRecs = demo.recommendations.filter((rec) => rec.category === 'utilization');
    expect(demoUtilRecs).toHaveLength(1);
    expect(demoUtilRecs[0].title).toBe('Lower balance on Example Bank (82%)');
    expect(demoUtilRecs[0].description).toContain('₹52,000');
  });

  it('tailors distinct report-accuracy titles and formatted rupee values for error persona', () => {
    const r = normalizeReport({
      bureau: 'CIBIL',
      reportDate: '2026-12-10',
      score: 704,
      extractionConfidence: 0.91,
      accounts: [
        { lenderName: 'Kotak Loan', accountType: 'personal_loan', accountStatus: 'active', closedAt: '2025-11-18', outstandingBalance: 0, overdueAmount: 0 },
        { lenderName: 'Bajaj Consumer Loan', accountType: 'consumer_loan', accountStatus: 'closed', closedAt: '2024-01-20', outstandingBalance: 8400, overdueAmount: 0 },
        { lenderName: 'ICICI Auto Loan', accountType: 'auto_loan', accountStatus: 'active', openedAt: '2024-03-10', sanctionedAmount: 600000, outstandingBalance: 410000, overdueAmount: 0 },
        { lenderName: 'ICICI Auto Loan', accountType: 'auto_loan', accountStatus: 'active', openedAt: '2024-03-10', sanctionedAmount: 600000, outstandingBalance: 410000, overdueAmount: 0 },
      ],
    });
    const res = analyzeCreditReport(r);
    const titles = res.recommendations.map((rec) => rec.title);
    expect(titles).toContain('Check possible duplicate entry for ICICI Auto Loan');
    expect(titles).toContain('Confirm closure status update for Kotak Loan');
    expect(titles).toContain('Verify ₹8,400 balance on closed Bajaj Consumer Loan account');
    const mismatch = res.findings.find((f) => f.findingType === 'inconsistent_closed_balance');
    expect(mismatch?.evidence.value).toBe('₹8,400');
  });
});
