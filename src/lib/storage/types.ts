export type StorageNamespace = 'reports' | 'disputes';

export interface StoredFileMeta {
  fileId: string;
  fileHash: string;
  sizeBytes: number;
  provider: 'local' | 'supabase';
}

export interface PrivateStorageProvider {
  readonly name: 'local' | 'supabase';
  save(
    buffer: Buffer,
    namespace: StorageNamespace,
    extension: string
  ): Promise<StoredFileMeta>;
  read(namespace: StorageNamespace, fileId: string): Promise<Buffer | null>;
  delete(namespace: StorageNamespace, fileId: string): Promise<void>;
}

const FILE_ID_PATTERN = /^[a-f0-9-]+\.[a-z0-9]+$/i;

export function isValidStoredFileId(fileId: string): boolean {
  return FILE_ID_PATTERN.test(fileId);
}

export function sanitizeExtension(extension: string): string {
  return extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
}
