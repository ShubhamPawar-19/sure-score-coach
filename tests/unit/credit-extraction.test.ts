import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractCreditReportFromPdf } from '../../src/lib/credit/parsers/extract.ts';
import { normalizeDateString } from '../../src/lib/credit/normalize.ts';

const pdf = readFileSync('tests/fixtures/synthetic_indian_credit_report_test.pdf');

describe('Synthetic PDF extraction regression', () => {
  it('does not mistake a bureau name in explanatory text for the issuing bureau', async () => {
    const result = await extractCreditReportFromPdf(pdf);
    expect(result.bureau).toBe('Unknown');
  });

  it('extracts the report date from a table-style row', async () => {
    const result = await extractCreditReportFromPdf(pdf);
    expect(result.extractedReport.reportDate).toBe('2026-12-20');
  });

  it('extracts the credit score', async () => {
    const result = await extractCreditReportFromPdf(pdf);
    expect(result.extractedReport.score).toBe(742);
  });

  it('extracts all three accounts with correct balances and limits', async () => {
    const result = await extractCreditReportFromPdf(pdf);
    const accounts = result.extractedReport.accounts;

    expect(accounts).toHaveLength(3);

    expect(accounts[0]).toMatchObject({
      lenderName: 'Example Bank Limited (FICTIONAL)',
      accountType: 'credit_card',
      accountStatus: 'active',
      creditLimit: 100000,
      outstandingBalance: 42000,
      overdueAmount: 0,
    });

    expect(accounts[1]).toMatchObject({
      lenderName: 'Sample Finance Bank (FICTIONAL)',
      accountType: 'credit_card',
      accountStatus: 'active',
      creditLimit: 60000,
      outstandingBalance: 9000,
      overdueAmount: 0,
    });

    expect(accounts[2]).toMatchObject({
      lenderName: 'Demo Lending Services (FICTIONAL)',
      accountType: 'personal_loan',
      accountStatus: 'closed',
      sanctionedAmount: 250000,
      outstandingBalance: 0,
      overdueAmount: 0,
    });
  });

  it('extracts 24 payment-history months for each account', async () => {
    const result = await extractCreditReportFromPdf(pdf);
    const accounts = result.extractedReport.accounts;

    expect(accounts).toHaveLength(3);

    for (const account of accounts) {
      expect(account.paymentHistory?.months).toHaveLength(24);
    }
  });

  it('assigns payment-history statuses to the correct accounts', async () => {
    const result = await extractCreditReportFromPdf(pdf);
    const accounts = result.extractedReport.accounts;

    expect(accounts).toHaveLength(3);

    expect(
      accounts[0].paymentHistory?.months.every(
        (month) => month.status === 'STD',
      ),
    ).toBe(true);

    expect(
      accounts[1].paymentHistory?.months.every(
        (month) => month.status === 'STD',
      ),
    ).toBe(true);

    const loanHistory = accounts[2].paymentHistory?.months ?? [];

    expect(loanHistory).toHaveLength(24);

    expect(
      loanHistory.slice(0, 23).every(
        (month) => month.status === 'CLOSED',
      ),
    ).toBe(true);

    expect(loanHistory[23].status).toBe('STD');
  });

  it('extracts exactly the two enquiries from the enquiry section', async () => {
    const result = await extractCreditReportFromPdf(pdf);

    expect(result.extractedReport.enquiries).toHaveLength(2);
    expect(result.extractedReport.enquiries.map((item) => item.enquiryDate)).toEqual([
      '2026-11-18',
      '2026-06-07',
    ]);
  });

  it('normalizes Indian DD/MM/YYYY dates correctly', () => {
    expect(normalizeDateString('20/12/2026')).toBe('2026-12-20');
    expect(normalizeDateString('15/03/2022')).toBe('2022-03-15');
    expect(normalizeDateString('01-02-2025')).toBe('2025-02-01');
  });
});