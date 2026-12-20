import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getActiveStorageStatus,
  getPrivateStorageProvider,
  LocalPrivateStorageAdapter,
  resetStorageProviderCache,
  SupabasePrivateStorageAdapter,
  warnIfEphemeralStorageInProduction,
} from '../../src/lib/storage/index.ts';

describe('LocalPrivateStorageAdapter', () => {
  let tempDir: string;
  let adapter: LocalPrivateStorageAdapter;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sure-score-storage-'));
    adapter = new LocalPrivateStorageAdapter(tempDir);
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('saves, reads, and deletes files privately with sha256 hash', async () => {
    const content = Buffer.from('%PDF-1.4 sample private content');
    const saved = await adapter.save(content, 'reports', 'pdf');

    expect(saved.provider).toBe('local');
    expect(saved.sizeBytes).toBe(content.length);
    expect(saved.fileHash).toBe(crypto.createHash('sha256').update(content).digest('hex'));

    const readBack = await adapter.read('reports', saved.fileId);
    expect(readBack?.equals(content)).toBe(true);

    await adapter.delete('reports', saved.fileId);
    expect(await adapter.read('reports', saved.fileId)).toBeNull();
  });

  it('rejects path traversal file identifiers safely', async () => {
    expect(await adapter.read('reports', '../../etc/passwd')).toBeNull();
    expect(await adapter.read('disputes', '../reports/abc.pdf')).toBeNull();
  });
});

describe('SupabasePrivateStorageAdapter', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetStorageProviderCache();
    delete process.env['STORAGE_PROVIDER'];
    delete process.env['SUPABASE_URL'];
    delete process.env['SUPABASE_SERVICE_ROLE_KEY'];
    delete process.env['SUPABASE_STORAGE_BUCKET'];
  });

  it('uses authenticated private object URLs and never public URLs', async () => {
    const calls: Array<{ url: string; method?: string; auth?: string }> = [];
    const sample = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        calls.push({ url, method: init?.method, auth: headers.get('Authorization') ?? undefined });
        if (init?.method === 'POST') return new Response('{}', { status: 200 });
        if (init?.method === 'GET') return new Response(sample, { status: 200 });
        if (init?.method === 'DELETE') return new Response('{}', { status: 200 });
        return new Response('not found', { status: 404 });
      })
    );

    const adapter = new SupabasePrivateStorageAdapter({
      url: 'https://example.supabase.co/',
      serviceRoleKey: 'service-role-test-key',
      bucket: 'sure-score-private',
    });

    const saved = await adapter.save(sample, 'disputes', 'png');
    expect(saved.provider).toBe('supabase');

    const loaded = await adapter.read('disputes', saved.fileId);
    expect(loaded?.equals(sample)).toBe(true);

    await adapter.delete('disputes', saved.fileId);

    expect(calls.length).toBe(3);
    for (const c of calls) {
      expect(c.url).toContain('/storage/v1/object/sure-score-private/disputes/');
      expect(c.url).not.toContain('/public/');
      expect(c.auth).toBe('Bearer service-role-test-key');
    }
  });

  it('rejects non-http(s) Supabase URLs and falls back to local storage when unconfigured', () => {
    expect(
      () =>
        new SupabasePrivateStorageAdapter({
          url: 'file:///etc/passwd',
          serviceRoleKey: 'key',
          bucket: 'sure-score-private',
        })
    ).toThrow();

    process.env['STORAGE_PROVIDER'] = 'local';
    resetStorageProviderCache();
    expect(getPrivateStorageProvider().name).toBe('local');
    expect(getActiveStorageStatus().privateOnly).toBe(true);
  });

  it('warns when local storage is active in production and stays quiet in development', () => {
    const prevNodeEnv = process.env['NODE_ENV'];
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      process.env['STORAGE_PROVIDER'] = 'local';
      process.env['LOCAL_STORAGE_DIR'] = '.private_uploads';
      resetStorageProviderCache();

      process.env['NODE_ENV'] = 'development';
      const devStatus = getActiveStorageStatus();
      expect(devStatus.provider).toBe('local');
      expect(devStatus.ephemeralInProduction).toBeUndefined();
      expect(devStatus.warning).toBeUndefined();
      expect(warnIfEphemeralStorageInProduction()).toBe(false);
      expect(warnSpy).not.toHaveBeenCalled();

      process.env['NODE_ENV'] = 'production';
      const prodStatus = getActiveStorageStatus();
      expect(prodStatus.provider).toBe('local');
      expect(prodStatus.ephemeralInProduction).toBe(true);
      expect(prodStatus.warning).toMatch(/ephemeral/i);
      expect(prodStatus.warning).toMatch(/SUPABASE/i);
      expect(warnIfEphemeralStorageInProduction()).toBe(true);
      expect(warnSpy).toHaveBeenCalledOnce();
    } finally {
      warnSpy.mockRestore();
      if (prevNodeEnv === undefined) {
        delete process.env['NODE_ENV'];
      } else {
        process.env['NODE_ENV'] = prevNodeEnv;
      }
      delete process.env['LOCAL_STORAGE_DIR'];
    }
  });

  it('rejects path traversal IDs without issuing any network call', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const adapter = new SupabasePrivateStorageAdapter({
      url: 'https://example.supabase.co',
      serviceRoleKey: 'service-role-test-key',
      bucket: 'sure-score-private',
    });

    expect(await adapter.read('reports', '../../etc/passwd')).toBeNull();
    await adapter.delete('disputes', '../reports/abc.pdf');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('fails closed in production for non-HTTPS SUPABASE_URL and refreshes cache on key rotation', () => {
    const prevNodeEnv = process.env['NODE_ENV'];
    try {
      process.env['NODE_ENV'] = 'production';
      process.env['STORAGE_PROVIDER'] = 'supabase';
      process.env['SUPABASE_URL'] = 'http://insecure.supabase.co';
      process.env['SUPABASE_SERVICE_ROLE_KEY'] = 'key-one';
      resetStorageProviderCache();

      expect(() => getPrivateStorageProvider()).toThrow(/https:\/\//);
      expect(getActiveStorageStatus().configured).toBe(false);

      process.env['SUPABASE_URL'] = 'https://secure.supabase.co';
      resetStorageProviderCache();
      const firstProvider = getPrivateStorageProvider();

      process.env['SUPABASE_SERVICE_ROLE_KEY'] = 'key-two';
      const rotatedProvider = getPrivateStorageProvider();
      expect(rotatedProvider).not.toBe(firstProvider);
    } finally {
      if (prevNodeEnv === undefined) delete process.env['NODE_ENV'];
      else process.env['NODE_ENV'] = prevNodeEnv;
    }
  });
});

