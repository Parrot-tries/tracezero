import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { ImageDecodeError, comparePngs, decodePng, hashImage, readPngSize } from './index';

type Rgba = [number, number, number, number];

function solid(width: number, height: number, rgba: Rgba): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = rgba[0];
    png.data[i + 1] = rgba[1];
    png.data[i + 2] = rgba[2];
    png.data[i + 3] = rgba[3];
  }
  return PNG.sync.write(png);
}

function paint(buffer: Buffer, rect: { x: number; y: number; width: number; height: number }, rgba: Rgba): Buffer {
  const png = PNG.sync.read(buffer);
  for (let y = rect.y; y < rect.y + rect.height; y += 1) {
    for (let x = rect.x; x < rect.x + rect.width; x += 1) {
      const index = (y * png.width + x) * 4;
      png.data[index] = rgba[0];
      png.data[index + 1] = rgba[1];
      png.data[index + 2] = rgba[2];
      png.data[index + 3] = rgba[3];
    }
  }
  return PNG.sync.write(png);
}

const WHITE: Rgba = [255, 255, 255, 255];
const BLACK: Rgba = [0, 0, 0, 255];
const RED: Rgba = [220, 40, 40, 255];

describe('visual diff', () => {
  it('reports identical images as MATCH with zero changed pixels', () => {
    const image = solid(40, 30, WHITE);
    const result = comparePngs(image, Buffer.from(image), { thresholdPercent: 0 });
    expect(result.status).toBe('MATCH');
    expect(result.changedPixels).toBe(0);
    expect(result.changedPixelPercentage).toBe(0);
    expect(result.comparedPixels).toBe(1200);
    expect(result.normalized).toBe(false);
    expect(result.width).toBe(40);
    expect(result.height).toBe(30);
    const diff = PNG.sync.read(result.diffPng);
    expect(diff.width).toBe(40);
  });

  it('counts changed pixels, computes the percentage and applies the threshold', () => {
    const base = solid(100, 100, WHITE);
    const changed = paint(base, { x: 10, y: 10, width: 10, height: 10 }, BLACK); // 100 of 10,000 pixels = 1%
    const strict = comparePngs(base, changed, { thresholdPercent: 0.5 });
    expect(strict.status).toBe('CHANGED');
    expect(strict.changedPixels).toBe(100);
    expect(strict.changedPixelPercentage).toBe(1);
    expect(strict.comparedPixels).toBe(10_000);
    // Diff image marks changed pixels in red.
    const diff = decodePng(strict.diffPng);
    const idx = (10 * 100 + 10) * 4;
    expect([diff.data[idx], diff.data[idx + 1], diff.data[idx + 2]]).toEqual([240, 106, 114]);

    const lenient = comparePngs(base, changed, { thresholdPercent: 1 });
    expect(lenient.status).toBe('MATCH');
    expect(lenient.changedPixels).toBe(100);
  });

  it('honours colour tolerance', () => {
    const base = solid(10, 10, [100, 100, 100, 255]);
    const near = solid(10, 10, [105, 100, 100, 255]);
    expect(comparePngs(base, near, { thresholdPercent: 0 }).changedPixels).toBe(100);
    expect(comparePngs(base, near, { thresholdPercent: 0, colorTolerance: 10 }).changedPixels).toBe(0);
  });

  it('excludes masked regions from the score and from compared pixels', () => {
    const base = solid(50, 50, WHITE);
    const changed = paint(base, { x: 5, y: 5, width: 10, height: 10 }, RED);
    const result = comparePngs(base, changed, {
      thresholdPercent: 0,
      masks: [{ x: 0, y: 0, width: 20, height: 20, label: 'dynamic banner' }],
    });
    expect(result.changedPixels).toBe(0);
    expect(result.maskedPixels).toBe(400);
    expect(result.comparedPixels).toBe(2100);
    expect(result.status).toBe('MATCH');
  });

  it('normalises different image sizes onto the larger canvas and counts padded pixels as changed', () => {
    const small = solid(10, 10, WHITE);
    const large = solid(20, 20, WHITE);
    const result = comparePngs(small, large, { thresholdPercent: 0 });
    expect(result.normalized).toBe(true);
    expect(result.width).toBe(20);
    expect(result.height).toBe(20);
    expect(result.baselineWidth).toBe(10);
    expect(result.capturedWidth).toBe(20);
    // 300 pixels exist only in the larger image (400 - 100 overlap), all counted as changed.
    expect(result.changedPixels).toBe(300);
    expect(result.changedPixelPercentage).toBe(75);
    expect(result.status).toBe('CHANGED');
  });

  it('hashes images deterministically and reads PNG dimensions', () => {
    const a = solid(7, 5, WHITE);
    const b = solid(7, 5, WHITE);
    expect(hashImage(a)).toBe(hashImage(b));
    expect(hashImage(a)).toMatch(/^[a-f0-9]{64}$/);
    expect(readPngSize(a)).toEqual({ width: 7, height: 5 });
    expect(readPngSize(Buffer.from('not a png'))).toBeNull();
  });

  it('throws a typed error for data that is not a PNG', () => {
    expect(() => decodePng(Buffer.from('not a png'))).toThrow(ImageDecodeError);
    expect(() => comparePngs(Buffer.from('x'), solid(2, 2, WHITE), { thresholdPercent: 0 })).toThrow(ImageDecodeError);
  });
});
