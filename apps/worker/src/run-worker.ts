import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { prisma } from '@tracezero/database';
import {
  LocalEvidenceStorage,
  createEvidenceStorageFromEnv,
  runJourney,
  type EvidenceStorage,
  type EvidenceUpload,
  type RunHooks,
  type RunJourneyResult,
  type StepFinishedRecord,
} from '@tracezero/execution-engine';
import {
  canTransitionExecution,
  canTransitionStep,
  describeStepExpectation,
  describeStepTarget,
  isExecutionStatus,
  isStepStatus,
  parseExecutionConfig,
  parseStoredJourney,
  serializeExecutionConfig,
  type EngineOutcome,
  type ErrorCategory,
  type StepStatus,
} from '@tracezero/journey-schema';
import { compareExecutionWithBaselines } from './visual';
import { createEventBudget, resolveEventLimit } from './event-limits';
import { REPO_ROOT, requireDatabaseUrl } from './env';

const WORKER_VERSION = '0.1.0';
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function truncate(value: string | null, max: number): string | null {
  if (value === null) return null;
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

interface FinalizeInput {
  status: EngineOutcome;
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
  browserVersion: string | null;
  errorSummary: string | null;
  errorCategory: ErrorCategory | null;
}

/**
 * Persist the final execution status using the explicit transition map.
 * Returns false when the row is already in a state that cannot transition
 * (for example a terminal state), in which case nothing is overwritten.
 */
async function finalizeExecution(executionId: string, result: FinalizeInput): Promise<boolean> {
  const current = await prisma.execution.findUnique({ where: { id: executionId }, select: { status: true } });
  if (!current) return false;
  if (!isExecutionStatus(current.status)) {
    console.warn(`[tracezero-worker] execution ${executionId} has unknown status "${current.status}"; not updating.`);
    return false;
  }
  if (!canTransitionExecution(current.status, result.status)) {
    console.warn(`[tracezero-worker] illegal execution transition ${current.status} -> ${result.status} for ${executionId}; not updating.`);
    return false;
  }
  await prisma.$transaction([
    prisma.executionStep.updateMany({
      where: { executionId, status: { in: ['PENDING', 'RUNNING'] } },
      data: {
        status: 'SKIPPED',
        note: `Skipped: execution ended with status ${result.status}.`,
        errorMessage: null,
        errorCategory: null,
      },
    }),
    prisma.execution.update({
      where: { id: executionId },
      data: {
        status: result.status,
        startedAt: result.startedAt,
        finishedAt: result.finishedAt,
        duration: result.durationMs,
        browserVersion: result.browserVersion,
        errorSummary: result.errorSummary,
        errorCategory: result.errorCategory,
      },
    }),
  ]);
  return true;
}

async function finishWithError(executionId: string, message: string, startedAt: Date): Promise<void> {
  const finishedAt = new Date();
  await finalizeExecution(executionId, {
    status: 'ERROR',
    startedAt,
    finishedAt,
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    browserVersion: null,
    errorSummary: message,
    errorCategory: 'INTERNAL_ERROR',
  });
}

/**
 * Claim and process one execution. Exported for tests (the same code path the
 * long-running worker uses).
 */
export async function processExecution(executionId: string, storage: EvidenceStorage, allowLocalOrigins: boolean): Promise<RunJourneyResult | null> {
  const startedAt = new Date();
  const execution = await prisma.execution.findUnique({
    where: { id: executionId },
    include: { journey: true, project: true },
  });
  if (!execution) {
    console.warn(`[tracezero-worker] execution ${executionId} not found.`);
    return null;
  }

  let config = parseExecutionConfig(execution.config);
  if (!config) {
    await finishWithError(executionId, 'Execution configuration snapshot is missing or invalid.', startedAt);
    return null;
  }
  const journey = parseStoredJourney(execution.journeySnapshot) ?? parseStoredJourney(execution.journey.definition);
  if (!journey) {
    await finishWithError(executionId, 'Journey definition is invalid. Open the journey editor and fix validation errors.', startedAt);
    return null;
  }

  // Materialise step rows once so the dashboard can show real progress.
  const existingSteps = await prisma.executionStep.count({ where: { executionId } });
  if (existingSteps === 0) {
    await prisma.executionStep.createMany({
      data: journey.steps.map((step, index) => ({
        executionId,
        stepIndex: index,
        stepKey: step.id,
        actionType: step.action,
        status: 'PENDING',
        target: describeStepTarget(step) || null,
        expected: describeStepExpectation(step) ?? null,
      })),
    });
  }
  // Ensure the snapshot used for this run is persisted for later reports.
  if (!execution.journeySnapshot || !execution.config) {
    await prisma.execution.update({
      where: { id: executionId },
      data: {
        journeySnapshot: JSON.stringify(journey),
        config: serializeExecutionConfig(config),
      },
    });
  }

  const stepRows = await prisma.executionStep.findMany({
    where: { executionId },
    select: { id: true, stepIndex: true, stepKey: true },
    orderBy: { stepIndex: 'asc' },
  });
  const consoleBudget = createEventBudget(resolveEventLimit(process.env.TRACEZERO_WORKER_MAX_CONSOLE_EVENTS));
  const networkBudget = createEventBudget(resolveEventLimit(process.env.TRACEZERO_WORKER_MAX_NETWORK_EVENTS));
  const rowByIndex = new Map(stepRows.map((row) => [row.stepIndex, row.id]));
  const rowByStepKey = new Map(stepRows.map((row) => [row.stepKey, row.id]));

  const hooks: RunHooks = {
    onStarted: async (info) => {
      await prisma.execution.update({
        where: { id: executionId },
        data: { browserVersion: info.browserVersion, startedAt: info.startedAt },
      });
    },

    onStepStarted: async (info) => {
      const rowId = rowByIndex.get(info.stepIndex);
      if (!rowId) throw new Error(`No step record for step index ${info.stepIndex}.`);
      const row = await prisma.executionStep.findUnique({ where: { id: rowId }, select: { status: true } });
      if (!row || !isStepStatus(row.status) || !canTransitionStep(row.status, 'RUNNING')) {
        throw new Error(`Illegal step transition ${row?.status ?? 'MISSING'} -> RUNNING.`);
      }
      await prisma.executionStep.update({
        where: { id: rowId },
        data: { status: 'RUNNING', startedAt: info.startedAt },
      });
    },

    onStepFinished: async (record: StepFinishedRecord) => {
      const rowId = rowByIndex.get(record.stepIndex);
      if (!rowId) throw new Error(`No step record for step index ${record.stepIndex}.`);
      const row = await prisma.executionStep.findUnique({ where: { id: rowId }, select: { status: true } });
      if (!row || !isStepStatus(row.status) || !canTransitionStep(row.status, record.status)) {
        throw new Error(`Illegal step transition ${row?.status ?? 'MISSING'} -> ${record.status}.`);
      }
      await prisma.executionStep.update({
        where: { id: rowId },
        data: {
          status: record.status,
          duration: record.duration,
          target: truncate(record.target, 500),
          expected: truncate(record.expected, 1000),
          actual: truncate(record.actual, 2000),
          errorMessage: truncate(record.errorMessage, 4000),
          errorCategory: record.errorCategory,
          note: truncate(record.note, 500),
          startedAt: record.startedAt,
          finishedAt: record.finishedAt,
        },
      });
    },

    onEvidence: async (evidence: EvidenceUpload) => {
      const stepId = evidence.stepKey ? rowByStepKey.get(evidence.stepKey) ?? null : null;
      await prisma.evidence.create({
        data: {
          executionId,
          stepId,
          stepKey: evidence.stepKey,
          evidenceType: evidence.evidenceType,
          storagePath: evidence.storagePath,
          mimeType: evidence.mimeType,
          metadata: evidence.metadata,
          createdAt: evidence.createdAt,
        },
      });
    },

    onConsole: async (event) => {
      if (!consoleBudget.tryStore()) return;
      await prisma.consoleEvent.create({
        data: {
          executionId,
          level: truncate(event.level, 40) ?? 'log',
          message: truncate(event.message, 4000) ?? '',
          location: truncate(event.location, 1000),
          createdAt: event.createdAt,
        },
      });
    },

    onNetwork: async (event) => {
      if (!networkBudget.tryStore()) return;
      await prisma.networkEvent.create({
        data: {
          executionId,
          url: truncate(event.url, 2000) ?? '',
          method: truncate(event.method, 16) ?? 'GET',
          statusCode: event.statusCode,
          failureReason: truncate(event.failureReason, 1000),
          resourceType: truncate(event.resourceType, 40),
          createdAt: event.createdAt,
        },
      });
    },

    isCancelled: async () => {
      const row = await prisma.execution.findUnique({
        where: { id: executionId },
        select: { cancelRequested: true, status: true },
      });
      if (!row) return true;
      if (row.status !== 'RUNNING') return true;
      return row.cancelRequested;
    },
  };

  let result: RunJourneyResult | null = null;
  try {
    result = await runJourney({
      executionId,
      journey,
      projectBaseUrl: execution.project.baseUrl,
      config,
      storage,
      hooks,
      allowLocalOrigins,
      ...(execution.startAtStepIndex !== null && execution.startAtStepIndex !== undefined
        ? { startAtStepIndex: execution.startAtStepIndex }
        : {}),
    });
  } catch (error) {
    // runJourney normally never throws; this is a last line of defence.
    const message = error instanceof Error ? error.message : String(error);
    await finishWithError(executionId, `Unexpected worker error: ${message}`, startedAt);
    return null;
  }

  if (consoleBudget.dropped > 0 || networkBudget.dropped > 0) {
    console.warn(
      `[tracezero-worker] execution ${executionId} event cap reached: stored ${consoleBudget.stored}/${consoleBudget.limit} console and ${networkBudget.stored}/${networkBudget.limit} network event(s); dropped ${consoleBudget.dropped} console and ${networkBudget.dropped} network event(s).`,
    );
  }

  const finalised = await finalizeExecution(executionId, {
    status: result.status,
    startedAt: result.startedAt,
    finishedAt: result.finishedAt,
    durationMs: result.durationMs,
    browserVersion: result.browserVersion,
    errorSummary: result.errorSummary,
    errorCategory: result.errorCategory,
  });

  if (finalised) {
    try {
      const summary = await compareExecutionWithBaselines(executionId, storage);
      if (summary.compared > 0 || summary.errors.length > 0) {
        console.log(
          `[tracezero-worker] visual comparisons for ${executionId}: compared=${summary.compared} changed=${summary.changed} skipped=${summary.skipped}${summary.errors.length ? ` errors=${summary.errors.length}` : ''}`,
        );
        for (const message of summary.errors) console.warn(`[tracezero-worker] visual comparison warning: ${message}`);
      }
    } catch (error) {
      console.error(`[tracezero-worker] visual comparison failed for ${executionId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return result;
}

async function claimNext(): Promise<string | null> {
  const candidate = await prisma.execution.findFirst({
    where: { status: 'QUEUED' },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  if (!candidate) return null;
  // Guarded update = atomic claim on SQLite and PostgreSQL. Only one worker wins.
  const claimed = await prisma.execution.updateMany({
    where: { id: candidate.id, status: 'QUEUED' },
    data: { status: 'RUNNING', startedAt: new Date() },
  });
  return claimed.count === 1 ? candidate.id : null;
}

export async function runWorker(): Promise<void> {
  requireDatabaseUrl();
  const storage = createEvidenceStorageFromEnv(process.env, REPO_ROOT);
  const allowLocalOrigins = (process.env.TRACEZERO_ALLOW_LOCAL_ORIGINS ?? 'true').toLowerCase() !== 'false';
  const pollIntervalMs = clamp(Number(process.env.WORKER_POLL_INTERVAL_MS ?? 1000) || 1000, 200, 60_000);
  const concurrency = clamp(Number(process.env.WORKER_CONCURRENCY ?? 1) || 1, 1, 4);
  const baseWorkerId = process.env.WORKER_ID || `worker-${hostname()}-${process.pid}`;
  const location = storage instanceof LocalEvidenceStorage ? ` (${storage.getRoot()})` : '';

  console.log(
    `[tracezero-worker] started id=${baseWorkerId} version=${WORKER_VERSION} storage=${storage.kind}${location} concurrency=${concurrency} allowLocalOrigins=${allowLocalOrigins}`,
  );

  let stopping = false;
  const onSignal = (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[tracezero-worker] ${signal} received; finishing the active execution, then exiting.`);
    setTimeout(() => {
      console.error('[tracezero-worker] shutdown timed out after 20s; exiting.');
      process.exit(1);
    }, 20_000).unref();
  };
  process.on('SIGINT', () => onSignal('SIGINT'));
  process.on('SIGTERM', () => onSignal('SIGTERM'));

  const workerLoop = async (slot: number): Promise<void> => {
    const workerId = concurrency === 1 ? baseWorkerId : `${baseWorkerId}-${slot + 1}`;
    let currentExecutionId: string | null = null;

    const beat = async (): Promise<void> => {
      try {
        await prisma.workerHeartbeat.upsert({
          where: { id: workerId },
          create: { id: workerId, lastSeenAt: new Date(), currentExecutionId, version: WORKER_VERSION },
          update: { lastSeenAt: new Date(), currentExecutionId },
        });
      } catch (error) {
        console.warn(`[tracezero-worker] heartbeat failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    await beat();
    const heartbeatTimer = setInterval(() => void beat(), 3000);

    try {
      while (!stopping) {
        let executionId: string | null = null;
        try {
          executionId = await claimNext();
        } catch (error) {
          console.error(`[tracezero-worker] could not poll the queue: ${error instanceof Error ? error.message : String(error)}`);
          await sleep(pollIntervalMs);
          continue;
        }
        if (!executionId) {
          await sleep(pollIntervalMs);
          continue;
        }
        currentExecutionId = executionId;
        await beat().catch(() => undefined);
        console.log(`[tracezero-worker] claimed execution ${executionId}`);
        try {
          const result = await processExecution(executionId, storage, allowLocalOrigins);
          if (result) {
            console.log(
              `[tracezero-worker] finished execution ${executionId}: ${result.status} in ${result.durationMs} ms${result.errorSummary ? ` — ${result.errorSummary}` : ''}`,
            );
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          console.error(`[tracezero-worker] execution ${executionId} failed unexpectedly: ${message}`);
          await finishWithError(executionId, `Unexpected worker error: ${message}`, new Date()).catch(() => undefined);
        } finally {
          currentExecutionId = null;
        }
      }
    } finally {
      clearInterval(heartbeatTimer);
      await prisma.workerHeartbeat.deleteMany({ where: { id: workerId } }).catch(() => undefined);
    }
  };

  try {
    await Promise.all(Array.from({ length: concurrency }, (_, slot) => workerLoop(slot)));
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
  console.log('[tracezero-worker] stopped.');
}

/** Exported for tests that simulate an execution id generation. */
export function newExecutionToken(): string {
  return randomUUID();
}
