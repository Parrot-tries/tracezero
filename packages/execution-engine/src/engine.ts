import { randomUUID } from 'node:crypto';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import {
  authorizeUrl,
  describeStepExpectation,
  describeStepTarget,
  formatValidationErrors,
  isAssertionAction,
  validateJourney,
  type ErrorCategory,
  type EvidenceType,
  type JourneyStep,
  type UrlPolicyOptions,
} from '@tracezero/journey-schema';
import { classifyStepError } from './errors';
import type { EvidenceStorage } from './storage';
import type {
  ConsoleRecord,
  NetworkRecord,
  RunHooks,
  RunJourneyParams,
  RunJourneyResult,
  StepFinishedRecord,
} from './types';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function pngSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 24) return null;
  if (buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isTimeoutError(error: unknown): boolean {
  const name = error instanceof Error ? error.name : '';
  const message = errorMessage(error);
  return name === 'TimeoutError' || /Timeout \d+ms exceeded/i.test(message);
}

function isClosedError(error: unknown): boolean {
  return /Target page, context or browser has been closed|Target closed|Browser has been closed|browser has been disconnected|Page crashed/i.test(
    errorMessage(error),
  );
}

interface AttemptOutcome {
  ok: boolean;
  expected?: string | null;
  actual?: string | null;
  error?: { category: ErrorCategory; message: string };
}

function failed(category: ErrorCategory, message: string, extra: { expected?: string | null; actual?: string | null } = {}): AttemptOutcome {
  return {
    ok: false,
    error: { category, message },
    expected: extra.expected ?? null,
    actual: extra.actual ?? null,
  };
}

interface StepContext {
  page: Page;
  step: JourneyStep;
  timeoutMs: number;
  baseUrl: string;
  policy: UrlPolicyOptions;
  blockedDocs: Map<string, string>;
  emitScreenshot: (fullPage: boolean, timeoutMs: number) => Promise<void>;
}

interface WaitResult<T> {
  matched: boolean;
  value: T | null;
  fatal: boolean;
  lastError: unknown;
}

async function waitUntil<T>(
  check: () => Promise<{ value: T; matched: boolean }>,
  timeoutMs: number,
  intervalMs = 120,
): Promise<WaitResult<T>> {
  const end = Date.now() + timeoutMs;
  let value: T | null = null;
  let lastError: unknown = null;
  for (;;) {
    try {
      const result = await check();
      value = result.value;
      if (result.matched) return { matched: true, value, fatal: false, lastError: null };
    } catch (error) {
      lastError = error;
      if (!isTimeoutError(error)) {
        // Invalid selectors and closed pages will not fix themselves by waiting.
        return { matched: false, value, fatal: true, lastError: error };
      }
    }
    const remaining = end - Date.now();
    if (remaining <= 0) return { matched: false, value, fatal: false, lastError };
    await sleep(Math.min(intervalMs, remaining));
  }
}

function trimTrailingSlash(value: string): string {
  return value.length > 1 ? value.replace(/\/+$/, '') : value;
}

export function urlMatches(currentUrl: string, expected: string, mode: 'contains' | 'exact' | 'pattern'): boolean {
  if (mode === 'pattern') {
    const pattern = expected.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    try {
      return new RegExp(pattern).test(currentUrl);
    } catch {
      return false;
    }
  }
  if (mode === 'exact') {
    const expectedIsAbsolute = /^https?:\/\//i.test(expected);
    if (expectedIsAbsolute) {
      return trimTrailingSlash(currentUrl) === trimTrailingSlash(expected);
    }
    try {
      const current = new URL(currentUrl);
      const path = `${current.pathname}${current.search}`;
      return trimTrailingSlash(path) === trimTrailingSlash(expected);
    } catch {
      return currentUrl === expected;
    }
  }
  return currentUrl.includes(expected);
}

async function executeStep(ctx: StepContext): Promise<AttemptOutcome> {
  const { page, step, timeoutMs, baseUrl, policy } = ctx;
  const selector = step.selector;
  const locator = () => page.locator(selector as string).first();
  const baseClassify = {
    action: step.action,
    ...(selector ? { selector } : {}),
    timeoutMs,
  };

  try {
    switch (step.action) {
      case 'navigate': {
        let resolved: string;
        try {
          resolved = new URL(step.url as string, baseUrl).toString();
        } catch {
          return failed('NAVIGATION_ERROR', `Invalid navigation URL "${step.url}".`);
        }
        const decision = await authorizeUrl(resolved, policy);
        if (!decision.allowed) {
          const policyFailure = decision.code === 'ORIGIN_NOT_ALLOWED' || decision.code === 'DESTINATION_BLOCKED' || decision.code === 'DNS_FAILED';
          return failed(
            policyFailure ? 'POLICY_VIOLATION' : 'NAVIGATION_ERROR',
            decision.reason ?? 'Navigation was blocked by the URL policy.',
            { expected: resolved },
          );
        }
        let status = 0;
        try {
          const response = await page.goto(resolved, { waitUntil: 'load', timeout: timeoutMs });
          status = response ? response.status() : 0;
        } catch (error) {
          if (ctx.blockedDocs.size > 0) {
            return failed('POLICY_VIOLATION', `Navigation was blocked by the URL policy: ${[...ctx.blockedDocs.values()][0]}`, {
              expected: resolved,
              actual: page.url(),
            });
          }
          throw error;
        }
        if (status >= 400) {
          return failed('NAVIGATION_ERROR', `Navigation to ${resolved} returned HTTP ${status}.`, {
            expected: resolved,
            actual: `HTTP ${status}`,
          });
        }
        return { ok: true, expected: resolved, actual: page.url() };
      }

      case 'click': {
        await locator().click({ timeout: timeoutMs });
        return { ok: true, actual: 'clicked' };
      }

      case 'fill': {
        await locator().fill(step.value ?? '', { timeout: timeoutMs });
        return { ok: true, actual: `filled with ${step.value?.length ?? 0} character(s)` };
      }

      case 'select': {
        const selected = await locator().selectOption(step.value ?? '', { timeout: timeoutMs });
        return { ok: true, actual: `selected ${selected.map(String).join(', ') || '(none)'}` };
      }

      case 'check': {
        await locator().check({ timeout: timeoutMs });
        return { ok: true, actual: 'checked' };
      }

      case 'uncheck': {
        await locator().uncheck({ timeout: timeoutMs });
        return { ok: true, actual: 'unchecked' };
      }

      case 'wait': {
        await locator().waitFor({ state: 'visible', timeout: timeoutMs });
        return { ok: true, actual: 'visible' };
      }

      case 'assertVisible': {
        try {
          await locator().waitFor({ state: 'visible', timeout: timeoutMs });
        } catch (error) {
          if (isTimeoutError(error)) {
            return failed('ASSERTION_FAILED', `Expected "${selector}" to be visible within ${timeoutMs} ms, but it was not visible.`, {
              expected: 'visible',
              actual: 'not visible',
            });
          }
          throw error;
        }
        return { ok: true, expected: 'visible', actual: 'visible' };
      }

      case 'assertHidden': {
        try {
          await locator().waitFor({ state: 'hidden', timeout: timeoutMs });
        } catch (error) {
          if (isTimeoutError(error)) {
            return failed('ASSERTION_FAILED', `Expected "${selector}" to be hidden within ${timeoutMs} ms, but it remained visible.`, {
              expected: 'hidden',
              actual: 'visible',
            });
          }
          throw error;
        }
        return { ok: true, expected: 'hidden', actual: 'hidden' };
      }

      case 'assertText': {
        const expected = step.expectedText ?? '';
        const mode = step.matchMode ?? 'contains';
        const result = await waitUntil(async () => {
          const text = await locator().textContent({ timeout: Math.min(1000, timeoutMs) });
          const value = (text ?? '').trim();
          const matched = mode === 'exact' ? value === expected.trim() : value.includes(expected);
          return { value, matched };
        }, timeoutMs);
        if (result.matched) return { ok: true, expected: `${mode}: ${expected}`, actual: result.value ?? '' };
        if (result.fatal) throw result.lastError;
        if (result.value === null) {
          return failed('ELEMENT_NOT_FOUND', `Element "${selector}" was not found or had no text within ${timeoutMs} ms.`, {
            expected: `${mode}: ${expected}`,
            actual: 'element not found',
          });
        }
        return failed('ASSERTION_FAILED', `Expected "${selector}" to ${mode === 'exact' ? 'equal' : 'contain'} ${JSON.stringify(expected)} but found ${JSON.stringify(result.value)}.`, {
          expected: `${mode}: ${expected}`,
          actual: result.value,
        });
      }

      case 'assertUrl': {
        const expected = step.expectedUrl ?? '';
        const mode = step.urlMatch ?? 'contains';
        const result = await waitUntil(async () => {
          const value = page.url();
          return { value, matched: urlMatches(value, expected, mode) };
        }, timeoutMs);
        if (result.matched) return { ok: true, expected: `${mode}: ${expected}`, actual: result.value ?? '' };
        if (result.fatal) throw result.lastError;
        return failed('ASSERTION_FAILED', `Expected URL to match (${mode}) ${JSON.stringify(expected)} but found ${JSON.stringify(result.value ?? '')}.`, {
          expected: `${mode}: ${expected}`,
          actual: result.value ?? '',
        });
      }

      case 'assertCount': {
        const expectedCount = step.expectedCount ?? 0;
        const result = await waitUntil(async () => {
          const value = await page.locator(selector as string).count();
          return { value, matched: value === expectedCount };
        }, timeoutMs);
        if (result.matched) return { ok: true, expected: `count = ${expectedCount}`, actual: `count = ${result.value}` };
        if (result.fatal) throw result.lastError;
        return failed('ASSERTION_FAILED', `Expected ${expectedCount} element(s) matching "${selector}" but found ${result.value ?? 'unknown'}.`, {
          expected: `count = ${expectedCount}`,
          actual: result.value === null ? 'unknown' : `count = ${result.value}`,
        });
      }

      case 'assertEnabled':
      case 'assertDisabled': {
        const wantEnabled = step.action === 'assertEnabled';
        const result = await waitUntil(async () => {
          const target = locator();
          const count = await target.count();
          if (count === 0) return { value: 'not found', matched: false };
          const enabled = await target.isEnabled({ timeout: Math.min(1000, timeoutMs) });
          return { value: enabled ? 'enabled' : 'disabled', matched: wantEnabled ? enabled : !enabled };
        }, timeoutMs);
        const word = wantEnabled ? 'enabled' : 'disabled';
        if (result.matched) return { ok: true, expected: word, actual: word };
        if (result.fatal) throw result.lastError;
        return failed('ASSERTION_FAILED', `Expected "${selector}" to be ${word} within ${timeoutMs} ms, but it was ${result.value ?? 'unknown'}.`, {
          expected: word,
          actual: result.value ?? 'unknown',
        });
      }

      case 'screenshot': {
        await ctx.emitScreenshot(step.fullPage === true, timeoutMs);
        return { ok: true, actual: step.fullPage === true ? 'full page screenshot captured' : 'viewport screenshot captured' };
      }

      default: {
        // TypeScript exhaustiveness guard. validateJourney rejects unknown actions.
        return failed('UNKNOWN', `Unsupported action "${String((step as { action?: unknown }).action)}".`);
      }
    }
  } catch (error) {
    const blockedDocument = step.action === 'navigate' && ctx.blockedDocs.size > 0;
    const info = classifyStepError(error, {
      ...baseClassify,
      ...(blockedDocument
        ? { blockedDocument: true, blockedReason: [...ctx.blockedDocs.values()][0] }
        : {}),
    });
    return { ok: false, error: info };
  }
}

/**
 * Run one journey in a fresh, isolated Chromium browser context.
 *
 * This function never throws for expected test failures; it returns an outcome
 * and reports every state change through hooks. Unexpected errors are caught and
 * returned as ERROR after cleanup.
 */
export async function runJourney(params: RunJourneyParams): Promise<RunJourneyResult> {
  const startedAt = new Date();
  const startedMs = Date.now();
  const deadline = startedMs + params.config.globalTimeoutMs;
  const hooks: RunHooks = params.hooks ?? {};
  const storage = params.storage;
  const config = params.config;
  const storagePrefix = params.storagePrefix ?? `executions/${params.executionId}`;

  const finish = (status: RunJourneyResult['status'], errorSummary: string | null, errorCategory: ErrorCategory | null, browserVersion: string | null): RunJourneyResult => {
    const finishedAt = new Date();
    return {
      status,
      startedAt,
      finishedAt,
      durationMs: finishedAt.getTime() - startedMs,
      browserVersion,
      errorSummary,
      errorCategory,
    };
  };

  // Defensive re-validation: the worker passes a parsed journey, but the engine
  // can also be called directly (CLI, tests) with untrusted input.
  const validated = validateJourney(params.journey);
  if (!validated.ok) {
    return finish('ERROR', `Invalid journey definition: ${formatValidationErrors(validated.errors)}`, 'UNKNOWN', null);
  }
  const journey = validated.journey;

  let baseUrl: string;
  try {
    baseUrl = journey.baseUrl ? new URL(journey.baseUrl, params.projectBaseUrl).toString() : params.projectBaseUrl;
  } catch {
    return finish('ERROR', `Invalid journey baseUrl "${journey.baseUrl}".`, 'UNKNOWN', null);
  }

  const policy: UrlPolicyOptions = {
    baseUrl: params.projectBaseUrl,
    allowedOrigins: config.allowedOrigins,
    allowLocalOrigins: params.allowLocalOrigins,
    ...(params.policyResolve ? { resolve: params.policyResolve } : {}),
  };

  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  let page: Page | null = null;
  let browserVersion: string | null = null;
  let outcome: RunJourneyResult['status'] = 'ERROR';
  let errorSummary: string | null = null;
  let errorCategory: ErrorCategory | null = null;

  let cancelled = false;
  let globalTimeoutHit = false;
  let timedOut = false;
  let stepRunning = false;
  let loopFinished = false;
  let hookError: unknown = null;
  let eventChain: Promise<void> = Promise.resolve();
  let cancelTimer: NodeJS.Timeout | null = null;
  let globalTimer: NodeJS.Timeout | null = null;
  const blockedDocs = new Map<string, string>();
  const policyBlockedUrls = new Set<string>();

  const contextRef = () => context;
  const enqueue = (task: () => Promise<void> | void): void => {
    eventChain = eventChain
      .then(async () => {
        await task();
      })
      .catch((error: unknown) => {
        if (hookError === null) hookError = error;
      });
  };

  globalTimer = setTimeout(() => {
    if (loopFinished) return;
    globalTimeoutHit = true;
    void contextRef()?.close().catch(() => undefined);
  }, config.globalTimeoutMs);

  cancelTimer = setInterval(() => {
    if (!stepRunning || cancelled) return;
    void Promise.resolve()
      .then(async () => {
        if (!hooks.isCancelled) return false;
        return await hooks.isCancelled();
      })
      .then((value) => {
        if (value && !cancelled) {
          cancelled = true;
          void contextRef()?.close().catch(() => undefined);
        }
      })
      .catch(() => undefined);
  }, 250);

  const uploadScreenshot = async (
    targetPage: Page,
    stepKey: string | null,
    evidenceType: EvidenceType,
    fullPage: boolean,
    timeoutMs: number,
  ): Promise<void> => {
    const buffer = await targetPage.screenshot({ fullPage, type: 'png', timeout: timeoutMs, caret: 'hide' });
    const size = pngSize(buffer);
    const safeKey = (stepKey ?? 'final').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40) || 'step';
    const storagePath = `${storagePrefix}/${Date.now()}-${safeKey}-${evidenceType.toLowerCase()}-${randomUUID().slice(0, 8)}.png`;
    await storage.put(storagePath, buffer, 'image/png');
    const metadata = size ? JSON.stringify({ width: size.width, height: size.height, fullPage }) : null;
    await hooks.onEvidence?.({
      stepKey,
      evidenceType,
      storagePath,
      mimeType: 'image/png',
      metadata,
      createdAt: new Date(),
    });
  };

  try {
    const launchArgs = ['--disable-dev-shm-usage'];
    if (process.env.TRACEZERO_NO_SANDBOX === 'true') launchArgs.push('--no-sandbox');
    if (process.env.TRACEZERO_DISABLE_GPU !== 'false') launchArgs.push('--disable-gpu');
    browser = await chromium.launch({
      headless: true,
      args: launchArgs,
      ...(params.chromiumExecutablePath ? { executablePath: params.chromiumExecutablePath } : {}),
      ...(params.launchOptions ?? {}),
    });
    browserVersion = browser.version();
    await hooks.onStarted?.({ startedAt, browserVersion });

    context = await browser.newContext({
      viewport: config.viewport,
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
    });
    context.setDefaultTimeout(config.stepTimeoutMs);
    context.setDefaultNavigationTimeout(config.stepTimeoutMs);

    await context.route('**/*', async (route) => {
      const request = route.request();
      const decision = await authorizeUrl(request.url(), policy);
      if (decision.allowed) {
        await route.continue().catch(() => undefined);
        return;
      }
      const reason = decision.reason ?? 'Blocked by URL policy.';
      const isDocument = request.resourceType() === 'document';
      if (isDocument) blockedDocs.set(request.url(), reason);
      if (!policyBlockedUrls.has(request.url())) {
        policyBlockedUrls.add(request.url());
        const record: NetworkRecord = {
          url: request.url(),
          method: request.method(),
          statusCode: null,
          failureReason: `Blocked by URL policy: ${reason}`,
          resourceType: request.resourceType(),
          createdAt: new Date(),
        };
        enqueue(() => hooks.onNetwork?.(record));
      }
      await route.abort('blockedbyclient').catch(() => undefined);
    });

    page = await context.newPage();

    page.on('console', (message) => {
      const location = message.location();
      const loc = location.url ? `${location.url}:${location.lineNumber}:${location.columnNumber}` : null;
      const record: ConsoleRecord = {
        level: message.type(),
        message: message.text().slice(0, 2000),
        location: loc,
        createdAt: new Date(),
      };
      enqueue(() => hooks.onConsole?.(record));
    });
    page.on('pageerror', (error) => {
      const record: ConsoleRecord = {
        level: 'error',
        message: `Uncaught page error: ${error.message}`.slice(0, 2000),
        location: null,
        createdAt: new Date(),
      };
      enqueue(() => hooks.onConsole?.(record));
    });
    page.on('requestfailed', (request) => {
      if (policyBlockedUrls.has(request.url())) return;
      const record: NetworkRecord = {
        url: request.url(),
        method: request.method(),
        statusCode: null,
        failureReason: request.failure()?.errorText ?? 'Request failed',
        resourceType: request.resourceType(),
        createdAt: new Date(),
      };
      enqueue(() => hooks.onNetwork?.(record));
    });
    page.on('response', (response) => {
      if (response.status() < 400) return;
      const request = response.request();
      const record: NetworkRecord = {
        url: response.url(),
        method: request.method(),
        statusCode: response.status(),
        failureReason: null,
        resourceType: request.resourceType(),
        createdAt: new Date(),
      };
      enqueue(() => hooks.onNetwork?.(record));
    });

    const steps = journey.steps;
    const requestedStart = Number.isFinite(params.startAtStepIndex) ? Math.floor(params.startAtStepIndex as number) : 0;
    const startAt = Math.max(0, Math.min(requestedStart, steps.length));

    const skipRecord = (index: number, note: string): StepFinishedRecord => {
      const step = steps[index];
      return {
        stepIndex: index,
        stepKey: step.id,
        actionType: step.action,
        label: step.label ?? null,
        status: 'SKIPPED',
        duration: null,
        target: describeStepTarget(step) || null,
        expected: null,
        actual: null,
        errorMessage: null,
        errorCategory: null,
        startedAt: null,
        finishedAt: null,
        note,
      };
    };

    for (let i = 0; i < startAt; i += 1) {
      await hooks.onStepFinished?.(skipRecord(i, `Skipped: execution started at step ${startAt + 1}.`));
    }

    let stopRequested = false;
    let failedStepIndex: number | null = null;
    let firstFailure: { index: number; action: string; category: ErrorCategory; message: string } | null = null;

    for (let i = startAt; i < steps.length; i += 1) {
      const step = steps[i];
      const targetText = describeStepTarget(step) || null;
      const expectedText = describeStepExpectation(step) ?? null;

      if (stopRequested) {
        await hooks.onStepFinished?.(
          skipRecord(i, `Skipped after step ${(failedStepIndex ?? i - 1) + 1} failed (failure policy: stop).`),
        );
        continue;
      }

      if (!cancelled && hooks.isCancelled) {
        try {
          if (await hooks.isCancelled()) cancelled = true;
        } catch {
          // A failed cancellation poll must not abort the run.
        }
      }
      if (cancelled) {
        await hooks.onStepFinished?.(skipRecord(i, 'Skipped: execution was cancelled.'));
        continue;
      }

      const remaining = deadline - Date.now();
      if (remaining <= 0 || globalTimeoutHit) {
        timedOut = true;
        await hooks.onStepFinished?.(
          skipRecord(i, `Skipped: execution exceeded the global timeout of ${config.globalTimeoutMs} ms.`),
        );
        continue;
      }

      // The step timeout can never exceed the remaining global budget. When the
      // budget is what cuts a step short, the run must be reported as TIMED_OUT
      // even if the step's own wait rejected a moment before the global timer.
      const requestedStepTimeout = step.timeoutMs ?? config.stepTimeoutMs;
      const clippedByGlobal = requestedStepTimeout > remaining;
      const stepTimeout = Math.max(100, Math.min(requestedStepTimeout, remaining));
      const stepStartedAt = new Date();
      await hooks.onStepStarted?.({ stepIndex: i, stepKey: step.id, actionType: step.action, startedAt: stepStartedAt });

      const currentPage = page;
      const stepContext: StepContext = {
        page: currentPage,
        step,
        timeoutMs: stepTimeout,
        baseUrl,
        policy,
        blockedDocs,
        emitScreenshot: async (fullPage, timeout) => {
          await uploadScreenshot(currentPage, step.id, 'STEP_SCREENSHOT', fullPage, timeout);
        },
      };

      const maxAttempts = isAssertionAction(step.action) ? 1 : 1 + (step.retries ?? config.retries);
      let attempt: AttemptOutcome | null = null;
      stepRunning = true;
      try {
        for (let n = 0; n < maxAttempts; n += 1) {
          attempt = await executeStep(stepContext);
          if (attempt.ok) break;
          if (cancelled || globalTimeoutHit) break;
          if (n + 1 < maxAttempts) await sleep(300);
        }
      } finally {
        stepRunning = false;
      }

      const finishedAt = new Date();
      const duration = finishedAt.getTime() - stepStartedAt.getTime();

      if (!cancelled && hooks.isCancelled) {
        try {
          if (await hooks.isCancelled()) cancelled = true;
        } catch {
          // Ignore polling failure.
        }
      }

      let status: StepFinishedRecord['status'] = 'FAILED';
      let errorMsg: string | null = null;
      let errorCat: ErrorCategory | null = null;
      let note: string | null = null;

      const hitGlobalDeadline =
        !attempt?.ok &&
        (globalTimeoutHit ||
          Date.now() >= deadline ||
          (clippedByGlobal && duration >= stepTimeout - 100));
      if (hitGlobalDeadline) timedOut = true;

      if (cancelled) {
        status = 'FAILED';
        errorCat = 'CANCELLED';
        errorMsg = 'Execution was cancelled while this step was running.';
      } else if (hitGlobalDeadline) {
        status = 'FAILED';
        errorCat = 'TIMEOUT';
        errorMsg = `Execution exceeded the global timeout of ${config.globalTimeoutMs} ms during this step.`;
      } else if (attempt?.ok) {
        status = 'PASSED';
      } else {
        status = 'FAILED';
        errorCat = attempt?.error?.category ?? 'UNKNOWN';
        errorMsg = attempt?.error?.message ?? 'Step failed for an unknown reason.';
      }

      // Evidence for failed and per-step screenshot policies. Screenshot steps
      // already captured their own evidence inside executeStep.
      if (status === 'FAILED' && config.screenshotPolicy !== 'none' && !currentPage.isClosed()) {
        try {
          await uploadScreenshot(currentPage, step.id, 'FAILURE_SCREENSHOT', false, 4000);
        } catch (error) {
          process.stderr.write(`[tracezero] failure screenshot skipped for step ${step.id}: ${errorMessage(error)}\n`);
        }
      } else if (
        status === 'PASSED' &&
        config.screenshotPolicy === 'every-step' &&
        step.action !== 'screenshot' &&
        !currentPage.isClosed()
      ) {
        try {
          await uploadScreenshot(currentPage, step.id, 'STEP_SCREENSHOT', false, 4000);
        } catch (error) {
          process.stderr.write(`[tracezero] step screenshot skipped for step ${step.id}: ${errorMessage(error)}\n`);
        }
      }

      if (status === 'FAILED' && errorCat !== 'CANCELLED' && !firstFailure) {
        firstFailure = {
          index: i,
          action: step.action,
          category: errorCat ?? 'UNKNOWN',
          message: errorMsg ?? 'Step failed.',
        };
      }
      if (status === 'FAILED' && errorCat !== 'CANCELLED' && config.failurePolicy === 'stop' && failedStepIndex === null) {
        failedStepIndex = i;
        stopRequested = true;
      }

      const record: StepFinishedRecord = {
        stepIndex: i,
        stepKey: step.id,
        actionType: step.action,
        label: step.label ?? null,
        status,
        duration,
        target: targetText,
        expected: attempt?.expected ?? expectedText,
        actual: attempt?.actual ?? null,
        errorMessage: errorMsg,
        errorCategory: errorCat,
        startedAt: stepStartedAt,
        finishedAt,
        note,
      };
      await hooks.onStepFinished?.(record);
    }

    // Final evidence capture (execution-level, not tied to a step).
    if (!cancelled && !globalTimeoutHit && !timedOut && config.screenshotPolicy !== 'none' && page && !page.isClosed()) {
      try {
        await uploadScreenshot(page, null, 'FINAL_SCREENSHOT', true, 5000);
      } catch (error) {
        process.stderr.write(`[tracezero] final screenshot skipped: ${errorMessage(error)}\n`);
      }
    }

    loopFinished = true;

    if (cancelled) {
      outcome = 'CANCELLED';
      errorCategory = 'CANCELLED';
      errorSummary = 'Execution was cancelled.';
    } else if (globalTimeoutHit || timedOut) {
      outcome = 'TIMED_OUT';
      errorCategory = 'TIMEOUT';
      errorSummary = `Execution exceeded the global timeout of ${config.globalTimeoutMs} ms.`;
    } else if (firstFailure) {
      outcome = 'FAILED';
      errorCategory = firstFailure.category;
      errorSummary = `Step ${firstFailure.index + 1} (${firstFailure.action}) failed: ${firstFailure.message}`;
    } else {
      outcome = 'PASSED';
      errorSummary = null;
      errorCategory = null;
    }
  } catch (error) {
    outcome = 'ERROR';
    errorCategory = isClosedError(error) && (globalTimeoutHit || timedOut) ? 'TIMEOUT' : 'BROWSER_ERROR';
    errorSummary = `Execution could not complete: ${errorMessage(error).slice(0, 1000)}`;
    if (globalTimeoutHit || timedOut) {
      outcome = 'TIMED_OUT';
      errorCategory = 'TIMEOUT';
      errorSummary = `Execution exceeded the global timeout of ${config.globalTimeoutMs} ms.`;
    } else if (cancelled) {
      outcome = 'CANCELLED';
      errorCategory = 'CANCELLED';
      errorSummary = 'Execution was cancelled.';
    } else if (/EHOSTUNREACH|ENOTFOUND|EAI_AGAIN|socket hang up/i.test(errorMessage(error))) {
      // DNS or network errors while validating subresource requests are not
      // browser failures of the application under test; keep them as ERROR.
      errorCategory = 'POLICY_VIOLATION';
    }
  } finally {
    loopFinished = true;
    if (globalTimer) clearTimeout(globalTimer);
    if (cancelTimer) clearInterval(cancelTimer);
    if (context) {
      await context.close().catch(() => undefined);
    }
    if (browser) {
      await browser.close().catch(() => undefined);
    }
    // Flush console/network persistence and surface persistence failures.
    await eventChain;
  }

  if (hookError !== null) {
    return finish(
      'ERROR',
      `Could not persist execution events: ${errorMessage(hookError).slice(0, 800)}`,
      'INTERNAL_ERROR',
      browserVersion,
    );
  }

  return finish(outcome, errorSummary, errorCategory, browserVersion);
}
