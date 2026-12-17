import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { findRepoRoot } from '@tracezero/execution-engine';

/**
 * Load the repository-root .env file. Imported first by the worker and CLI so
 * that environment variables exist before the database client is constructed.
 */
const repoRoot = findRepoRoot();
const candidates = [resolve(repoRoot, '.env'), resolve(process.cwd(), '.env')];
for (const candidate of candidates) {
  if (existsSync(candidate)) {
    config({ path: candidate, override: false });
    break;
  }
}

export const REPO_ROOT = repoRoot;

export function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Copy .env.example to .env in the repository root and run "npm run db:migrate" first.',
    );
  }
  return url;
}
