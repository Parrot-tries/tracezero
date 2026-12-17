import { randomUUID } from 'node:crypto';
import { prisma } from '@tracezero/database';
import { compareStoredImages } from '@tracezero/execution-engine/compare';
import { resolveExecutionConfig, parseExecutionConfig, type ExecutionConfig } from '@tracezero/journey-schema';
import { getOwnedExecution } from './access';
import { getStorage } from './storage';

export interface CompareSummary {
  compared: number;
  changed: number;
  matched: number;
  skipped: number;
  errors: string[];
}

/**
 * (Re)compute visual comparisons between an execution's step screenshots and
 * the active baselines of its journey. Existing comparisons for the execution
 * are replaced so repeated runs stay deterministic.
 */
export async function compareExecutionWithBaselines(
  userId: string,
  executionId: string,
  configOverride?: ExecutionConfig,
): Promise<CompareSummary> {
  const execution = await getOwnedExecution(userId, executionId);
  const storage = getStorage();
  const summary: CompareSummary = { compared: 0, changed: 0, matched: 0, skipped: 0, errors: [] };

  const snapshot = parseExecutionConfig(execution.config);
  const config = configOverride ?? snapshot ?? resolveExecutionConfig(execution.project.baseUrl, null);
  const threshold = config.visualThreshold;
  const masks = config.maskRegions;

  // Remove previous comparisons and their diff images (best effort).
  const previous = await prisma.visualComparison.findMany({ where: { executionId }, select: { id: true, diffImagePath: true } });
  for (const old of previous) {
    if (old.diffImagePath) await storage.delete(old.diffImagePath).catch(() => undefined);
  }
  await prisma.visualComparison.deleteMany({ where: { executionId } });

  // One screenshot per step; prefer the latest (a step can be retried in future versions).
  const screenshots = execution.evidence
    .filter((item) => item.evidenceType === 'STEP_SCREENSHOT' && item.stepKey)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const byStep = new Map<string, (typeof screenshots)[number]>();
  for (const item of screenshots) {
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
      else summary.matched += 1;
    } catch (error) {
      summary.errors.push(`Step ${stepKey}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return summary;
}
