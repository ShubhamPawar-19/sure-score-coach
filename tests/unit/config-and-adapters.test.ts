import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_MAX_UPLOAD_BYTES,
  formatBytesLabel,
  getGeminiModel,
  getMaxUploadBytes,
  getPublicRuntimeConfig,
} from '../../src/lib/config.ts';
import {
  emailAdapter,
  getExternalChannelsStatus,
  sendOptionalReminderNotification,
  whatsappAdapter,
} from '../../src/lib/notifications/index.ts';

const ENV_KEYS = [
  'MAX_UPLOAD_BYTES',
  'GEMINI_MODEL',
  'GEMINI_API_KEY',
  'EMAIL_PROVIDER_API_KEY',
  'EMAIL_PROVIDER_API_URL',
  'WHATSAPP_PROVIDER_API_KEY',
  'WHATSAPP_PROVIDER_API_URL',
] as const;

describe('runtime config helpers', () => {
  const snapshot: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      snapshot[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (snapshot[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = snapshot[key];
      }
    }
  });

  it('defaults MAX_UPLOAD_BYTES to 10 MB when unset or invalid', () => {
    expect(getMaxUploadBytes()).toBe(DEFAULT_MAX_UPLOAD_BYTES);
    expect(DEFAULT_MAX_UPLOAD_BYTES).toBe(10 * 1024 * 1024);

    process.env['MAX_UPLOAD_BYTES'] = 'abc';
    expect(getMaxUploadBytes()).toBe(DEFAULT_MAX_UPLOAD_BYTES);

    process.env['MAX_UPLOAD_BYTES'] = '0';
    expect(getMaxUploadBytes()).toBe(DEFAULT_MAX_UPLOAD_BYTES);

    process.env['MAX_UPLOAD_BYTES'] = '-512';
    expect(getMaxUploadBytes()).toBe(DEFAULT_MAX_UPLOAD_BYTES);

    process.env['MAX_UPLOAD_BYTES'] = '2.5';
    expect(getMaxUploadBytes()).toBe(DEFAULT_MAX_UPLOAD_BYTES);
  });

  it('honors valid positive integer MAX_UPLOAD_BYTES values', () => {
    process.env['MAX_UPLOAD_BYTES'] = '5242880';
    expect(getMaxUploadBytes()).toBe(5 * 1024 * 1024);

    process.env['MAX_UPLOAD_BYTES'] = ' 512000 ';
    expect(getMaxUploadBytes()).toBe(512000);
  });

  it('formats byte limits cleanly in MB, KB, or bytes', () => {
    expect(formatBytesLabel(10 * 1024 * 1024)).toBe('10 MB');
    expect(formatBytesLabel(2.5 * 1024 * 1024)).toBe('2.5 MB');
    expect(formatBytesLabel(512 * 1024)).toBe('512 KB');
    expect(formatBytesLabel(800)).toBe('800 bytes');
  });

  it('defaults GEMINI_MODEL to gemini-helium and trims custom overrides', () => {
    expect(getGeminiModel()).toBe(DEFAULT_GEMINI_MODEL);

    process.env['GEMINI_MODEL'] = '   ';
    expect(getGeminiModel()).toBe(DEFAULT_GEMINI_MODEL);

    process.env['GEMINI_MODEL'] = '  gemini-custom-test  ';
    expect(getGeminiModel()).toBe('gemini-custom-test');

    process.env['GEMINI_MODEL'] = 'AIza-example-not-a-model';
    expect(getGeminiModel()).toBe(DEFAULT_GEMINI_MODEL);
  });

  it('exposes safe public runtime config without leaking secret values', () => {
    process.env['GEMINI_API_KEY'] = 'super-secret-gemini';
    process.env['EMAIL_PROVIDER_API_KEY'] = 'super-secret-email';
    process.env['WHATSAPP_PROVIDER_API_KEY'] = 'super-secret-wa';
    process.env['GEMINI_MODEL'] = 'gemini-helium';
    process.env['MAX_UPLOAD_BYTES'] = '15728640';

    const cfg = getPublicRuntimeConfig();
    const serialized = JSON.stringify(cfg);

    expect(cfg.maxUploadBytes).toBe(15728640);
    expect(cfg.maxUploadLabel).toBe('15 MB');
    expect(cfg.geminiModel).toBe('gemini-helium');
    expect(cfg.integrations.ai.configured).toBe(true);
    expect(cfg.integrations.email.configured).toBe(true);
    expect(cfg.integrations.email.readyToSend).toBe(false);
    expect(cfg.integrations.whatsapp.configured).toBe(true);
    expect(cfg.integrations.whatsapp.readyToSend).toBe(false);

    expect(serialized).not.toContain('super-secret-gemini');
    expect(serialized).not.toContain('super-secret-email');
    expect(serialized).not.toContain('super-secret-wa');
  });
});

describe('optional notification adapters', () => {
  const snapshot: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      snapshot[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (snapshot[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = snapshot[key];
      }
    }
  });

  it('disables email and whatsapp gracefully when keys are missing or blank', async () => {
    process.env['EMAIL_PROVIDER_API_KEY'] = '   ';
    process.env['WHATSAPP_PROVIDER_API_KEY'] = '';

    expect(emailAdapter.isConfigured()).toBe(false);
    expect(whatsappAdapter.isConfigured()).toBe(false);

    const status = getExternalChannelsStatus();
    expect(status.email.configured).toBe(false);
    expect(status.email.readyToSend).toBe(false);
    expect(status.email.message).toContain('EMAIL_PROVIDER_API_KEY');
    expect(status.whatsapp.configured).toBe(false);
    expect(status.whatsapp.readyToSend).toBe(false);
    expect(status.whatsapp.message).toContain('WHATSAPP_PROVIDER_API_KEY');

    const emailResult = await sendOptionalReminderNotification('email', {
      to: 'user@example.com',
      subject: 'Card due',
      body: 'Pay statement balance',
    });
    expect(emailResult.sent).toBe(false);
    expect(emailResult.configured).toBe(false);
    expect(emailResult.status).toBe('disabled_not_configured');

    const waResult = await sendOptionalReminderNotification('whatsapp', {
      to: '+919800000000',
      subject: 'Card due',
      body: 'Pay statement balance',
    });
    expect(waResult.sent).toBe(false);
    expect(waResult.configured).toBe(false);
    expect(waResult.status).toBe('disabled_not_configured');
  });

  it('reports endpoint configuration gap honestly when key is present without endpoint URL', async () => {
    process.env['EMAIL_PROVIDER_API_KEY'] = 'live-key-placeholder';
    const result = await emailAdapter.send({
      to: 'user@example.com',
      subject: 'Reminder',
      body: 'Test',
    });
    expect(result.sent).toBe(false);
    expect(result.configured).toBe(true);
    expect(result.status).toBe('disabled_not_configured');
    expect(result.message).toContain('EMAIL_PROVIDER_API_URL');
  });
});
