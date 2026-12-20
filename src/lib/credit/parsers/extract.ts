import { extractText } from 'unpdf';
import {
  normalizeAccount,
  normalizeBureau,
  normalizeDateString,
  normalizeEnquiry,
  normalizeReport,
  parseNullableNumber,
} from '../normalize.ts';
import type { BureauName, NormalizedAccount, NormalizedEnquiry, NormalizedReport } from '../types.ts';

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
  const lower = text.toLowerCase();
  if (lower.includes('transunion cibil') || lower.includes('cibil score') || lower.includes('control number')) {
    return 'CIBIL';
  }
  if (lower.includes('experian')) return 'Experian';
  if (lower.includes('crif high mark') || lower.includes('crif')) return 'CRIF';
  if (lower.includes('equifax')) return 'Equifax';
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
      const val = Number(match[1]);
      if (val >= 300 && val <= 900) return val;
    }
  }
  if (bureau !== 'Unknown') {
    const nearBureau = text.match(new RegExp(`${bureau}[^\\d]{0,40}(\\d{3})`, 'i'));
    if (nearBureau?.[1]) {
      const val = Number(nearBureau[1]);
      if (val >= 300 && val <= 900) return val;
    }
  }
  return null;
}

function parseAccountsFromText(text: string): NormalizedAccount[] {
  const accounts: NormalizedAccount[] = [];
  const blocks = text.split(/(?=lender\s*[:\-]|member\s+name\s*[:\-]|account\s+details\s*\d*)/i);

  for (const block of blocks) {
    const lenderMatch = block.match(/(?:lender|member\s+name|bank|institution)\s*[:\-]\s*([A-Za-z0-9 &.,'-]{3,48})/i);
    if (!lenderMatch) continue;

    const lenderName = lenderMatch[1].trim().split('\n')[0];
    const typeMatch = block.match(/(?:account\s+type|type|facility)\s*[:\-]\s*([A-Za-z ]{3,32})/i);
    const statusMatch = block.match(/(?:account\s+status|status)\s*[:\-]\s*([A-Za-z -]{3,24})/i);
    const limitMatch = block.match(/(?:credit\s+limit|high\s+credit|limit)\s*[:\-]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+)/i);
    const sanctionedMatch = block.match(/(?:sanctioned\s+amount|loan\s+amount)\s*[:\-]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+)/i);
    const balanceMatch = block.match(/(?:current\s+balance|outstanding\s+balance|balance)\s*[:\-]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+)/i);
    const overdueMatch = block.match(/(?:overdue\s+amount|amount\s+overdue|overdue)\s*[:\-]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+)/i);
    const emiMatch = block.match(/(?:emi\s+amount|emi)\s*[:\-]\s*(?:₹|Rs\.?|INR)?\s*([\d,]+)/i);
    const openedMatch = block.match(/(?:opened|open\s+date|date\s+opened)\s*[:\-]\s*([\d/\-]{8,10})/i);
    const closedMatch = block.match(/(?:closed|close\s+date|date\s+closed)\s*[:\-]\s*([\d/\-]{8,10})/i);
    const missedMatch = block.match(/(?:missed\s+payments?|late\s+payments?)\s*[:\-]\s*(\d{1,3})/i);
    const maxDpdMatch = block.match(/(?:max\s+dpd|highest\s+dpd)\s*[:\-]\s*(\d{1,3})/i);

    const paymentMonths: Array<{ month: string; status: string; dpd: number | null }> = [];
    const monthRegex = /\b(20\d{2}-\d{2})\s*[:\-]\s*(STD|SMA|DBT|LSS|XXX|\d{3})\b/gi;
    let mMatch: RegExpExecArray | null;
    while ((mMatch = monthRegex.exec(block)) !== null) {
      const status = mMatch[2].toUpperCase();
      const dpd = /^\d{3}$/.test(status) ? Number(status) : status === 'STD' ? 0 : null;
      paymentMonths.push({ month: mMatch[1], status, dpd });
    }

    accounts.push(
      normalizeAccount({
        lenderName,
        accountType: typeMatch ? (typeMatch[1] as NormalizedAccount['accountType']) : 'other',
        accountStatus: statusMatch ? (statusMatch[1] as NormalizedAccount['accountStatus']) : 'unknown',
        creditLimit: limitMatch ? parseNullableNumber(limitMatch[1]) : null,
        sanctionedAmount: sanctionedMatch ? parseNullableNumber(sanctionedMatch[1]) : null,
        outstandingBalance: balanceMatch ? parseNullableNumber(balanceMatch[1]) : null,
        overdueAmount: overdueMatch ? parseNullableNumber(overdueMatch[1]) : null,
        emiAmount: emiMatch ? parseNullableNumber(emiMatch[1]) : null,
        openedAt: openedMatch ? normalizeDateString(openedMatch[1]) : null,
        closedAt: closedMatch ? normalizeDateString(closedMatch[1]) : null,
        missedPaymentCount: missedMatch ? Number(missedMatch[1]) : null,
        maxDpd: maxDpdMatch ? Number(maxDpdMatch[1]) : null,
        paymentHistory: paymentMonths.length > 0 ? { months: paymentMonths.slice(0, 36) } : null,
      })
    );
  }

  return accounts;
}

function parseEnquiriesFromText(text: string): NormalizedEnquiry[] {
  const enquiries: NormalizedEnquiry[] = [];
  const enquirySectionIdx = text.toLowerCase().indexOf('enquir');
  if (enquirySectionIdx === -1) return enquiries;

  const section = text.slice(enquirySectionIdx);
  const lines = section.split('\n');
  for (const line of lines.slice(0, 60)) {
    const dateMatch = line.match(/(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})/);
    if (!dateMatch) continue;
    const cleanedLender = line
      .replace(dateMatch[0], '')
      .replace(/[^A-Za-z0-9 &.'-]/g, ' ')
      .trim()
      .slice(0, 40);
    if (cleanedLender.length >= 3) {
      enquiries.push(
        normalizeEnquiry({
          lenderName: cleanedLender,
          enquiryType: 'hard',
          enquiryDate: normalizeDateString(dateMatch[0]),
        })
      );
    }
  }
  return enquiries.slice(0, 20);
}

/**
 * Bureau-aware PDF text extraction adapter.
 * Supports CIBIL-style, Experian-style, CRIF-style, and Equifax-style text PDFs.
 * Never converts missing fields to zero. Detects scanned/image-only and encrypted PDFs gracefully.
 */
export async function extractCreditReportFromPdf(buffer: Buffer): Promise<ExtractionResult> {
  if (!isValidPdfMagicBytes(buffer)) {
    return {
      success: false,
      requiresManualReview: true,
      errorReason: 'invalid_pdf',
      errorMessage: 'The uploaded file does not appear to be a valid PDF document.',
      bureau: 'Unknown',
      extractedReport: normalizeReport({ accounts: [], enquiries: [], extractionConfidence: 0 }),
    };
  }

  let fullText = '';
  try {
    const uint8 = new Uint8Array(buffer);
    const result = await extractText(uint8, { mergePages: true });
    fullText = Array.isArray(result.text) ? result.text.join('\n') : String(result.text ?? '');
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('password') || msg.includes('encrypted')) {
      return {
        success: false,
        requiresManualReview: true,
        errorReason: 'password_protected',
        errorMessage:
          'This PDF appears to be password-protected. Bureau PDFs are often locked with your date of birth or phone number. Please unlock a copy locally or enter your accounts manually.',
        bureau: 'Unknown',
        extractedReport: normalizeReport({
          accounts: [],
          enquiries: [],
          extractionConfidence: 0,
          dataQualityNotes: ['PDF was password-protected and could not be read automatically.'],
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
        'This PDF appears to be scanned or image-only. Optical character recognition (OCR) is not enabled in this environment. Please enter your account details manually below.',
      bureau: 'Unknown',
      extractedReport: normalizeReport({
        accounts: [],
        enquiries: [],
        extractionConfidence: 0.1,
        dataQualityNotes: ['Scanned/image-only PDF detected; OCR adapter not configured.'],
      }),
    };
  }

  // Strip untrusted control chars before parsing
  const sanitizedText = trimmed.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ');
  const bureau = normalizeBureau(detectBureauFromText(sanitizedText));
  const score = parseScoreFromText(sanitizedText, bureau);
  const dateMatch = sanitizedText.match(/(?:report\s+date|date\s+of\s+report|generated\s+on)\s*[:\-]\s*([\d/\-]{8,10})/i);
  const reportDate = dateMatch ? normalizeDateString(dateMatch[1]) : null;
  const accounts = parseAccountsFromText(sanitizedText);
  const enquiries = parseEnquiriesFromText(sanitizedText);

  const notes: string[] = [];
  let confidence = 0.35;
  if (bureau !== 'Unknown') confidence += 0.15;
  if (score !== null) confidence += 0.2;
  if (accounts.length > 0) confidence += 0.2;
  if (reportDate) confidence += 0.05;

  if (score === null) notes.push('Credit score was not detected automatically — please enter or verify.');
  if (accounts.length === 0) {
    notes.push('Structured accounts could not be reliably parsed from this layout. Please add accounts manually on the review screen.');
  } else {
    notes.push('Review every extracted limit, balance, and status against your original PDF before running analysis.');
  }

  return {
    success: true,
    requiresManualReview: true,
    bureau,
    extractedReport: normalizeReport({
      bureau,
      reportDate: reportDate ?? new Date().toISOString().slice(0, 10),
      score,
      extractionConfidence: Number(Math.min(0.95, confidence).toFixed(2)),
      accounts,
      enquiries,
      dataQualityNotes: notes,
    }),
  };
}
