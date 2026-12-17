import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalEvidenceStorage, contentTypeForKey, sanitizeStorageKey } from './storage';

describe('storage key safety', () => {
  it('accepts relative posix keys and normalises backslashes', () => {
    expect(sanitizeStorageKey('executions/abc/step-1.png')).toBe('executions/abc/step-1.png');
    expect(sanitizeStorageKey('executions\\abc\\step-1.png')).toBe('executions/abc/step-1.png');
  });

  it('rejects traversal, absolute paths and drive letters', () => {
    for (const key of ['../secret.txt', 'a/../../b', '/etc/passwd', 'C:\\Windows\\win.ini', 'a//b', './x', '', 'a/./b']) {
      expect(() => sanitizeStorageKey(key), key).toThrow();
    }
  });

  it('maps known extensions to content types', () => {
    expect(contentTypeForKey('x/a.png')).toBe('image/png');
    expect(contentTypeForKey('a.json')).toBe('application/json');
    expect(contentTypeForKey('a.bin')).toBe('application/octet-stream');
  });
});

describe('LocalEvidenceStorage', () => {
  let root: string;
  let storage: LocalEvidenceStorage;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'tracezero-storage-test-'));
    storage = new LocalEvidenceStorage(root);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('writes, reads and deletes objects inside the root', async () => {
    const data = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const stored = await storage.put('executions/e1/shot.png', data);
    expect(stored.path).toBe('executions/e1/shot.png');
    const read = await storage.get('executions/e1/shot.png');
    expect(read?.data.equals(data)).toBe(true);
    expect(read?.contentType).toBe('image/png');

    await storage.delete('executions/e1/shot.png');
    expect(await storage.get('executions/e1/shot.png')).toBeNull();
    // Deleting a missing key is not an error.
    await expect(storage.delete('executions/e1/shot.png')).resolves.toBeUndefined();
  });

  it('never resolves paths outside the storage root', async () => {
    expect(await storage.get('../outside.txt')).toBeNull();
    await expect(storage.put('../outside.txt', Buffer.from('x'))).rejects.toThrow();
    expect(resolve(root).length).toBeGreaterThan(0);
  });
});
