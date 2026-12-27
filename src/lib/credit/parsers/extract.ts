
import { extractText } from 'unpdf';
import {
  normalizeAccount,
  normalizeBureau,
  normalizeDateString,
  normalizeEnquiry,
  normalizeReport,
  parseNullableNumber,
} from '../normalize.ts';
import type {
  AccountStatus,
  AccountType,
  BureauName,
  NormalizedAccount,
  NormalizedEnquiry,
  NormalizedReport,
  OwnershipType,
  PaymentMonth,
} from '../types.ts';

export interface ExtractionResult {
  success: boolean;
  requiresManualReview: boolean;
  errorReason?: 'password_protected' | 'scanned_pdf' | 'invalid_pdf' | 'unreadable';
  errorMessage?: string;
  bureau: BureauName;
  extractedReport: NormalizedReport;
}

export function isValidPdfMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export function isValidAttachmentMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === 'application/pdf') {
    return isValidPdfMagicBytes(buffer);
  }

  if (mimeType === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mimeType === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  return false;
}

function detectBureauFromText(text: string): BureauName {
  // Only inspect report-header lines. A bureau name in a disclaimer
  // or explanatory paragraph is not evidence of the issuing bureau.
  const header = text.split('\n').slice(0, 15).join('\n');

  if (/^\s*(?:transunion\s+cibil|cibil)\s+(?:credit\s+)?(?:report|score)\b/im.test(header)) {
    return 'CIBIL';
  }

  if (/^\s*experian\s+(?:credit\s+)?report\b/im.test(header)) {
    return 'Experian';
  }

  if (/^\s*crif\s+high\s+mark\s+(?:credit\s+)?report\b/im.test(header)) {
    return 'CRIF';
  }

  if (/^\s*equifax\s+(?:credit\s+)?report\b/im.test(header)) {
    return 'Equifax';
  }

  return 'Unknown';
}

function parseScoreFromText(text: string, bureau: BureauName): number | null {
  const patterns = [
    /(?:cibil\s+transunion\s+score|cibil\s+score|experian\s+score|crif\s+score|equifax\s+score|credit\s+score)[^\d]{0,30}(\d{3})/i,
    /\bscore\s*[:\-]\s*(\d{3})\b/i,
  ];

  for (const regex of patterns) {
    const match = text.match(regex);

    if (match?.[1]) {
      const value = Number(match[1]);
      if (value >= 300 && value <= 900) return value;
    }
  }

  if (bureau !== 'Unknown') {
    const nearBureau = text.match(new RegExp(`${bureau}[^\\d]{0,40}(\\d{3})`, 'i'));

    if (nearBureau?.[1]) {
      const value = Number(nearBureau[1]);
      if (value >= 300 && value <= 900) return value;
    }
  }

  return null;
}

function extractField(block: string, labels: string[]): string | null {
  for (const line of block.split('\n')) {
    const trimmed = line.trim();

    for (const label of labels) {
      const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = trimmed.match(new RegExp(`^${escapedLabel}\\s*[:\\-]?\\s+(.+)$`, 'i'));

      if (match?.[1]) {
        return match[1].trim();
      }
    }
  }

  return null;
}

function parsePaymentStatus(status: string): PaymentMonth {
  const normalizedStatus = status.toUpperCase();

  return {
    month: '',
    status: normalizedStatus,
    dpd: /^\d{3}$/.test(normalizedStatus)
      ? Number(normalizedStatus)
      : normalizedStatus === 'STD'
        ? 0
        : null,
  };
}

function parsePaymentHistory(
  text: string,
  accountCount: number,
): PaymentMonth[][] {
  const histories: PaymentMonth[][] = Array.from(
    { length: accountCount },
    () => [],
  );

  const sectionStart = text.search(/monthly\s+payment\s+history/i);

  if (sectionStart === -1) return histories;

  const afterHeading = text.slice(sectionStart);
  const nextSection = afterHeading.search(/\n\s*\d+\.\s+(?!monthly\s+payment)/i);
  const section = nextSection === -1
    ? afterHeading
    : afterHeading.slice(0, nextSection);

  const statusPattern = '(STD|SMA|SUB|DBT|LSS|XXX|CLOSED|000|030|060|090|120|150|180|210|240|270|300|330|360)';
  const rowRegex = new RegExp(
    `^\\s*(20\\d{2}-\\d{2})\\s+${statusPattern}(?:\\s+${statusPattern})*\\s*$`,
    'i',
  );

  for (const line of section.split('\n')) {
    const match = line.match(rowRegex);
    if (!match) continue;

    const month = match[1];
    const statuses = line.match(new RegExp(statusPattern, 'gi')) ?? [];

    // The first status is the first account column, and so on.
    for (let index = 0; index < Math.min(accountCount, statuses.length); index++) {
      const payment = parsePaymentStatus(statuses[index]);
      histories[index].push({
        ...payment,
        month,
      });
    }
  }

  return histories;
}

function parseAccountsFromText(text: string): NormalizedAccount[] {
  const accountHeading = /^\s*Account\s+\d+\s*[—–-]\s*(.+)$/gim;
  const headings = [...text.matchAll(accountHeading)];

  if (headings.length === 0) {
    // Retain support for the older colon-delimited layout.
    return parseLegacyAccountsFromText(text);
  }

  const accounts: NormalizedAccount[] = [];

  const accountSections = headings.map((heading, index) => {
    const start = heading.index ?? 0;
    const end = index + 1 < headings.length
      ? headings[index + 1].index ?? text.length
      : text.length;

    return {
      title: heading[1].trim(),
      block: text.slice(start, end),
    };
  });

  // The payment-history table follows the account details.
  const paymentHistories = parsePaymentHistory(text, accountSections.length);

  for (let index = 0; index < accountSections.length; index++) {
    const { title, block } = accountSections[index];

    const lenderName = extractField(block, [
      'Member / lender name',
      'Member name',
      'Lender name',
      'Bank name',
      'Institution name',
    ]);

    if (!lenderName) continue;

    const accountType: AccountType = (extractField(block, [
      'Account type',
      'Facility type',
      'Facility',
    ]) ?? title) as AccountType;

    const accountStatus: AccountStatus = (extractField(block, [
      'Account status',
      'Status',
    ]) ?? 'unknown') as AccountStatus;

    const creditLimit = extractField(block, [
      'Credit limit',
      'High credit',
    ]);

    const sanctionedAmount = extractField(block, [
      'Sanctioned amount',
      'Loan amount',
    ]);

    const balance = extractField(block, [
      'Current balance',
      'Outstanding balance',
      'Balance',
    ]);

    const overdue = extractField(block, [
      'Amount overdue',
      'Overdue amount',
      'Overdue',
    ]);

    const openedAt = extractField(block, [
      'Date opened',
      'Open date',
      'Opened',
    ]);

    const closedAt = extractField(block, [
      'Date closed',
      'Close date',
      'Closed',
    ]);

    const reportedAt = extractField(block, [
      'Date reported',
      'Last reported date',
      'Reported date',
    ]);

    const ownership: OwnershipType = (extractField(block, [
      'Ownership',
      'Ownership type',
    ]) ?? 'unknown') as OwnershipType;

    const accountNumber = extractField(block, [
      'Account number',
      'Account reference',
    ]);

    const lastPaymentAmount = extractField(block, [
      'Last payment amount',
    ]);

    const lastPaymentDate = extractField(block, [
      'Last payment date',
    ]);

    // The account-specific payment details are retained in the source
    // block. Only the monthly payment table is assigned to history.
    void lastPaymentAmount;
    void lastPaymentDate;

    accounts.push(
      normalizeAccount({
        lenderName,
        accountType,
        accountStatus,
        creditLimit: parseNullableNumber(creditLimit),
        sanctionedAmount: parseNullableNumber(sanctionedAmount),
        outstandingBalance: parseNullableNumber(balance),
        overdueAmount: parseNullableNumber(overdue),
        openedAt: openedAt ? normalizeDateString(openedAt) : null,
        closedAt: closedAt ? normalizeDateString(closedAt) : null,
        lastReportedAt: reportedAt ? normalizeDateString(reportedAt) : null,
        ownershipType: ownership,
        accountRefMasked: accountNumber,
        paymentHistory: paymentHistories[index]?.length
          ? { months: paymentHistories[index].slice(0, 36) }
          : null,
      }),
    );
  }

  return accounts;
}

function parseLegacyAccountsFromText(text: string): NormalizedAccount[] {
  const accounts: NormalizedAccount[] = [];
  const blocks = text.split(
    /(?=lender\s*[:\-]|member\s+name\s*[:\-]|account\s+details\s*\d*)/i,
  );

  for (const block of blocks) {
    const lenderMatch = block.match(
      /(?:lender|member\s+name|bank|institution)\s*[:\-]\s*([A-Za-z0-9 &.,'-]{3,80})/i,
    );

    if (!lenderMatch) continue;

    const lenderName = lenderMatch[1].trim().split('\n')[0];
    const typeMatch = block.match(
      /(?:account\s+type|type|facility)\s*[:\-]\s*([A-Za-z ]{3,32})/i,
    );
    const statusMatch = block.match(
      /(?:account\s+status|status)\s*[:\-]\s*([A-Za-z -]{3,24})/i,
    );
    const limitMatch = block.match(
      /(?:credit\s+limit|high\s+credit|limit)\s*[:\-]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+)/i,
    );
    const sanctionedMatch = block.match(
      /(?:sanctioned\s+amount|loan\s+amount)\s*[:\-]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+)/i,
    );
    const balanceMatch = block.match(
      /(?:current\s+balance|outstanding\s+balance|balance)\s*[:\-]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+)/i,
    );
    const overdueMatch = block.match(
      /(?:overdue\s+amount|amount\s+overdue|overdue)\s*[:\-]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+)/i,
    );
    const emiMatch = block.match(
      /(?:emi\s+amount|emi)\s*[:\-]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+)/i,
    );
    const missedMatch = block.match(
      /(?:missed\s+payments?|late\s+payments?)\s*[:\-]\s*(\d{1,3})/i,
    );
    const maxDpdMatch = block.match(
      /(?:max\s+dpd|highest\s+dpd)\s*[:\-]\s*(\d{1,3})/i,
    );

    const openedMatch = block.match(
      /(?:opened|open\s+date|date\s+opened)\s*[:\-]\s*([\d/\-]{8,10})/i,
    );
    const closedMatch = block.match(
      /(?:closed|close\s+date|date\s+closed)\s*[:\-]\s*([\d/\-]{8,10})/i,
    );

    const paymentMonths: PaymentMonth[] = [];
    const monthRegex = /\b(20\d{2}-\d{2})\s*[:\-]\s*(STD|SMA|SUB|DBT|LSS|XXX|\d{3})\b/gi;

    let match: RegExpExecArray | null;

    while ((match = monthRegex.exec(block)) !== null) {
      const payment = parsePaymentStatus(match[2]);
      paymentMonths.push({
        ...payment,
        month: match[1],
      });
    }

    accounts.push(
      normalizeAccount({
        lenderName,
        accountType: (typeMatch?.[1] ?? 'other') as AccountType,
        accountStatus: (statusMatch?.[1] ?? 'unknown') as AccountStatus,
        creditLimit: limitMatch ? parseNullableNumber(limitMatch[1]) : null,
        sanctionedAmount: sanctionedMatch ? parseNullableNumber(sanctionedMatch[1]) : null,
        outstandingBalance: balanceMatch ? parseNullableNumber(balanceMatch[1]) : null,
        overdueAmount: overdueMatch ? parseNullableNumber(overdueMatch[1]) : null,
        emiAmount: emiMatch ? parseNullableNumber(emiMatch[1]) : null,
        missedPaymentCount: missedMatch ? Number(missedMatch[1]) : null,
        maxDpd: maxDpdMatch ? Number(maxDpdMatch[1]) : null,
        openedAt: openedMatch ? normalizeDateString(openedMatch[1]) : null,
        closedAt: closedMatch ? normalizeDateString(closedMatch[1]) : null,
        paymentHistory: paymentMonths.length
          ? { months: paymentMonths.slice(0, 36) }
          : null,
      }),
    );
  }

  return accounts;
}

function parseEnquiriesFromText(text: string): NormalizedEnquiry[] {
  const heading = text.match(/^\s*\d+\.\s*Credit\s+Enquiries\s*$/im);

  if (!heading || heading.index === undefined) {
    return parseLegacyEnquiriesFromText(text);
  }

  const start = heading.index + heading[0].length;
  const remaining = text.slice(start);
  const nextSection = remaining.search(/^\s*\d+\.\s+/m);
  const section = nextSection === -1
    ? remaining
    : remaining.slice(0, nextSection);

  const enquiries: NormalizedEnquiry[] = [];

  for (const line of section.split('\n')) {
    const match = line.match(
      /^\s*(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})\s+(.+?)\s+(AUTO\s+LOAN|CREDIT\s+CARD|HOME\s+LOAN|PERSONAL\s+LOAN|EDUCATION\s+LOAN|CONSUMER\s+LOAN)\s*$/i,
    );

    if (!match) continue;

    const enquiryDate = normalizeDateString(match[1]);
    if (!enquiryDate) continue;

    enquiries.push(
      normalizeEnquiry({
        lenderName: match[2].trim(),
        enquiryType: 'unknown',
        accountCategory: match[3].trim(),
        enquiryDate,
      }),
    );
  }

  return enquiries.slice(0, 20);
}

function parseLegacyEnquiriesFromText(text: string): NormalizedEnquiry[] {
  const enquiries: NormalizedEnquiry[] = [];
  const enquirySectionIdx = text.toLowerCase().indexOf('enquir');

  if (enquirySectionIdx === -1) return enquiries;

  const section = text.slice(enquirySectionIdx);
  const nextSection = section.search(/\n\s*\d+\.\s+/);
  const boundedSection = nextSection === -1
    ? section
    : section.slice(0, nextSection);

  for (const line of boundedSection.split('\n').slice(0, 60)) {
    const dateMatch = line.match(
      /(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})/,
    );

    if (!dateMatch) continue;

    const enquiryDate = normalizeDateString(dateMatch[0]);
    if (!enquiryDate) continue;

    const cleanedLender = line
      .replace(dateMatch[0], '')
      .replace(/[^A-Za-z0-9 &.'-]/g, ' ')
      .trim()
      .slice(0, 80);

    if (cleanedLender.length < 3) continue;

    enquiries.push(
      normalizeEnquiry({
        lenderName: cleanedLender,
        enquiryType: 'unknown',
        enquiryDate,
      }),
    );
  }

  return enquiries.slice(0, 20);
}

function parseReportDate(text: string): string | null {
  const match = text.match(
    /(?:report\s+date|date\s+of\s+report|generated\s+on)\s*[:\-]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{2}-\d{2})/i,
  );

  return match ? normalizeDateString(match[1]) : null;
}

function parseReportIdentifier(text: string): string | null {
  const match = text.match(
    /(?:report\s+reference|report\s+id|reference\s+number|control\s+number)\s*[:\-]?\s*([A-Za-z0-9-]+)/i,
  );

  return match?.[1] ?? null;
}

/**
 * Bureau-aware PDF text extraction adapter.
 *
 * Supports known bureau-style and structured text PDFs.
 * Missing values are never converted to zero.
 * All extracted data requires user review before financial analysis.
 */
export async function extractCreditReportFromPdf(
  buffer: Buffer,
): Promise<ExtractionResult> {
  if (!isValidPdfMagicBytes(buffer)) {
    return {
      success: false,
      requiresManualReview: true,
      errorReason: 'invalid_pdf',
      errorMessage: 'The uploaded file does not appear to be a valid PDF document.',
      bureau: 'Unknown',
      extractedReport: normalizeReport({
        accounts: [],
        enquiries: [],
        extractionConfidence: 0,
      }),
    };
  }

  let fullText = '';

  try {
    const uint8 = new Uint8Array(buffer);
    const result = await extractText(uint8, { mergePages: true });

    fullText = Array.isArray(result.text)
      ? result.text.join('\n')
      : String(result.text ?? '');
  } catch (err) {
    const message = err instanceof Error ? err.message.toLowerCase() : '';

    if (message.includes('password') || message.includes('encrypted')) {
      return {
        success: false,
        requiresManualReview: true,
        errorReason: 'password_protected',
        errorMessage:
          'This PDF appears to be password-protected. Please unlock a copy locally or enter your accounts manually.',
        bureau: 'Unknown',
        extractedReport: normalizeReport({
          accounts: [],
          enquiries: [],
          extractionConfidence: 0,
          dataQualityNotes: [
            'PDF was password-protected and could not be read automatically.',
          ],
        }),
      };
    }

    return {
      success: false,
      requiresManualReview: true,
      errorReason: 'unreadable',
      errorMessage:
        'We could not read text from this PDF. You can add or review your account details manually.',
      bureau: 'Unknown',
      extractedReport: normalizeReport({
        accounts: [],
        enquiries: [],
        extractionConfidence: 0,
        dataQualityNotes: ['Automated PDF text extraction failed.'],
      }),
    };
  }

  const trimmed = fullText.trim();

  if (trimmed.length < 40) {
    return {
      success: false,
      requiresManualReview: true,
      errorReason: 'scanned_pdf',
      errorMessage:
        'This PDF appears to be scanned or image-only. Optical character recognition (OCR) is not enabled. Please enter your account details manually.',
      bureau: 'Unknown',
      extractedReport: normalizeReport({
        accounts: [],
        enquiries: [],
        extractionConfidence: 0.1,
        dataQualityNotes: [
          'Scanned/image-only PDF detected; OCR adapter not configured.',
        ],
      }),
    };
  }

  const sanitizedText = trimmed.replace(
    /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,
    ' ',
  );

  const bureau = normalizeBureau(detectBureauFromText(sanitizedText));
  const score = parseScoreFromText(sanitizedText, bureau);
  const reportDate = parseReportDate(sanitizedText);
  const reportIdentifier = parseReportIdentifier(sanitizedText);
  const accounts = parseAccountsFromText(sanitizedText);
  const enquiries = parseEnquiriesFromText(sanitizedText);

  const notes: string[] = [];

  if (bureau === 'Unknown') {
    notes.push(
      'The issuing credit bureau could not be identified reliably. Please verify it manually.',
    );
  }

  if (score === null) {
    notes.push(
      'Credit score was not detected automatically. Please enter or verify it.',
    );
  }

  if (reportDate === null) {
    notes.push(
      'Report date was not detected automatically. Please verify it.',
    );
  }

  if (accounts.length === 0) {
    notes.push(
      'Structured accounts could not be reliably parsed from this layout. Please add accounts manually on the review screen.',
    );
  } else {
    notes.push(
      'Review every extracted account, limit, balance, date, and status against your original PDF before running analysis.',
    );

    if (accounts.some((account) => !account.paymentHistory?.months.length)) {
      notes.push(
        'Payment history was not detected for every account. Verify the monthly history manually.',
      );
    }
  }

  if (enquiries.length === 0) {
    notes.push(
      'No enquiries were extracted. Verify the enquiry section against the original report.',
    );
  }

  // Conservative confidence: successful extraction of a score alone
  // is not evidence that accounts or enquiries were parsed correctly.
  let confidence = 0.1;

  if (bureau !== 'Unknown') confidence += 0.1;
  if (score !== null) confidence += 0.15;
  if (reportDate !== null) confidence += 0.1;
  if (reportIdentifier !== null) confidence += 0.05;
  if (accounts.length > 0) confidence += 0.25;
  if (
    accounts.length > 0 &&
    accounts.every((account) => account.lenderName !== 'Unknown Lender')
  ) {
    confidence += 0.1;
  }
  if (enquiries.length > 0) confidence += 0.05;
  if (
    accounts.length > 0 &&
    accounts.every((account) => account.paymentHistory?.months.length)
  ) {
    confidence += 0.1;
  }

  return {
    success: true,
    requiresManualReview: true,
    bureau,
    extractedReport: normalizeReport({
      bureau,
      reportDate,
      reportIdentifier,
      score,
      extractionConfidence: Number(Math.min(0.85, confidence).toFixed(2)),
      accounts,
      enquiries,
      dataQualityNotes: notes,
    }),
  };
}
