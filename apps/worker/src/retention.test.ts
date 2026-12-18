import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@tracezero/database';
import { LocalEvidenceStorage } from '@tracezero/execution-engine';
import { parseCleanupArgs, pruneOldExecutions } from './retention';

const ids = {
  user: 'retention-user',
  projectA: 'retention-project-a',
  projectB: 'retention-project-b',
  journeyA: 'retention-journey-a',
  journeyB: 'retention-journey-b',
};
const storageRoot = resolve('var/test-evidence/retention');

const NOW = new Date('2026-12-18T00:00:00.000Z');
const OLD = new Date('2026-11-01T00:00:00.000Z');
const FRESH = new Date('2026-12-15T00:00:00.000Z');

async function createExecution(input: {
  id: string;
  projectId: string;
  journeyId: string;
  status: string;
  createdAt: Date;
  finishedAt: Date | null;
}) {
  await prisma.execution.create({
    data: {
      id: input.id,
      projectId: input.projectId,
      journeyId: input.journeyId,
      status: input.status,
      createdAt: input.createdAt,
      finishedAt: input.finishedAt,
      startedAt: input.finishedAt ? new Date(input.createdAt.getTime() + 1000) : null,
    },
  });
}

async function addEvidence(executionId: string, key: string) {
  const storage = new LocalEvidenceStorage(storageRoot);
  await storage.put(key, Buffer.from('png-bytes'));
  await prisma.evidence.create({
    data: {
      executionId,
      stepKey: 'step-1',
      evidenceType: 'STEP_SCREENSHOT',
      storagePath: key,
      mimeType: 'image/png',
    },
  });
}

beforeAll(async () => {
  rmSync(storageRoot, { recursive: true, force: true });
  mkdirSync(storageRoot, { recursive: true });
  await prisma.execution.deleteMany({ where: { projectId: { in: [ids.projectA, ids.projectB] } } });
  await prisma.journey.deleteMany({ where: { projectId: { in: [ids.projectA, ids.projectB] } } });
  await prisma.project.deleteMany({ where: { id: { in: [ids.projectA, ids.projectB] } } });
  await prisma.user.deleteMany({ where: { id: ids.user } });

  await prisma.user.create({
    data: { id: ids.user, email: 'retention@example.test', name: 'Retention', passwordHash: 'x' },
  });
  await prisma.project.createMany({
    data: [
      { id: ids.projectA, ownerId: ids.user, name: 'Retention A', baseUrl: 'https://a.example.test' },
      { id: ids.projectB, ownerId: ids.user, name: 'Retention B', baseUrl: 'https://b.example.test' },
    ],
  });
  await prisma.journey.createMany({
    data: [
      { id: ids.journeyA, projectId: ids.projectA, name: 'Journey A', definition: '{}', status: 'ACTIVE' },
      { id: ids.journeyB, projectId: ids.projectB, name: 'Journey B', definition: '{}', status: 'ACTIVE' },
    ],
  });

  await createExecution({ id: 'ret-a-old-passed', projectId: ids.projectA, journeyId: ids.journeyA, status: 'PASSED', createdAt: OLD, finishedAt: new Date(OLD.getTime() + 5000) });
  await createExecution({ id: 'ret-a-old-failed', projectId: ids.projectA, journeyId: ids.journeyA, status: 'FAILED', createdAt: new Date(OLD.getTime() + 1000), finishedAt: new Date(OLD.getTime() + 6000) });
  await createExecution({ id: 'ret-a-old-error', projectId: ids.projectA, journeyId: ids.journeyA, status: 'ERROR', createdAt: new Date(OLD.getTime() + 2000), finishedAt: null });
  await createExecution({ id: 'ret-a-fresh', projectId: ids.projectA, journeyId: ids.journeyA, status: 'PASSED', createdAt: FRESH, finishedAt: new Date(FRESH.getTime() + 5000) });
  await createExecution({ id: 'ret-a-running', projectId: ids.projectA, journeyId: ids.journeyA, status: 'RUNNING', createdAt: OLD, finishedAt: null });
  await createExecution({ id: 'ret-a-queued', projectId: ids.projectA, journeyId: ids.journeyA, status: 'QUEUED', createdAt: OLD, finishedAt: null });
  await createExecution({ id: 'ret-b-old-passed', projectId: ids.projectB, journeyId: ids.journeyB, status: 'PASSED', createdAt: OLD, finishedAt: new Date(OLD.getTime() + 2000) });

  await addEvidence('ret-a-old-passed', 'executions/ret-a-old-passed/shot.png');
  await addEvidence('ret-a-old-error', 'executions/ret-a-old-error/shot.png');
  await addEvidence('ret-a-fresh', 'executions/ret-a-fresh/shot.png');
  await addEvidence('ret-b-old-passed', 'executions/ret-b-old-passed/shot.png');
  await prisma.consoleEvent.create({
    data: { executionId: 'ret-a-old-passed', level: 'error', message: 'old noise' },
  });
});

afterAll(async () => {
  await prisma.execution.deleteMany({ where: { projectId: { in: [ids.projectA, ids.projectB] } } });
  await prisma.journey.deleteMany({ where: { projectId: { in: [ids.projectA, ids.projectB] } } });
  await prisma.project.deleteMany({ where: { id: { in: [ids.projectA, ids.projectB] } } });
  await prisma.user.deleteMany({ where: { id: ids.user } });
  await prisma.$disconnect().catch(() => undefined);
  rmSync(storageRoot, { recursive: true, force: true });
});

describe('pruneOldExecutions', () => {
  it('previews old terminal executions without deleting rows or files', async () => {
    const storage = new LocalEvidenceStorage(storageRoot);
    const result = await pruneOldExecutions({ olderThanDays: 30, dryRun: true, projectId: ids.projectA, now: NOW }, storage);
    expect(result.dryRun).toBe(true);
    expect(result.matchedCount).toBe(3);
    expect(result.deletedCount).toBe(0);
    expect(result.deletedFileCount).toBe(0);
    expect(result.candidates.map((c) => c.id)).toEqual(['ret-a-old-passed', 'ret-a-old-failed', 'ret-a-old-error']);
    expect(result.candidates[0]!.evidenceCount).toBe(1);
    expect(await prisma.execution.count({ where: { id: { in: result.candidates.map((c) => c.id) } } })).toBe(3);
    expect(existsSync(resolve(storageRoot, 'executions/ret-a-old-passed/shot.png'))).toBe(true);
  });

  it('respects the batch limit and project scope', async () => {
    const storage = new LocalEvidenceStorage(storageRoot);
    const limited = await pruneOldExecutions({ olderThanDays: 30, dryRun: true, limit: 2, now: NOW }, storage);
    expect(limited.matchedCount).toBe(2);
    expect(limited.candidates.map((c) => c.id)).toEqual(['ret-a-old-passed', 'ret-b-old-passed']);
    const projectB = await pruneOldExecutions({ olderThanDays: 30, dryRun: true, projectId: ids.projectB, now: NOW }, storage);
    expect(projectB.candidates.map((c) => c.id)).toEqual(['ret-b-old-passed']);
  });

  it('deletes old terminal executions, cascades rows, removes files, and keeps fresh/active rows', async () => {
    const storage = new LocalEvidenceStorage(storageRoot);
    const result = await pruneOldExecutions({ olderThanDays: 30, projectId: ids.projectA, now: NOW }, storage);
    expect(result.dryRun).toBe(false);
    expect(result.matchedCount).toBe(3);
    expect(result.deletedCount).toBe(3);
    expect(result.deletedFileCount).toBe(2);
    expect(result.failedFileDeletes).toEqual([]);

    expect(await prisma.execution.findMany({ where: { projectId: ids.projectA }, orderBy: { id: 'asc' }, select: { id: true } })).toEqual([
      { id: 'ret-a-fresh' },
      { id: 'ret-a-queued' },
      { id: 'ret-a-running' },
    ]);
    expect(await prisma.evidence.count({ where: { executionId: 'ret-a-old-passed' } })).toBe(0);
    expect(await prisma.consoleEvent.count({ where: { executionId: 'ret-a-old-passed' } })).toBe(0);
    expect(existsSync(resolve(storageRoot, 'executions/ret-a-old-passed/shot.png'))).toBe(false);
    expect(existsSync(resolve(storageRoot, 'executions/ret-a-old-error/shot.png'))).toBe(false);
    expect(existsSync(resolve(storageRoot, 'executions/ret-a-fresh/shot.png'))).toBe(true);
    expect(await prisma.execution.findUnique({ where: { id: 'ret-b-old-passed' } })).not.toBeNull();

    const second = await pruneOldExecutions({ olderThanDays: 30, projectId: ids.projectA, now: NOW }, storage);
    expect(second.matchedCount).toBe(0);
    expect(second.deletedCount).toBe(0);
  });

  it('validates options', async () => {
    const storage = new LocalEvidenceStorage(storageRoot);
    await expect(pruneOldExecutions({ olderThanDays: 0 }, storage)).rejects.toThrow(RangeError);
    await expect(pruneOldExecutions({ olderThanDays: 1.5 }, storage)).rejects.toThrow(RangeError);
    await expect(pruneOldExecutions({ olderThanDays: 30, limit: 0 }, storage)).rejects.toThrow(RangeError);
    await expect(pruneOldExecutions({ olderThanDays: 30, projectId: '   ' }, storage)).rejects.toThrow(RangeError);
  });
});

describe('parseCleanupArgs', () => {
  it('parses valid invocations', () => {
    expect(parseCleanupArgs(['--older-than-days', '30', '--dry-run', '--project', 'proj-1', '--limit', '250', '--json'])).toEqual({
      ok: true,
      options: { olderThanDays: 30, dryRun: true, projectId: 'proj-1', limit: 250, json: true, help: false },
    });
    expect(parseCleanupArgs(['--older-than-days=30'])).toMatchObject({ ok: false });
    expect(parseCleanupArgs(['--older-than-days', '3650'])).toEqual({
      ok: true,
      options: { olderThanDays: 3650, dryRun: false, limit: 1000, json: false, help: false },
    });
  });

  it('rejects missing, malformed or out-of-range values', () => {
    expect(parseCleanupArgs([])).toEqual({ ok: false, error: '--older-than-days <days> is required.' });
    expect(parseCleanupArgs(['--older-than-days'])).toEqual({ ok: false, error: '--older-than-days requires a value.' });
    expect(parseCleanupArgs(['--older-than-days', 'abc'])).toMatchObject({ ok: false });
    expect(parseCleanupArgs(['--older-than-days', '0'])).toMatchObject({ ok: false });
    expect(parseCleanupArgs(['--older-than-days', '3651'])).toMatchObject({ ok: false });
    expect(parseCleanupArgs(['--older-than-days', '30', '--limit', '0'])).toMatchObject({ ok: false });
    expect(parseCleanupArgs(['--older-than-days', '30', '--project', '--json'])).toEqual({ ok: false, error: '--project requires a project id.' });
    expect(parseCleanupArgs(['--older-than-days', '30', '--bogus'])).toEqual({ ok: false, error: 'Unknown argument "--bogus".' });
  });

  it('reports help without requiring flags', () => {
    expect(parseCleanupArgs(['--help'])).toMatchObject({ ok: true, options: { help: true } });
  });
});
