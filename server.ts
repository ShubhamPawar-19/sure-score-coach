import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { assertDatabaseConnection, db } from './src/db/index.ts';
import {
  consentRecords,
  creditAccounts,
  creditEnquiries,
  creditFindings,
  creditProgressSnapshots,
  creditReports,
  disputes,
  financialProfiles,
  notifications,
  recommendations,
  reminders,
  userActions,
  userProfiles,
} from './src/db/schema.ts';
import {
  activateDemoMode,
  clearDemoData,
  createReportWithChildren,
  deleteAllUserData,
  getDashboardData,
  getFullProfile,
  getOrCreateUser,
  loadNormalizedReportById,
  logAuditEvent,
  recordAssessmentEvent,
  runAndPersistAnalysis,
} from './src/db/service.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { requireUploadsAllowed } from './src/middleware/demo-mode.ts';
import { answerCreditQuestion, explainCreditFinding } from './src/lib/ai/explain.ts';
import { compareReports } from './src/lib/credit/compare.ts';
import { analyzeCreditReport } from './src/lib/credit/analyze.ts';
import {
  extractCreditReportFromPdf,
  isValidAttachmentMagicBytes,
  isValidPdfMagicBytes,
} from './src/lib/credit/parsers/extract.ts';
import { createRateLimiter } from './src/lib/security/rate-limit.ts';
import { deletePrivateFile, readPrivateFile, savePrivateFile } from './src/lib/security/storage.ts';
import {
  assertStorageConfigurationReady,
  warnIfEphemeralStorageInProduction,
} from './src/lib/storage/index.ts';
import {
  formatBytesLabel,
  getMaxUploadBytes,
  getPublicRuntimeConfig,
  isEmailEndpointConfigured,
  isGeminiConfigured,
} from './src/lib/config.ts';
import {
  getExternalChannelsStatus,
  sendOptionalReminderNotification,
} from './src/lib/notifications/index.ts';
import {
  creditHealthCheckSchema,
  disputeCreateSchema,
  disputePatchSchema,
  financialProfileUpsertSchema,
  manualReportSchema,
  onboardingSchema,
  profilePatchSchema,
  recommendationPatchSchema,
  reminderCreateSchema,
  reminderPatchSchema,
  reminderSendSchema,
} from './src/lib/validation/schemas.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_UPLOAD_BYTES = getMaxUploadBytes();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

function handleSingleFileUpload(req: express.Request, res: express.Response, next: express.NextFunction) {
  upload.single('file')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({
          error: `File exceeds the maximum allowed size of ${formatBytesLabel(MAX_UPLOAD_BYTES)}.`,
        });
        return;
      }
      res.status(400).json({ error: 'Unable to process uploaded file.' });
      return;
    }
    next();
  });
}

const aiLimiter = createRateLimiter({ name: 'ai', windowMs: 60_000, maxRequests: 20 });
const uploadLimiter = createRateLimiter({ name: 'upload', windowMs: 60_000, maxRequests: 10 });
const checkLimiter = createRateLimiter({ name: 'public-check', windowMs: 60_000, maxRequests: 30 });

const CIBIL_DISPUTE_URL = 'https://www.cibil.com/consumer-dispute-resolution';

function parsePositiveInt(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

async function resolveCurrentUser(req: AuthRequest) {
  const uid = req.user?.uid;
  const email = req.user?.email ?? '';
  const name = (req.user?.name as string | undefined) ?? null;
  if (!uid) return null;
  return getOrCreateUser(uid, email, name);
}

const app = express();
app.disable('x-powered-by');
// Trust exactly one upstream proxy hop (Google Cloud Run front-end load balancer)
// so req.ip reflects the real client IP without trusting arbitrary spoofed headers.
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Security headers (never set X-Frame-Options to avoid breaking iframe preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Defense-in-depth: never allow direct HTTP access to private uploads or env/VCS dotfiles
const blockedStorageName = path.basename(
  path.resolve(process.env['LOCAL_STORAGE_DIR']?.trim() || '.private_uploads')
).toLowerCase();

app.use((req, res, next) => {
  let decodedPath = req.path;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    res.status(400).json({ error: 'Invalid request path.' });
    return;
  }
  const normalized = decodedPath.replace(/\\/g, '/').toLowerCase();
  const segments = normalized.split('/').filter(Boolean);
  const hitsPrivateStorage =
    segments.includes('.private_uploads') ||
    (blockedStorageName.length > 0 && blockedStorageName !== '.' && segments.includes(blockedStorageName));
  const hitsSensitiveDotfile = segments.some(
    (s) => s === '.env' || s.startsWith('.env.') || s === '.git'
  );
  if (hitsPrivateStorage || hitsSensitiveDotfile) {
    res.status(404).end();
    return;
  }
  next();
});

// ---------------------------------------------------------------------------
// Public endpoints
// ---------------------------------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/config', (_req, res) => {
  res.json(getPublicRuntimeConfig());
});

app.post('/api/credit-health-check', checkLimiter, async (req, res) => {
  const parsed = creditHealthCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all assessment questions.', details: parsed.error.flatten() });
    return;
  }

  const { sessionId, approximateScore, activeCards, mainConcern, hasMissedPayments, knowsUtilization } =
    parsed.data;

  await recordAssessmentEvent(sessionId, 'assessment_completed', {
    approximateScore,
    activeCards,
    mainConcern,
  });

  const priorities: Array<{ title: string; detail: string; priority: 'high' | 'medium' | 'low' }> = [];

  if (hasMissedPayments === 'yes_recent') {
    priorities.push({
      title: 'Check for active overdue amounts first',
      detail:
        'Recent missed payments can signal active overdue balances. Verify directly with each lender and plan affordable steps before adding new credit.',
      priority: 'high',
    });
  } else if (hasMissedPayments === 'yes_past') {
    priorities.push({
      title: 'Protect upcoming due dates',
      detail:
        'Historical missed payments are not automatically removed by paying now, so building uninterrupted on-time months ahead is key.',
      priority: 'medium',
    });
  }

  if (knowsUtilization === 'over_50' || mainConcern === 'high_utilization') {
    priorities.push({
      title: 'Review revolving card balances',
      detail:
        'Using more than 50% of combined card limits is elevated under general product guidance. Bringing balances down gradually within your budget helps.',
      priority: 'high',
    });
  } else if (knowsUtilization === '30_to_50') {
    priorities.push({
      title: 'Keep an eye on card utilization',
      detail: 'Balances between 30% and 50% are moderate; steady repayments can bring more breathing room.',
      priority: 'medium',
    });
  } else if (knowsUtilization === 'unsure' && activeCards !== '0') {
    priorities.push({
      title: 'Calculate your exact revolving utilization',
      detail: 'Uploading a report or entering your card limits reveals your real utilization ratio immediately.',
      priority: 'medium',
    });
  }

  if (mainConcern === 'possible_error') {
    priorities.push({
      title: 'Audit account statuses and balances line by line',
      detail:
        'Look closely for duplicate entries, closed accounts still showing balances, or unrecognized enquiries before raising a formal dispute.',
      priority: 'high',
    });
  }

  if (mainConcern === 'many_enquiries') {
    priorities.push({
      title: 'Pause non-essential applications',
      detail: 'Multiple recent hard enquiries can indicate active credit seeking. Let existing applications settle.',
      priority: 'medium',
    });
  }

  if (priorities.length === 0) {
    priorities.push({
      title: 'Verify report completeness regularly',
      detail: 'Even healthy profiles benefit from quarterly reviews to spot unexpected enquiries or reporting mistakes early.',
      priority: 'low',
    });
  }

  const summary =
    approximateScore === 'below_600' || approximateScore === '600_679'
      ? 'Your preliminary answers highlight practical areas worth verifying in an actual credit report. Focusing on accuracy, overdue balances, and utilization usually gives the clearest next steps.'
      : approximateScore === '680_749'
        ? 'Your profile sounds reasonably established, with a few targeted habits that may help you maintain strong credit health.'
        : 'Your self-reported range looks steady. Periodic verification helps protect your record against unexpected reporting errors.';

  res.json({
    preliminary: true,
    disclaimer:
      'This is a preliminary educational assessment based only on your self-reported answers. It is not equivalent to a credit report analysis and does not predict or guarantee score changes.',
    summary,
    priorities,
    suggestedNextStep: 'Sign in to explore the interactive demo report or upload your own PDF for deterministic analysis.',
  });
});

app.post('/api/events', checkLimiter, async (req, res) => {
  const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : 'anon';
  const eventName = typeof req.body?.eventName === 'string' ? req.body.eventName : '';
  const allowed = new Set([
    'assessment_started',
    'signup_started',
    'signup_completed',
    'report_uploaded',
    'analysis_completed',
    'first_action_completed',
  ]);
  if (!allowed.has(eventName)) {
    res.status(400).json({ error: 'Invalid event name.' });
    return;
  }
  await recordAssessmentEvent(sessionId, eventName);
  res.json({ recorded: true });
});

// ---------------------------------------------------------------------------
// Authenticated API endpoints
// ---------------------------------------------------------------------------

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const { profile, consents, notifications: notifs } = await getFullProfile(user.id);
    res.json({
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        name: user.name,
      },
      profile,
      consents,
      unreadNotifications: notifs.filter((n) => !n.readAt).length,
      aiConfigured: isGeminiConfigured(),
      config: getPublicRuntimeConfig(),
    });
  } catch {
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

app.post('/api/onboarding', requireAuth, async (req: AuthRequest, res) => {
  const parsed = onboardingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid onboarding details.', details: parsed.error.flatten() });
    return;
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const {
      firstName,
      ageRange,
      employmentCategory,
      creditGoals,
      consentDataProcessing,
      consentAiExplanations,
      consentAnalytics,
    } = parsed.data;

    const [profile] = await db
      .update(userProfiles)
      .set({
        firstName,
        ageRange: ageRange ?? null,
        employmentCategory: employmentCategory ?? null,
        creditGoals,
        onboardingCompletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, user.id))
      .returning();


    await db.insert(consentRecords).values([
      {
        userId: user.id,
        consentType: 'data_processing',
        granted: consentDataProcessing,
        version: '2026.1',
      },
      {
        userId: user.id,
        consentType: 'ai_explanations',
        granted: consentAiExplanations,
        version: '2026.1',
      },
      {
        userId: user.id,
        consentType: 'analytics',
        granted: consentAnalytics,
        version: '2026.2',
      },
    ]);


    await logAuditEvent(user.id, 'onboarding_completed', 'user_profile', profile?.id ?? user.id, {
      goalsCount: creditGoals.length,
    });

    res.json({ profile });
  } catch {
    res.status(500).json({ error: 'Failed to save onboarding details.' });
  }
});

// Optional financial profile used for affordability-aware recommendations.
app.get('/api/financial-profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const [profile] = await db
      .select()
      .from(financialProfiles)
      .where(eq(financialProfiles.userId, user.id))
      .limit(1);

    res.json({ profile: profile ?? null });
  } catch {
    res.status(500).json({ error: 'Failed to retrieve financial profile.' });
  }
});

app.put('/api/financial-profile', requireAuth, async (req: AuthRequest, res) => {
  const parsed = financialProfileUpsertSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid financial profile values.',
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const now = new Date();

    const updates: Partial<typeof financialProfiles.$inferInsert> = {
      ...parsed.data,
      updatedAt: now,
      lastReviewedAt: now,
    };

    const [profile] = await db
      .insert(financialProfiles)
      .values({
        userId: user.id,
        ...parsed.data,
        updatedAt: now,
        lastReviewedAt: now,
      })
      .onConflictDoUpdate({
        target: financialProfiles.userId,
        set: updates,
      })
      .returning();

    res.json({ profile });
  } catch {
    res.status(500).json({ error: 'Failed to save financial profile.' });
  }
});

app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
  const parsed = profilePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update values.', details: parsed.error.flatten() });
    return;
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const updates: Partial<typeof userProfiles.$inferInsert> = { updatedAt: new Date() };
    if (parsed.data.firstName !== undefined) {
      updates.firstName = parsed.data.firstName;
    }
    if (parsed.data.employmentCategory !== undefined) {
      updates.employmentCategory = parsed.data.employmentCategory;
    }
    if (parsed.data.creditGoals !== undefined) {
      updates.creditGoals = parsed.data.creditGoals;
    }
    if (parsed.data.notificationPrefs !== undefined) {
      updates.notificationPrefs = {
        inApp: parsed.data.notificationPrefs.inApp,
        emailDigest: isEmailEndpointConfigured()
          ? parsed.data.notificationPrefs.emailDigest
          : false,
        paymentReminders: parsed.data.notificationPrefs.paymentReminders,
        disputeFollowups: parsed.data.notificationPrefs.disputeFollowups,
      };
    }

    const [profile] = await db
      .update(userProfiles)
      .set(updates)
      .where(eq(userProfiles.userId, user.id))
      .returning();

    res.json({ profile });
  } catch {
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

app.post('/api/consents', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const consentType = typeof req.body?.consentType === 'string' ? req.body.consentType : '';
    const granted = Boolean(req.body?.granted);
    if (!['data_processing', 'ai_explanations', 'analytics'].includes(consentType)) {
      res.status(400).json({ error: 'Invalid consent type.' });
      return;
    }

    const [record] = await db
      .insert(consentRecords)
      .values({
        userId: user.id,
        consentType,
        granted,
        version: consentType === 'analytics' ? '2026.2' : '2026.1',
        revokedAt: granted ? null : new Date(),
      })
      .returning();

    await logAuditEvent(user.id, granted ? 'consent_granted' : 'consent_revoked', 'consent', record.id, {
      consentType,
    });

    res.json({ consent: record });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update consent preference.' });
  }
});

app.post('/api/account/delete', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    if (req.body?.confirm !== 'DELETE') {
      res.status(400).json({ error: 'Please type DELETE to confirm permanent account removal.' });
      return;
    }

    await deleteAllUserData(user.id);
    res.json({ deleted: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete user data.' });
  }
});

app.post('/api/demo/activate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const result = await activateDemoMode(user.id);
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Failed to load demo data.' });
  }
});

app.post('/api/demo/clear', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    await clearDemoData(user.id);
    res.json({ cleared: true });
  } catch {
    res.status(500).json({ error: 'Failed to clear demo data.' });
  }
});

app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const data = await getDashboardData(user.id);
    res.json(data);
  } catch {
    res.status(500).json({ error: 'Failed to load dashboard.' });
  }
});

// Reports
app.get('/api/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const rows = await db
      .select()
      .from(creditReports)
      .where(eq(creditReports.userId, user.id))
      .orderBy(desc(creditReports.reportDate), desc(creditReports.id));

    res.json({ reports: rows });
  } catch (error) {
    res.status(500).json({ error: 'Failed to list reports.' });
  }
});

app.get('/api/reports/compare', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const fromId = parsePositiveInt(req.query.from as string | undefined);
    const toId = parsePositiveInt(req.query.to as string | undefined);
    if (!fromId || !toId) {
      res.status(400).json({ error: 'Two valid report IDs are required for comparison.' });
      return;
    }

    const fromLoaded = await loadNormalizedReportById(user.id, fromId);
    const toLoaded = await loadNormalizedReportById(user.id, toId);
    if (!fromLoaded || !toLoaded) {
      res.status(404).json({ error: 'One or both selected reports could not be found.' });
      return;
    }

    const comparison = compareReports(fromLoaded.normalized, toLoaded.normalized);
    res.json({ comparison, previous: fromLoaded.reportRow, latest: toLoaded.reportRow });
  } catch (error) {
    res.status(500).json({ error: 'Failed to compare reports.' });
  }
});

app.get('/api/reports/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const reportId = parsePositiveInt(req.params.id);
    if (!reportId) return void res.status(400).json({ error: 'Invalid report ID.' });

    const loaded = await loadNormalizedReportById(user.id, reportId);
    if (!loaded) return void res.status(404).json({ error: 'Report not found.' });

    const isConfirmed = loaded.reportRow.extractionStatus === 'completed';
    const analysis = isConfirmed ? analyzeCreditReport(loaded.normalized) : null;
    const findings = isConfirmed
      ? await db
        .select()
        .from(creditFindings)
        .where(and(eq(creditFindings.reportId, reportId), eq(creditFindings.userId, user.id)))
      : [];

    res.json({
      report: loaded.reportRow,
      accounts: loaded.accounts,
      enquiries: loaded.enquiries,
      findings,
      analysis,
      analysisPending: !isConfirmed,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load report details.' });
  }
});

app.post(
  '/api/reports/upload',
  requireAuth,
  requireUploadsAllowed,
  uploadLimiter,
  handleSingleFileUpload,
  async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      if (!user) return void res.status(401).json({ error: 'Unauthorized' });

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a PDF file to upload.' });
        return;
      }

      if (file.mimetype !== 'application/pdf' || !isValidPdfMagicBytes(file.buffer)) {
        res.status(400).json({ error: 'Only valid PDF documents are accepted.' });
        return;
      }

      const stored = await savePrivateFile(file.buffer, 'reports', 'pdf');

      // Duplicate submission check
      const dupes = await db
        .select({ id: creditReports.id })
        .from(creditReports)
        .where(and(eq(creditReports.userId, user.id), eq(creditReports.fileHash, stored.fileHash)))
        .limit(1);

      if (dupes.length > 0) {
        await deletePrivateFile('reports', stored.fileId);
        res.status(409).json({
          error: 'This exact PDF file appears to have already been uploaded.',
          existingReportId: dupes[0].id,
        });
        return;
      }

      const extraction = await extractCreditReportFromPdf(file.buffer);
      const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);

      const report = await createReportWithChildren(user.id, {
        bureau: extraction.extractedReport.bureau,
        reportDate: extraction.extractedReport.reportDate,
        score: extraction.extractedReport.score,
        scoreRange: extraction.extractedReport.scoreRange,
        uploadMethod: 'pdf',
        extractionStatus: extraction.success ? 'review_required' : 'failed',
        extractionConfidence: extraction.extractedReport.extractionConfidence,
        uploadedFileId: stored.fileId,
        originalFileName: safeName,
        fileHash: stored.fileHash,
        isDemo: false,
        dataQualityNotes: extraction.errorMessage
          ? [extraction.errorMessage, ...extraction.extractedReport.dataQualityNotes]
          : extraction.extractedReport.dataQualityNotes,
        accounts: extraction.extractedReport.accounts,
        enquiries: extraction.extractedReport.enquiries,
      });

      await logAuditEvent(user.id, 'report_uploaded', 'credit_report', report.id, {
        bureau: report.bureau,
        extractionSuccess: extraction.success,
        errorReason: extraction.errorReason ?? null,
      });

      await db.insert(notifications).values({
        userId: user.id,
        title: extraction.success ? 'PDF uploaded — review extracted details' : 'PDF requires manual review',
        message: extraction.success
          ? `We extracted ${extraction.extractedReport.accounts.length} account(s). Please verify all figures before running analysis.`
          : extraction.errorMessage ?? 'Unable to read this PDF automatically.',
        type: extraction.success ? 'info' : 'warning',
      });

      res.status(201).json({
        report,
        extraction: {
          success: extraction.success,
          requiresManualReview: extraction.requiresManualReview,
          errorReason: extraction.errorReason ?? null,
          errorMessage: extraction.errorMessage ?? null,
          extractedAccountCount: extraction.extractedReport.accounts.length,
        },
      });
    } catch {
      res.status(500).json({ error: 'Report upload failed.' });
    }
  }
);

app.post('/api/reports/manual', requireAuth, requireUploadsAllowed, async (req: AuthRequest, res) => {
  const parsed = manualReportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please check your report details.', details: parsed.error.flatten() });
    return;
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const { bureau, reportDate, score, scoreRange, accounts, enquiries } = parsed.data;
    const report = await createReportWithChildren(user.id, {
      bureau,
      reportDate: reportDate ?? null,
      score: score ?? null,
      scoreRange,
      uploadMethod: 'manual',
      extractionStatus: 'processing',
      extractionConfidence: null,
      isDemo: false,
      dataQualityNotes: ['Entered manually by the user — figures not independently verified by a bureau.'],
      accounts: accounts.map((a) => ({
        lenderName: a.lenderName,
        accountType: a.accountType,
        accountStatus: a.accountStatus,
        openedAt: a.openedAt ?? null,
        closedAt: a.closedAt ?? null,
        creditLimit: a.creditLimit ?? null,
        sanctionedAmount: a.sanctionedAmount ?? null,
        outstandingBalance: a.outstandingBalance ?? null,
        overdueAmount: a.overdueAmount ?? null,
        emiAmount: a.emiAmount ?? null,
        lastReportedAt: a.lastReportedAt ?? null,
        paymentHistory: null,
        missedPaymentCount: a.missedPaymentCount ?? null,
        maxDpd: a.maxDpd ?? null,
        ownershipType: a.ownershipType,
        accountRefMasked: null,
      })),
      enquiries: enquiries.map((e) => ({
        lenderName: e.lenderName,
        enquiryType: e.enquiryType,
        accountCategory: e.accountCategory ?? null,
        enquiryDate: e.enquiryDate ?? null,
      })),
    });

    const result = await runAndPersistAnalysis(user.id, report.id);
    await db.insert(notifications).values({
      userId: user.id,
      title: 'Manual credit report analyzed',
      message: `Generated ${result?.findings.length ?? 0} findings and personalized action steps for your ${bureau} entry.`,
      type: 'action',
    });

    res.status(201).json({ report, analysis: result?.analysis, findings: result?.findings ?? [] });
  } catch {
    res.status(500).json({ error: 'Failed to save manual report.' });
  }
});

app.post('/api/reports/:id/confirm', requireAuth, async (req: AuthRequest, res) => {
  const reportId = parsePositiveInt(req.params.id);
  if (!reportId) return void res.status(400).json({ error: 'Invalid report ID.' });

  const parsed = manualReportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please review the account entries before saving.', details: parsed.error.flatten() });
    return;
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const [existing] = await db
      .select()
      .from(creditReports)
      .where(and(eq(creditReports.id, reportId), eq(creditReports.userId, user.id)))
      .limit(1);

    if (!existing) return void res.status(404).json({ error: 'Report not found.' });

    const { bureau, reportDate, score, accounts, enquiries } = parsed.data;
    const confirmedNotes = [
      ...(existing.dataQualityNotes ?? []).filter(
        (n) => !n.toLowerCase().includes('review every extracted')
      ),
      'Reviewed and confirmed by the user before final deterministic analysis.',
    ];

    await db
      .update(creditReports)
      .set({
        bureau,
        reportDate: reportDate ?? null,
        score: score ?? null,
        // Preserve the original extraction confidence.
        dataQualityNotes: confirmedNotes,
        updatedAt: new Date(),
      })
      .where(and(eq(creditReports.id, reportId), eq(creditReports.userId, user.id)));

    await db
      .delete(creditAccounts)
      .where(and(eq(creditAccounts.reportId, reportId), eq(creditAccounts.userId, user.id)));
    await db
      .delete(creditEnquiries)
      .where(and(eq(creditEnquiries.reportId, reportId), eq(creditEnquiries.userId, user.id)));

    for (const a of accounts) {
      await db.insert(creditAccounts).values({
        reportId,
        userId: user.id,
        lenderName: a.lenderName,
        accountType: a.accountType,
        accountStatus: a.accountStatus,
        openedAt: a.openedAt ?? null,
        closedAt: a.closedAt ?? null,
        creditLimit: a.creditLimit ?? null,
        sanctionedAmount: a.sanctionedAmount ?? null,
        outstandingBalance: a.outstandingBalance ?? null,
        overdueAmount: a.overdueAmount ?? null,
        emiAmount: a.emiAmount ?? null,
        lastReportedAt: a.lastReportedAt ?? null,
        paymentHistory: a.paymentHistory ?? null,
        missedPaymentCount: a.missedPaymentCount ?? null,
        maxDpd: a.maxDpd ?? null,
        ownershipType: a.ownershipType,
        accountRefMasked: a.accountRefMasked ?? null,
      });
    }

    for (const e of enquiries) {
      await db.insert(creditEnquiries).values({
        reportId,
        userId: user.id,
        lenderName: e.lenderName,
        enquiryType: e.enquiryType,
        accountCategory: e.accountCategory ?? null,
        enquiryDate: e.enquiryDate ?? null,
      });
    }

    const result = await runAndPersistAnalysis(user.id, reportId);
    await logAuditEvent(user.id, 'report_confirmed', 'credit_report', reportId, {
      bureau,
      accountsCount: accounts.length,
      enquiriesCount: enquiries.length,
    });
    res.json({ analysis: result?.analysis, findings: result?.findings ?? [] });
  } catch {
    res.status(500).json({ error: 'Failed to confirm report review.' });
  }
});

app.post('/api/reports/:id/analyze', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const reportId = parsePositiveInt(req.params.id);
    if (!reportId) return void res.status(400).json({ error: 'Invalid report ID.' });

    const result = await runAndPersistAnalysis(user.id, reportId);
    if (!result) return void res.status(404).json({ error: 'Report not found.' });

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to analyze report.' });
  }
});

app.delete('/api/reports/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const reportId = parsePositiveInt(req.params.id);
    if (!reportId) return void res.status(400).json({ error: 'Invalid report ID.' });

    const [row] = await db
      .select()
      .from(creditReports)
      .where(and(eq(creditReports.id, reportId), eq(creditReports.userId, user.id)))
      .limit(1);

    if (!row) return void res.status(404).json({ error: 'Report not found.' });

    if (row.uploadedFileId) {
      await deletePrivateFile('reports', row.uploadedFileId);
    }

    await db
      .delete(creditReports)
      .where(and(eq(creditReports.id, reportId), eq(creditReports.userId, user.id)));

    await logAuditEvent(user.id, 'report_deleted', 'credit_report', reportId);
    res.json({ deleted: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete report.' });
  }
});

// Findings & AI Explanations
app.get('/api/findings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const reportId = parsePositiveInt(req.query.reportId as string | undefined);
    const rows = reportId
      ? await db
        .select()
        .from(creditFindings)
        .where(and(eq(creditFindings.userId, user.id), eq(creditFindings.reportId, reportId)))
      : await db
        .select()
        .from(creditFindings)
        .where(eq(creditFindings.userId, user.id))
        .orderBy(desc(creditFindings.createdAt));

    res.json({ findings: rows });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load findings.' });
  }
});

app.post('/api/ai/explain/:findingId', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const findingId = parsePositiveInt(req.params.findingId);
    if (!findingId) return void res.status(400).json({ error: 'Invalid finding ID.' });

    const [finding] = await db
      .select()
      .from(creditFindings)
      .where(and(eq(creditFindings.id, findingId), eq(creditFindings.userId, user.id)))
      .limit(1);

    if (!finding) return void res.status(404).json({ error: 'Finding not found.' });

    const explanation = await explainCreditFinding({
      findingType: finding.findingType,
      severity: finding.severity as 'high' | 'medium' | 'low' | 'info',
      title: finding.title,
      description: finding.description,
      evidence: finding.evidence,
      confidence: finding.confidence,
      sourceFields: finding.sourceFields,
    });

    await db
      .update(creditFindings)
      .set({ aiExplanation: explanation })
      .where(and(eq(creditFindings.id, findingId), eq(creditFindings.userId, user.id)));

    res.json({ explanation });
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate explanation.' });
  }
});

app.post('/api/ai/ask', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (question.length < 4) {
      res.status(400).json({ error: 'Please enter a short question about your credit report.' });
      return;
    }

    const dashboard = await getDashboardData(user.id);
    const context = dashboard.analysis
      ? {
        bureau: dashboard.analysis.bureau,
        reportDate: dashboard.analysis.reportDate,
        score: dashboard.analysis.score,
        isDemoData: dashboard.latestReport?.isDemo ?? false,
        utilizationPercent: dashboard.analysis.utilization.aggregateUtilization,
        utilizationBand: dashboard.analysis.utilization.band,
        activeAccounts: dashboard.analysis.activeAccounts,
        overdueAccounts: dashboard.analysis.overdueAccounts,
        historicalLateAccounts: dashboard.analysis.historicalLateAccounts,
        recentEnquiries90d: dashboard.analysis.recentEnquiries90d,
        topFindings: dashboard.analysis.findings.slice(0, 5).map((f) => ({
          title: f.title,
          severity: f.severity,
          type: f.findingType,
        })),
      }
      : { message: 'No credit report uploaded yet.' };

    const result = await answerCreditQuestion(question, context);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Unable to answer question right now.' });
  }
});

// Recommendations & Action Plan
app.get('/api/recommendations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const rows = await db
      .select()
      .from(recommendations)
      .where(eq(recommendations.userId, user.id))
      .orderBy(desc(recommendations.updatedAt));

    res.json({ recommendations: rows });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load action plan.' });
  }
});

app.patch('/api/recommendations/:id', requireAuth, async (req: AuthRequest, res) => {
  const recId = parsePositiveInt(req.params.id);
  if (!recId) return void res.status(400).json({ error: 'Invalid recommendation ID.' });

  const parsed = recommendationPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update values.', details: parsed.error.flatten() });
    return;
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const updates: Partial<typeof recommendations.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (parsed.data.status !== undefined) {
      updates.status = parsed.data.status;
      updates.completedAt = parsed.data.status === 'completed' ? new Date() : null;
    }
    if (parsed.data.dueDate !== undefined) updates.dueDate = parsed.data.dueDate;
    if (parsed.data.notes !== undefined) updates.notes = parsed.data.notes;
    if (parsed.data.completionEvidence !== undefined) {
      updates.completionEvidence = parsed.data.completionEvidence;
    }

    // Completion is a one-time transition. The update and its side effects
    // must succeed or fail together.
    if (parsed.data.status === 'completed') {
      const now = new Date();

      const updated = await db.transaction(async (tx) => {
        const [transitioned] = await tx
          .update(recommendations)
          .set({
            ...updates,
            status: 'completed',
            completedAt: now,
          })
          .where(
            and(
              eq(recommendations.id, recId),
              eq(recommendations.userId, user.id),
              ne(recommendations.status, 'completed')
            )
          )
          .returning();

        if (!transitioned) {
          const [existing] = await tx
            .select()
            .from(recommendations)
            .where(
              and(
                eq(recommendations.id, recId),
                eq(recommendations.userId, user.id)
              )
            )
            .limit(1);

          return existing ?? null;
        }

        await tx.insert(userActions).values({
          userId: user.id,
          recommendationId: transitioned.id,
          title: transitioned.title,
          status: 'completed',
          completedAt: now,
          completionEvidence: transitioned.completionEvidence,
          notes: transitioned.notes,
        });

        await tx.insert(notifications).values({
          userId: user.id,
          title: 'Action step marked complete',
          message: `"${transitioned.title}" is now marked complete. Remember to re-upload your next bureau report to verify reported changes.`,
          type: 'action',
        });

        return transitioned;
      });

      if (!updated) {
        return void res.status(404).json({ error: 'Action item not found.' });
      }

      return void res.json({ recommendation: updated });
    }

    // Non-completion updates retain their existing behavior.
    const [updated] = await db
      .update(recommendations)
      .set(updates)
      .where(and(eq(recommendations.id, recId), eq(recommendations.userId, user.id)))
      .returning();

    if (!updated) return void res.status(404).json({ error: 'Action item not found.' });

    res.json({ recommendation: updated });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update action item.' });
  }
});

// Disputes
app.get('/api/disputes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const rows = await db
      .select()
      .from(disputes)
      .where(eq(disputes.userId, user.id))
      .orderBy(desc(disputes.updatedAt));

    res.json({ disputes: rows, officialCibilUrl: CIBIL_DISPUTE_URL });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load disputes.' });
  }
});

app.post('/api/disputes', requireAuth, async (req: AuthRequest, res) => {
  const parsed = disputeCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete the dispute details.', details: parsed.error.flatten() });
    return;
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const { reportId, accountId, lenderName, disputeType, description, status } = parsed.data;

    if (reportId) {
      const [ownedReport] = await db
        .select({ id: creditReports.id })
        .from(creditReports)
        .where(and(eq(creditReports.id, reportId), eq(creditReports.userId, user.id)))
        .limit(1);
      if (!ownedReport) {
        res.status(404).json({ error: 'Referenced credit report not found.' });
        return;
      }
    }

    if (accountId) {
      const accountConditions = reportId
        ? and(
          eq(creditAccounts.id, accountId),
          eq(creditAccounts.userId, user.id),
          eq(creditAccounts.reportId, reportId)
        )
        : and(eq(creditAccounts.id, accountId), eq(creditAccounts.userId, user.id));
      const [ownedAccount] = await db
        .select({ id: creditAccounts.id })
        .from(creditAccounts)
        .where(accountConditions)
        .limit(1);
      if (!ownedAccount) {
        res.status(404).json({ error: 'Referenced credit account not found.' });
        return;
      }
    }

    const summaryText = `Dispute Draft — Lender: ${lenderName}\nIssue Type: ${disputeType.replace(/_/g, ' ')}\nBorrower Statement: ${description}\n\nNote: Prepared in Sure Score Coach. Submit directly via your lender grievance desk or the official bureau dispute portal (${CIBIL_DISPUTE_URL}).`;

    const [created] = await db
      .insert(disputes)
      .values({
        userId: user.id,
        reportId: reportId ?? null,
        accountId: accountId ?? null,
        lenderName,
        disputeType,
        description,
        status: status ?? 'ready_to_submit',
        bureauReferenceUrl: CIBIL_DISPUTE_URL,
        disputeSummary: summaryText,
      })
      .returning();

    await db.insert(notifications).values({
      userId: user.id,
      title: `Dispute draft created for ${lenderName}`,
      message: 'Review your summary and submit directly through the official lender or bureau portal.',
      type: 'dispute',
    });

    await logAuditEvent(user.id, 'dispute_created', 'dispute', created.id, { disputeType });
    res.status(201).json({ dispute: created });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create dispute draft.' });
  }
});

app.patch('/api/disputes/:id', requireAuth, async (req: AuthRequest, res) => {
  const disputeId = parsePositiveInt(req.params.id);
  if (!disputeId) return void res.status(400).json({ error: 'Invalid dispute ID.' });

  const parsed = disputePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid dispute update.' });
    return;
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const [updated] = await db
      .update(disputes)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(disputes.id, disputeId), eq(disputes.userId, user.id)))
      .returning();

    if (!updated) return void res.status(404).json({ error: 'Dispute not found.' });
    res.json({ dispute: updated });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update dispute.' });
  }
});

app.post(
  '/api/disputes/:id/documents',
  requireAuth,
  requireUploadsAllowed,
  uploadLimiter,
  handleSingleFileUpload,
  async (req: AuthRequest, res) => {
    const disputeId = parsePositiveInt(req.params.id);
    if (!disputeId) return void res.status(400).json({ error: 'Invalid dispute ID.' });

    try {
      const user = await resolveCurrentUser(req);
      if (!user) return void res.status(401).json({ error: 'Unauthorized' });

      const file = req.file;
      if (!file) return void res.status(400).json({ error: 'Please choose a supporting file.' });

      const allowedMime = new Set(['application/pdf', 'image/png', 'image/jpeg']);
      if (!allowedMime.has(file.mimetype) || !isValidAttachmentMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({ error: 'Supporting documents must be valid PDF, PNG, or JPEG files.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(disputes)
        .where(and(eq(disputes.id, disputeId), eq(disputes.userId, user.id)))
        .limit(1);

      if (!existing) return void res.status(404).json({ error: 'Dispute not found.' });

      const ext = file.mimetype === 'application/pdf' ? 'pdf' : file.mimetype === 'image/png' ? 'png' : 'jpg';
      const stored = await savePrivateFile(file.buffer, 'disputes', ext);
      const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);

      const docs = [
        ...(existing.supportingDocuments ?? []),
        {
          id: stored.fileId,
          fileName: safeName,
          mimeType: file.mimetype,
          sizeBytes: stored.sizeBytes,
          uploadedAt: new Date().toISOString(),
        },
      ];

      const [updated] = await db
        .update(disputes)
        .set({ supportingDocuments: docs, updatedAt: new Date() })
        .where(and(eq(disputes.id, disputeId), eq(disputes.userId, user.id)))
        .returning();

      res.json({ dispute: updated });
    } catch {
      res.status(500).json({ error: 'Failed to attach supporting document.' });
    }
  });

app.get('/api/disputes/:id/documents/:docId', requireAuth, async (req: AuthRequest, res) => {
  const disputeId = parsePositiveInt(req.params.id);
  const docId = typeof req.params.docId === 'string' ? req.params.docId.trim() : '';
  if (!disputeId) return void res.status(400).json({ error: 'Invalid dispute ID.' });
  if (!/^[a-f0-9-]+\.[a-z0-9]+$/i.test(docId)) {
    return void res.status(400).json({ error: 'Invalid document ID.' });
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const [existing] = await db
      .select()
      .from(disputes)
      .where(and(eq(disputes.id, disputeId), eq(disputes.userId, user.id)))
      .limit(1);

    if (!existing) return void res.status(404).json({ error: 'Dispute not found.' });

    const meta = (existing.supportingDocuments ?? []).find((d) => d.id === docId);
    if (!meta) return void res.status(404).json({ error: 'Attachment not found.' });

    const buffer = await readPrivateFile('disputes', docId);
    if (!buffer) return void res.status(404).json({ error: 'Stored file not found.' });

    const allowedMime = new Set(['application/pdf', 'image/png', 'image/jpeg']);
    const safeMime = allowedMime.has(meta.mimeType) ? meta.mimeType : 'application/octet-stream';
    const download = req.query.download === '1' || req.query.download === 'true';
    const safeFileName = path.basename(meta.fileName).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'attachment';

    res.setHeader('Content-Type', safeMime);
    res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${safeFileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch {
    res.status(500).json({ error: 'Failed to read supporting document.' });
  }
});

app.delete('/api/disputes/:id/documents/:docId', requireAuth, async (req: AuthRequest, res) => {
  const disputeId = parsePositiveInt(req.params.id);
  const docId = typeof req.params.docId === 'string' ? req.params.docId.trim() : '';
  if (!disputeId) return void res.status(400).json({ error: 'Invalid dispute ID.' });
  if (!/^[a-f0-9-]+\.[a-z0-9]+$/i.test(docId)) {
    return void res.status(400).json({ error: 'Invalid document ID.' });
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const [existing] = await db
      .select()
      .from(disputes)
      .where(and(eq(disputes.id, disputeId), eq(disputes.userId, user.id)))
      .limit(1);

    if (!existing) return void res.status(404).json({ error: 'Dispute not found.' });

    const docs = existing.supportingDocuments ?? [];
    const target = docs.find((d) => d.id === docId);
    if (!target) return void res.status(404).json({ error: 'Attachment not found.' });

    await deletePrivateFile('disputes', docId);
    const remaining = docs.filter((d) => d.id !== docId);

    const [updated] = await db
      .update(disputes)
      .set({ supportingDocuments: remaining, updatedAt: new Date() })
      .where(and(eq(disputes.id, disputeId), eq(disputes.userId, user.id)))
      .returning();

    await logAuditEvent(user.id, 'dispute_document_deleted', 'dispute', disputeId, {
      documentId: docId,
      fileName: target.fileName,
    });

    res.json({ dispute: updated, deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete supporting document.' });
  }
});

// Progress
app.get('/api/progress', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const snapshots = await db
      .select()
      .from(creditProgressSnapshots)
      .where(eq(creditProgressSnapshots.userId, user.id))
      .orderBy(asc(creditProgressSnapshots.snapshotDate), asc(creditProgressSnapshots.id));

    const reports = await db
      .select()
      .from(creditReports)
      .where(eq(creditReports.userId, user.id))
      .orderBy(desc(creditReports.reportDate), desc(creditReports.id));

    const completedActions = await db
      .select()
      .from(recommendations)
      .where(and(eq(recommendations.userId, user.id), eq(recommendations.status, 'completed')))
      .orderBy(desc(recommendations.completedAt));

    const userDisputes = await db
      .select()
      .from(disputes)
      .where(eq(disputes.userId, user.id))
      .orderBy(desc(disputes.createdAt));

    let comparison = null;
    if (reports.length >= 2) {
      const prev = await loadNormalizedReportById(user.id, reports[1].id);
      const latest = await loadNormalizedReportById(user.id, reports[0].id);
      if (prev && latest) comparison = compareReports(prev.normalized, latest.normalized);
    }

    res.json({
      snapshots,
      reports,
      completedActions,
      disputes: userDisputes,
      comparison,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load progress timeline.' });
  }
});

// Reminders
app.get('/api/reminders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const rows = await db
      .select()
      .from(reminders)
      .where(eq(reminders.userId, user.id))
      .orderBy(asc(reminders.reminderDate));

    const externalChannels = getExternalChannelsStatus();
    res.json({
      reminders: rows,
      externalChannels,
      externalChannelsConfigured: {
        email: externalChannels.email.readyToSend,
        whatsapp: externalChannels.whatsapp.readyToSend,
      },
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load reminders.' });
  }
});

app.post('/api/reminders', requireAuth, async (req: AuthRequest, res) => {
  const parsed = reminderCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete the reminder fields.' });
    return;
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const [created] = await db
      .insert(reminders)
      .values({
        userId: user.id,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        reminderDate: parsed.data.reminderDate,
        reminderType: parsed.data.reminderType,
        status: 'pending',
      })
      .returning();

    res.status(201).json({ reminder: created });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create reminder.' });
  }
});

app.patch('/api/reminders/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: 'Invalid reminder ID.' });

  const parsed = reminderPatchSchema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid reminder update.' });

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const [updated] = await db
      .update(reminders)
      .set(parsed.data)
      .where(and(eq(reminders.id, id), eq(reminders.userId, user.id)))
      .returning();

    if (!updated) return void res.status(404).json({ error: 'Reminder not found.' });
    res.json({ reminder: updated });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update reminder.' });
  }
});

app.delete('/api/reminders/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: 'Invalid reminder ID.' });

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const deletedRows = await db
      .delete(reminders)
      .where(and(eq(reminders.id, id), eq(reminders.userId, user.id)))
      .returning({ id: reminders.id });
    if (deletedRows.length === 0) {
      return void res.status(404).json({ error: 'Reminder not found.' });
    }
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete reminder.' });
  }
});

app.post('/api/reminders/:id/send', requireAuth, async (req: AuthRequest, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: 'Invalid reminder ID.' });

  const parsed = reminderSendSchema.safeParse(req.body);
  if (!parsed.success) {
    return void res.status(400).json({ error: 'Please choose a valid delivery channel (email or whatsapp).' });
  }

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const [reminder] = await db
      .select()
      .from(reminders)
      .where(and(eq(reminders.id, id), eq(reminders.userId, user.id)));

    if (!reminder) {
      return void res.status(404).json({ error: 'Reminder not found.' });
    }

    const rawRecipient = parsed.data.recipient?.trim() || '';
    let recipient = user.email;
    if (parsed.data.channel === 'email') {
      if (rawRecipient) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawRecipient)) {
          return void res.status(400).json({ error: 'Please provide a valid email address.' });
        }
        recipient = rawRecipient;
      }
    } else {
      recipient = rawRecipient;
      if (recipient && !/^\+?[1-9]\d{7,14}$/.test(recipient)) {
        return void res.status(400).json({
          error: 'Please enter a valid WhatsApp number with country code (e.g. +9198XXXXXXXX).',
        });
      }
    }

    const result = await sendOptionalReminderNotification(parsed.data.channel, {
      to: recipient,
      subject: `Sure Score Coach reminder: ${reminder.title}`,
      body: reminder.description
        ? `${reminder.title} (${reminder.reminderDate}) — ${reminder.description}`
        : `${reminder.title} scheduled for ${reminder.reminderDate}.`,
      metadata: {
        reminderId: String(reminder.id),
        userId: String(user.id),
        category: reminder.reminderType,
        scheduledFor: reminder.reminderDate,
      },
    });

    if (result.status === 'disabled_not_configured') {
      return void res.status(503).json({
        ...result,
        error: result.message,
      });
    }

    if (result.status === 'failed') {
      const httpStatus = result.error === 'MISSING_RECIPIENT' ? 400 : 502;
      return void res.status(httpStatus).json({
        ...result,
        error: result.message,
      });
    }

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to dispatch reminder notification.' });
  }
});

// Notifications
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(30);

    res.json({ notifications: rows });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: 'Invalid notification ID.' });

  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, id), eq(notifications.userId, user.id)));

    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!user) return void res.status(401).json({ error: 'Unauthorized' });

    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(eq(notifications.userId, user.id));

    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// ---------------------------------------------------------------------------
// Frontend serving (Vite middleware in dev, dist/ in production)
// ---------------------------------------------------------------------------

async function startServer() {
  assertStorageConfigurationReady();
  await assertDatabaseConnection();
  warnIfEphemeralStorageInProduction();
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const localDist = path.resolve(__dirname, 'dist');
    const distDir = fs.existsSync(localDist)
      ? localDist
      : path.resolve(__dirname, '..', 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env['PORT'] || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Sure Score Coach listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
