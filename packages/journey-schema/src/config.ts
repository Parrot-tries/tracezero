import { z } from 'zod';

/**
 * Execution configuration. Stored per project in Setting.configuration and
 * snapshotted into every execution so a report can be reproduced later.
 */

export const DEFAULT_VIEWPORT = { width: 1280, height: 800 } as const;
export const DEFAULT_GLOBAL_TIMEOUT_MS = 60_000;
export const DEFAULT_STEP_TIMEOUT_MS = 10_000;
export const MAX_GLOBAL_TIMEOUT_MS = 180_000;
export const MAX_STEPS = 100;

function httpOrigin(value: string, ctx: z.RefinementCtx, path: (string | number)[] = []): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    ctx.addIssue({ code: 'custom', path, message: `"${value}" is not a valid absolute URL.` });
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    ctx.addIssue({ code: 'custom', path, message: `Origin "${value}" must use http or https.` });
  }
  if (url.username || url.password) {
    ctx.addIssue({ code: 'custom', path, message: 'Origins must not contain credentials.' });
  }
  if (url.origin !== value.replace(/\/$/, '')) {
    ctx.addIssue({ code: 'custom', path, message: `"${value}" must be a bare origin such as https://example.com.` });
  }
}

export function normalizeOrigin(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Unsupported origin scheme: ${url.protocol}`);
  }
  return url.origin;
}

export const maskRegionSchema = z.strictObject({
  x: z.number().int().min(0).max(20000),
  y: z.number().int().min(0).max(20000),
  width: z.number().int().min(1).max(20000),
  height: z.number().int().min(1).max(20000),
  label: z.string().max(80).optional(),
});
export type MaskRegion = z.infer<typeof maskRegionSchema>;

export const executionConfigSchema = z.strictObject({
  browser: z.enum(['chromium'], 'Only the chromium browser is supported.').default('chromium'),
  viewport: z
    .strictObject({
      width: z.number().int().min(320, 'Viewport width must be at least 320').max(3840).default(DEFAULT_VIEWPORT.width),
      height: z.number().int().min(240, 'Viewport height must be at least 240').max(2160).default(DEFAULT_VIEWPORT.height),
    })
    .default({ ...DEFAULT_VIEWPORT }),
  globalTimeoutMs: z
    .number()
    .int()
    .min(5_000, 'Global timeout must be at least 5000 ms')
    .max(MAX_GLOBAL_TIMEOUT_MS, `Global timeout must be at most ${MAX_GLOBAL_TIMEOUT_MS} ms`)
    .default(DEFAULT_GLOBAL_TIMEOUT_MS),
  stepTimeoutMs: z
    .number()
    .int()
    .min(500, 'Step timeout must be at least 500 ms')
    .max(30_000, 'Step timeout must be at most 30000 ms')
    .default(DEFAULT_STEP_TIMEOUT_MS),
  retries: z
    .number()
    .int()
    .min(0, 'Retries must be between 0 and 2')
    .max(2, 'Retries must be between 0 and 2')
    .default(0),
  failurePolicy: z.enum(['stop', 'continue'], 'failurePolicy must be "stop" or "continue"').default('stop'),
  screenshotPolicy: z
    .enum(['failure', 'every-step', 'none'], 'screenshotPolicy must be "failure", "every-step" or "none"')
    .default('failure'),
  visualThreshold: z
    .number('Visual threshold must be a number')
    .min(0, 'Visual threshold must be between 0 and 100')
    .max(100, 'Visual threshold must be between 0 and 100')
    .default(0.5),
  allowedOrigins: z.array(z.string()).max(20, 'At most 20 extra allowed origins').default([]),
  maskRegions: z.array(maskRegionSchema).max(50).default([]),
});

export type ExecutionConfig = z.infer<typeof executionConfigSchema>;
export type ExecutionConfigInput = z.input<typeof executionConfigSchema>;

/** User-editable part of the configuration (everything except server-derived fields). */
export const projectSettingsSchema = z.strictObject({
  allowedOrigins: z
    .array(z.string().trim().min(1).max(300))
    .max(20, 'At most 20 extra allowed origins')
    .superRefine((origins, ctx) => {
      origins.forEach((origin, index) => httpOrigin(origin, ctx, [index]));
    })
    .default([]),
  viewport: z
    .strictObject({
      width: z.number().int().min(320).max(3840),
      height: z.number().int().min(240).max(2160),
    })
    .default({ ...DEFAULT_VIEWPORT }),
  globalTimeoutMs: z.number().int().min(5_000).max(MAX_GLOBAL_TIMEOUT_MS).default(DEFAULT_GLOBAL_TIMEOUT_MS),
  stepTimeoutMs: z.number().int().min(500).max(30_000).default(DEFAULT_STEP_TIMEOUT_MS),
  retries: z.number().int().min(0).max(2).default(0),
  failurePolicy: z.enum(['stop', 'continue']).default('stop'),
  screenshotPolicy: z.enum(['failure', 'every-step', 'none']).default('failure'),
  visualThreshold: z.number().min(0).max(100).default(0.5),
  maskRegions: z.array(maskRegionSchema).max(50).default([]),
});
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

export function defaultProjectSettings(): ProjectSettings {
  return projectSettingsSchema.parse({});
}

export function formatZodIssues(error: z.ZodError): { path: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.length ? issue.path.map(String).join('.') : '(settings)',
    message: issue.message,
  }));
}

/** Parse a settings JSON string stored in the database. Invalid data falls back to defaults. */
export function parseProjectSettings(raw: string | null | undefined): ProjectSettings {
  if (!raw) return defaultProjectSettings();
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = projectSettingsSchema.safeParse(parsed);
    return result.success ? result.data : defaultProjectSettings();
  } catch {
    return defaultProjectSettings();
  }
}

export function serializeProjectSettings(settings: ProjectSettings): string {
  return JSON.stringify(settings);
}

/**
 * Build the effective execution configuration for a project:
 * stored settings + the project's baseUrl origin always included in the allowlist.
 */
export function resolveExecutionConfig(projectBaseUrl: string, settingsRaw: string | null | undefined): ExecutionConfig {
  const settings = parseProjectSettings(settingsRaw);
  let baseOrigin: string | null = null;
  try {
    baseOrigin = normalizeOrigin(projectBaseUrl);
  } catch {
    baseOrigin = null;
  }
  const origins = new Set<string>();
  if (baseOrigin) origins.add(baseOrigin);
  for (const raw of settings.allowedOrigins) {
    try {
      origins.add(normalizeOrigin(raw));
    } catch {
      // Invalid stored origins are ignored (validated again on write).
    }
  }
  return executionConfigSchema.parse({
    browser: 'chromium',
    viewport: settings.viewport,
    globalTimeoutMs: settings.globalTimeoutMs,
    stepTimeoutMs: settings.stepTimeoutMs,
    retries: settings.retries,
    failurePolicy: settings.failurePolicy,
    screenshotPolicy: settings.screenshotPolicy,
    visualThreshold: settings.visualThreshold,
    allowedOrigins: [...origins],
    maskRegions: settings.maskRegions,
  });
}

/** Parse a snapshotted execution config. Returns null when corrupt. */
export function parseExecutionConfig(raw: string | null | undefined): ExecutionConfig | null {
  if (!raw) return null;
  try {
    const result = executionConfigSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function serializeExecutionConfig(config: ExecutionConfig): string {
  return JSON.stringify(config);
}
