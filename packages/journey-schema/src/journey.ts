import { z } from 'zod';

/**
 * Versioned journey definition format.
 *
 * A step has a small set of shared fields and a per-action set of allowed
 * fields. The validator rejects unknown keys, unknown actions and fields that
 * do not belong to the chosen action, so a saved journey always means exactly
 * one thing.
 */

export const JOURNEY_SCHEMA_VERSION = 1 as const;

export const JOURNEY_ACTIONS = [
  'navigate',
  'click',
  'fill',
  'select',
  'check',
  'uncheck',
  'wait',
  'assertVisible',
  'assertHidden',
  'assertText',
  'assertUrl',
  'screenshot',
  'assertCount',
  'assertEnabled',
  'assertDisabled',
] as const;

export type JourneyAction = (typeof JOURNEY_ACTIONS)[number];

/** Fields every step may carry. */
export const COMMON_STEP_FIELDS = ['id', 'action', 'label', 'timeoutMs', 'retries'] as const;

/** Extra fields each action accepts. */
export const ACTION_FIELDS: Record<JourneyAction, readonly string[]> = {
  navigate: ['url'],
  click: ['selector'],
  fill: ['selector', 'value'],
  select: ['selector', 'value'],
  check: ['selector'],
  uncheck: ['selector'],
  wait: ['selector'],
  assertVisible: ['selector'],
  assertHidden: ['selector'],
  assertText: ['selector', 'expectedText', 'matchMode'],
  assertUrl: ['expectedUrl', 'urlMatch'],
  screenshot: ['fullPage'],
  assertCount: ['selector', 'expectedCount'],
  assertEnabled: ['selector'],
  assertDisabled: ['selector'],
};

export const ACTION_LABELS: Record<JourneyAction, string> = {
  navigate: 'Navigate',
  click: 'Click',
  fill: 'Fill',
  select: 'Select option',
  check: 'Check',
  uncheck: 'Uncheck',
  wait: 'Wait for element',
  assertVisible: 'Assert visible',
  assertHidden: 'Assert hidden',
  assertText: 'Assert text',
  assertUrl: 'Assert URL',
  screenshot: 'Screenshot',
  assertCount: 'Assert count',
  assertEnabled: 'Assert enabled',
  assertDisabled: 'Assert disabled',
};

export const ASSERTION_ACTIONS: readonly JourneyAction[] = [
  'assertVisible',
  'assertHidden',
  'assertText',
  'assertUrl',
  'assertCount',
  'assertEnabled',
  'assertDisabled',
];

export function isAssertionAction(action: JourneyAction): boolean {
  return ASSERTION_ACTIONS.includes(action);
}

const stepFieldsSchema = z.strictObject({
  id: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/, 'Step id must match [A-Za-z0-9][A-Za-z0-9_-]{0,63}'),
  action: z.string(),
  label: z.string().max(120).optional(),
  timeoutMs: z
    .number('Timeout must be a number')
    .int('Timeout must be an integer')
    .min(100, 'Timeout must be at least 100 ms')
    .max(60000, 'Timeout must be at most 60000 ms')
    .optional(),
  retries: z
    .number('Retries must be a number')
    .int('Retries must be an integer')
    .min(0, 'Retries must be at least 0')
    .max(3, 'Retries must be at most 3')
    .optional(),
  selector: z.string().trim().min(1, 'Selector must not be empty').max(500).optional(),
  url: z.string().trim().min(1, 'URL must not be empty').max(2000).optional(),
  value: z.string().max(5000).optional(),
  expectedText: z.string().max(2000).optional(),
  matchMode: z.enum(['contains', 'exact'], 'matchMode must be "contains" or "exact"').optional(),
  expectedUrl: z.string().min(1, 'expectedUrl must not be empty').max(2000).optional(),
  urlMatch: z.enum(['contains', 'exact', 'pattern'], 'urlMatch must be "contains", "exact" or "pattern"').optional(),
  expectedCount: z
    .number('expectedCount must be a number')
    .int('expectedCount must be an integer')
    .min(0)
    .max(1000)
    .optional(),
  fullPage: z.boolean('fullPage must be true or false').optional(),
});

const REQUIRED_FIELDS: Record<JourneyAction, readonly string[]> = {
  navigate: ['url'],
  click: ['selector'],
  fill: ['selector', 'value'],
  select: ['selector', 'value'],
  check: ['selector'],
  uncheck: ['selector'],
  wait: ['selector'],
  assertVisible: ['selector'],
  assertHidden: ['selector'],
  assertText: ['selector', 'expectedText'],
  assertUrl: ['expectedUrl'],
  screenshot: [],
  assertCount: ['selector', 'expectedCount'],
  assertEnabled: ['selector'],
  assertDisabled: ['selector'],
};

const stepSchema = stepFieldsSchema.superRefine((step, ctx) => {
  const known = (JOURNEY_ACTIONS as readonly string[]).includes(step.action);
  // Unknown actions are reported by validateJourney before parsing so that the
  // message can list the supported actions. This guard keeps the schema safe
  // when used directly.
  if (!known) {
    ctx.addIssue({ code: 'custom', path: ['action'], message: `Unsupported action type "${step.action}".` });
    return;
  }
  const action = step.action as JourneyAction;
  const record = step as Record<string, unknown>;

  for (const field of REQUIRED_FIELDS[action]) {
    if (record[field] === undefined) {
      const hint =
        field === 'expectedCount'
          ? 'Provide a whole number, for example 3.'
          : field === 'selector'
            ? 'Provide a CSS selector, for example [data-testid="product-title"].'
            : field === 'url'
              ? 'Provide a path like "/products" or an approved absolute http(s) URL.'
              : '';
      ctx.addIssue({
        code: 'custom',
        path: [field],
        message: `Action "${action}" requires "${field}". ${hint}`.trim(),
      });
    }
  }

  const allowed = new Set<string>([...COMMON_STEP_FIELDS, ...ACTION_FIELDS[action]]);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      ctx.addIssue({
        code: 'custom',
        path: [key],
        message: `Field "${key}" is not used by action "${action}".`,
      });
    }
  }
});

const journeyFieldsSchema = z.strictObject({
  version: z.number('version must be a number').int('version must be an integer'),
  name: z.string().trim().min(1, 'Journey name is required').max(120, 'Journey name must be at most 120 characters'),
  description: z.string().max(1000, 'Description must be at most 1000 characters').optional(),
  baseUrl: z.string().trim().max(500).optional(),
  steps: z
    .array(z.unknown())
    .min(1, 'A journey needs at least one step')
    .max(100, 'A journey can have at most 100 steps'),
});

export interface JourneyStep {
  id: string;
  action: JourneyAction;
  label?: string;
  timeoutMs?: number;
  retries?: number;
  selector?: string;
  url?: string;
  value?: string;
  expectedText?: string;
  matchMode?: 'contains' | 'exact';
  expectedUrl?: string;
  urlMatch?: 'contains' | 'exact' | 'pattern';
  expectedCount?: number;
  fullPage?: boolean;
}

export interface JourneyDefinition {
  version: 1;
  name: string;
  description?: string;
  baseUrl?: string;
  steps: JourneyStep[];
}

export interface ValidationIssue {
  /** Dotted path with bracketed array indices, e.g. steps[2].selector */
  path: string;
  message: string;
}

export type ValidationResult =
  | { ok: true; journey: JourneyDefinition }
  | { ok: false; errors: ValidationIssue[] };

function toPath(path: readonly PropertyKey[]): string {
  let out = '';
  for (const part of path) {
    if (typeof part === 'number') out += `[${part}]`;
    else out += out ? `.${String(part)}` : String(part);
  }
  return out || '(journey)';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validate untrusted input as a journey definition. Returns readable,
 * path-based errors and never executes anything.
 */
export function validateJourney(input: unknown): ValidationResult {
  if (!isPlainObject(input)) {
    return { ok: false, errors: [{ path: '(journey)', message: 'Journey definition must be a JSON object.' }] };
  }

  const errors: ValidationIssue[] = [];
  const version = input.version;
  if (version !== JOURNEY_SCHEMA_VERSION) {
    errors.push({
      path: 'version',
      message:
        version === undefined
          ? `Journey "version" is required. Supported version: ${JOURNEY_SCHEMA_VERSION}.`
          : `Unsupported journey schema version ${JSON.stringify(version)}. Supported version: ${JOURNEY_SCHEMA_VERSION}.`,
    });
  }

  if (!Array.isArray(input.steps)) {
    errors.push({ path: 'steps', message: 'Journey "steps" must be an array.' });
  } else if (input.steps.length === 0) {
    errors.push({ path: 'steps', message: 'A journey needs at least one step.' });
  } else {
    input.steps.forEach((rawStep: unknown, index: number) => {
      if (!isPlainObject(rawStep)) {
        errors.push({ path: `steps[${index}]`, message: 'Each step must be a JSON object.' });
        return;
      }
      const action = rawStep.action;
      if (typeof action !== 'string' || !(JOURNEY_ACTIONS as readonly string[]).includes(action)) {
        errors.push({
          path: `steps[${index}].action`,
          message:
            typeof action === 'string'
              ? `Unsupported action type "${action}". Supported actions: ${JOURNEY_ACTIONS.join(', ')}.`
              : `Step "action" is required. Supported actions: ${JOURNEY_ACTIONS.join(', ')}.`,
        });
      }
    });
  }

  // If base structure is broken, stop before the strict parse to keep errors focused.
  if (errors.length > 0) return { ok: false, errors };

  // Validate journey-level fields; steps are validated one by one below for
  // precise path-based errors.
  const parsed = journeyFieldsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((issue) => ({ path: toPath(issue.path), message: issue.message })) };
  }

  const steps: JourneyStep[] = [];
  const seenIds = new Map<string, number>();
  (input.steps as unknown[]).forEach((rawStep, index) => {
    const result = stepSchema.safeParse(rawStep);
    if (!result.success) {
      for (const issue of result.error.issues) {
        errors.push({ path: toPath(['steps', index, ...issue.path]), message: issue.message });
      }
      return;
    }
    const step = result.data as unknown as JourneyStep;
    if (step.action === 'navigate') {
      const rawUrl = step.url?.trim() ?? '';
      const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(rawUrl);
      if (scheme && !/^https?$/i.test(scheme[1]!)) {
        errors.push({
          path: `steps[${index}].url`,
          message: `URL scheme "${scheme[1]}" is not allowed. Navigate URLs must use http, https or a relative path.`,
        });
        return;
      }
    }
    if (seenIds.has(step.id)) {
      errors.push({
        path: `steps[${index}].id`,
        message: `Duplicate step id "${step.id}" (first used by step ${seenIds.get(step.id)! + 1}).`,
      });
    } else {
      seenIds.set(step.id, index);
    }
    steps.push(step);
  });

  if (errors.length > 0) return { ok: false, errors };

  const journey: JourneyDefinition = {
    version: JOURNEY_SCHEMA_VERSION,
    name: parsed.data.name,
    steps,
    ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
    ...(parsed.data.baseUrl ? { baseUrl: parsed.data.baseUrl } : {}),
  };
  return { ok: true, journey };
}

/** Compact human-readable form used by API responses. */
export function formatValidationErrors(errors: ValidationIssue[]): string {
  return errors.map((e) => `${e.path}: ${e.message}`).join('\n');
}

/** Build a fresh draft journey with one navigate step. */
export function createEmptyJourney(name: string, baseUrl?: string): JourneyDefinition {
  return {
    version: JOURNEY_SCHEMA_VERSION,
    name,
    description: '',
    ...(baseUrl ? { baseUrl } : {}),
    steps: [{ id: 'step-1', action: 'navigate', url: '/', label: 'Open start page' }],
  };
}

/** Generate a unique step id for a set of existing steps. */
export function nextStepId(steps: readonly { id: string }[]): string {
  const used = new Set(steps.map((s) => s.id));
  for (let n = steps.length + 1; ; n += 1) {
    const candidate = `step-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** Parse stored JSON into an unknown value without throwing. */
export function safeJsonParse(raw: string | null | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

/** Read a stored journey definition. Returns null if invalid. */
export function parseStoredJourney(raw: string | null | undefined): JourneyDefinition | null {
  const result = validateJourney(safeJsonParse(raw));
  return result.ok ? result.journey : null;
}

/** Short one-line description of a step target for reports and lists. */
export function describeStepTarget(step: JourneyStep): string {
  switch (step.action) {
    case 'navigate':
      return step.url ?? '';
    case 'assertUrl':
      return step.expectedUrl ?? '';
    case 'fill':
    case 'select':
      return step.selector ?? '';
    case 'screenshot':
      return step.fullPage ? 'full page' : 'viewport';
    default:
      return step.selector ?? '';
  }
}

/** Short expected/actual labels for assertion steps. */
export function describeStepExpectation(step: JourneyStep): string | undefined {
  switch (step.action) {
    case 'assertText':
      return `${step.matchMode === 'exact' ? 'exactly' : 'contains'} ${JSON.stringify(step.expectedText ?? '')}`;
    case 'assertUrl':
      return `${step.urlMatch ?? 'contains'} ${JSON.stringify(step.expectedUrl ?? '')}`;
    case 'assertCount':
      return `count = ${step.expectedCount}`;
    case 'assertVisible':
      return 'visible';
    case 'assertHidden':
      return 'hidden';
    case 'assertEnabled':
      return 'enabled';
    case 'assertDisabled':
      return 'disabled';
    default:
      return undefined;
  }
}
