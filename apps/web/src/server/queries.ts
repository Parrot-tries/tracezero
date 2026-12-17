import { prisma } from '@tracezero/database';
import {
  parseExecutionConfig,
  parseStoredJourney,
  resolveExecutionConfig,
  type JourneyDefinition,
} from '@tracezero/journey-schema';
import {
  toBaseline,
  toExecutionDetail,
  toExecutionSummary,
  toProjectSummary,
} from './dto';
import { getOwnedProject } from './access';
import { ApiError } from './http';
import type {
  BaselineDTO,
  ExecutionDetailDTO,
  ExecutionSummaryDTO,
  JourneySummaryDTO,
  Paginated,
  ProjectSummaryDTO,
  WorkerStatusDTO,
} from '@/lib/types';

const executionSummaryInclude = {
  journey: { select: { name: true, description: true, isIntentionalFailure: true } },
  project: { select: { name: true, baseUrl: true, isDemo: true } },
  steps: {
    where: { status: 'FAILED' },
    orderBy: { stepIndex: 'asc' as const },
    take: 1,
    select: { stepIndex: true, actionType: true, errorCategory: true, errorMessage: true, status: true },
  },
} as const;

const executionDetailInclude = {
  journey: { select: { id: true, name: true, description: true, isIntentionalFailure: true } },
  project: { select: { id: true, name: true, baseUrl: true, isDemo: true } },
  steps: { orderBy: { stepIndex: 'asc' as const }, include: { evidence: { orderBy: { createdAt: 'asc' as const } } } },
  evidence: { orderBy: { createdAt: 'asc' as const } },
  consoleEvents: { orderBy: { createdAt: 'asc' as const } },
  networkEvents: { orderBy: { createdAt: 'asc' as const } },
  comparisons: { orderBy: { createdAt: 'asc' as const } },
} as const;

export async function listProjectsForUser(userId: string): Promise<ProjectSummaryDTO[]> {
  const [projects, grouped] = await Promise.all([
    prisma.project.findMany({
      where: { ownerId: userId },
      orderBy: [{ isDemo: 'desc' }, { updatedAt: 'desc' }],
      include: { _count: { select: { journeys: true, executions: true } }, settings: { select: { configuration: true } } },
    }),
    prisma.execution.groupBy({
      by: ['projectId', 'status'],
      where: { project: { ownerId: userId } },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
  ]);

  return projects.map((project) => {
    const rows = grouped.filter((row) => row.projectId === project.id);
    let executionCount = 0;
    let passedCount = 0;
    let failedCount = 0;
    let lastExecutionAt: Date | null = null;
    for (const row of rows) {
      executionCount += row._count._all;
      if (row.status === 'PASSED') passedCount += row._count._all;
      if (row.status === 'FAILED') failedCount += row._count._all;
      if (row._max.createdAt && (!lastExecutionAt || row._max.createdAt > lastExecutionAt)) {
        lastExecutionAt = row._max.createdAt;
      }
    }
    return toProjectSummary(project, { executionCount, passedCount, failedCount, lastExecutionAt });
  });
}

export async function listJourneysForUser(
  userId: string,
  options: { projectId?: string; q?: string } = {},
): Promise<JourneySummaryDTO[]> {
  const journeys = await prisma.journey.findMany({
    where: {
      project: { ownerId: userId },
      ...(options.projectId ? { projectId: options.projectId } : {}),
      ...(options.q
        ? { OR: [{ name: { contains: options.q } }, { description: { contains: options.q } }] }
        : {}),
    },
    orderBy: [{ updatedAt: 'desc' }],
    include: {
      project: { select: { name: true, isDemo: true } },
      executions: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true, createdAt: true, duration: true } },
    },
  });
  return journeys.map((journey) => {
    const parsed = parseStoredJourney(journey.definition);
    return {
      id: journey.id,
      projectId: journey.projectId,
      projectName: journey.project.name,
      projectIsDemo: journey.project.isDemo,
      name: journey.name,
      description: journey.description,
      status: journey.status,
      isIntentionalFailure: journey.isIntentionalFailure,
      stepCount: parsed ? parsed.steps.length : 0,
      createdAt: journey.createdAt.toISOString(),
      updatedAt: journey.updatedAt.toISOString(),
      lastExecution: journey.executions[0]
        ? {
            id: journey.executions[0].id,
            status: journey.executions[0].status,
            createdAt: journey.executions[0].createdAt.toISOString(),
            duration: journey.executions[0].duration,
          }
        : null,
    };
  });
}

export async function getProjectDetailForUser(userId: string, projectId: string) {
  const project = await getOwnedProject(userId, projectId);
  const [journeys, recentExecutions, stats] = await Promise.all([
    prisma.journey.findMany({
      where: { projectId },
      orderBy: [{ updatedAt: 'desc' }],
      include: { executions: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true, createdAt: true, duration: true } } },
    }),
    prisma.execution.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      take: 8,
      include: executionSummaryInclude,
    }),
    prisma.execution.groupBy({ by: ['status'], where: { projectId }, _count: { _all: true } }),
  ]);

  let executionCount = 0;
  let passedCount = 0;
  let failedCount = 0;
  for (const row of stats) {
    executionCount += row._count._all;
    if (row.status === 'PASSED') passedCount += row._count._all;
    if (row.status === 'FAILED') failedCount += row._count._all;
  }
  const summary = toProjectSummary(
    {
      id: project.id,
      name: project.name,
      description: project.description,
      baseUrl: project.baseUrl,
      isDemo: project.isDemo,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      settings: { configuration: JSON.stringify(project.settings) },
      _count: { journeys: journeys.length, executions: executionCount },
    },
    { executionCount, passedCount, failedCount, lastExecutionAt: null },
  );

  return {
    project: summary,
    journeys: journeys.map<JourneySummaryDTO>((journey) => {
      const parsed = parseStoredJourney(journey.definition);
      return {
        id: journey.id,
        projectId: journey.projectId,
        projectName: project.name,
        projectIsDemo: project.isDemo,
        name: journey.name,
        description: journey.description,
        status: journey.status,
        isIntentionalFailure: journey.isIntentionalFailure,
        stepCount: parsed ? parsed.steps.length : 0,
        createdAt: journey.createdAt.toISOString(),
        updatedAt: journey.updatedAt.toISOString(),
        lastExecution: journey.executions[0]
          ? {
              id: journey.executions[0].id,
              status: journey.executions[0].status,
              createdAt: journey.executions[0].createdAt.toISOString(),
              duration: journey.executions[0].duration,
            }
          : null,
      };
    }),
    recentExecutions: recentExecutions.map((execution) => toExecutionSummary(execution)),
    executionConfig: project.executionConfig,
  };
}

export interface ExecutionFilters {
  status?: string;
  projectId?: string;
  journeyId?: string;
  triggerType?: string;
  from?: Date;
  to?: Date;
  q?: string;
  page?: number;
  pageSize?: number;
}

export async function listExecutionsForUser(
  userId: string,
  filters: ExecutionFilters,
): Promise<Paginated<ExecutionSummaryDTO>> {
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
  const page = Math.max(1, filters.page ?? 1);
  const where = {
    project: { ownerId: userId },
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.projectId ? { projectId: filters.projectId } : {}),
    ...(filters.journeyId ? { journeyId: filters.journeyId } : {}),
    ...(filters.triggerType ? { triggerType: filters.triggerType } : {}),
    ...(filters.q ? { id: { contains: filters.q } } : {}),
    ...(filters.from || filters.to
      ? {
          createdAt: {
            ...(filters.from ? { gte: filters.from } : {}),
            ...(filters.to ? { lte: filters.to } : {}),
          },
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.execution.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: executionSummaryInclude,
    }),
    prisma.execution.count({ where }),
  ]);
  return {
    items: rows.map((row) => toExecutionSummary(row)),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function listBaselinesForUser(userId: string): Promise<BaselineDTO[]> {
  const rows = await prisma.baseline.findMany({
    where: { journey: { project: { ownerId: userId } } },
    orderBy: [{ journeyId: 'asc' }, { stepKey: 'asc' }, { createdAt: 'desc' }],
    include: { journey: { include: { project: { select: { id: true, name: true, isDemo: true } } } } },
  });
  return rows.map((row) => toBaseline(row));
}

export async function getWorkerStatus(): Promise<WorkerStatusDTO> {
  const ttl = Number(process.env.WORKER_HEARTBEAT_TTL_MS ?? 15_000) || 15_000;
  const cutoff = new Date(Date.now() - ttl);
  try {
    const workers = await prisma.workerHeartbeat.findMany({ where: { lastSeenAt: { gte: cutoff } } });
    const latest = await prisma.workerHeartbeat.findFirst({ orderBy: { lastSeenAt: 'desc' } });
    return {
      online: workers.length > 0,
      lastSeenAt: latest ? latest.lastSeenAt.toISOString() : null,
      activeWorkers: workers.length,
      currentExecutions: workers.map((worker) => worker.currentExecutionId).filter((id): id is string => Boolean(id)),
    };
  } catch {
    return { online: false, lastSeenAt: null, activeWorkers: 0, currentExecutions: [] };
  }
}

export async function getLatestDemoExecution(): Promise<ExecutionDetailDTO | null> {
  try {
    // Prefer a finished execution so the landing preview shows real steps and
    // evidence instead of a cancelled or still-queued record.
    const execution = await prisma.execution.findFirst({
      where: { project: { isDemo: true }, status: { in: ['PASSED', 'FAILED', 'TIMED_OUT', 'ERROR'] } },
      orderBy: { createdAt: 'desc' },
      include: executionDetailInclude,
    });
    if (execution) return toExecutionDetail(execution);
    const fallback = await prisma.execution.findFirst({
      where: { project: { isDemo: true } },
      orderBy: { createdAt: 'desc' },
      include: executionDetailInclude,
    });
    return fallback ? toExecutionDetail(fallback) : null;
  } catch {
    return null;
  }
}

export interface OverviewSeriesPoint {
  date: string;
  label: string;
  passed: number;
  failed: number;
  other: number;
  total: number;
  avgDurationMs: number | null;
}

export interface OverviewData {
  rangeDays: number | null;
  projectId: string | null;
  projects: Array<{ id: string; name: string; isDemo: boolean }>;
  metrics: {
    total: number;
    passed: number;
    failed: number;
    other: number;
    successRate: number | null;
    avgDurationMs: number | null;
    activeProjects: number;
  };
  series: OverviewSeriesPoint[];
  recent: ExecutionSummaryDTO[];
  recentFailures: ExecutionSummaryDTO[];
  worker: WorkerStatusDTO;
  hasDemoProjects: boolean;
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function getOverviewData(
  userId: string,
  options: { rangeDays: number | null; projectId: string | null },
): Promise<OverviewData> {
  const projects = await prisma.project.findMany({
    where: { ownerId: userId },
    orderBy: [{ isDemo: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true, isDemo: true },
  });
  const scopedProjectId =
    options.projectId && projects.some((project) => project.id === options.projectId) ? options.projectId : null;

  const now = new Date();
  const since = options.rangeDays ? new Date(now.getTime() - options.rangeDays * 24 * 60 * 60 * 1000) : null;
  const scopeWhere = {
    project: { ownerId: userId },
    ...(scopedProjectId ? { projectId: scopedProjectId } : {}),
  };

  const [finished, allScoped, recent, recentFailures, worker] = await Promise.all([
    prisma.execution.findMany({
      where: {
        ...scopeWhere,
        ...(since ? { createdAt: { gte: since } } : {}),
      },
      select: { status: true, duration: true, createdAt: true },
    }),
    prisma.execution.count({ where: { ...scopeWhere, ...(since ? { createdAt: { gte: since } } : {}) } }),
    prisma.execution.findMany({
      where: { ...scopeWhere, ...(since ? { createdAt: { gte: since } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: executionSummaryInclude,
    }),
    prisma.execution.findMany({
      where: { ...scopeWhere, status: 'FAILED', ...(since ? { createdAt: { gte: since } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 6,
      include: executionSummaryInclude,
    }),
    getWorkerStatus(),
  ]);

  let passed = 0;
  let failed = 0;
  let other = 0;
  let durationSum = 0;
  let durationCount = 0;
  for (const row of finished) {
    if (row.status === 'PASSED') passed += 1;
    else if (row.status === 'FAILED') failed += 1;
    else if (row.status !== 'QUEUED' && row.status !== 'RUNNING') other += 1;
    if (row.duration !== null && row.duration !== undefined) {
      durationSum += row.duration;
      durationCount += 1;
    }
  }
  const total = allScoped;
  const denom = passed + failed + other;
  const successRate = denom > 0 ? Math.round((passed / denom) * 1000) / 10 : null;

  // Build daily buckets. For "all time", use the earliest execution date but
  // cap the chart at the last 30 days for readability.
  let days = options.rangeDays ?? 30;
  if (!options.rangeDays) {
    const earliest = await prisma.execution.findFirst({
      where: scopeWhere,
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    if (earliest) {
      const span = Math.ceil((now.getTime() - earliest.createdAt.getTime()) / (24 * 60 * 60 * 1000)) + 1;
      days = Math.max(1, Math.min(30, span));
    } else {
      days = 7;
    }
  }
  days = Math.max(1, Math.min(90, days));

  const seriesMap = new Map<string, { passed: number; failed: number; other: number; durationSum: number; durationCount: number }>();
  const series: OverviewSeriesPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = dayKey(date);
    seriesMap.set(key, { passed: 0, failed: 0, other: 0, durationSum: 0, durationCount: 0 });
    series.push({ date: key, label: key.slice(5), passed: 0, failed: 0, other: 0, total: 0, avgDurationMs: null });
  }
  for (const row of finished) {
    const bucket = seriesMap.get(dayKey(row.createdAt));
    if (!bucket) continue;
    if (row.status === 'PASSED') bucket.passed += 1;
    else if (row.status === 'FAILED') bucket.failed += 1;
    else if (row.status !== 'QUEUED' && row.status !== 'RUNNING') bucket.other += 1;
    else continue;
    if (row.duration !== null && row.duration !== undefined) {
      bucket.durationSum += row.duration;
      bucket.durationCount += 1;
    }
  }
  for (const point of series) {
    const bucket = seriesMap.get(point.date)!;
    point.passed = bucket.passed;
    point.failed = bucket.failed;
    point.other = bucket.other;
    point.total = bucket.passed + bucket.failed + bucket.other;
    point.avgDurationMs = bucket.durationCount > 0 ? Math.round(bucket.durationSum / bucket.durationCount) : null;
  }

  return {
    rangeDays: options.rangeDays,
    projectId: scopedProjectId,
    projects,
    metrics: {
      total,
      passed,
      failed,
      other,
      successRate,
      avgDurationMs: durationCount > 0 ? Math.round(durationSum / durationCount) : null,
      activeProjects: scopedProjectId ? 1 : projects.length,
    },
    series,
    recent: recent.map((row) => toExecutionSummary(row)),
    recentFailures: recentFailures.map((row) => toExecutionSummary(row)),
    worker,
    hasDemoProjects: projects.some((project) => project.isDemo),
  };
}

/** Load one execution detail for an execution owned by the user. */
export async function getExecutionDetailForUser(userId: string, executionId: string): Promise<ExecutionDetailDTO> {
  const execution = await prisma.execution.findFirst({
    where: { id: executionId, project: { ownerId: userId } },
    include: executionDetailInclude,
  });
  if (!execution) throw new ApiError(404, 'EXECUTION_NOT_FOUND', 'Execution not found.');
  return toExecutionDetail(execution);
}

export function journeyDefinitionFrom(raw: string): JourneyDefinition | null {
  return parseStoredJourney(raw);
}

export function effectiveExecutionConfig(project: { baseUrl: string; settings?: { configuration: string } | null }) {
  return resolveExecutionConfig(project.baseUrl, project.settings?.configuration ?? null);
}

export function parsedConfig(raw: string | null) {
  return parseExecutionConfig(raw);
}
