import crypto from 'crypto';
import {
  isValidStoredFileId,
  sanitizeExtension,
  type PrivateStorageProvider,
  type StorageNamespace,
  type StoredFileMeta,
} from './types.ts';

function extensionToMimeType(ext: string): string {
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    default:
      return 'application/octet-stream';
  }
}

export interface SupabaseStorageConfig {
  url: string;
  serviceRoleKey: string;
  bucket: string;
}

/**
 * Private Supabase Storage REST adapter.
 * Always targets authenticated `/storage/v1/object/<bucket>/<path>` endpoints.
 * Never requests or exposes `/storage/v1/object/public/...` URLs.
 */
export class SupabasePrivateStorageAdapter implements PrivateStorageProvider {
  readonly name = 'supabase' as const;
  private readonly baseUrl: string;
  private readonly serviceRoleKey: string;
  private readonly bucket: string;

  constructor(config: SupabaseStorageConfig) {
    const parsed = new URL(config.url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('SUPABASE_URL must use https:// or http://.');
    }
    this.baseUrl = config.url.replace(/\/+$/, '');
    this.serviceRoleKey = config.serviceRoleKey.trim();
    this.bucket = config.bucket.trim();

    if (!this.serviceRoleKey) {
      throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for Supabase private storage.');
    }
    if (!/^[a-z0-9._-]+$/i.test(this.bucket)) {
      throw new Error('Invalid SUPABASE_STORAGE_BUCKET name.');
    }
  }

  private buildObjectUrl(namespace: StorageNamespace, fileId: string): string {
    return `${this.baseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}/${encodeURIComponent(namespace)}/${encodeURIComponent(fileId)}`;
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    return {
      Authorization: `Bearer ${this.serviceRoleKey}`,
      apikey: this.serviceRoleKey,
      ...extra,
    };
  }

  async save(
    buffer: Buffer,
    namespace: StorageNamespace,
    extension: string
  ): Promise<StoredFileMeta> {
    const safeExt = sanitizeExtension(extension);
    const fileId = `${crypto.randomUUID()}.${safeExt}`;
    const targetUrl = this.buildObjectUrl(namespace, fileId);

    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: this.authHeaders({
        'Content-Type': extensionToMimeType(safeExt),
        'x-upsert': 'false',
        'Cache-Control': 'no-store',
      }),
      body: new Uint8Array(buffer),
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      throw new Error(`Supabase private storage upload failed (HTTP ${response.status}).`);
    }

    const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
    return {
      fileId,
      fileHash,
      sizeBytes: buffer.length,
      provider: this.name,
    };
  }

  async read(namespace: StorageNamespace, fileId: string): Promise<Buffer | null> {
    if (!isValidStoredFileId(fileId)) {
      return null;
    }
    const targetUrl = this.buildObjectUrl(namespace, fileId);
    const response = await fetch(targetUrl, {
      method: 'GET',
      headers: this.authHeaders(),
      signal: AbortSignal.timeout(30_000),
    });

    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error(`Supabase private storage read failed (HTTP ${response.status}).`);
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  async delete(namespace: StorageNamespace, fileId: string): Promise<void> {
    if (!isValidStoredFileId(fileId)) return;
    const targetUrl = this.buildObjectUrl(namespace, fileId);
    const response = await fetch(targetUrl, {
      method: 'DELETE',
      headers: this.authHeaders(),
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok && response.status !== 404) {
      throw new Error(`Supabase private storage delete failed (HTTP ${response.status}).`);
    }
  }
}
