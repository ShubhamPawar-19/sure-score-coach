import crypto from 'crypto';
import { LocalPrivateStorageAdapter } from './local-adapter.ts';
import { SupabasePrivateStorageAdapter } from './supabase-adapter.ts';
import type { PrivateStorageProvider, StorageNamespace, StoredFileMeta } from './types.ts';

export type { PrivateStorageProvider, StorageNamespace, StoredFileMeta } from './types.ts';
export { LocalPrivateStorageAdapter } from './local-adapter.ts';
export { SupabasePrivateStorageAdapter } from './supabase-adapter.ts';

export const DEFAULT_LOCAL_STORAGE_DIR = '.private_uploads';
export const DEFAULT_SUPABASE_BUCKET = 'sure-score-private';

function cleanEnv(name: string): string | undefined {
  const val = process.env[name];
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function keyFingerprint(value: string | undefined): string {
  if (!value) return 'none';
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 12);
}

function validateSupabaseUrlForProd(url: string | undefined): string | null {
  if (!url) return 'SUPABASE_URL is missing.';
  try {
    const parsed = new URL(url);
    if (process.env['NODE_ENV'] === 'production' && parsed.protocol !== 'https:') {
      return 'SUPABASE_URL must use https:// in production.';
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'SUPABASE_URL must use https:// or http://.';
    }
    return null;
  } catch {
    return 'SUPABASE_URL is not a valid URL.';
  }
}

export function getLocalStorageDir(): string {
  return cleanEnv('LOCAL_STORAGE_DIR') ?? DEFAULT_LOCAL_STORAGE_DIR;
}

export function isSupabaseStorageConfigured(): boolean {
  return Boolean(cleanEnv('SUPABASE_URL') && cleanEnv('SUPABASE_SERVICE_ROLE_KEY'));
}

export function getStorageProviderPreference(): 'local' | 'supabase' {
  const raw = cleanEnv('STORAGE_PROVIDER')?.toLowerCase();
  if (raw === 'local') return 'local';
  if (raw === 'supabase') return 'supabase';
  return isSupabaseStorageConfigured() ? 'supabase' : 'local';
}

export function getSupabaseStorageBucket(): string {
  return cleanEnv('SUPABASE_STORAGE_BUCKET') ?? DEFAULT_SUPABASE_BUCKET;
}

let _providerCache: { key: string; provider: PrivateStorageProvider } | null = null;

export function getPrivateStorageProvider(): PrivateStorageProvider {
  const pref = getStorageProviderPreference();
  const url = cleanEnv('SUPABASE_URL');
  const serviceRoleKey = cleanEnv('SUPABASE_SERVICE_ROLE_KEY');
  const cacheKey = `${pref}|${process.env['NODE_ENV'] ?? ''}|${getLocalStorageDir()}|${url ?? ''}|${getSupabaseStorageBucket()}|${keyFingerprint(serviceRoleKey)}`;

  if (_providerCache && _providerCache.key === cacheKey) {
    return _providerCache.provider;
  }

  let provider: PrivateStorageProvider;
  if (pref === 'supabase') {
    if (url && serviceRoleKey) {
      const urlErr = validateSupabaseUrlForProd(url);
      if (urlErr) {
        throw new Error(`Production storage misconfiguration: ${urlErr}`);
      }
      provider = new SupabasePrivateStorageAdapter({
        url,
        serviceRoleKey,
        bucket: getSupabaseStorageBucket(),
      });
    } else if (process.env['NODE_ENV'] === 'production') {
      throw new Error(
        'Production storage misconfiguration: STORAGE_PROVIDER=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Refusing to fall back to ephemeral local storage in production.'
      );
    } else {
      console.warn(
        '[Storage] STORAGE_PROVIDER=supabase requested without SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY; falling back to private local storage.'
      );
      provider = new LocalPrivateStorageAdapter();
    }
  } else {
    provider = new LocalPrivateStorageAdapter();
  }

  _providerCache = { key: cacheKey, provider };
  return provider;
}

export function resetStorageProviderCache(): void {
  _providerCache = null;
}

export interface ActiveStorageStatus {
  provider: 'local' | 'supabase';
  privateOnly: true;
  configured: boolean;
  bucket?: string;
  ephemeralInProduction?: boolean;
  warning?: string;
  message: string;
}

const EPHEMERAL_PRODUCTION_WARNING =
  'Warning: Private local storage is active in production. Container filesystems are ephemeral and uploaded reports or dispute attachments may be lost on restart or redeploy. Configure private Supabase Storage (STORAGE_PROVIDER=supabase) for durable production storage.';

export function getActiveStorageStatus(): ActiveStorageStatus {
  const pref = getStorageProviderPreference();
  const supaReady = isSupabaseStorageConfigured();
  const isProd = process.env['NODE_ENV'] === 'production';

  if (pref === 'supabase' && supaReady) {
    const urlErr = validateSupabaseUrlForProd(cleanEnv('SUPABASE_URL'));
    if (urlErr) {
      return {
        provider: 'supabase',
        privateOnly: true,
        configured: false,
        warning: `STORAGE_PROVIDER=supabase is misconfigured: ${urlErr}`,
        message: 'Private Supabase Storage URL configuration is invalid.',
      };
    }
    return {
      provider: 'supabase',
      privateOnly: true,
      configured: true,
      bucket: getSupabaseStorageBucket(),
      message: 'Private Supabase Storage adapter is active. Files are never served via public URLs.',
    };
  }
  if (pref === 'supabase' && !supaReady) {
    if (isProd) {
      return {
        provider: 'supabase',
        privateOnly: true,
        configured: false,
        warning:
          'STORAGE_PROVIDER=supabase is set, but SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing. Refusing to fall back to local filesystem storage in production.',
        message:
          'Private Supabase Storage is misconfigured in production (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY).',
      };
    }
    return {
      provider: 'local',
      privateOnly: true,
      configured: false,
      message:
        'STORAGE_PROVIDER=supabase is set, but SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing. Using private local development storage fallback.',
    };
  }
  return {
    provider: 'local',
    privateOnly: true,
    configured: true,
    ...(isProd ? { ephemeralInProduction: true, warning: EPHEMERAL_PRODUCTION_WARNING } : {}),
    message: isProd
      ? 'Private local storage is active in production (ephemeral filesystem).'
      : 'Private local development storage is active (stored outside public web directories).',
  };
}

export function assertStorageConfigurationReady(): void {
  const pref = getStorageProviderPreference();
  if (process.env['NODE_ENV'] === 'production' && pref === 'supabase') {
    if (!isSupabaseStorageConfigured()) {
      throw new Error(
        'Production storage misconfiguration: STORAGE_PROVIDER=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Refusing to fall back to ephemeral local storage in production.'
      );
    }
    const urlErr = validateSupabaseUrlForProd(cleanEnv('SUPABASE_URL'));
    if (urlErr) {
      throw new Error(
        `Production storage misconfiguration: ${urlErr} Refusing to fall back to ephemeral local storage in production.`
      );
    }
  }
}

export function warnIfEphemeralStorageInProduction(): boolean {
  const status = getActiveStorageStatus();
  if (process.env['NODE_ENV'] === 'production' && status.provider === 'local') {
    console.warn(`[Storage WARNING] ${EPHEMERAL_PRODUCTION_WARNING}`);
    return true;
  }
  return false;
}

export async function savePrivateFile(
  buffer: Buffer,
  namespace: StorageNamespace,
  extension: string
): Promise<StoredFileMeta> {
  return getPrivateStorageProvider().save(buffer, namespace, extension);
}

export async function readPrivateFile(
  namespace: StorageNamespace,
  fileId: string
): Promise<Buffer | null> {
  return getPrivateStorageProvider().read(namespace, fileId);
}

export async function deletePrivateFile(
  namespace: StorageNamespace,
  fileId: string
): Promise<void> {
  return getPrivateStorageProvider().delete(namespace, fileId);
}
