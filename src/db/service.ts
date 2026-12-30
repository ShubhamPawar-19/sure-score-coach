import { and, desc, eq, asc } from 'drizzle-orm';
import { db } from './index.ts';
import {
  assessmentEvents,
  auditLogs,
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
  users,
} from './schema.ts';
import { calculateAffordability } from '../lib/credit/affordability.ts';
import { analyzeCreditReport } from '../lib/credit/analyze.ts';
import { compareReports } from '../lib/credit/compare.ts';
import { DEMO_LATEST_REPORT, DEMO_PREVIOUS_REPORT, DEMO_PROFILE_NAME } from '../lib/credit/demo-data.ts';
import { normalizeReport } from '../lib/credit/normalize.ts';
import type { NormalizedReport } from '../lib/credit/types.ts';
import { deletePrivateFile } from '../lib/security/storage.ts';

function isValidReportDate(date: string | null): date is string {
  return (
    date !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(`${date}T00:00:00.000Z`)) &&
    new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) === date
  );
}

function sanitizeDbError(context: string, error: unknown): Error {
  console.error(`[DB] ${context}:`, error);
  return new Error('Database operation failed. Please try again later.', { cause: error });
}

export async function getOrCreateUser(uid: string, email: string, name?: string | null) {
  try {
    const [user] = await db
      .insert(users)
      .values({ uid, email, name: name ?? null, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();

    const existingProfile = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, user.id))
      .limit(1);

    if (existingProfile.length === 0) {
      const firstName = name?.trim().split(/\s+/)[0] || email.split('@')[0] || 'there';
      await db
        .insert(userProfiles)
        .values({ userId: user.id, firstName })
        .onConflictDoNothing();
    }

    return user;
  } catch (error) {
    throw sanitizeDbError('getOrCreateUser', error);
  }
}

export async function logAuditEvent(
  userId: number | null,
  action: string,
  resourceType: string,
  resourceId?: string | number | null,
  metadata: Record<string, unknown> = {}
) {
  try {
    await db.insert(auditLogs).values({
      userId,
      action,
      resourceType,
      resourceId: resourceId !== undefined && resourceId !== null ? String(resourceId) : null,
      metadata,
    });
  } catch (error) {
    console.error('[AuditLog] Failed to record audit event:', error);
  }
}

export async function getFullProfile(userId: number) {
  try {
    const [profile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    const consents = await db
      .select()
      .from(consentRecords)
      .where(eq(consentRecords.userId, userId))
      .orderBy(desc(consentRecords.grantedAt));

    const notifRows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(30);

    return { profile: profile ?? null, consents, notifications: notifRows };
  } catch (error) {
    throw sanitizeDbError('getFullProfile', error);
  }
}

export async function loadNormalizedReportById(
  userId: number,
  reportId: number
): Promise<{
  reportRow: typeof creditReports.$inferSelect;
  normalized: NormalizedReport;
  accounts: Array<typeof creditAccounts.$inferSelect>;
  enquiries: Array<typeof creditEnquiries.$inferSelect>;
} | null> {
  try {
    const [reportRow] = await db
      .select()
      .from(creditReports)
      .where(and(eq(creditReports.id, reportId), eq(creditReports.userId, userId)))
      .limit(1);

    if (!reportRow) return null;

    const accounts = await db
      .select()
      .from(creditAccounts)
      .where(and(eq(creditAccounts.reportId, reportId), eq(creditAccounts.userId, userId)))
      .orderBy(asc(creditAccounts.id));

    const enquiries = await db
      .select()
      .from(creditEnquiries)
      .where(and(eq(creditEnquiries.reportId, reportId), eq(creditEnquiries.userId, userId)))
      .orderBy(desc(creditEnquiries.enquiryDate));

    const normalized = normalizeReport({
      id: reportRow.id,
      bureau: reportRow.bureau,
      reportDate: reportRow.reportDate,
      score: reportRow.score,
      scoreRange: reportRow.scoreRange,
      reportIdentifier: reportRow.reportIdentifier,
      extractionConfidence: reportRow.extractionConfidence,
      dataQualityNotes: reportRow.dataQualityNotes,
      isDemo: reportRow.isDemo,
      accounts: accounts.map((a) => ({
        id: a.id,
        lenderName: a.lenderName,
        accountType: a.accountType as NormalizedReport['accounts'][number]['accountType'],
        accountStatus: a.accountStatus as NormalizedReport['accounts'][number]['accountStatus'],
        openedAt: a.openedAt,
        closedAt: a.closedAt,
        creditLimit: a.creditLimit,
        sanctionedAmount: a.sanctionedAmount,
        outstandingBalance: a.outstandingBalance,
        overdueAmount: a.overdueAmount,
        emiAmount: a.emiAmount,
        lastReportedAt: a.lastReportedAt,
        paymentHistory: a.paymentHistory,
        missedPaymentCount: a.missedPaymentCount,
        maxDpd: a.maxDpd,
        ownershipType: a.ownershipType as NormalizedReport['accounts'][number]['ownershipType'],
        accountRefMasked: a.accountRefMasked,
      })),
      enquiries: enquiries.map((e) => ({
        id: e.id,
        lenderName: e.lenderName,
        enquiryType: e.enquiryType as 'hard' | 'soft' | 'unknown',
        accountCategory: e.accountCategory,
        enquiryDate: e.enquiryDate,
      })),
    });

    return { reportRow, normalized, accounts, enquiries };
  } catch (error) {
    throw sanitizeDbError('loadNormalizedReportById', error);
  }
}

export async function runAndPersistAnalysis(
  userId: number,
  reportId: number,
  options?: { createRecommendations?: boolean; createSnapshot?: boolean }
) {
  const loaded = await loadNormalizedReportById(userId, reportId);
  if (!loaded) return null;

  const { reportRow, normalized } = loaded;

  const [financialProfile] = await db
    .select()
    .from(financialProfiles)
    .where(eq(financialProfiles.userId, userId))
    .limit(1);

  const affordability = calculateAffordability(financialProfile ?? null);

  const analysis = analyzeCreditReport(normalized, {
    status: affordability.status,
    affordableExtraRepayment: affordability.affordableExtraRepayment,
  });

  const createRecs = options?.createRecommendations ?? true;
  const createSnap = options?.createSnapshot ?? true;

  try {
    // Replace prior findings for this report to stay deterministic & idempotent
    await db
      .delete(creditFindings)
      .where(and(eq(creditFindings.reportId, reportId), eq(creditFindings.userId, userId)));

    const insertedFindings: Array<typeof creditFindings.$inferSelect> = [];
    for (const f of analysis.findings) {
      const [row] = await db
        .insert(creditFindings)
        .values({
          reportId,
          userId,
          findingType: f.findingType,
          severity: f.severity,
          title: f.title,
          description: f.description,
          evidence: f.evidence,
          confidence: f.confidence,
          sourceFields: f.sourceFields,
          status: 'open',
        })
        .returning();
      insertedFindings.push(row);
    }

    if (createRecs) {
      // Only compare reports belonging to the same user and bureau.
      const sameBureauReports = await db
        .select({
          id: creditReports.id,
          reportDate: creditReports.reportDate,
        })
        .from(creditReports)
        .where(
          and(
            eq(creditReports.userId, userId),
            eq(creditReports.bureau, reportRow.bureau),
            eq(creditReports.extractionStatus, 'completed')
          )
        );

      const isValidReportDate = (date: string | null): date is string =>
        date !== null &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        !Number.isNaN(Date.parse(`${date}T00:00:00.000Z`)) &&
        new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) === date;

      const otherReports = sameBureauReports.filter(
        (report) => report.id !== reportId
      );

      const currentDate = reportRow.reportDate;

      // If any report has an unknown date, we cannot safely establish
      // which report is the latest.
      const canDetermineLatest =
        isValidReportDate(currentDate) &&
        otherReports.every((report) => isValidReportDate(report.reportDate));

      const isLatestReport =
        canDetermineLatest &&
        otherReports.every(
          (report) => report.reportDate! <= currentDate
        );

      // Supersede only older reports' unstarted recommendations.
      if (isLatestReport) {
        const olderReportIds = otherReports
          .filter((report) => report.reportDate! < currentDate)
          .map((report) => report.id);

        for (const olderReportId of olderReportIds) {
          await db
            .update(recommendations)
            .set({
              isCurrent: false,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(recommendations.userId, userId),
                eq(recommendations.reportId, olderReportId),
                eq(recommendations.status, 'not_started')
              )
            );
        }
      }

      const existingRecommendations = await db
        .select()
        .from(recommendations)
        .where(
          and(
            eq(recommendations.reportId, reportId),
            eq(recommendations.userId, userId)
          )
        );

      const existingByTitle = new Map(
        existingRecommendations.map((rec) => [rec.title, rec])
      );

      for (const rec of analysis.recommendations) {
        const findingId =
          rec.findingIndex !== null && insertedFindings[rec.findingIndex]
            ? insertedFindings[rec.findingIndex].id
            : null;

        const existing = existingByTitle.get(rec.title);

        if (existing) {
          // Refresh generated content only for unstarted recommendations.
          // Preserve user-owned fields and all started/completed history.
          if (existing.status === 'not_started') {
            await db
              .update(recommendations)
              .set({
                findingId,
                description: rec.description,
                whyItMatters: rec.whyItMatters,
                priority: rec.priority,
                category: rec.category,
                difficulty: rec.difficulty,
                estimatedEffort: rec.estimatedEffort,
                expectedOutcome: rec.expectedOutcome,
                limitations: rec.limitations,
                completionCriteria: rec.completionCriteria,
                actionSteps: rec.actionSteps,
                isCurrent: isLatestReport,
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(recommendations.id, existing.id),
                  eq(recommendations.userId, userId)
                )
              );
          }

          continue;
        }

        await db.insert(recommendations).values({
          userId,
          reportId,
          findingId,
          title: rec.title,
          description: rec.description,
          whyItMatters: rec.whyItMatters,
          priority: rec.priority,
          category: rec.category,
          difficulty: rec.difficulty,
          estimatedEffort: rec.estimatedEffort,
          expectedOutcome: rec.expectedOutcome,
          limitations: rec.limitations,
          completionCriteria: rec.completionCriteria,
          actionSteps: rec.actionSteps,
          status: 'not_started',
          isCurrent: isLatestReport,
        });
      }
    }

    if (createSnap) {
      await db
        .delete(creditProgressSnapshots)
        .where(
          and(
            eq(creditProgressSnapshots.reportId, reportId),
            eq(creditProgressSnapshots.userId, userId)
          )
        );

      await db.insert(creditProgressSnapshots).values({
        userId,
        reportId,
        score: analysis.score,
        utilization: analysis.utilization.aggregateUtilization,
        activeAccounts: analysis.activeAccounts,
        overdueAccounts: analysis.overdueAccounts,
        totalRevolvingLimit: analysis.utilization.totalRevolvingLimit,
        totalRevolvingBalance: analysis.utilization.totalRevolvingBalance,
        recentEnquiries: analysis.recentEnquiries90d,
        isDemo: reportRow.isDemo,
        snapshotDate: new Date().toISOString().slice(0, 10),
      });
    }

    await db
      .update(creditReports)
      .set({ extractionStatus: 'completed', updatedAt: new Date() })
      .where(and(eq(creditReports.id, reportId), eq(creditReports.userId, userId)));

    await logAuditEvent(userId, 'analysis_completed', 'credit_report', reportId, {
      findingsCount: insertedFindings.length,
      dataQualityScore: analysis.dataQualityScore,
    });

    return { analysis, findings: insertedFindings };
  } catch (error) {
    throw sanitizeDbError('runAndPersistAnalysis', error);
  }
}

export async function createReportWithChildren(
  userId: number,
  data: {
    bureau: string;
    reportDate: string | null;
    score: number | null;
    scoreRange?: string;
    reportIdentifier?: string | null;
    uploadMethod: 'pdf' | 'demo' | 'manual';
    extractionStatus: string;
    extractionConfidence: number | null;
    uploadedFileId?: string | null;
    originalFileName?: string | null;
    fileHash?: string | null;
    isDemo?: boolean;
    dataQualityNotes?: string[];
    accounts: NormalizedReport['accounts'];
    enquiries: NormalizedReport['enquiries'];
  }
) {
  try {
    const [report] = await db
      .insert(creditReports)
      .values({
        userId,
        bureau: data.bureau,
        reportDate: data.reportDate,
        score: data.score,
        scoreRange: data.scoreRange ?? '300-900',
        reportIdentifier: data.reportIdentifier ?? null,
        uploadMethod: data.uploadMethod,
        extractionStatus: data.extractionStatus,
        extractionConfidence: data.extractionConfidence,
        uploadedFileId: data.uploadedFileId ?? null,
        originalFileName: data.originalFileName ?? null,
        fileHash: data.fileHash ?? null,
        isDemo: Boolean(data.isDemo),
        dataQualityNotes: data.dataQualityNotes ?? [],
      })
      .returning();

    for (const acc of data.accounts) {
      await db.insert(creditAccounts).values({
        reportId: report.id,
        userId,
        lenderName: acc.lenderName,
        accountType: acc.accountType,
        accountStatus: acc.accountStatus,
        openedAt: acc.openedAt,
        closedAt: acc.closedAt,
        creditLimit: acc.creditLimit,
        sanctionedAmount: acc.sanctionedAmount,
        outstandingBalance: acc.outstandingBalance,
        overdueAmount: acc.overdueAmount,
        emiAmount: acc.emiAmount,
        lastReportedAt: acc.lastReportedAt,
        paymentHistory: acc.paymentHistory,
        missedPaymentCount: acc.missedPaymentCount,
        maxDpd: acc.maxDpd,
        ownershipType: acc.ownershipType,
        accountRefMasked: acc.accountRefMasked,
      });
    }

    for (const eqItem of data.enquiries) {
      await db.insert(creditEnquiries).values({
        reportId: report.id,
        userId,
        lenderName: eqItem.lenderName,
        enquiryType: eqItem.enquiryType,
        accountCategory: eqItem.accountCategory,
        enquiryDate: eqItem.enquiryDate,
      });
    }

    return report;
  } catch (error) {
    throw sanitizeDbError('createReportWithChildren', error);
  }
}

export async function activateDemoMode(userId: number) {
  try {
    const existingDemo = await db
      .select()
      .from(creditReports)
      .where(and(eq(creditReports.userId, userId), eq(creditReports.isDemo, true)));

    if (existingDemo.length > 0) {
      await db
        .update(userProfiles)
        .set({ isDemoMode: true, updatedAt: new Date() })
        .where(eq(userProfiles.userId, userId));
      return { alreadySeeded: true, reportCount: existingDemo.length };
    }

    const prevReport = await createReportWithChildren(userId, {
      ...DEMO_PREVIOUS_REPORT,
      uploadMethod: 'demo',
      extractionStatus: 'completed',
      isDemo: true,
    });
    await runAndPersistAnalysis(userId, prevReport.id, {
      createRecommendations: false,
      createSnapshot: true,
    });

    const latestReport = await createReportWithChildren(userId, {
      ...DEMO_LATEST_REPORT,
      uploadMethod: 'demo',
      extractionStatus: 'completed',
      isDemo: true,
    });
    await runAndPersistAnalysis(userId, latestReport.id, {
      createRecommendations: true,
      createSnapshot: true,
    });

    // Seed practical demo reminder & notification
    await db.insert(reminders).values([
      {
        userId,
        title: 'Review Example Bank card statement before due date',
        description: 'Sample reminder — verify balance ahead of the monthly reporting cycle.',
        reminderDate: '2026-12-28',
        reminderType: 'payment',
        status: 'pending',
      },
      {
        userId,
        title: 'Check closure certificate for Demo Consumer Finserv',
        description: 'Sample follow-up — confirm status update with lender before raising a bureau dispute.',
        reminderDate: '2027-01-05',
        reminderType: 'dispute_followup',
        status: 'pending',
      },
    ]);

    await db.insert(notifications).values([
      {
        userId,
        title: 'Demo report ready for exploration',
        message: `Loaded fictional CIBIL sample reports for ${DEMO_PROFILE_NAME}. All figures are calculated directly from the underlying demo accounts.`,
        type: 'info',
      },
      {
        userId,
        title: 'Revolving utilization is 61.33%',
        message: 'Example Bank and Sample Bank cards total ₹92,000 against ₹1,50,000 in combined reported limits.',
        type: 'action',
      },
    ]);

    await db
      .update(userProfiles)
      .set({
        isDemoMode: true,
        onboardingCompletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId));

    await logAuditEvent(userId, 'demo_mode_activated', 'user', userId, {
      previousReportId: prevReport.id,
      latestReportId: latestReport.id,
    });

    return { alreadySeeded: false, latestReportId: latestReport.id, previousReportId: prevReport.id };
  } catch (error) {
    throw sanitizeDbError('activateDemoMode', error);
  }
}

export async function clearDemoData(userId: number) {
  try {
    await db
      .delete(creditReports)
      .where(and(eq(creditReports.userId, userId), eq(creditReports.isDemo, true)));

    await db
      .update(userProfiles)
      .set({ isDemoMode: false, updatedAt: new Date() })
      .where(eq(userProfiles.userId, userId));

    await logAuditEvent(userId, 'demo_mode_cleared', 'user', userId);
  } catch (error) {
    throw sanitizeDbError('clearDemoData', error);
  }
}

export async function getDashboardData(userId: number) {
  try {
    const reports = await db
      .select()
      .from(creditReports)
      .where(eq(creditReports.userId, userId))
      .orderBy(desc(creditReports.createdAt), desc(creditReports.id));

    const snapshots = await db
      .select()
      .from(creditProgressSnapshots)
      .where(eq(creditProgressSnapshots.userId, userId))
      .orderBy(asc(creditProgressSnapshots.snapshotDate), asc(creditProgressSnapshots.id));

    const allRecs = await db
      .select()
      .from(recommendations)
      .where(eq(recommendations.userId, userId))
      .orderBy(desc(recommendations.updatedAt));

    const allDisputes = await db
      .select()
      .from(disputes)
      .where(eq(disputes.userId, userId))
      .orderBy(desc(disputes.updatedAt));

    const allReminders = await db
      .select()
      .from(reminders)
      .where(eq(reminders.userId, userId))
      .orderBy(asc(reminders.reminderDate));

    const recentNotifs = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(10);

    const confirmedReports = reports.filter((r) => r.extractionStatus === 'completed');
    const pendingReviewCount = reports.length - confirmedReports.length;

    const allConfirmedReportsHaveValidDates = confirmedReports.every(
      (report) => isValidReportDate(report.reportDate)
    );

    const orderedConfirmedReports = allConfirmedReportsHaveValidDates
      ? [...confirmedReports].sort((a, b) => {
        const dateDifference = b.reportDate!.localeCompare(a.reportDate!);

        return dateDifference !== 0
          ? dateDifference
          : b.createdAt.getTime() - a.createdAt.getTime();
      })
      : confirmedReports;

    if (confirmedReports.length === 0) {
      return {
        hasReport: false,
        latestReport: null,
        reportsCount: reports.length,
        pendingReviewCount,
        analysis: null,
        findings: [],
        recommendations: [],
        actionStats: { total: 0, completed: 0, inProgress: 0, notStarted: 0, overdue: 0, completionPercent: 0 },
        snapshots,
        disputes: allDisputes,
        reminders: allReminders,
        notifications: recentNotifs,
        recentActivity: [],
        comparison: null,
      };
    }

    const latestRow = orderedConfirmedReports[0];
    const loadedLatest = await loadNormalizedReportById(userId, latestRow.id);

    const [financialProfile] = await db
      .select()
      .from(financialProfiles)
      .where(eq(financialProfiles.userId, userId))
      .limit(1);

    const affordability = calculateAffordability(financialProfile ?? null);

    const analysis = loadedLatest
      ? analyzeCreditReport(loadedLatest.normalized, {
        status: affordability.status,
        affordableExtraRepayment: affordability.affordableExtraRepayment,
      })
      : null;

    const latestFindings = await db
      .select()
      .from(creditFindings)
      .where(and(eq(creditFindings.reportId, latestRow.id), eq(creditFindings.userId, userId)));

    const activeRecs = allRecs.filter(
      (r) =>
        r.status !== 'dismissed' &&
        (r.status !== 'not_started' || r.isCurrent)
    );
    const today = new Date().toISOString().slice(0, 10);
    const completed = activeRecs.filter((r) => r.status === 'completed').length;
    const inProgress = activeRecs.filter((r) => r.status === 'in_progress').length;
    const notStarted = activeRecs.filter((r) => r.status === 'not_started').length;
    const overdue = activeRecs.filter(
      (r) => r.status !== 'completed' && r.dueDate !== null && r.dueDate < today
    ).length;

    let comparison = null;
    if (confirmedReports.length >= 2) {
      const loadedPrev = await loadNormalizedReportById(
        userId,
        orderedConfirmedReports[1].id
      );
      if (loadedPrev && loadedLatest) {
        comparison = compareReports(loadedPrev.normalized, loadedLatest.normalized);
      }
    }

    const recentActivity: Array<{ id: string; type: string; title: string; date: string; detail: string }> = [];
    for (const r of reports.slice(0, 3)) {
      recentActivity.push({
        id: `report-${r.id}`,
        type: 'report',
        title: `${r.bureau} report ${r.isDemo ? '(Demo)' : r.extractionStatus === 'completed' ? 'confirmed' : 'awaiting review'}`,
        date: r.createdAt.toISOString().slice(0, 10),
        detail: r.score !== null ? `Score ${r.score} · ${r.uploadMethod}` : `Method: ${r.uploadMethod}`,
      });
    }
    for (const rec of allRecs.filter((x) => x.status === 'completed').slice(0, 3)) {
      recentActivity.push({
        id: `rec-${rec.id}`,
        type: 'action',
        title: `Completed: ${rec.title}`,
        date: rec.completedAt ? rec.completedAt.toISOString().slice(0, 10) : rec.updatedAt.toISOString().slice(0, 10),
        detail: rec.category.replace('_', ' '),
      });
    }
    for (const d of allDisputes.slice(0, 3)) {
      recentActivity.push({
        id: `dispute-${d.id}`,
        type: 'dispute',
        title: `Dispute: ${d.lenderName}`,
        date: d.updatedAt.toISOString().slice(0, 10),
        detail: d.status.replace(/_/g, ' '),
      });
    }

    recentActivity.sort((a, b) => (a.date < b.date ? 1 : -1));

    return {
      hasReport: true,
      latestReport: latestRow,
      reportsCount: reports.length,
      pendingReviewCount,
      analysis,
      findings: latestFindings,
      accounts: loadedLatest?.accounts ?? [],
      enquiries: loadedLatest?.enquiries ?? [],
      recommendations: allRecs,
      actionStats: {
        total: activeRecs.length,
        completed,
        inProgress,
        notStarted,
        overdue,
        completionPercent: activeRecs.length > 0 ? Math.round((completed / activeRecs.length) * 100) : 0,
      },
      snapshots,
      disputes: allDisputes,
      reminders: allReminders,
      notifications: recentNotifs,
      recentActivity: recentActivity.slice(0, 6),
      comparison,
    };
  } catch (error) {
    throw sanitizeDbError('getDashboardData', error);
  }
}

export async function deleteAllUserData(userId: number) {
  try {
    const reports = await db
      .select({ fileId: creditReports.uploadedFileId })
      .from(creditReports)
      .where(eq(creditReports.userId, userId));

    for (const r of reports) {
      if (r.fileId) await deletePrivateFile('reports', r.fileId);
    }

    const userDisputes = await db
      .select({ docs: disputes.supportingDocuments })
      .from(disputes)
      .where(eq(disputes.userId, userId));

    for (const d of userDisputes) {
      for (const doc of d.docs ?? []) {
        await deletePrivateFile('disputes', doc.id);
      }
    }

    await db.delete(users).where(eq(users.id, userId));
  } catch (error) {
    throw sanitizeDbError('deleteAllUserData', error);
  }
}

export async function recordAssessmentEvent(
  sessionId: string,
  eventName: string,
  payload: Record<string, unknown> = {}
) {
  try {
    await db.insert(assessmentEvents).values({
      sessionId: sessionId.slice(0, 80),
      eventName: eventName.slice(0, 60),
      payload,
    });
  } catch (error) {
    console.error('[Events] Failed to record assessment event:', error);
  }
}

export { userActions };
