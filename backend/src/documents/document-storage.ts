import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Where uploaded document bytes live (BE-339). The local-disk implementation is
 * for development; production should bind an S3-compatible implementation of
 * the same interface (selected by config) so every replica sees the same files.
 */
export interface DocumentStorage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  remove(key: string): Promise<void>;
}

export class LocalDiskDocumentStorage implements DocumentStorage {
  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    if (!key || path.basename(key) !== key) throw new Error('Invalid storage key');
    return path.join(this.root, key);
  }

  async put(key: string, data: Buffer): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
    await fs.writeFile(this.resolve(key), data, { flag: 'wx' });
  }

  get(key: string): Promise<Buffer> {
    return fs.readFile(this.resolve(key));
  }

  async exists(key: string): Promise<boolean> {
    return fs.access(this.resolve(key)).then(() => true, () => false);
  }

  async remove(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true });
  }
}
