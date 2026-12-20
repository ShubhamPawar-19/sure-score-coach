import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  isValidStoredFileId,
  sanitizeExtension,
  type PrivateStorageProvider,
  type StorageNamespace,
  type StoredFileMeta,
} from './types.ts';

export class LocalPrivateStorageAdapter implements PrivateStorageProvider {
  readonly name = 'local' as const;
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    const candidate = rootDir?.trim() || process.env['LOCAL_STORAGE_DIR']?.trim();
    this.rootDir = path.resolve(candidate || path.resolve(process.cwd(), '.private_uploads'));
  }

  private ensureStorageDir(namespace: StorageNamespace): string {
    const dir = path.resolve(this.rootDir, namespace);
    if (!dir.startsWith(this.rootDir + path.sep)) {
      throw new Error('Invalid storage path');
    }
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    return dir;
  }

  async save(
    buffer: Buffer,
    namespace: StorageNamespace,
    extension: string
  ): Promise<StoredFileMeta> {
    const safeExt = sanitizeExtension(extension);
    const dir = this.ensureStorageDir(namespace);
    const fileId = `${crypto.randomUUID()}.${safeExt}`;
    const fullPath = path.resolve(dir, fileId);

    if (!fullPath.startsWith(dir + path.sep)) {
      throw new Error('Invalid file identifier');
    }

    fs.writeFileSync(fullPath, buffer, { mode: 0o600 });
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
    const dir = this.ensureStorageDir(namespace);
    const fullPath = path.resolve(dir, fileId);
    if (!fullPath.startsWith(dir + path.sep)) {
      return null;
    }
    if (!fs.existsSync(fullPath)) return null;
    return fs.readFileSync(fullPath);
  }

  async delete(namespace: StorageNamespace, fileId: string): Promise<void> {
    if (!isValidStoredFileId(fileId)) return;
    const dir = this.ensureStorageDir(namespace);
    const fullPath = path.resolve(dir, fileId);
    if (!fullPath.startsWith(dir + path.sep)) return;
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  }
}
