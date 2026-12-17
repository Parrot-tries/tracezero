import { prisma } from '@tracezero/database';
import { getStorage } from './storage';

/** Best-effort deletion of stored evidence files for an execution, journey or project. */
export async function deleteStoredFiles(keys: Array<string | null | undefined>): Promise<void> {
  const storage = getStorage();
  const unique = new Set(keys.filter((key): key is string => Boolean(key)));
  for (const key of unique) {
    await storage.delete(key).catch(() => undefined);
  }
}

export async function collectProjectStorageKeys(projectId: string): Promise<string[]> {
  const [evidence, comparisons, baselines] = await Promise.all([
    prisma.evidence.findMany({ where: { execution: { projectId } }, select: { storagePath: true } }),
    prisma.visualComparison.findMany({ where: { execution: { projectId } }, select: { diffImagePath: true } }),
    prisma.baseline.findMany({ where: { journey: { projectId } }, select: { imagePath: true } }),
  ]);
  return [
    ...evidence.map((row) => row.storagePath),
    ...comparisons.map((row) => row.diffImagePath).filter((key): key is string => Boolean(key)),
    ...baselines.map((row) => row.imagePath),
  ];
}

export async function collectJourneyStorageKeys(journeyId: string): Promise<string[]> {
  const [evidence, comparisons, baselines] = await Promise.all([
    prisma.evidence.findMany({ where: { execution: { journeyId } }, select: { storagePath: true } }),
    prisma.visualComparison.findMany({ where: { execution: { journeyId } }, select: { diffImagePath: true } }),
    prisma.baseline.findMany({ where: { journeyId }, select: { imagePath: true } }),
  ]);
  return [
    ...evidence.map((row) => row.storagePath),
    ...comparisons.map((row) => row.diffImagePath).filter((key): key is string => Boolean(key)),
    ...baselines.map((row) => row.imagePath),
  ];
}
