import type {
  AccountStatus,
  AccountType,
  BureauName,
  NormalizedAccount,
  NormalizedEnquiry,
  NormalizedReport,
  OwnershipType,
  PaymentMonth,
} from './types.ts';


export function parseNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0
      ? Math.round(value)
      : null;
  }

  if (typeof value === 'string') {
    const cleaned = value
      .trim()
      .replace(/₹/g, '')
      .replace(/\b(?:INR|Rs\.?)\b/gi, '')
      .replace(/[,\s]/g, '')
      .trim();

    if (
      !cleaned ||
      cleaned === '-' ||
      cleaned.toLowerCase() === 'na' ||
      cleaned.toLowerCase() === 'n/a'
    ) {
      return null;
    }

    const parsed = Number(cleaned);

    return Number.isFinite(parsed) && parsed >= 0
      ? Math.round(parsed)
      : null;
  }

  return null;
}


export function normalizeBureau(raw: unknown): BureauName {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('cibil') || s.includes('transunion')) return 'CIBIL';
  if (s.includes('experian')) return 'Experian';
  if (s.includes('crif') || s.includes('high mark')) return 'CRIF';
  if (s.includes('equifax')) return 'Equifax';
  return 'Unknown';
}

export function normalizeAccountType(raw: unknown): AccountType {
  const s = String(raw ?? '').toLowerCase().replace(/[_-]+/g, ' ');
  if (s.includes('credit card') || s.includes('corporate card') || s.includes('fleet card')) {
    return 'credit_card';
  }
  if (s.includes('overdraft') || s.includes('od') || s.includes('cash credit')) {
    return 'overdraft';
  }
  if (s.includes('personal')) return 'personal_loan';
  if (s.includes('home') || s.includes('housing') || s.includes('property')) return 'home_loan';
  if (s.includes('auto') || s.includes('vehicle') || s.includes('car') || s.includes('two wheeler')) {
    return 'auto_loan';
  }
  if (s.includes('education') || s.includes('student')) return 'education_loan';
  if (s.includes('consumer') || s.includes('durable') || s.includes('bnpl')) return 'consumer_loan';
  return 'other';
}

export function normalizeAccountStatus(raw: unknown): AccountStatus {
  const s = String(raw ?? '').toLowerCase().replace(/[_-]+/g, ' ');
  if (s.includes('suit')) return 'suit_filed';
  if (s.includes('written off') || s.includes('write off') || s.includes('wo')) return 'written_off';
  if (s.includes('settled')) return 'settled';
  if (s.includes('closed')) return 'closed';
  if (s.includes('active') || s.includes('open') || s.includes('standard') || s.includes('current')) {
    return 'active';
  }
  return 'unknown';
}

export function normalizeOwnership(raw: unknown): OwnershipType {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('joint')) return 'joint';
  if (s.includes('guarantor')) return 'guarantor';
  if (s.includes('individual') || s.includes('single') || s.includes('primary')) return 'individual';
  return 'unknown';
}

export function normalizeDateString(raw: unknown): string | null {
  if (!raw || typeof raw !== 'string') return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  function validIsoDate(year: number, month: number, day: number): string | null {
    const date = new Date(Date.UTC(year, month - 1, day));

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }

    return [
      String(year).padStart(4, '0'),
      String(month).padStart(2, '0'),
      String(day).padStart(2, '0'),
    ].join('-');
  }

  // YYYY-MM-DD
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (iso) {
    return validIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);

  if (dmy) {
    const [, day, month, year] = dmy;

    return validIsoDate(Number(year), Number(month), Number(day));
  }

  return null;
}

export function isRevolvingAccount(accountType: AccountType): boolean {
  return accountType === 'credit_card' || accountType === 'overdraft';
}

export function normalizeAccount(
  input: Partial<NormalizedAccount> & { lenderName: string },
): NormalizedAccount {
  const months: PaymentMonth[] = Array.isArray(input.paymentHistory?.months)
    ? input.paymentHistory.months
    : [];

  let computedMissed: number | null = input.missedPaymentCount ?? null;
  let computedMaxDpd: number | null = input.maxDpd ?? null;

  if (months.length > 0) {
    const knownMissedStatuses = ['SMA', 'SUB', 'DBT', 'LSS'];

    const knownNumericStatuses = new Set(
      Array.from({ length: 13 }, (_, index) =>
        String(index * 30).padStart(3, '0'),
      ),
    );

    const hasCompleteMissedHistory = months.every((month) => {
      const status = month.status.toUpperCase();

      return (
        knownNumericStatuses.has(status) ||
        status === 'STD' ||
        knownMissedStatuses.includes(status)
      );
    });

    const hasCompleteDpdHistory = months.every(
      (month) => month.dpd !== null && month.dpd !== undefined,
    );

    if (hasCompleteMissedHistory && computedMissed === null) {
      computedMissed = months.filter((month) => {
        const status = month.status.toUpperCase();

        return (
          (knownNumericStatuses.has(status) && Number(status) > 0) ||
          knownMissedStatuses.includes(status)
        );
      }).length;
    }

    if (hasCompleteDpdHistory && computedMaxDpd === null) {
      computedMaxDpd = Math.max(
        ...months.map((month) => month.dpd ?? 0),
      );
    }
  }

  return {
    id: input.id,
    lenderName: input.lenderName.trim() || 'Unknown Lender',
    accountType: normalizeAccountType(input.accountType),
    accountStatus: normalizeAccountStatus(input.accountStatus),
    openedAt: normalizeDateString(input.openedAt),
    closedAt: normalizeDateString(input.closedAt),
    creditLimit: parseNullableNumber(input.creditLimit),
    sanctionedAmount: parseNullableNumber(input.sanctionedAmount),
    outstandingBalance: parseNullableNumber(input.outstandingBalance),
    overdueAmount: parseNullableNumber(input.overdueAmount),
    emiAmount: parseNullableNumber(input.emiAmount),
    lastReportedAt: normalizeDateString(input.lastReportedAt),
    paymentHistory:
      months.length > 0
        ? {
            months,
            summaryNote: input.paymentHistory?.summaryNote,
          }
        : input.paymentHistory ?? null,
    missedPaymentCount: computedMissed,
    maxDpd: computedMaxDpd,
    ownershipType: normalizeOwnership(input.ownershipType),
    accountRefMasked: input.accountRefMasked
      ? String(input.accountRefMasked).slice(-12)
      : null,
  };
}

export function normalizeEnquiry(input: Partial<NormalizedEnquiry> & { lenderName: string }): NormalizedEnquiry {
  const t = String(input.enquiryType ?? 'unknown').toLowerCase();
  return {
    id: input.id,
    lenderName: input.lenderName.trim() || 'Unknown Lender',
    enquiryType: t === 'hard' ? 'hard' : t === 'soft' ? 'soft' : 'unknown',
    accountCategory: input.accountCategory ? String(input.accountCategory).trim() : null,
    enquiryDate: normalizeDateString(input.enquiryDate),
  };
}

export function normalizeReport(input: {
  id?: number;
  bureau?: unknown;
  reportDate?: unknown;
  score?: unknown;
  scoreRange?: string;
  reportIdentifier?: string | null;
  extractionConfidence?: number | null;
  accounts?: Array<Partial<NormalizedAccount> & { lenderName: string }>;
  enquiries?: Array<Partial<NormalizedEnquiry> & { lenderName: string }>;
  dataQualityNotes?: string[];
  isDemo?: boolean;
}): NormalizedReport {
  const rawScore = parseNullableNumber(input.score);
  const validScore = rawScore !== null && rawScore >= 300 && rawScore <= 900 ? rawScore : null;

  return {
    id: input.id,
    bureau: normalizeBureau(input.bureau),
    reportDate: normalizeDateString(input.reportDate),
    score: validScore,
    scoreRange: input.scoreRange ?? '300-900',
    reportIdentifier: input.reportIdentifier ?? null,
    extractionConfidence:
  typeof input.extractionConfidence === 'number' &&
  Number.isFinite(input.extractionConfidence)
    ? Math.max(0, Math.min(1, input.extractionConfidence))
    : null,
    accounts: (input.accounts ?? []).map(normalizeAccount),
    enquiries: (input.enquiries ?? []).map(normalizeEnquiry),
    dataQualityNotes: Array.isArray(input.dataQualityNotes) ? input.dataQualityNotes : [],
    isDemo: Boolean(input.isDemo),
  };
}

export function formatINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return 'Unknown';
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}
