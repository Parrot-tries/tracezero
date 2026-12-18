import { prisma, type Prisma } from '@tracezero/database';
import { TERMINAL_EXECUTION_STATUSES } from '@tracezero/journey-schema';
import type { EvidenceStorage } from '@tracezero/execution-engine';

export const DEFAULT_RETENTION_DAYS = 30;
export const MIN_RETENTION_DAYS = 1;
export const MAX_RETENTION_DAYS = 3650;
export const DEFAULT_RETENTION_LIMIT = 1000;
export const MAX_RETENTION_LIMIT = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface PruneOptions {
  /** Delete terminal executions that finished (or were created) before this many days ago. */
  olderThanDays: number;
  /** Report what would be removed without touching rows or stored files. */
  dryRun?: boolean;
  /** Restrict pruning to one project id. */
  projectId?: string;
  /** Maximum number of executions handled in one invocation. */
  limit?: number;
  /** Reference "now" timestamp; defaults to the current time. */
  now?: Date;
}

export interface PruneCandidate {
  id: string;
  projectId: string;
  journeyId: string;
  status: string;
  createdAt: Date;
  finishedAt: Date | null;
  evidenceCount: number;
}

export interface PruneResult {
  olderThanDays: number;
  cutoff: string;
  dryRun: boolean;
  limit: number;
  matchedCount: number;
  deletedCount: number;
  deletedFileCount: number;
  failedFileDeletes: string[];
  candidates: PruneCandidate[];
}

function assertWholeNumber(value: number, min: number, max: number, label: string): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer between ${min} and ${max}.`);
  }
}

/**
 * Remove terminal executions older than the retention window, including their
 * steps, evidence rows, events and visual comparisons (database cascades).
 * Stored evidence/diff files are deleted best-effort after the rows are removed.
 * Queued or running executions are never matched, and baselines are untouched.
 */
export async function pruneOldExecutions(options: PruneOptions, storage: EvidenceStorage): Promise<PruneResult> {
  const olderThanDays = options.olderThanDays;
  const limit = options.limit ?? DEFAULT_RETENTION_LIMIT;
  assertWholeNumber(olderThanDays, MIN_RETENTION_DAYS, MAX_RETENTION_DAYS, 'olderThanDays');
  assertWholeNumber(limit, 1, MAX_RETENTION_LIMIT, 'limit');
  if (options.projectId !== undefined && options.projectId.trim() === '') {
    throw new RangeError('projectId must not be empty.');
  }
  const now = options.now ?? new Date();
  const cutoff = new Date(now.getTime() - olderThanDays * DAY_MS);
  const where: Prisma.ExecutionWhereInput = {
    status: { in: [...TERMINAL_EXECUTION_STATUSES] },
    OR: [{ finishedAt: { lt: cutoff } }, { finishedAt: null, createdAt: { lt: cutoff } }],
    ...(options.projectId ? { projectId: options.projectId } : {}),
  };

  const rows = await prisma.execution.findMany({
    where,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit,
    select: {
      id: true,
      projectId: true,
      journeyId: true,
      status: true,
      createdAt: true,
      finishedAt: true,
      evidence: { select: { storagePath: true } },
      comparisons: { select: { diffImagePath: true } },
    },
  });

  const candidates: PruneCandidate[] = rows.map((row) => ({
    id: row.id,
    projectId: row.projectId,
    journeyId: row.journeyId,
    status: row.status,
    createdAt: row.createdAt,
    finishedAt: row.finishedAt,
    evidenceCount: row.evidence.length,
  }));
  const dryRun = options.dryRun === true;
  if (dryRun || rows.length === 0) {
    return {
      olderThanDays,
      cutoff: cutoff.toISOString(),
      dryRun,
      limit,
      matchedCount: rows.length,
      deletedCount: 0,
      deletedFileCount: 0,
      failedFileDeletes: [],
      candidates,
    };
  }

  const ids = rows.map((row) => row.id);
  const fileKeys = new Set<string>();
  for (const row of rows) {
    for (const item of row.evidence) fileKeys.add(item.storagePath);
    for (const comparison of row.comparisons) {
      if (comparison.diffImagePath) fileKeys.add(comparison.diffImagePath);
    }
  }

  const deleted = await prisma.execution.deleteMany({ where: { id: { in: ids } } });
  let deletedFileCount = 0;
  const failedFileDeletes: string[] = [];
  for (const key of fileKeys) {
    try {
      await storage.delete(key);
      deletedFileCount += 1;
    } catch {
      failedFileDeletes.push(key);
    }
  }

  return {
    olderThanDays,
    cutoff: cutoff.toISOString(),
    dryRun: false,
    limit,
    matchedCount: rows.length,
    deletedCount: deleted.count,
    deletedFileCount,
    failedFileDeletes,
    candidates,
  };
}

export interface CleanupCliOptions extends PruneOptions {
  json: boolean;
  help: boolean;
}

export type ParseCleanupResult = { ok: true; options: CleanupCliOptions } | { ok: false; error: string };

/** Parse arguments for `npm run cleanup -- ...`. */
export function parseCleanupArgs(argv: string[]): ParseCleanupResult {
  let olderThanDaysRaw: string | undefined;
  let projectId: string | undefined;
  let limitRaw: string | undefined;
  let dryRun = false;
  let json = false;
  let help = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const readValue = (): string | null => {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('--')) return null;
      index += 1;
      return next;
    };
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (arg === '--json') {
      json = true;
      continue;
    }
    if (arg === '--older-than-days') {
      const value = readValue();
      if (value === null) return { ok: false, error: '--older-than-days requires a value.' };
      olderThanDaysRaw = value;
      continue;
    }
    if (arg === '--project') {
      const value = readValue();
      if (value === null) return { ok: false, error: '--project requires a project id.' };
      projectId = value;
      continue;
    }
    if (arg === '--limit') {
      const value = readValue();
      if (value === null) return { ok: false, error: '--limit requires a value.' };
      limitRaw = value;
      continue;
    }
    return { ok: false, error: `Unknown argument "${arg}".` };
  }

  if (help) {
    return {
      ok: true,
      options: { olderThanDays: DEFAULT_RETENTION_DAYS, dryRun, projectId, limit: DEFAULT_RETENTION_LIMIT, json, help },
    };
  }
  if (olderThanDaysRaw === undefined) {
    return { ok: false, error: '--older-than-days <days> is required.' };
  }
  if (!/^\d+$/.test(olderThanDaysRaw)) {
    return { ok: false, error: '--older-than-days must be a whole number of days.' };
  }
  const olderThanDays = Number(olderThanDaysRaw);
  if (olderThanDays < MIN_RETENTION_DAYS || olderThanDays > MAX_RETENTION_DAYS) {
    return { ok: false, error: `--older-than-days must be between ${MIN_RETENTION_DAYS} and ${MAX_RETENTION_DAYS}.` };
  }
  let limit = DEFAULT_RETENTION_LIMIT;
  if (limitRaw !== undefined) {
    if (!/^\d+$/.test(limitRaw)) return { ok: false, error: '--limit must be a whole number.' };
    limit = Number(limitRaw);
    if (limit < 1 || limit > MAX_RETENTION_LIMIT) {
      return { ok: false, error: `--limit must be between 1 and ${MAX_RETENTION_LIMIT}.` };
    }
  }
  if (projectId !== undefined && projectId.trim() === '') {
    return { ok: false, error: '--project must not be empty.' };
  }
  return {
    ok: true,
    options: { olderThanDays, dryRun, ...(projectId ? { projectId } : {}), limit, json, help },
  };
}
