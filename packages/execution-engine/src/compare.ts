import { comparePngs, type MaskRect } from '@tracezero/visual-diff';
import type { EvidenceStorage } from './storage';

export interface StoredImageComparisonInput {
  storage: EvidenceStorage;
  capturedKey: string;
  baselineKey: string;
  thresholdPercent: number;
  masks?: readonly MaskRect[];
}

export interface StoredImageComparisonResult {
  status: 'MATCH' | 'CHANGED';
  changedPixelCount: number;
  changedPixelPercentage: number;
  threshold: number;
  diffPng: Buffer;
  metadata: {
    normalized: boolean;
    width: number;
    height: number;
    baselineWidth: number;
    baselineHeight: number;
    capturedWidth: number;
    capturedHeight: number;
    comparedPixels: number;
    maskedPixels: number;
  };
}

/**
 * Load two stored PNGs and compare them. Shared by the worker (automatic
 * comparisons after an execution) and the API (on-demand re-comparison).
 */
export async function compareStoredImages(input: StoredImageComparisonInput): Promise<StoredImageComparisonResult> {
  const [captured, baseline] = await Promise.all([input.storage.get(input.capturedKey), input.storage.get(input.baselineKey)]);
  if (!captured) throw new Error(`Captured image not found in storage: ${input.capturedKey}`);
  if (!baseline) throw new Error(`Baseline image not found in storage: ${input.baselineKey}`);
  const result = comparePngs(baseline.data, captured.data, {
    thresholdPercent: input.thresholdPercent,
    ...(input.masks ? { masks: input.masks } : {}),
  });
  return {
    status: result.status,
    changedPixelCount: result.changedPixels,
    changedPixelPercentage: result.changedPixelPercentage,
    threshold: result.threshold,
    diffPng: result.diffPng,
    metadata: {
      normalized: result.normalized,
      width: result.width,
      height: result.height,
      baselineWidth: result.baselineWidth,
      baselineHeight: result.baselineHeight,
      capturedWidth: result.capturedWidth,
      capturedHeight: result.capturedHeight,
      comparedPixels: result.comparedPixels,
      maskedPixels: result.maskedPixels,
    },
  };
}
