import { prisma } from '@tracezero/database';
import {
  resolveExecutionConfig,
  type ExecutionConfig,
  type ProjectSettings,
  parseProjectSettings,
} from '@tracezero/journey-schema';
import { ApiError } from './http';

/**
 * Ownership-aware loaders. A resource owned by another user is reported as 404
 * so the API does not reveal that it exists.
 */

export interface OwnedProject {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  baseUrl: string;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
  settings: ProjectSettings;
  settingsRaw: string | null;
  executionConfig: ExecutionConfig;
}

const projectSelect = {
  id: true,
  ownerId: true,
  name: true,
  description: true,
  baseUrl: true,
  isDemo: true,
  createdAt: true,
  updatedAt: true,
  settings: { select: { configuration: true } },
} as const;

export async function getOwnedProject(userId: string, projectId: string): Promise<OwnedProject> {
  const project = await prisma.project.findFirst({ where: { id: projectId, ownerId: userId }, select: projectSelect });
  if (!project) throw new ApiError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
  const raw = project.settings?.configuration ?? null;
  const settings = parseProjectSettings(raw);
  return {
    id: project.id,
    ownerId: project.ownerId,
    name: project.name,
    description: project.description,
    baseUrl: project.baseUrl,
    isDemo: project.isDemo,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    settings,
    settingsRaw: raw,
    executionConfig: resolveExecutionConfig(project.baseUrl, raw),
  };
}

export async function getOwnedJourney(userId: string, journeyId: string) {
  const journey = await prisma.journey.findFirst({
    where: { id: journeyId, project: { ownerId: userId } },
    include: {
      project: { include: { settings: { select: { configuration: true } } } },
      baselines: { where: { active: true }, select: { id: true, stepKey: true } },
    },
  });
  if (!journey) throw new ApiError(404, 'JOURNEY_NOT_FOUND', 'Journey not found.');
  return journey;
}

export async function getOwnedExecution(userId: string, executionId: string) {
  const execution = await prisma.execution.findFirst({
    where: { id: executionId, project: { ownerId: userId } },
    include: {
      journey: { include: { project: { include: { settings: { select: { configuration: true } } } } } },
      project: { select: { id: true, name: true, baseUrl: true, isDemo: true, ownerId: true } },
      steps: { orderBy: { stepIndex: 'asc' }, include: { evidence: { orderBy: { createdAt: 'asc' } } } },
      evidence: { orderBy: { createdAt: 'asc' } },
      consoleEvents: { orderBy: { createdAt: 'asc' } },
      networkEvents: { orderBy: { createdAt: 'asc' } },
      comparisons: { orderBy: { createdAt: 'asc' }, include: { baseline: { select: { imagePath: true, stepKey: true } } } },
    },
  });
  if (!execution) throw new ApiError(404, 'EXECUTION_NOT_FOUND', 'Execution not found.');
  return execution;
}

export async function getOwnedBaseline(userId: string, baselineId: string) {
  const baseline = await prisma.baseline.findFirst({
    where: { id: baselineId, journey: { project: { ownerId: userId } } },
    include: { journey: { include: { project: { select: { id: true, name: true, isDemo: true } } } } },
  });
  if (!baseline) throw new ApiError(404, 'BASELINE_NOT_FOUND', 'Baseline not found.');
  return baseline;
}

export async function getOwnedEvidence(userId: string, evidenceId: string) {
  const evidence = await prisma.evidence.findFirst({
    where: { id: evidenceId, execution: { project: { ownerId: userId } } },
    include: { execution: { select: { id: true, journeyId: true, projectId: true } } },
  });
  if (!evidence) throw new ApiError(404, 'EVIDENCE_NOT_FOUND', 'Evidence not found.');
  return evidence;
}

export async function getOwnedComparison(userId: string, comparisonId: string) {
  const comparison = await prisma.visualComparison.findFirst({
    where: { id: comparisonId, execution: { project: { ownerId: userId } } },
  });
  if (!comparison) throw new ApiError(404, 'COMPARISON_NOT_FOUND', 'Visual comparison not found.');
  return comparison;
}
