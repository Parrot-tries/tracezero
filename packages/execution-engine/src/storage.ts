import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, extname, isAbsolute, resolve, sep } from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

/**
 * Evidence storage abstraction.
 *
 * Rows in the database store a storage key (e.g.
 * `executions/<id>/<timestamp>-<step>-step_screenshot-<rand>.png`). Binaries
 * are written/read through this interface. Local mode uses the filesystem;
 * production uses any S3-compatible object store.
 */

export interface StoredObject {
  data: Buffer;
  contentType: string;
}

export interface EvidenceStorage {
  /** Human-readable adapter name for logs and health checks. */
  readonly kind: string;
  put(key: string, data: Buffer, contentType: string): Promise<{ path: string }>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
}

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

export function contentTypeForKey(key: string): string {
  return CONTENT_TYPES[extname(key).toLowerCase()] ?? 'application/octet-stream';
}

/** Validate a storage key: relative, posix style, no traversal segments. */
export function sanitizeStorageKey(key: string): string {
  const normalized = key.replace(/\\/g, '/');
  if (!normalized) throw new Error('Storage key must not be empty.');
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    throw new Error('Storage key must be relative.');
  }
  const parts = normalized.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    throw new Error('Storage key contains an invalid path segment.');
  }
  return parts.join('/');
}

export class LocalEvidenceStorage implements EvidenceStorage {
  readonly kind = 'local';
  private readonly root: string;

  constructor(rootDir: string) {
    this.root = resolve(rootDir);
  }

  getRoot(): string {
    return this.root;
  }

  private resolveKey(key: string): string {
    const safe = sanitizeStorageKey(key);
    const full = resolve(this.root, safe);
    const prefix = this.root.endsWith(sep) ? this.root : this.root + sep;
    if (!full.startsWith(prefix)) {
      throw new Error('Resolved storage path escapes the storage root.');
    }
    return full;
  }

  async put(key: string, data: Buffer): Promise<{ path: string }> {
    const safe = sanitizeStorageKey(key);
    const full = this.resolveKey(safe);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data);
    return { path: safe };
  }

  async get(key: string): Promise<StoredObject | null> {
    let full: string;
    try {
      full = this.resolveKey(key);
    } catch {
      return null;
    }
    try {
      const data = await readFile(full);
      return { data, contentType: contentTypeForKey(key) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    const full = this.resolveKey(key);
    try {
      await unlink(full);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}

export interface S3StorageOptions {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle?: boolean;
  prefix?: string;
}

export class S3EvidenceStorage implements EvidenceStorage {
  readonly kind = 's3';
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly prefix: string;

  constructor(options: S3StorageOptions) {
    if (!options.bucket) throw new Error('S3_BUCKET is required when EVIDENCE_STORAGE=s3.');
    this.bucket = options.bucket;
    this.prefix = (options.prefix ?? 'tracezero/').replace(/^\/+/, '');
    this.client = new S3Client({
      region: options.region || 'auto',
      ...(options.endpoint ? { endpoint: options.endpoint } : {}),
      ...(options.forcePathStyle ? { forcePathStyle: true } : {}),
      ...(options.accessKeyId && options.secretAccessKey
        ? { credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey } }
        : {}),
    });
  }

  private objectKey(key: string): string {
    return `${this.prefix}${sanitizeStorageKey(key)}`;
  }

  async put(key: string, data: Buffer, contentType: string): Promise<{ path: string }> {
    const safe = sanitizeStorageKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.objectKey(safe),
        Body: data,
        ContentType: contentType,
      }),
    );
    return { path: safe };
  }

  async get(key: string): Promise<StoredObject | null> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: this.objectKey(key) }),
      );
      if (!response.Body) return null;
      const bytes = await response.Body.transformToByteArray();
      return {
        data: Buffer.from(bytes),
        contentType: response.ContentType ?? contentTypeForKey(key),
      };
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NoSuchKey' || name === 'NotFound') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.objectKey(key) }));
  }
}

/** Find the monorepo root by walking up to the package.json named "tracezero". */
export function findRepoRoot(start: string = process.cwd()): string {
  let current = resolve(start);
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = resolve(current, 'package.json');
    if (existsSync(candidate)) {
      try {
        const pkg = JSON.parse(readFileSync(candidate, 'utf8')) as { name?: string };
        if (pkg.name === 'tracezero') return current;
      } catch {
        // Keep walking.
      }
    }
    const parent = resolve(current, '..');
    if (parent === current) break;
    current = parent;
  }
  return resolve(start);
}

/** Build an evidence storage adapter from environment variables. */
export function createEvidenceStorageFromEnv(env: NodeJS.ProcessEnv = process.env, repoRoot = findRepoRoot()): EvidenceStorage {
  const mode = (env.EVIDENCE_STORAGE ?? 'local').toLowerCase();
  if (mode === 's3') {
    return new S3EvidenceStorage({
      bucket: env.S3_BUCKET ?? '',
      region: env.S3_REGION ?? 'auto',
      ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
      ...(env.S3_ACCESS_KEY_ID ? { accessKeyId: env.S3_ACCESS_KEY_ID } : {}),
      ...(env.S3_SECRET_ACCESS_KEY ? { secretAccessKey: env.S3_SECRET_ACCESS_KEY } : {}),
      forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
      ...(env.S3_PREFIX ? { prefix: env.S3_PREFIX } : {}),
    });
  }
  const dir = env.EVIDENCE_LOCAL_DIR || 'var/evidence';
  const root = isAbsolute(dir) ? dir : resolve(repoRoot, dir);
  return new LocalEvidenceStorage(root);
}
