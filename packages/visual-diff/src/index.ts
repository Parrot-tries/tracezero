import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';

/**
 * Deterministic pixel comparison built on pngjs. No AI, no external service.
 *
 * Images are normalised to the larger canvas when dimensions differ. Pixels that
 * exist in only one image count as changed. Mask rectangles (in normalised
 * canvas coordinates) are excluded from both the changed count and the compared
 * total. A pixel is "changed" when any RGBA channel differs by more than the
 * colour tolerance.
 */

export interface MaskRect {
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
}

export interface CompareOptions {
  /** Maximum allowed changed-pixel percentage for a MATCH. 0..100 */
  thresholdPercent: number;
  /** Regions excluded from comparison (dynamic content). */
  masks?: readonly MaskRect[];
  /** Per-channel tolerance (0..255). Default 0 (exact). */
  colorTolerance?: number;
}

export interface CompareResult {
  status: 'MATCH' | 'CHANGED';
  changedPixels: number;
  comparedPixels: number;
  changedPixelPercentage: number;
  threshold: number;
  width: number;
  height: number;
  baselineWidth: number;
  baselineHeight: number;
  capturedWidth: number;
  capturedHeight: number;
  normalized: boolean;
  maskedPixels: number;
  diffPng: Buffer;
}

export class ImageDecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageDecodeError';
  }
}

export function decodePng(buffer: Buffer): PNG {
  try {
    return PNG.sync.read(buffer);
  } catch (error) {
    throw new ImageDecodeError(`Could not decode PNG image: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function hashImage(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

/** Read width/height from the PNG IHDR chunk without decoding pixels. */
export function readPngSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 24) return null;
  const signature = buffer.subarray(0, 8);
  if (!signature.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return null;
  const chunkType = buffer.subarray(12, 16).toString('ascii');
  if (chunkType !== 'IHDR') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function inMask(x: number, y: number, masks: readonly MaskRect[]): boolean {
  for (const mask of masks) {
    if (x >= mask.x && x < mask.x + mask.width && y >= mask.y && y < mask.y + mask.height) return true;
  }
  return false;
}

/** Copy a PNG onto a transparent canvas of the given size at offset (0, 0). */
function padToCanvas(image: PNG, width: number, height: number): PNG {
  if (image.width === width && image.height === height) return image;
  const canvas = new PNG({ width, height, colorType: 6 });
  canvas.data.fill(0);
  PNG.bitblt(image, canvas, 0, 0, image.width, image.height, 0, 0);
  return canvas;
}

export function comparePngs(baselineBuffer: Buffer, capturedBuffer: Buffer, options: CompareOptions): CompareResult {
  const baseline = decodePng(baselineBuffer);
  const captured = decodePng(capturedBuffer);
  const width = Math.max(baseline.width, captured.width);
  const height = Math.max(baseline.height, captured.height);
  const normalized = baseline.width !== captured.width || baseline.height !== captured.height;
  const a = padToCanvas(baseline, width, height);
  const b = padToCanvas(captured, width, height);
  const tolerance = Math.max(0, Math.min(255, options.colorTolerance ?? 0));
  const masks = options.masks ?? [];

  const diff = new PNG({ width, height, colorType: 6 });
  let changedPixels = 0;
  let comparedPixels = 0;
  let maskedPixels = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const d = index;
      if (inMask(x, y, masks)) {
        // Masked regions are drawn as dark blue-grey and excluded from scoring.
        diff.data[d] = 55;
        diff.data[d + 1] = 65;
        diff.data[d + 2] = 81;
        diff.data[d + 3] = 255;
        maskedPixels += 1;
        continue;
      }
      comparedPixels += 1;
      const dr = Math.abs(a.data[index]! - b.data[index]!);
      const dg = Math.abs(a.data[index + 1]! - b.data[index + 1]!);
      const db = Math.abs(a.data[index + 2]! - b.data[index + 2]!);
      const da = Math.abs(a.data[index + 3]! - b.data[index + 3]!);
      const changed = dr > tolerance || dg > tolerance || db > tolerance || da > tolerance;
      if (changed) {
        changedPixels += 1;
        diff.data[d] = 240;
        diff.data[d + 1] = 106;
        diff.data[d + 2] = 114;
        diff.data[d + 3] = 255;
      } else {
        // Dimmed copy of the captured image so differences stand out.
        diff.data[d] = Math.round(b.data[index]! * 0.28 + 18);
        diff.data[d + 1] = Math.round(b.data[index + 1]! * 0.28 + 18);
        diff.data[d + 2] = Math.round(b.data[index + 2]! * 0.28 + 18);
        diff.data[d + 3] = 255;
      }
    }
  }

  const changedPixelPercentage = comparedPixels > 0 ? (changedPixels / comparedPixels) * 100 : 0;
  const rounded = Math.round(changedPixelPercentage * 10000) / 10000;
  const threshold = options.thresholdPercent;

  return {
    status: rounded <= threshold ? 'MATCH' : 'CHANGED',
    changedPixels,
    comparedPixels,
    changedPixelPercentage: rounded,
    threshold,
    width,
    height,
    baselineWidth: baseline.width,
    baselineHeight: baseline.height,
    capturedWidth: captured.width,
    capturedHeight: captured.height,
    normalized,
    maskedPixels,
    diffPng: PNG.sync.write(diff),
  };
}
