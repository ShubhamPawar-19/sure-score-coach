import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';

describe('recommendation persistence and affordability refresh', () => {
  let db: any;
  let schema: any;
  let service: any;
  let demoReport: any;
  let pglite: any;
  let userId: number;
  let reportId: number;

  beforeAll(async () => {
    // These must be set before importing the database module.
    process.env.NODE_ENV = 'test';
    process.env.USE_PGLITE = 'true';
    delete process.env.DATABASE_URL;

    const databaseModule = await import('../../src/db/index.ts');
    schema = await import('../../src/db/schema.ts');
    service = await import('../../src/db/service.ts');
    const demoData = await import('../../src/lib/credit/demo-data.ts');

    db = databaseModule.db;
    demoReport = demoData.DEMO_LATEST_REPORT;
    pglite = (globalThis as any)._pgliteInstance;

    await databaseModule.ensureTestDatabaseReady();

    const user = await service.getOrCreateUser(
      'recommendation-persistence-test',
      'recommendation-test@example.com',
      'Test User'
    );

    userId = user.id;

    const report = await service.createReportWithChildren(userId, {
      ...demoReport,
      uploadMethod: 'demo',
      extractionStatus: 'completed',
      isDemo: true,
    });

    reportId = report.id;
    }, 30_000);

  afterAll(async () => {
    if (pglite) {
      await pglite.close();
      (globalThis as any)._pgliteInstance = undefined;
    }
  });

  it('refreshes generated guidance while preserving recommendation identity and user-owned state', async () => {
    // First analysis: no financial profile exists, so affordability is incomplete.
    const firstRun = await service.runAndPersistAnalysis(userId, reportId);

    expect(firstRun).not.toBeNull();

    const initialRecommendations = await db
      .select()
      .from(schema.recommendations)
      .where(eq(schema.recommendations.reportId, reportId));

    expect(initialRecommendations.length).toBeGreaterThanOrEqual(4);

    const utilizationRecommendation = initialRecommendations.find(
      (rec: any) => rec.title.includes('Example Bank')
    );

    expect(utilizationRecommendation).toBeDefined();
    expect(utilizationRecommendation.description).toContain(
      'Complete your financial profile'
    );

    // Keep one recommendation not started, and use three others
    // to verify the remaining statuses are protected.
    const otherRecommendations = initialRecommendations.filter(
      (rec: any) => rec.id !== utilizationRecommendation.id
    );

    const [inProgress, completed, dismissed] = otherRecommendations;

    const dueDate = '2027-01-15';
    const completedAt = new Date('2026-12-20T10:00:00.000Z');

    await db
      .update(schema.recommendations)
      .set({
        notes: 'My personal repayment plan',
        dueDate,
        completionEvidence: 'Statement saved for review',
      })
      .where(eq(schema.recommendations.id, utilizationRecommendation.id));

    await db
      .update(schema.recommendations)
      .set({
        status: 'in_progress',
        notes: 'Already started',
      })
      .where(eq(schema.recommendations.id, inProgress.id));

    await db
      .update(schema.recommendations)
      .set({
        status: 'completed',
        notes: 'Completed by user',
        completionEvidence: 'Payment confirmation saved',
        completedAt,
      })
      .where(eq(schema.recommendations.id, completed.id));

    await db.insert(schema.userActions).values({
      userId,
      recommendationId: completed.id,
      title: completed.title,
      status: 'completed',
      completedAt,
      completionEvidence: 'Payment confirmation saved',
      notes: 'Completed by user',
    });

    await db
      .update(schema.recommendations)
      .set({
        status: 'dismissed',
        notes: 'Not applicable to my situation',
      })
      .where(eq(schema.recommendations.id, dismissed.id));

    const originalProtected = new Map(
      [inProgress, completed, dismissed].map((rec: any) => [
        rec.id,
        rec.description,
      ])
    );

    // Add a complete financial profile with positive repayment capacity:
    // 100000 - 30000 - 9500 - 5000 - 0 - 10000 = 45500.
    await db.insert(schema.financialProfiles).values({
      userId,
      monthlyNetIncome: 100000,
      monthlyEssentialExpenses: 30000,
      monthlyLoanEmis: 9500,
      monthlyCreditCardMinimums: 5000,
      monthlyOtherMandatoryPayments: 0,
      monthlySafetyReserve: 10000,
      currency: 'INR',
    });

    // Second analysis: the service must use the updated financial profile.
    const secondRun = await service.runAndPersistAnalysis(userId, reportId);

    expect(secondRun).not.toBeNull();

    const refreshedRecommendations = await db
      .select()
      .from(schema.recommendations)
      .where(eq(schema.recommendations.reportId, reportId));

    const refreshedById = new Map<number, any>(
  refreshedRecommendations.map((rec: any): [number, any] => [
    rec.id,
    rec,
  ])
);

    // 1. Stable recommendation ID and refreshed affordability guidance.
    const refreshedUtilization = refreshedById.get(
      utilizationRecommendation.id
    ) as any;

    expect(refreshedUtilization).toBeDefined();
    expect(refreshedUtilization.description).toContain(
  '\u20B945,500'
);
    expect(refreshedUtilization.description).not.toContain(
      'Complete your financial profile'
    );

    // 2. Preserve user-managed fields on not_started recommendations.
    expect(refreshedUtilization.notes).toBe('My personal repayment plan');
    expect(refreshedUtilization.dueDate).toBe(dueDate);
    expect(refreshedUtilization.completionEvidence).toBe(
      'Statement saved for review'
    );

    // 3. Do not overwrite recommendations already in progress,
    // completed, or dismissed.
    for (const original of [inProgress, completed, dismissed]) {
      const refreshed = refreshedById.get(original.id) as any;

      expect(refreshed).toBeDefined();
      expect(refreshed.status).toBe(
        original.id === inProgress.id
          ? 'in_progress'
          : original.id === completed.id
            ? 'completed'
            : 'dismissed'
      );
      expect(refreshed.description).toBe(
        originalProtected.get(original.id)
      );
    }

    expect(
      refreshedById.get(inProgress.id)?.notes
    ).toBe('Already started');

    expect(
      refreshedById.get(completed.id)?.notes
    ).toBe('Completed by user');

    expect(
      refreshedById.get(dismissed.id)?.notes
    ).toBe('Not applicable to my situation');

    // 4. The completed recommendation's linked action history remains valid.
    const actions = await db
      .select()
      .from(schema.userActions)
      .where(eq(schema.userActions.recommendationId, completed.id));

    expect(actions).toHaveLength(1);
    expect(actions[0].title).toBe(completed.title);
    expect(actions[0].status).toBe('completed');

    // 5. Existing recommendation IDs are retained.
    for (const original of initialRecommendations) {
      expect(refreshedById.has(original.id)).toBe(true);
    }
  });
});
