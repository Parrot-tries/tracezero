import { randomUUID } from 'node:crypto';
import { prisma } from '@tracezero/database';
import {
  compareStoredImages,
  type EvidenceStorage,
} from '@tracezero/execution-engine';
import {
  parseExecutionConfig,
  parseProjectSettings,
  type MaskRegion,
} from '@tracezero/journey-schema';

/**
 * Automatic visual comparison for an execution.
 *
 * For every STEP_SCREENSHOT evidence row that has an active baseline for the
 * same journey + stepKey, compare the captured image with the baseline, store a
 * diff image through the storage adapter and persist a VisualComparison row.
 * Missing baselines are skipped. Errors are reported to the caller but never
 * change the execution result.
 */
export interface VisualCompareSummary {
  compared: number;
  changed: number;
  skipped: number;
  errors: string[];
}

export async function compareExecutionWithBaselines(
  executionId: string,
  storage: EvidenceStorage,
): Promise<VisualCompareSummary> {
  const summary: VisualCompareSummary = { compared: 0, changed: 0, skipped: 0, errors: [] };
  const execution = await prisma.execution.findUnique({
    where: { id: executionId },
    include: {
      journey: { include: { project: { include: { settings: true } } } },
      evidence: { where: { evidenceType: 'STEP_SCREENSHOT', stepKey: { not: null } }, orderBy: { createdAt: 'desc' } },
    },
  });
  if (!execution) {
    summary.errors.push(`Execution ${executionId} not found.`);
    return summary;
  }

  const config = parseExecutionConfig(execution.config);
  const settings = parseProjectSettings(execution.journey.project.settings?.configuration);
  const threshold = config?.visualThreshold ?? settings.visualThreshold;
  const masks: MaskRegion[] = config?.maskRegions ?? settings.maskRegions;

  // Use the latest screenshot per step (a journey can have several screenshots
  // in rare cases only via repeated step keys, which validation forbids).
  const byStep = new Map<string, (typeof execution.evidence)[number]>();
  for (const item of execution.evidence) {
    if (item.stepKey && !byStep.has(item.stepKey)) byStep.set(item.stepKey, item);
  }

  const baselines = await prisma.baseline.findMany({
    where: { journeyId: execution.journeyId, active: true },
    orderBy: { createdAt: 'desc' },
  });
  const baselineByStep = new Map<string, (typeof baselines)[number]>();
  for (const baseline of baselines) {
    if (!baselineByStep.has(baseline.stepKey)) baselineByStep.set(baseline.stepKey, baseline);
  }

  for (const [stepKey, evidence] of byStep) {
    const baseline = baselineByStep.get(stepKey);
    if (!baseline) {
      summary.skipped += 1;
      continue;
    }
    try {
      const result = await compareStoredImages({
        storage,
        capturedKey: evidence.storagePath,
        baselineKey: baseline.imagePath,
        thresholdPercent: threshold,
        masks,
      });
      const comparisonId = randomUUID();
      const diffKey = `comparisons/${executionId}/${comparisonId}.png`;
      await storage.put(diffKey, result.diffPng, 'image/png');
      await prisma.visualComparison.create({
        data: {
          id: comparisonId,
          executionId,
          baselineId: baseline.id,
          evidenceId: evidence.id,
          stepKey,
          changedPixelCount: result.changedPixelCount,
          changedPixelPercentage: result.changedPixelPercentage,
          threshold: result.threshold,
          status: result.status,
          diffImagePath: diffKey,
          metadata: JSON.stringify(result.metadata),
        },
      });
      summary.compared += 1;
      if (result.status === 'CHANGED') summary.changed += 1;
    } catch (error) {
      summary.errors.push(`Step ${stepKey}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return summary;
}
