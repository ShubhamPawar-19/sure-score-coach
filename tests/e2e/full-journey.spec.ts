import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { expect, test } from '@playwright/test';

const TEST_SECRET = process.env['E2E_TEST_AUTH_SECRET'] || '';
const BASE_URL = process.env['E2E_BASE_URL'] || 'http://127.0.0.1:3100';

function makeTestToken(user: { uid: string; email: string; name: string }): string {
  const payloadB64 = Buffer.from(JSON.stringify(user), 'utf8').toString('base64url');
  const sigHex = crypto
    .createHmac('sha256', TEST_SECRET)
    .update(payloadB64)
    .digest('hex');
  return `e2e:${payloadB64}:${sigHex}`;
}

function escapePdfText(line: string): string {
  return line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildMinimalTextPdf(lines: string[]): Buffer {
  const contentOps = lines
    .map((line, i) => `BT /F1 11 Tf 40 ${760 - i * 16} Td (${escapePdfText(line)}) Tj ET`)
    .join('\n');

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${Buffer.byteLength(contentOps, 'utf8')} >> stream\n${contentOps}\nendstream endobj`,
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += `${obj}\n`;
  }
  const xrefPos = Buffer.byteLength(body, 'utf8');
  body += `xref\n0 ${objects.length + 1}\n`;
  body += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(body, 'utf8');
}

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde,
]);

test.describe.serial('Sure Score Coach end-to-end journey', () => {
  const userA = {
    uid: 'e2e-user-a',
    email: 'usera@example.com',
    name: 'Aarav Test',
  };
  const userB = {
    uid: 'e2e-user-b',
    email: 'userb@example.com',
    name: 'Meera Test',
  };

  let tokenA = '';
  let tokenB = '';

  test.beforeAll(() => {
    tokenA = makeTestToken(userA);
    tokenB = makeTestToken(userB);
  });

  test.afterAll(() => {
    const dir = process.env['LOCAL_STORAGE_DIR'];
    if (dir && dir.includes('sure-score-e2e-') && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('public landing page and preliminary health check work in browser', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Sure Score Coach').first()).toBeVisible();

    await page.goto('/credit-health-check');
    await expect(page.getByRole('heading', { name: 'Credit Health Check' })).toBeVisible();

    const configRes = await page.request.get(`${BASE_URL}/api/config`);
    expect(configRes.status()).toBe(200);
    const configJson = await configRes.json();
    expect(configJson.storage.provider).toBe('local');
    expect(configJson.storage.privateOnly).toBe(true);
    expect(configJson.integrations.email.configured).toBe(false);
    expect(configJson.integrations.whatsapp.configured).toBe(false);
  });

  test('authentication blocks unauthenticated and forged requests', async ({ request }) => {
    for (const ep of ['/api/me', '/api/reports', '/api/disputes', '/api/reminders']) {
      const res = await request.get(`${BASE_URL}${ep}`);
      expect(res.status()).toBe(401);
    }

    const forgedRes = await request.get(`${BASE_URL}/api/me`, {
      headers: { Authorization: `Bearer e2e:${Buffer.from('{"uid":"x","email":"x@y.com"}').toString('base64url')}:deadbeef` },
    });
    expect(forgedRes.status()).toBe(401);
  });

  test('full authenticated lifecycle: onboarding, demo mode, PDF extraction review, confirm, analysis, recommendations, disputes, attachments, reminders, cross-user isolation, and account deletion', async ({
    request,
  }) => {
    const headersA = { Authorization: `Bearer ${tokenA}` };
    const headersB = { Authorization: `Bearer ${tokenB}` };

    // 1. User A & User B authenticate without email provider credentials
    const meA = await request.get(`${BASE_URL}/api/me`, { headers: headersA });
    expect(meA.status()).toBe(200);
    const meB = await request.get(`${BASE_URL}/api/me`, { headers: headersB });
    expect(meB.status()).toBe(200);

    // 2. Onboarding & Demo Mode
    const onboardRes = await request.post(`${BASE_URL}/api/onboarding`, {
      headers: headersA,
      data: {
        firstName: 'Aarav',
        ageRange: '25-34',
        employmentCategory: 'salaried',
        creditGoals: ['Improve credit utilization'],
        consentDataProcessing: true,
        consentAiExplanations: false,
      },
    });
    expect(onboardRes.status()).toBe(200);

    const demoRes = await request.post(`${BASE_URL}/api/demo/activate`, { headers: headersA });
    expect(demoRes.status()).toBe(200);
    const dashDemo = await (await request.get(`${BASE_URL}/api/dashboard`, { headers: headersA })).json();
    expect(dashDemo.hasReport).toBe(true);
    expect(dashDemo.analysis.utilization.aggregateUtilization).toBeCloseTo(61.33, 2);

    const clearDemoRes = await request.post(`${BASE_URL}/api/demo/clear`, { headers: headersA });
    expect(clearDemoRes.status()).toBe(200);

    // 3. Upload genuine PDF (with missing overdue amount -> must remain null, NOT 0)
    const pdfBuf = buildMinimalTextPdf([
      'TransUnion CIBIL Credit Report',
      'Report Date: 2026-12-01',
      'CIBIL Score: 672',
      'Lender: Example Axis Card',
      'Account Type: Credit Card',
      'Account Status: Active',
      'Credit Limit: 100000',
      'Current Balance: 42000',
      '2026-10: STD',
    ]);

    const uploadRes = await request.post(`${BASE_URL}/api/reports/upload`, {
      headers: headersA,
      multipart: {
        file: {
          name: 'cibil-sample.pdf',
          mimeType: 'application/pdf',
          buffer: pdfBuf,
        },
      },
    });
    expect(uploadRes.status()).toBe(201);
    const uploadJson = await uploadRes.json();
    const reportId = uploadJson.report.id as number;
    const uploadedFileId = uploadJson.report.uploadedFileId as string;
    expect(uploadJson.report.extractionStatus).toBe('review_required');

    // Verify PDF was written privately under LOCAL_STORAGE_DIR/reports
    const storageRoot = path.resolve(process.env['LOCAL_STORAGE_DIR'] || '.private_uploads');
    const savedReportPath = path.join(storageRoot, 'reports', uploadedFileId);
    expect(fs.existsSync(savedReportPath)).toBe(true);
    if (process.platform !== 'win32') {
  expect((fs.statSync(savedReportPath).mode & 0o777)).toBe(0o600);
}

    // Direct unauthenticated HTTP access to private files or .env must always be blocked
    const directPdfRes = await request.get(`${BASE_URL}/.private_uploads/reports/${uploadedFileId}`);
    expect([403, 404]).toContain(directPdfRes.status());
    const directEnvRes = await request.get(`${BASE_URL}/.env`);
    expect([403, 404]).toContain(directEnvRes.status());

    // Before confirmation: final analysis must NOT have run yet!
    const preConfirmDetail = await (
      await request.get(`${BASE_URL}/api/reports/${reportId}`, { headers: headersA })
    ).json();
    expect(preConfirmDetail.analysisPending).toBe(true);
    expect(preConfirmDetail.analysis).toBeNull();
    expect(preConfirmDetail.accounts.length).toBeGreaterThanOrEqual(1);
    const extractedAcc = preConfirmDetail.accounts[0];
    expect(extractedAcc.overdueAmount).toBeNull(); // Never silently converted to 0!

    const dashBeforeConfirm = await (
      await request.get(`${BASE_URL}/api/dashboard`, { headers: headersA })
    ).json();
    expect(dashBeforeConfirm.hasReport).toBe(false);
    expect(dashBeforeConfirm.pendingReviewCount).toBe(1);

    // 4. Confirm extracted data with user correction (balance 42000 -> 35000, overdue stays null)
    const confirmRes = await request.post(`${BASE_URL}/api/reports/${reportId}/confirm`, {
      headers: headersA,
      data: {
        bureau: 'CIBIL',
        reportDate: '2026-12-01',
        score: 672,
        accounts: [
          {
            lenderName: extractedAcc.lenderName,
            accountType: 'credit_card',
            accountStatus: 'active',
            creditLimit: 100000,
            outstandingBalance: 35000,
            overdueAmount: null,
            missedPaymentCount: null,
            ownershipType: 'individual',
            paymentHistory: {
              months: [{ month: '2026-10', status: 'STD', dpd: 0 }],
            },
          },
        ],
        enquiries: [],
      },
    });
    expect(confirmRes.status()).toBe(200);
    const confirmJson = await confirmRes.json();
    expect(confirmJson.analysis.utilization.aggregateUtilization).toBeCloseTo(35, 2);

    const postConfirmDetail = await (
      await request.get(`${BASE_URL}/api/reports/${reportId}`, { headers: headersA })
    ).json();
    expect(postConfirmDetail.analysisPending).toBe(false);
    expect(postConfirmDetail.report.extractionStatus).toBe('completed');
    expect(postConfirmDetail.accounts[0].overdueAmount).toBeNull();
    expect(postConfirmDetail.accounts[0].paymentHistory.months[0].month).toBe('2026-10');
    const accountId = postConfirmDetail.accounts[0].id as number;

// 5. Recommendation completion and idempotency
const dashAfter = await (await request.get(`${BASE_URL}/api/dashboard`, { headers: headersA })).json();
expect(dashAfter.hasReport).toBe(true);
expect(dashAfter.recommendations.length).toBeGreaterThan(0);

const firstRecId = dashAfter.recommendations[0].id as number;
const completionPayload = {
  status: 'completed',
  notes: 'Paid down balance from savings.',
};

const patchRecRes = await request.patch(`${BASE_URL}/api/recommendations/${firstRecId}`, {
  headers: headersA,
  data: completionPayload,
});
expect(patchRecRes.status()).toBe(200);

const dashboardAfterFirstCompletion = await (
  await request.get(`${BASE_URL}/api/dashboard`, { headers: headersA })
).json();

const completionNotificationsAfterFirst = dashboardAfterFirstCompletion.notifications.filter(
  (notification: { title: string }) => notification.title === 'Action step marked complete'
).length;

// Retry the exact same completion request.
const repeatedPatchRes = await request.patch(
  `${BASE_URL}/api/recommendations/${firstRecId}`,
  {
    headers: headersA,
    data: completionPayload,
  }
);
expect(repeatedPatchRes.status()).toBe(200);

const dashboardAfterRetry = await (
  await request.get(`${BASE_URL}/api/dashboard`, { headers: headersA })
).json();

const completionNotificationsAfterRetry = dashboardAfterRetry.notifications.filter(
  (notification: { title: string }) => notification.title === 'Action step marked complete'
).length;

expect(completionNotificationsAfterRetry).toBe(completionNotificationsAfterFirst);
expect(dashboardAfterRetry.actionStats.completed).toBeGreaterThanOrEqual(1);
    // 6. Dispute creation + attachment upload, spoof rejection, view, download, delete
    const disputeRes = await request.post(`${BASE_URL}/api/disputes`, {
      headers: headersA,
      data: {
        reportId,
        accountId,
        lenderName: 'Example Axis Card',
        disputeType: 'incorrect_balance',
        description: 'Statement shows lower balance than reported balance on bureau PDF.',
      },
    });
    expect(disputeRes.status()).toBe(201);
    const disputeId = (await disputeRes.json()).dispute.id as number;

    const spoofUpload = await request.post(`${BASE_URL}/api/disputes/${disputeId}/documents`, {
      headers: headersA,
      multipart: {
        file: {
          name: 'evil.png',
          mimeType: 'image/png',
          buffer: Buffer.from('<script>alert(1)</script>'),
        },
      },
    });
    expect(spoofUpload.status()).toBe(400);

    const pngUpload = await request.post(`${BASE_URL}/api/disputes/${disputeId}/documents`, {
      headers: headersA,
      multipart: {
        file: {
          name: 'statement-proof.png',
          mimeType: 'image/png',
          buffer: VALID_PNG,
        },
      },
    });
    expect(pngUpload.status()).toBe(200);
    const uploadedDoc = (await pngUpload.json()).dispute.supportingDocuments[0];
    const docId = uploadedDoc.id as string;
    const storedDocPath = path.join(storageRoot, 'disputes', docId);
    expect(fs.existsSync(storedDocPath)).toBe(true);
    if (process.platform !== 'win32') {
  expect((fs.statSync(storedDocPath).mode & 0o777)).toBe(0o600);
}

    // Inline view
    const viewRes = await request.get(`${BASE_URL}/api/disputes/${disputeId}/documents/${docId}`, {
      headers: headersA,
    });
    expect(viewRes.status()).toBe(200);
    expect(viewRes.headers()['content-type']).toBe('image/png');
    expect(viewRes.headers()['cache-control']).toBe('private, no-store');
    expect(viewRes.headers()['x-content-type-options']).toBe('nosniff');
    expect((await viewRes.body()).equals(VALID_PNG)).toBe(true);

    // Download
    const dlRes = await request.get(
      `${BASE_URL}/api/disputes/${disputeId}/documents/${docId}?download=1`,
      { headers: headersA }
    );
    expect(dlRes.status()).toBe(200);
    expect(dlRes.headers()['content-disposition']).toContain('attachment');

    // 7. In-app reminder works; unconfigured Email/WhatsApp return 503 disabled
    const remRes = await request.post(`${BASE_URL}/api/reminders`, {
      headers: headersA,
      data: {
        title: 'Pay Example Axis Card',
        description: 'Check statement before due date',
        reminderDate: '2026-12-29',
        reminderType: 'payment',
      },
    });
    expect(remRes.status()).toBe(201);
    const remId = (await remRes.json()).reminder.id as number;

    const sendEmailRes = await request.post(`${BASE_URL}/api/reminders/${remId}/send`, {
      headers: headersA,
      data: { channel: 'email' },
    });
    expect(sendEmailRes.status()).toBe(503);
    const sendEmailJson = await sendEmailRes.json();
    expect(sendEmailJson.sent).toBe(false);
    expect(sendEmailJson.status).toBe('disabled_not_configured');

    // 8. Cross-user ownership enforcement (User B cannot access User A's resources)
    expect((await request.get(`${BASE_URL}/api/reports/${reportId}`, { headers: headersB })).status()).toBe(404);
    expect((await request.delete(`${BASE_URL}/api/reports/${reportId}`, { headers: headersB })).status()).toBe(404);
    expect(
      (
        await request.patch(`${BASE_URL}/api/recommendations/${firstRecId}`, {
          headers: headersB,
          data: { status: 'dismissed' },
        })
      ).status()
    ).toBe(404);
    expect(
      (
        await request.post(`${BASE_URL}/api/disputes`, {
          headers: headersB,
          data: {
            reportId,
            accountId,
            lenderName: 'Hijack Attempt',
            disputeType: 'other',
            description: 'Attempting to link User A report and account IDs.',
          },
        })
      ).status()
    ).toBe(404);
    expect(
      (
        await request.get(`${BASE_URL}/api/disputes/${disputeId}/documents/${docId}`, {
          headers: headersB,
        })
      ).status()
    ).toBe(404);
    expect(
      (
        await request.delete(`${BASE_URL}/api/disputes/${disputeId}/documents/${docId}`, {
          headers: headersB,
        })
      ).status()
    ).toBe(404);
    expect(
      (await request.delete(`${BASE_URL}/api/reminders/${remId}`, { headers: headersB })).status()
    ).toBe(404);

    // 9. Delete individual attachment as User A
    const delDocRes = await request.delete(`${BASE_URL}/api/disputes/${disputeId}/documents/${docId}`, {
      headers: headersA,
    });
    expect(delDocRes.status()).toBe(200);
    expect(fs.existsSync(storedDocPath)).toBe(false);
    expect(
      (await request.get(`${BASE_URL}/api/disputes/${disputeId}/documents/${docId}`, { headers: headersA })).status()
    ).toBe(404);

    // 10. Full account deletion cleans up all User A records
    const delAccRes = await request.post(`${BASE_URL}/api/account/delete`, {
      headers: headersA,
      data: { confirm: 'DELETE' },
    });
    expect(delAccRes.status()).toBe(200);

    const afterDeleteReports = await (await request.get(`${BASE_URL}/api/reports`, { headers: headersA })).json();
    expect(afterDeleteReports.reports.length).toBe(0);
    const afterDeleteDisputes = await (await request.get(`${BASE_URL}/api/disputes`, { headers: headersA })).json();
    expect(afterDeleteDisputes.disputes.length).toBe(0);
    expect(fs.existsSync(savedReportPath)).toBe(false);
  });
});
