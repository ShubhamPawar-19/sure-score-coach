
import { describe, expect, it } from 'vitest';
import { calculateAffordability } from '../../src/lib/credit/affordability.ts';

describe('calculateAffordability', () => {
  it('calculates affordable additional repayment capacity', () => {
    const result = calculateAffordability({
      monthlyNetIncome: 60000,
      monthlyEssentialExpenses: 20000,
      monthlyLoanEmis: 12000,
      monthlyCreditCardMinimums: 3000,
      monthlyOtherMandatoryPayments: 2000,
      monthlySafetyReserve: 5000,
    });

    expect(result.status).toBe('available');
    expect(result.monthlyMandatoryOutflow).toBe(37000);
    expect(result.monthlySurplusBeforeReserve).toBe(23000);
    expect(result.affordableExtraRepayment).toBe(18000);
  });

  it('does not assume missing values are zero', () => {
    const result = calculateAffordability({
      monthlyNetIncome: 60000,
      monthlyEssentialExpenses: 20000,
      monthlyLoanEmis: 12000,
      monthlyCreditCardMinimums: null,
      monthlyOtherMandatoryPayments: 2000,
      monthlySafetyReserve: 5000,
    });

    expect(result.status).toBe('incomplete');
    expect(result.affordableExtraRepayment).toBeNull();
    expect(result.missingFields).toContain(
      'monthly credit card minimum payments'
    );
  });

  it('returns zero additional repayment when there is no safe surplus', () => {
    const result = calculateAffordability({
      monthlyNetIncome: 40000,
      monthlyEssentialExpenses: 20000,
      monthlyLoanEmis: 12000,
      monthlyCreditCardMinimums: 3000,
      monthlyOtherMandatoryPayments: 2000,
      monthlySafetyReserve: 5000,
    });

    expect(result.status).toBe('available');
    expect(result.affordableExtraRepayment).toBe(0);
  });

  it('handles a monthly deficit without producing negative repayment capacity', () => {
    const result = calculateAffordability({
      monthlyNetIncome: 30000,
      monthlyEssentialExpenses: 20000,
      monthlyLoanEmis: 12000,
      monthlyCreditCardMinimums: 3000,
      monthlyOtherMandatoryPayments: 2000,
      monthlySafetyReserve: 3000,
    });

    expect(result.monthlySurplusBeforeReserve).toBe(-7000);
    expect(result.affordableExtraRepayment).toBe(0);
  });

  it('treats zero as a valid explicitly supplied amount', () => {
    const result = calculateAffordability({
      monthlyNetIncome: 30000,
      monthlyEssentialExpenses: 10000,
      monthlyLoanEmis: 5000,
      monthlyCreditCardMinimums: 0,
      monthlyOtherMandatoryPayments: 0,
      monthlySafetyReserve: 5000,
    });

    expect(result.status).toBe('available');
    expect(result.affordableExtraRepayment).toBe(10000);
  });

  it('returns incomplete when no financial profile exists', () => {
    const result = calculateAffordability(null);

    expect(result.status).toBe('incomplete');
    expect(result.affordableExtraRepayment).toBeNull();
    expect(result.missingFields).toHaveLength(6);
  });
});
