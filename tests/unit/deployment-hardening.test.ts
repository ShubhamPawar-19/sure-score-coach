import { spawn, type ChildProcess } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEMO_ONLY_UPLOAD_MESSAGE,
  getPublicRuntimeConfig,
  isDemoOnlyMode,
} from '../../src/lib/config.ts';
import {
  assertStorageConfigurationReady,
  getActiveStorageStatus,
  getPrivateStorageProvider,
  resetStorageProviderCache,
} from '../../src/lib/storage/index.ts';
import { requireUploadsAllowed } from '../../src/middleware/demo-mode.ts';

function signTestToken(secret: string, user: { uid: string; email: string; name: string }) {
  const payloadB64 = Buffer.from(JSON.stringify(user), 'utf8').toString('base64url');
  const sigHex = crypto.createHmac('sha256', secret).update(payloadB64).digest('hex');
  return `e2e:${payloadB64}:${sigHex}`;
}

async function waitForHealth(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not become healthy at ${baseUrl} within ${timeoutMs}ms`);
}

describe('DEMO_ONLY_MODE configuration and middleware', () => {
  const prevDemoMode = process.env['DEMO_ONLY_MODE'];

  afterEach(() => {
    if (prevDemoMode === undefined) delete process.env['DEMO_ONLY_MODE'];
    else process.env['DEMO_ONLY_MODE'] = prevDemoMode;
  });

  it('parses DEMO_ONLY_MODE env values and exposes demoOnlyMode in public config', () => {
    delete process.env['DEMO_ONLY_MODE'];
    expect(isDemoOnlyMode()).toBe(false);
    expect(getPublicRuntimeConfig().demoOnlyMode).toBe(false);

    for (const val of ['true', 'TRUE', '1', ' yes ']) {
      process.env['DEMO_ONLY_MODE'] = val;
      expect(isDemoOnlyMode()).toBe(true);
      expect(getPublicRuntimeConfig().demoOnlyMode).toBe(true);
    }

    for (const val of ['false', '0', 'no', '']) {
      process.env['DEMO_ONLY_MODE'] = val;
      expect(isDemoOnlyMode()).toBe(false);
    }
  });

  it('returns HTTP 403 from requireUploadsAllowed when DEMO_ONLY_MODE is active', () => {
    process.env['DEMO_ONLY_MODE'] = 'true';
    let statusCode = 0;
    let body: unknown = null;
    let nextCalled = false;

    const mockRes = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
        return this;
      },
    };

    requireUploadsAllowed({} as never, mockRes as never, () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(false);
    expect(statusCode).toBe(403);
    expect(body).toEqual({
      error: DEMO_ONLY_UPLOAD_MESSAGE,
      code: 'DEMO_ONLY_MODE',
    });
  });
});

describe('fail-closed Supabase storage in production', () => {
  const envBackup: Record<string, string | undefined> = {};
  const keys = ['NODE_ENV', 'STORAGE_PROVIDER', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];

  afterEach(() => {
    for (const k of keys) {
      if (envBackup[k] === undefined) delete process.env[k];
      else process.env[k] = envBackup[k];
    }
    resetStorageProviderCache();
  });

  it('throws and refuses local fallback in production when Supabase credentials are missing', () => {
    for (const k of keys) envBackup[k] = process.env[k];

    process.env['NODE_ENV'] = 'production';
    process.env['STORAGE_PROVIDER'] = 'supabase';
    delete process.env['SUPABASE_URL'];
    delete process.env['SUPABASE_SERVICE_ROLE_KEY'];
    resetStorageProviderCache();

    expect(() => assertStorageConfigurationReady()).toThrow(/STORAGE_PROVIDER=supabase/);
    expect(() => getPrivateStorageProvider()).toThrow(/Refusing to fall back to ephemeral local storage/);

    const status = getActiveStorageStatus();
    expect(status.provider).toBe('supabase');
    expect(status.configured).toBe(false);
    expect(status.warning).toMatch(/Refusing to fall back/i);
  });

  it('passes storage readiness check in production when Supabase credentials are present', () => {
    for (const k of keys) envBackup[k] = process.env[k];

    process.env['NODE_ENV'] = 'production';
    process.env['STORAGE_PROVIDER'] = 'supabase';
    process.env['SUPABASE_URL'] = 'https://example-project.supabase.co';
    process.env['SUPABASE_SERVICE_ROLE_KEY'] = 'test-service-role-key-not-real';
    resetStorageProviderCache();

    expect(() => assertStorageConfigurationReady()).not.toThrow();
    expect(getPrivateStorageProvider().name).toBe('supabase');
    const status = getActiveStorageStatus();
    expect(status.provider).toBe('supabase');
    expect(status.configured).toBe(true);
    expect(status.privateOnly).toBe(true);
  });
});

describe('compiled production server integration', () => {
  const serverEntry = path.resolve(process.cwd(), 'dist-server/server.mjs');
  const hasCompiledServer = fs.existsSync(serverEntry);
  let child: ChildProcess | null = null;
  let tempStorage: string | null = null;

  afterEach(() => {
    if (child && !child.killed) {
      child.kill('SIGTERM');
    }
    child = null;
    if (tempStorage) {
      fs.rmSync(tempStorage, { recursive: true, force: true });
      tempStorage = null;
    }
  });

  it('exits non-zero on boot in production when STORAGE_PROVIDER=supabase lacks credentials', async () => {
    if (!hasCompiledServer) {
      throw new Error('dist-server/server.mjs missing — run npm run build first.');
    }

    const exitResult = await new Promise<{ code: number | null; stderr: string }>((resolve) => {
      const proc = spawn('node', [serverEntry], {
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: '39111',
          STORAGE_PROVIDER: 'supabase',
          SUPABASE_URL: '',
          SUPABASE_SERVICE_ROLE_KEY: '',
          DEMO_ONLY_MODE: 'true',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stderr = '';
      proc.stderr.on('data', (chunk) => {
        stderr += String(chunk);
      });
      proc.on('exit', (code) => resolve({ code, stderr }));
    });

    expect(exitResult.code).not.toBe(0);
    expect(exitResult.stderr).toMatch(/STORAGE_PROVIDER=supabase/);
    expect(exitResult.stderr).toMatch(/Refusing to fall back/i);
  });

  it('blocks all three real-upload endpoints with 403 while keeping demo mode working', async () => {
    if (!hasCompiledServer) {
      throw new Error('dist-server/server.mjs missing — run npm run build first.');
    }

    const port = 39112;
    const secret = crypto.randomBytes(24).toString('hex');
    tempStorage = fs.mkdtempSync(path.join(os.tmpdir(), 'sure-score-demo-only-'));
    const baseUrl = `http://127.0.0.1:${port}`;

    child = spawn('node', [serverEntry], {
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(port),
        DISABLE_HMR: 'true',
        USE_PGLITE: 'true',
        DEMO_ONLY_MODE: 'true',
        STORAGE_PROVIDER: 'local',
        LOCAL_STORAGE_DIR: tempStorage,
        E2E_TEST_AUTH_SECRET: secret,
        GEMINI_API_KEY: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    await waitForHealth(baseUrl);

    const token = signTestToken(secret, {
      uid: 'demo-only-test-uid',
      email: 'visitor@example.com',
      name: 'Demo Visitor',
    });

    // 1. Public runtime config advertises demoOnlyMode safely
    const configRes = await fetch(`${baseUrl}/api/config`);
    expect(configRes.status).toBe(200);
    const configJson = (await configRes.json()) as { demoOnlyMode: boolean };
    expect(configJson.demoOnlyMode).toBe(true);

    // 2. POST /api/reports/upload -> 403
    const uploadForm = new FormData();
    uploadForm.append(
      'file',
      new Blob(['%PDF-1.4\nfake'], { type: 'application/pdf' }),
      'sample.pdf'
    );
    const uploadRes = await fetch(`${baseUrl}/api/reports/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: uploadForm,
    });
    expect(uploadRes.status).toBe(403);
    const uploadJson = (await uploadRes.json()) as { code: string; error: string };
    expect(uploadJson.code).toBe('DEMO_ONLY_MODE');

    // 3. POST /api/reports/manual -> 403
    const manualRes = await fetch(`${baseUrl}/api/reports/manual`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        bureau: 'CIBIL',
        reportDate: '2026-12-01',
        score: 710,
        scoreRange: '300-900',
        accounts: [
          {
            lenderName: 'Test Bank',
            accountType: 'credit_card',
            accountStatus: 'active',
            creditLimit: 50000,
            outstandingBalance: 10000,
            overdueAmount: 0,
            ownershipType: 'individual',
          },
        ],
        enquiries: [],
      }),
    });
    expect(manualRes.status).toBe(403);
    const manualJson = (await manualRes.json()) as { code: string };
    expect(manualJson.code).toBe('DEMO_ONLY_MODE');

    // 4. POST /api/disputes/:id/documents -> 403
    const docForm = new FormData();
    docForm.append(
      'file',
      new Blob(['%PDF-1.4\nevidence'], { type: 'application/pdf' }),
      'evidence.pdf'
    );
    const docRes = await fetch(`${baseUrl}/api/disputes/1/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: docForm,
    });
    expect(docRes.status).toBe(403);
    const docJson = (await docRes.json()) as { code: string };
    expect(docJson.code).toBe('DEMO_ONLY_MODE');

    // Verify no files were saved to disk
    expect(fs.readdirSync(tempStorage)).toEqual([]);

    // 5. Demo mode activation, analysis, recommendations, and progress still work
    const demoRes = await fetch(`${baseUrl}/api/demo/activate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(demoRes.status).toBe(200);

    const dashRes = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(dashRes.status).toBe(200);
    const dashJson = (await dashRes.json()) as {
      hasReport: boolean;
      latestReport: { isDemo: boolean };
      analysis: { findings: unknown[] };
      recommendations: unknown[];
      snapshots: unknown[];
    };
    expect(dashJson.hasReport).toBe(true);
    expect(dashJson.latestReport.isDemo).toBe(true);
    expect(dashJson.analysis.findings.length).toBeGreaterThan(0);
    expect(dashJson.recommendations.length).toBeGreaterThan(0);
    expect(dashJson.snapshots.length).toBe(2);

    const progressRes = await fetch(`${baseUrl}/api/progress`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(progressRes.status).toBe(200);
    const progressJson = (await progressRes.json()) as {
      snapshots: unknown[];
      comparison: { scoreChange: number };
    };
    expect(progressJson.snapshots.length).toBe(2);
    expect(progressJson.comparison.scoreChange).toBe(14);
  }, 30_000);
});
