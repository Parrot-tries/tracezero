import { createEvidenceStorageFromEnv, findRepoRoot, type EvidenceStorage } from '@tracezero/execution-engine/storage';

const globalForStorage = globalThis as unknown as { __tracezeroStorage?: EvidenceStorage };

/**
 * Evidence storage adapter for API routes (evidence and baseline images, diff
 * images, baseline copies). Uses local filesystem in development and S3 when
 * EVIDENCE_STORAGE=s3.
 */
export function getStorage(): EvidenceStorage {
  if (!globalForStorage.__tracezeroStorage) {
    globalForStorage.__tracezeroStorage = createEvidenceStorageFromEnv(process.env, findRepoRoot());
  }
  return globalForStorage.__tracezeroStorage;
}

export function allowLocalOrigins(): boolean {
  return (process.env.TRACEZERO_ALLOW_LOCAL_ORIGINS ?? 'true').toLowerCase() !== 'false';
}
