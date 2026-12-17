import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname);
const TEST_DB_URL = 'file:../var/tracezero-test.db';
const TEST_DB_FILE = resolve(ROOT, 'var/tracezero-test.db');
const TEST_EVIDENCE_DIR = resolve(ROOT, 'var/test-evidence');

/**
 * Recreate the isolated test database from prisma/schema.prisma before the test
 * run. Never touches the development database (`var/tracezero.db`).
 */
export default function setup(): void {
  if (!TEST_DB_URL.endsWith('tracezero-test.db')) {
    throw new Error('Refusing to reset a database that is not the test database.');
  }
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    const file = `${TEST_DB_FILE}${suffix}`;
    if (existsSync(file)) rmSync(file, { force: true });
  }
  rmSync(TEST_EVIDENCE_DIR, { recursive: true, force: true });
  // A fresh clone has no var/ directory yet; SQLite cannot create it itself.
  mkdirSync(resolve(ROOT, 'var'), { recursive: true });

  const prismaCli = resolve(ROOT, 'node_modules/prisma/build/index.js');
  execFileSync(process.execPath, [prismaCli, 'db', 'push', '--force-reset', '--skip-generate'], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATABASE_URL: TEST_DB_URL,
      PRISMA_HIDE_UPDATE_MESSAGE: '1',
      CHECKPOINT_DISABLE: '1',
    },
    stdio: 'pipe',
  });
}
