import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { analyzeCreditReport } from '../../src/lib/credit/analyze.ts';
import { DEMO_LATEST_REPORT } from '../../src/lib/credit/demo-data.ts';
import { normalizeReport } from '../../src/lib/credit/normalize.ts';
import {
  isValidAttachmentMagicBytes,
  isValidPdfMagicBytes,
} from '../../src/lib/credit/parsers/extract.ts';
import {
  answerCreditQuestion,
  explainCreditFinding,
} from '../../src/lib/ai/explain.ts';
import {
  profilePatchSchema,
  reminderSendSchema,
} from '../../src/lib/validation/schemas.ts';

describe('attachment & PDF magic-byte validation', () => {
  it('accepts genuine PDF headers and rejects disguised content', () => {
    expect(isValidPdfMagicBytes(Buffer.from('%PDF-1.7\ncontent'))).toBe(true);
    expect(isValidPdfMagicBytes(Buffer.from('<html>not a pdf</html>'))).toBe(false);
    expect(isValidPdfMagicBytes(Buffer.from('%PD'))).toBe(false);
  });

  it('validates PNG and JPEG magic bytes for dispute attachments', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    const spoofed = Buffer.from('<script>alert(1)</script>');

    expect(isValidAttachmentMagicBytes(png, 'image/png')).toBe(true);
    expect(isValidAttachmentMagicBytes(spoofed, 'image/png')).toBe(false);
    expect(isValidAttachmentMagicBytes(jpeg, 'image/jpeg')).toBe(true);
    expect(isValidAttachmentMagicBytes(spoofed, 'image/jpeg')).toBe(false);
    expect(isValidAttachmentMagicBytes(Buffer.from('%PDF-1.4'), 'application/pdf')).toBe(true);
    expect(isValidAttachmentMagicBytes(spoofed, 'application/pdf')).toBe(false);
    expect(isValidAttachmentMagicBytes(png, 'text/html')).toBe(false);
  });
});

describe('deterministic credit analysis resilience without AI credentials', () => {
  const prevGeminiKey = process.env['GEMINI_API_KEY'];

  beforeEach(() => {
    delete process.env['GEMINI_API_KEY'];
  });

  afterEach(() => {
    if (prevGeminiKey === undefined) delete process.env['GEMINI_API_KEY'];
    else process.env['GEMINI_API_KEY'] = prevGeminiKey;
  });

  it('completes full deterministic analysis and falls back safely for AI explanations and Q&A', async () => {
    const normalized = normalizeReport(DEMO_LATEST_REPORT);
    const analysis = analyzeCreditReport(normalized);

    expect(analysis.findings.length).toBeGreaterThan(0);
    expect(analysis.utilization.aggregateUtilization).toBeCloseTo(61.33, 2);

    const explanation = await explainCreditFinding(analysis.findings[0]);
    expect(explanation.source).toBe('deterministic_fallback');
    expect(explanation.recommendedActions.length).toBeGreaterThan(0);

    const qa = await answerCreditQuestion('Why is my utilization high?', {
      utilizationPercent: analysis.utilization.aggregateUtilization,
    });
    expect(qa.source).toBe('deterministic_fallback');
    expect(qa.answer.length).toBeGreaterThan(10);
  });
});

describe('profile and reminder delivery validation schemas', () => {
  it('validates allowed profile patch fields and rejects invalid enums', () => {
    expect(
      profilePatchSchema.safeParse({
        firstName: 'Aarav',
        employmentCategory: 'salaried',
        notificationPrefs: {
          inApp: true,
          emailDigest: false,
          paymentReminders: true,
          disputeFollowups: true,
        },
      }).success
    ).toBe(true);

    expect(
      profilePatchSchema.safeParse({
        employmentCategory: 'invalid_role',
      }).success
    ).toBe(false);
  });

  it('accepts only email or whatsapp channels in reminderSendSchema', () => {
    expect(reminderSendSchema.safeParse({ channel: 'email' }).success).toBe(true);
    expect(reminderSendSchema.safeParse({ channel: 'whatsapp', recipient: '+919876543210' }).success).toBe(true);
    expect(reminderSendSchema.safeParse({ channel: 'sms' }).success).toBe(false);
  });
});
