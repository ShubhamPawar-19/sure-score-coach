import { getActiveStorageStatus } from './storage/index.ts';

export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const DEFAULT_GEMINI_MODEL = 'gemini-helium';
export const DEMO_ONLY_UPLOAD_MESSAGE =
  'Real credit report uploads and document submissions are disabled in this public demo. Please explore the fictional Rahul Sharma demo workspace instead.';

export function isDemoOnlyMode(): boolean {
  const raw = readCleanEnv('DEMO_ONLY_MODE')?.toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'yes';
}

const PLACEHOLDER_SECRETS = new Set([
  'MY_GEMINI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'MY_EMAIL_PROVIDER_API_KEY',
  'YOUR_EMAIL_PROVIDER_API_KEY',
  'MY_WHATSAPP_PROVIDER_API_KEY',
  'YOUR_WHATSAPP_PROVIDER_API_KEY',
]);

function readCleanEnv(name: string): string | undefined {
  const raw = process.env[name];
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || PLACEHOLDER_SECRETS.has(trimmed)) return undefined;
  return trimmed;
}

export function getMaxUploadBytes(): number {
  const raw = process.env['MAX_UPLOAD_BYTES'];
  if (typeof raw !== 'string' || !raw.trim()) {
    return DEFAULT_MAX_UPLOAD_BYTES;
  }
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed <= 0) {
    return DEFAULT_MAX_UPLOAD_BYTES;
  }
  return parsed;
}

export function formatBytesLabel(bytes: number): string {
  const safeBytes =
    Number.isFinite(bytes) && bytes > 0 ? bytes : DEFAULT_MAX_UPLOAD_BYTES;
  if (safeBytes >= 1024 * 1024) {
    const mb = safeBytes / (1024 * 1024);
    return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(1)} MB`;
  }
  if (safeBytes >= 1024) {
    const kb = safeBytes / 1024;
    return Number.isInteger(kb) ? `${kb} KB` : `${kb.toFixed(1)} KB`;
  }
  return `${safeBytes} bytes`;
}

const VALID_GEMINI_MODEL_PATTERN = /^(?:models\/)?gemini-[a-z0-9._-]+$/i;

export function getGeminiModel(): string {
  const candidate = readCleanEnv('GEMINI_MODEL');
  if (!candidate || !VALID_GEMINI_MODEL_PATTERN.test(candidate)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return candidate;
}

export function getGeminiApiKey(): string | undefined {
  return readCleanEnv('GEMINI_API_KEY');
}

export function isGeminiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

export function getEmailProviderApiKey(): string | undefined {
  return readCleanEnv('EMAIL_PROVIDER_API_KEY');
}

export function getEmailProviderApiUrl(): string | undefined {
  return readCleanEnv('EMAIL_PROVIDER_API_URL');
}

export function getEmailFromAddress(): string {
  return readCleanEnv('EMAIL_FROM_ADDRESS') ?? 'reminders@surescorecoach.in';
}

export function isEmailConfigured(): boolean {
  return Boolean(getEmailProviderApiKey());
}

export function isEmailEndpointConfigured(): boolean {
  return Boolean(getEmailProviderApiKey() && getEmailProviderApiUrl());
}

export function getWhatsAppProviderApiKey(): string | undefined {
  return readCleanEnv('WHATSAPP_PROVIDER_API_KEY');
}

export function getWhatsAppProviderApiUrl(): string | undefined {
  return readCleanEnv('WHATSAPP_PROVIDER_API_URL');
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(getWhatsAppProviderApiKey());
}

export function isWhatsAppEndpointConfigured(): boolean {
  return Boolean(getWhatsAppProviderApiKey() && getWhatsAppProviderApiUrl());
}

export interface ChannelIntegrationStatus {
  configured: boolean;
  readyToSend: boolean;
  envKey: string;
  message: string;
}

export interface PublicRuntimeConfig {
  demoOnlyMode: boolean;
  maxUploadBytes: number;
  maxUploadLabel: string;
  geminiModel: string;
  storage: {
    provider: 'local' | 'supabase';
    privateOnly: true;
    configured: boolean;
    bucket?: string;
    ephemeralInProduction?: boolean;
    warning?: string;
    message: string;
  };
  integrations: {
    ai: {
      configured: boolean;
      model: string;
      mode: 'live' | 'deterministic_fallback';
      message: string;
    };
    email: ChannelIntegrationStatus;
    whatsapp: ChannelIntegrationStatus;
  };
}

export function getEmailChannelStatus(): ChannelIntegrationStatus {
  const hasKey = isEmailConfigured();
  const hasUrl = Boolean(getEmailProviderApiUrl());

  if (!hasKey) {
    return {
      configured: false,
      readyToSend: false,
      envKey: 'EMAIL_PROVIDER_API_KEY',
      message:
        'Email reminders are disabled because EMAIL_PROVIDER_API_KEY is not configured. In-app reminders continue to work normally.',
    };
  }
  if (!hasUrl) {
    return {
      configured: true,
      readyToSend: false,
      envKey: 'EMAIL_PROVIDER_API_URL',
      message:
        'EMAIL_PROVIDER_API_KEY is set, but EMAIL_PROVIDER_API_URL is missing. Configure your email provider endpoint to enable outbound email delivery.',
    };
  }
  return {
    configured: true,
    readyToSend: true,
    envKey: 'EMAIL_PROVIDER_API_KEY',
    message: 'Email reminder delivery is configured and ready.',
  };
}

export function getWhatsAppChannelStatus(): ChannelIntegrationStatus {
  const hasKey = isWhatsAppConfigured();
  const hasUrl = Boolean(getWhatsAppProviderApiUrl());

  if (!hasKey) {
    return {
      configured: false,
      readyToSend: false,
      envKey: 'WHATSAPP_PROVIDER_API_KEY',
      message:
        'WhatsApp reminders are disabled because WHATSAPP_PROVIDER_API_KEY is not configured. In-app reminders continue to work normally.',
    };
  }
  if (!hasUrl) {
    return {
      configured: true,
      readyToSend: false,
      envKey: 'WHATSAPP_PROVIDER_API_URL',
      message:
        'WHATSAPP_PROVIDER_API_KEY is set, but WHATSAPP_PROVIDER_API_URL is missing. Configure your WhatsApp provider endpoint to enable outbound message delivery.',
    };
  }
  return {
    configured: true,
    readyToSend: true,
    envKey: 'WHATSAPP_PROVIDER_API_KEY',
    message: 'WhatsApp reminder delivery is configured and ready.',
  };
}

export function getPublicRuntimeConfig(): PublicRuntimeConfig {
  const maxUploadBytes = getMaxUploadBytes();
  const maxUploadLabel = formatBytesLabel(maxUploadBytes);
  const geminiModel = getGeminiModel();
  const aiConfigured = isGeminiConfigured();

  return {
    demoOnlyMode: isDemoOnlyMode(),
    maxUploadBytes,
    maxUploadLabel,
    geminiModel,
    storage: getActiveStorageStatus(),
    integrations: {
      ai: {
        configured: aiConfigured,
        model: geminiModel,
        mode: aiConfigured ? 'live' : 'deterministic_fallback',
        message: aiConfigured
          ? `Live explanations enabled using model ${geminiModel}.`
          : `GEMINI_API_KEY is not configured. Using deterministic plain-language fallback explanations (model setting: ${geminiModel}).`,
      },
      email: getEmailChannelStatus(),
      whatsapp: getWhatsAppChannelStatus(),
    },
  };
}
