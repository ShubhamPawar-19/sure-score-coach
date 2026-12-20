import crypto from 'crypto';
import os from 'os';
import path from 'path';
import { defineConfig } from '@playwright/test';

const e2ePort = Number(process.env['E2E_PORT'] || 3100);
const e2eSecret =
  process.env['E2E_TEST_AUTH_SECRET'] || crypto.randomBytes(32).toString('hex');
const e2eStorageDir =
  process.env['LOCAL_STORAGE_DIR'] ||
  path.join(os.tmpdir(), `sure-score-e2e-${process.pid}`);

process.env['E2E_TEST_AUTH_SECRET'] = e2eSecret;
process.env['E2E_BASE_URL'] = `http://127.0.0.1:${e2ePort}`;
process.env['LOCAL_STORAGE_DIR'] = e2eStorageDir;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${e2ePort}`,
    trace: 'off',
  },
  webServer: {
    command: 'npx tsx server.ts',
    url: `http://127.0.0.1:${e2ePort}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DISABLE_HMR: 'true',
      PORT: String(e2ePort),
      USE_PGLITE: 'true',
      STORAGE_PROVIDER: 'local',
      LOCAL_STORAGE_DIR: e2eStorageDir,
      E2E_TEST_AUTH_SECRET: e2eSecret,
      GEMINI_API_KEY: '',
      EMAIL_PROVIDER_API_KEY: '',
      WHATSAPP_PROVIDER_API_KEY: '',
    },
  },
});
