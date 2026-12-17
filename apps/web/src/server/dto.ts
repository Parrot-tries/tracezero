import {
  parseExecutionConfig,
  parseProjectSettings,
  resolveExecutionConfig,
  type ExecutionConfig,
} from '@tracezero/journey-schema';
import type {
  BaselineDTO,
  ComparisonDTO,
  ConsoleEventDTO,
  EvidenceDTO,
  ExecutionDetailDTO,
  ExecutionSummaryDTO,
  NetworkEventDTO,
  ProjectSummaryDTO,
  StepDTO,
} from '@/lib/types';

function iso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function toEvidence(row: {
  id: string;
  executionId: string;
  stepId: string | null;
  stepKey: string | null;
  evidenceType: string;
  mimeType: string;
  metadata: string | null;
  createdAt: Date | string;
}): EvidenceDTO {
  return {
    id: row.id,
    executionId: row.executionId,
    stepId: row.stepId,
    stepKey: row.stepKey,
    evidenceType: row.evidenceType,
    mimeType: row.mimeType,
    metadata: row.metadata,
    createdAt: iso(row.createdAt) ?? '',
    viewUrl: `/api/evidence/${row.id}`,
    downloadUrl: `/api/evidence/${row.id}?download=1`,
  };
}

export function toConsoleEvent(row: {
  id: string;
  level: string;
  message: string;
  location: string | null;
  createdAt: Date | string;
}): ConsoleEventDTO {
  return {
    id: row.id,
    level: row.level,
    message: row.message,
    location: row.location,
    createdAt: iso(row.createdAt) ?? '',
  };
}

export function toNetworkEvent(row: {
  id: string;
  url: string;
  method: string;
  statusCode: number | null;
  failureReason: string | null;
  resourceType: string | null;
  createdAt: Date | string;
}): NetworkEventDTO {
  return {
    id: row.id,
    url: row.url,
    method: row.method,
    statusCode: row.statusCode,
    failureReason: row.failureReason,
    resourceType: row.resourceType,
    createdAt: iso(row.createdAt) ?? '',
  };
}

export function parseComparisonMeta(metadata: string | null): { normalized: boolean | null } {
  if (!metadata) return { normalized: null };
  try {
    const parsed: unknown = JSON.parse(metadata);
    if (parsed && typeof parsed === 'object' && 'normalized' in parsed) {
      return { normalized: Boolean((parsed as { normalized?: unknown }).normalized) };
    }
  } catch {
    // Ignore malformed metadata.
  }
  return { normalized: null };
}

export function toComparison(row: {
  id: string;
  baselineId: string;
  evidenceId: string | null;
  stepKey: string;
  status: string;
  changedPixelCount: number;
  changedPixelPercentage: number;
  threshold: number;
  diffImagePath: string | null;
  metadata: string | null;
  createdAt: Date | string;
}): ComparisonDTO {
  return {
    id: row.id,
    baselineId: row.baselineId,
    evidenceId: row.evidenceId,
    stepKey: row.stepKey,
    status: row.status,
    changedPixelCount: row.changedPixelCount,
    changedPixelPercentage: row.changedPixelPercentage,
    threshold: row.threshold,
    normalized: parseComparisonMeta(row.metadata).normalized,
    diffImageUrl: row.diffImagePath ? `/api/comparisons/${row.id}/diff` : null,
    capturedImageUrl: row.evidenceId ? `/api/evidence/${row.evidenceId}` : null,
    baselineImageUrl: `/api/baselines/${row.baselineId}/image`,
    createdAt: iso(row.createdAt) ?? '',
  };
}

export function toStep(row: {
  id: string;
  stepIndex: number;
  stepKey: string;
  actionType: string;
  status: string;
  duration: number | null;
  target: string | null;
  expected: string | null;
  actual: string | null;
  errorMessage: string | null;
  errorCategory: string | null;
  note?: string | null;
  label?: string | null;
  startedAt: Date | string | null;
  finishedAt: Date | string | null;
  evidence?: Array<{
    id: string;
    executionId: string;
    stepId: string | null;
    stepKey: string | null;
    evidenceType: string;
    mimeType: string;
    metadata: string | null;
    createdAt: Date | string;
  }>;
}): StepDTO {
  return {
    id: row.id,
    stepIndex: row.stepIndex,
    stepKey: row.stepKey,
    actionType: row.actionType,
    label: row.label ?? null,
    status: row.status,
    duration: row.duration,
    target: row.target,
    expected: row.expected,
    actual: row.actual,
    errorMessage: row.errorMessage,
    errorCategory: row.errorCategory,
    note: row.note ?? null,
    startedAt: iso(row.startedAt),
    finishedAt: iso(row.finishedAt),
    evidence: (row.evidence ?? []).map(toEvidence),
  };
}

interface ExecutionSource {
  id: string;
  journeyId: string;
  projectId: string;
  status: string;
  triggerType: string;
  browser: string;
  browserVersion: string | null;
  startedAt: Date | string | null;
  finishedAt: Date | string | null;
  duration: number | null;
  errorSummary: string | null;
  errorCategory: string | null;
  cancelRequested: boolean;
  startAtStepIndex: number | null;
  config: string | null;
  journeySnapshot?: string | null;
  createdAt: Date | string;
  journey: { name: string; description?: string; isIntentionalFailure: boolean };
  project: { name: string; baseUrl?: string; isDemo: boolean };
  steps?: Array<{
    id: string;
    stepIndex: number;
    stepKey: string;
    actionType: string;
    status: string;
    duration: number | null;
    target: string | null;
    expected: string | null;
    actual: string | null;
    errorMessage: string | null;
    errorCategory: string | null;
    note?: string | null;
    label?: string | null;
    startedAt: Date | string | null;
    finishedAt: Date | string | null;
    evidence?: Array<{
      id: string;
      executionId: string;
      stepId: string | null;
      stepKey: string | null;
      evidenceType: string;
      mimeType: string;
      metadata: string | null;
      createdAt: Date | string;
    }>;
  }>;
  evidence?: Array<{
    id: string;
    executionId: string;
    stepId: string | null;
    stepKey: string | null;
    evidenceType: string;
    mimeType: string;
    metadata: string | null;
    createdAt: Date | string;
  }>;
  consoleEvents?: Array<{ id: string; level: string; message: string; location: string | null; createdAt: Date | string }>;
  networkEvents?: Array<{
    id: string;
    url: string;
    method: string;
    statusCode: number | null;
    failureReason: string | null;
    resourceType: string | null;
    createdAt: Date | string;
  }>;
  comparisons?: Array<{
    id: string;
    baselineId: string;
    evidenceId: string | null;
    stepKey: string;
    status: string;
    changedPixelCount: number;
    changedPixelPercentage: number;
    threshold: number;
    diffImagePath: string | null;
    metadata: string | null;
    createdAt: Date | string;
  }>;
}

type ExecutionSummarySource = Omit<ExecutionSource, 'steps'> & {
  steps?: Array<
    Pick<Required<ExecutionSource>['steps'][number], 'stepIndex' | 'actionType' | 'status' | 'errorCategory' | 'errorMessage'>
  >;
};

export function toExecutionSummary(execution: ExecutionSummarySource): ExecutionSummaryDTO {
  const failed = (execution.steps ?? [])
    .filter((step) => step.status === 'FAILED')
    .sort((a, b) => a.stepIndex - b.stepIndex)[0];
  return {
    id: execution.id,
    journeyId: execution.journeyId,
    journeyName: execution.journey.name,
    journeyIsIntentionalFailure: execution.journey.isIntentionalFailure,
    projectId: execution.projectId,
    projectName: execution.project.name,
    projectIsDemo: execution.project.isDemo,
    status: execution.status,
    triggerType: execution.triggerType,
    browser: execution.browser,
    browserVersion: execution.browserVersion,
    startedAt: iso(execution.startedAt),
    finishedAt: iso(execution.finishedAt),
    duration: execution.duration,
    errorSummary: execution.errorSummary,
    errorCategory: execution.errorCategory,
    cancelRequested: execution.cancelRequested,
    createdAt: iso(execution.createdAt) ?? '',
    failedStep: failed
      ? {
          stepIndex: failed.stepIndex,
          actionType: failed.actionType,
          errorCategory: failed.errorCategory,
          errorMessage: failed.errorMessage,
        }
      : null,
  };
}

export function toExecutionDetail(execution: ExecutionSource): ExecutionDetailDTO {
  const summary = toExecutionSummary(execution);
  const steps = (execution.steps ?? [])
    .slice()
    .sort((a, b) => a.stepIndex - b.stepIndex)
    .map(toStep);
  return {
    ...summary,
    config: parseExecutionConfig(execution.config),
    journeyDescription: execution.journey.description ?? '',
    projectBaseUrl: execution.project.baseUrl ?? '',
    startAtStepIndex: execution.startAtStepIndex,
    steps,
    evidence: (execution.evidence ?? []).map(toEvidence),
    consoleEvents: (execution.consoleEvents ?? []).map(toConsoleEvent),
    networkEvents: (execution.networkEvents ?? []).map(toNetworkEvent),
    comparisons: (execution.comparisons ?? []).map(toComparison),
    reportJsonUrl: `/api/executions/${execution.id}/report?format=json&download=1`,
    reportHtmlUrl: `/api/executions/${execution.id}/report?format=html`,
  };
}

export function toBaseline(row: {
  id: string;
  journeyId: string;
  stepKey: string;
  label: string | null;
  width: number;
  height: number;
  active: boolean;
  approvedBy: string;
  approvedByName: string;
  sourceExecutionId: string | null;
  sourceEvidenceId: string | null;
  createdAt: Date | string;
  journey: { name: string; project: { id: string; name: string; isDemo: boolean } };
}): BaselineDTO {
  return {
    id: row.id,
    journeyId: row.journeyId,
    journeyName: row.journey.name,
    projectId: row.journey.project.id,
    projectName: row.journey.project.name,
    projectIsDemo: row.journey.project.isDemo,
    stepKey: row.stepKey,
    label: row.label,
    width: row.width,
    height: row.height,
    active: row.active,
    approvedBy: row.approvedBy,
    approvedByName: row.approvedByName,
    sourceExecutionId: row.sourceExecutionId,
    sourceEvidenceId: row.sourceEvidenceId,
    createdAt: iso(row.createdAt) ?? '',
    imageUrl: `/api/baselines/${row.id}/image`,
  };
}

export function toProjectSummary(
  project: {
    id: string;
    name: string;
    description: string;
    baseUrl: string;
    isDemo: boolean;
    createdAt: Date | string;
    updatedAt: Date | string;
    settings?: { configuration: string } | null;
    _count?: { journeys: number; executions: number };
  },
  stats?: { executionCount: number; passedCount: number; failedCount: number; lastExecutionAt: Date | null },
): ProjectSummaryDTO {
  const executionCount = stats?.executionCount ?? project._count?.executions ?? 0;
  const passedCount = stats?.passedCount ?? 0;
  const failedCount = stats?.failedCount ?? 0;
  const denom = passedCount + failedCount;
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    baseUrl: project.baseUrl,
    isDemo: project.isDemo,
    createdAt: iso(project.createdAt) ?? '',
    updatedAt: iso(project.updatedAt) ?? '',
    settings: parseProjectSettings(project.settings?.configuration),
    journeyCount: project._count?.journeys ?? 0,
    executionCount,
    passedCount,
    failedCount,
    successRate: denom > 0 ? Math.round((passedCount / denom) * 1000) / 10 : null,
    lastExecutionAt: iso(stats?.lastExecutionAt ?? null),
  };
}

export function effectiveConfig(project: { baseUrl: string; settings?: { configuration: string } | null }): ExecutionConfig {
  return resolveExecutionConfig(project.baseUrl, project.settings?.configuration ?? null);
}
