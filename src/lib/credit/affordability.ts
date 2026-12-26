
export interface FinancialProfileInput {
  monthlyNetIncome: number | null;
  monthlyEssentialExpenses: number | null;
  monthlyLoanEmis: number | null;
  monthlyCreditCardMinimums: number | null;
  monthlyOtherMandatoryPayments: number | null;
  monthlySafetyReserve: number | null;
}

export interface AffordabilityAssessment {
  status: 'available' | 'incomplete';
  monthlyMandatoryOutflow: number | null;
  monthlySurplusBeforeReserve: number | null;
  monthlySafetyReserve: number | null;
  affordableExtraRepayment: number | null;
  missingFields: string[];
}

const REQUIRED_FIELDS: Array<keyof FinancialProfileInput> = [
  'monthlyNetIncome',
  'monthlyEssentialExpenses',
  'monthlyLoanEmis',
  'monthlyCreditCardMinimums',
  'monthlyOtherMandatoryPayments',
  'monthlySafetyReserve',
];

const FIELD_LABELS: Record<keyof FinancialProfileInput, string> = {
  monthlyNetIncome: 'monthly net income',
  monthlyEssentialExpenses: 'monthly essential expenses',
  monthlyLoanEmis: 'monthly loan EMIs',
  monthlyCreditCardMinimums: 'monthly credit card minimum payments',
  monthlyOtherMandatoryPayments: 'other mandatory payments',
  monthlySafetyReserve: 'monthly safety reserve',
};

function isValidAmount(value: number | null): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0
  );
}


export function calculateAffordability(
  profile: FinancialProfileInput | null | undefined
): AffordabilityAssessment {
  const missingFields = REQUIRED_FIELDS.filter(
    (field) => !profile || !isValidAmount(profile[field])
  ).map((field) => FIELD_LABELS[field]);

  if (missingFields.length > 0 || !profile) {
    return {
      status: 'incomplete',
      monthlyMandatoryOutflow: null,
      monthlySurplusBeforeReserve: null,
      monthlySafetyReserve: null,
      affordableExtraRepayment: null,
      missingFields,
    };
  }

  // Explicitly narrow nullable values for TypeScript.
  const {
    monthlyNetIncome,
    monthlyEssentialExpenses,
    monthlyLoanEmis,
    monthlyCreditCardMinimums,
    monthlyOtherMandatoryPayments,
    monthlySafetyReserve,
  } = profile;

  if (
    !isValidAmount(monthlyNetIncome) ||
    !isValidAmount(monthlyEssentialExpenses) ||
    !isValidAmount(monthlyLoanEmis) ||
    !isValidAmount(monthlyCreditCardMinimums) ||
    !isValidAmount(monthlyOtherMandatoryPayments) ||
    !isValidAmount(monthlySafetyReserve)
  ) {
    throw new Error('Financial profile validation failed.');
  }

  const monthlyMandatoryOutflow =
    monthlyEssentialExpenses +
    monthlyLoanEmis +
    monthlyCreditCardMinimums +
    monthlyOtherMandatoryPayments;

  const monthlySurplusBeforeReserve =
    monthlyNetIncome - monthlyMandatoryOutflow;

  const affordableExtraRepayment = Math.max(
    0,
    monthlySurplusBeforeReserve - monthlySafetyReserve
  );

  return {
    status: 'available',
    monthlyMandatoryOutflow,
    monthlySurplusBeforeReserve,
    monthlySafetyReserve,
    affordableExtraRepayment,
    missingFields: [],
  };
}

