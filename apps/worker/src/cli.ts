import './env';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, extname, resolve } from 'node:path';
import {
  LocalEvidenceStorage,
  runJourney,
  type ConsoleRecord,
  type EvidenceUpload,
  type NetworkRecord,
  type StepFinishedRecord,
} from '@tracezero/execution-engine';
import {
  executionConfigSchema,
  normalizeOrigin,
  parseHttpUrl,
  validateJourney,
  type JourneyDefinition,
} from '@tracezero/journey-schema';
import { buildReport, renderHtmlReport } from '@tracezero/reporting';
import { createEventBudget, resolveEventLimit } from './event-limits';

/**
 * Standalone journey runner for CI and local verification.
 *
 * Usage:
 *   npm run verify -- --journeys examples/journeys/add-to-cart.json,examples/journeys/complete-checkout.json \
 *     --base-url http://127.0.0.1:3001 --out verify-artifacts
 *
 * It uses the same execution engine as the worker but needs no database or
 * dashboard. Reports, screenshots and a summary are written to --out. The
 * process exits with code 1 when any selected journey does not pass.
 */

interface CliOptions {
  journeys: string[];
  baseUrl: string;
  extraOrigins: string[];
  outDir: string;
  screenshotPolicy: 'failure' | 'every-step' | 'none';
  globalTimeoutMs: number;
  stepTimeoutMs: number;
  projectName: string;
  viewport: { width: number; height: number };
  allowLocalOrigins: boolean;
}

function parseArgs(argv: string[]): CliOptions | { error: string } {
  const options: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) return { error: `Unexpected argument "${arg}".` };
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      options[key] = 'true';
    } else {
      options[key] = next;
      i += 1;
    }
  }
  const journeys = (options.journeys ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (journeys.length === 0) {
    return { error: 'Pass at least one journey file with --journeys file1.json,file2.json' };
  }
  const baseUrl = options['base-url'] ?? 'http://127.0.0.1:3001';
  const parsedBase = parseHttpUrl(baseUrl);
  if (parsedBase.error) return { error: `Invalid --base-url: ${parsedBase.error.reason}` };

  const screenshotPolicyRaw = options['screenshot-policy'] ?? 'every-step';
  if (!['failure', 'every-step', 'none'].includes(screenshotPolicyRaw)) {
    return { error: '--screenshot-policy must be failure, every-step or none.' };
  }
  const globalTimeoutMs = Number(options['global-timeout'] ?? 60_000);
  const stepTimeoutMs = Number(options['step-timeout'] ?? 10_000);
  if (!Number.isFinite(globalTimeoutMs) || !Number.isFinite(stepTimeoutMs)) {
    return { error: '--global-timeout and --step-timeout must be numbers (milliseconds).' };
  }
  const width = Number(options['viewport-width'] ?? 1280);
  const height = Number(options['viewport-height'] ?? 800);
  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    return { error: '--viewport-width and --viewport-height must be whole numbers.' };
  }
  return {
    journeys,
    baseUrl,
    extraOrigins: (options['allow-origin'] ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
    outDir: options.out ?? 'verify-artifacts',
    screenshotPolicy: screenshotPolicyRaw as CliOptions['screenshotPolicy'],
    globalTimeoutMs,
    stepTimeoutMs,
    projectName: options['project-name'] ?? 'TRACEZERO verification',
    viewport: { width, height },
    allowLocalOrigins: options['allow-local'] !== 'false',
  };
}

interface JourneyRunSummary {
  file: string;
  name: string;
  status: string;
  exitOk: boolean;
  durationMs: number;
  errorSummary: string | null;
  reportJson: string | null;
  reportHtml: string | null;
  passedSteps: number;
  failedSteps: number;
  skippedSteps: number;
  screenshots: number;
}

function safeSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'journey';
}

async function main(): Promise<number> {
  const parsed = parseArgs(process.argv.slice(2));
  if ('error' in parsed) {
    console.error(`[verify] ${parsed.error}`);
    console.error(
      'Example: npm run verify -- --journeys examples/journeys/homepage-navigation.json --base-url http://127.0.0.1:3001 --out verify-artifacts',
    );
    return 2;
  }
  const opts = parsed;
  const outDir = resolve(process.cwd(), opts.outDir);
  const reportsDir = resolve(outDir, 'reports');
  await mkdir(reportsDir, { recursive: true });
  const storage = new LocalEvidenceStorage(outDir);
  const baseOrigin = normalizeOrigin(opts.baseUrl);

  console.log(`[verify] base URL: ${opts.baseUrl}`);
  console.log(`[verify] artifacts: ${outDir}`);

  const summaries: JourneyRunSummary[] = [];
  let index = 0;

  for (const journeyArg of opts.journeys) {
    index += 1;
    const filePath = resolve(process.cwd(), journeyArg);
    const fileLabel = basename(filePath);
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(filePath, 'utf8')) as unknown;
    } catch (error) {
      console.error(`[verify] could not read ${journeyArg}: ${error instanceof Error ? error.message : String(error)}`);
      summaries.push({
        file: journeyArg,
        name: fileLabel,
        status: 'INVALID',
        exitOk: false,
        durationMs: 0,
        errorSummary: 'Journey file could not be read as JSON.',
        reportJson: null,
        reportHtml: null,
        passedSteps: 0,
        failedSteps: 0,
        skippedSteps: 0,
        screenshots: 0,
      });
      continue;
    }

    const validation = validateJourney(raw);
    if (!validation.ok) {
      const message = validation.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
      console.error(`[verify] ${fileLabel} is invalid: ${message}`);
      summaries.push({
        file: journeyArg,
        name: typeof raw === 'object' && raw && 'name' in raw ? String((raw as { name: unknown }).name) : fileLabel,
        status: 'INVALID',
        exitOk: false,
        durationMs: 0,
        errorSummary: message,
        reportJson: null,
        reportHtml: null,
        passedSteps: 0,
        failedSteps: 0,
        skippedSteps: 0,
        screenshots: 0,
      });
      continue;
    }

    const journey: JourneyDefinition = validation.journey;
    const slug = `${String(index).padStart(2, '0')}-${safeSlug(journey.name)}`;
    const executionId = `cli-${slug}`;
    const config = executionConfigSchema.parse({
      browser: 'chromium',
      viewport: opts.viewport,
      globalTimeoutMs: opts.globalTimeoutMs,
      stepTimeoutMs: opts.stepTimeoutMs,
      retries: 0,
      failurePolicy: 'stop',
      screenshotPolicy: opts.screenshotPolicy,
      visualThreshold: 0.5,
      allowedOrigins: [baseOrigin, ...opts.extraOrigins.map((origin) => normalizeOrigin(origin))],
      maskRegions: [],
    });

    const stepRecords = new Map<number, StepFinishedRecord>();
    const evidence: EvidenceUpload[] = [];
    const consoleEvents: ConsoleRecord[] = [];
    const networkEvents: NetworkRecord[] = [];
    const consoleBudget = createEventBudget(resolveEventLimit(process.env.TRACEZERO_VERIFY_MAX_CONSOLE_EVENTS));
    const networkBudget = createEventBudget(resolveEventLimit(process.env.TRACEZERO_VERIFY_MAX_NETWORK_EVENTS));

    const result = await runJourney({
      executionId,
      journey,
      projectBaseUrl: opts.baseUrl,
      config,
      storage,
      allowLocalOrigins: opts.allowLocalOrigins,
      storagePrefix: `evidence/${slug}`,
      hooks: {
        onStepFinished: (record) => {
          stepRecords.set(record.stepIndex, record);
        },
        onEvidence: (item) => {
          evidence.push(item);
        },
        onConsole: (event) => {
          if (consoleBudget.tryStore()) consoleEvents.push(event);
        },
        onNetwork: (event) => {
          if (networkBudget.tryStore()) networkEvents.push(event);
        },
      },
    });

    // Record any step that never finished (e.g. browser launch failure) as SKIPPED.
    journey.steps.forEach((step, stepIndex) => {
      if (!stepRecords.has(stepIndex)) {
        stepRecords.set(stepIndex, {
          stepIndex,
          stepKey: step.id,
          actionType: step.action,
          label: step.label ?? null,
          status: 'SKIPPED',
          duration: null,
          target: null,
          expected: null,
          actual: null,
          errorMessage: null,
          errorCategory: null,
          startedAt: null,
          finishedAt: null,
          note: `Skipped: execution ended with status ${result.status}.`,
        });
      }
    });
    const orderedSteps = [...stepRecords.values()].sort((a, b) => a.stepIndex - b.stepIndex);

    const stepIdByKey = new Map(orderedSteps.map((step) => [step.stepKey, `step-${step.stepIndex}`]));
    const evidenceRows = evidence.map((item, evidenceIndex) => ({
      id: `ev-${evidenceIndex + 1}`,
      executionId,
      stepId: item.stepKey ? stepIdByKey.get(item.stepKey) ?? null : null,
      stepKey: item.stepKey,
      evidenceType: item.evidenceType,
      mimeType: item.mimeType,
      createdAt: item.createdAt,
      storagePath: item.storagePath,
    }));

    const report = buildReport({
      appUrl: '',
      execution: {
        id: executionId,
        status: result.status,
        triggerType: 'CI',
        browser: config.browser,
        browserVersion: result.browserVersion,
        errorSummary: result.errorSummary,
        errorCategory: result.errorCategory,
        startedAt: result.startedAt,
        finishedAt: result.finishedAt,
        duration: result.durationMs,
        createdAt: result.startedAt,
        config,
      },
      project: { id: 'cli', name: opts.projectName, baseUrl: opts.baseUrl, isDemo: false },
      journey: { id: 'cli', name: journey.name, description: journey.description ?? '', intentionalFailure: false },
      steps: orderedSteps.map((step, stepIndex) => ({
        id: `step-${stepIndex}`,
        stepIndex: step.stepIndex,
        stepKey: step.stepKey,
        actionType: step.actionType,
        status: step.status,
        duration: step.duration,
        target: step.target,
        expected: step.expected,
        actual: step.actual,
        errorMessage: step.errorMessage,
        errorCategory: step.errorCategory,
        startedAt: step.startedAt,
        finishedAt: step.finishedAt,
        note: step.note,
        label: step.label,
      })),
      evidence: evidenceRows,
      consoleEvents,
      networkEvents,
      comparisons: [],
      urls: {
        evidence: (id) => {
          const row = evidenceRows.find((item) => item.id === id);
          const relative = row ? `../${row.storagePath}` : '';
          return { viewUrl: relative, downloadUrl: relative };
        },
      },
    });

    const reportJsonPath = resolve(reportsDir, `${slug}.json`);
    const reportHtmlPath = resolve(reportsDir, `${slug}.html`);
    await writeFile(reportJsonPath, JSON.stringify(report, null, 2), 'utf8');
    await writeFile(reportHtmlPath, renderHtmlReport(report), 'utf8');

    const screenshots = evidence.filter((item) => item.mimeType === 'image/png').length;
    const summary: JourneyRunSummary = {
      file: journeyArg,
      name: journey.name,
      status: result.status,
      exitOk: result.status === 'PASSED',
      durationMs: result.durationMs,
      errorSummary: result.errorSummary,
      reportJson: `reports/${slug}.json`,
      reportHtml: `reports/${slug}.html`,
      passedSteps: orderedSteps.filter((s) => s.status === 'PASSED').length,
      failedSteps: orderedSteps.filter((s) => s.status === 'FAILED').length,
      skippedSteps: orderedSteps.filter((s) => s.status === 'SKIPPED').length,
      screenshots,
    };
    summaries.push(summary);

    console.log(
      `[verify] ${result.status.padEnd(9)} ${journey.name} — ${summary.passedSteps} passed, ${summary.failedSteps} failed, ${summary.skippedSteps} skipped, ${screenshots} screenshot(s), ${result.durationMs} ms`,
    );
    if (result.errorSummary) console.log(`[verify]           ${result.errorSummary}`);
    if (consoleEvents.some((e) => e.level === 'error')) {
      console.log(`[verify]           console errors: ${consoleEvents.filter((e) => e.level === 'error').length}`);
    }
    if (networkEvents.length > 0) {
      console.log(`[verify]           network events: ${networkEvents.length}`);
    }
    if (consoleBudget.dropped > 0 || networkBudget.dropped > 0) {
      console.log(
        `[verify]           event cap reached: dropped ${consoleBudget.dropped} console and ${networkBudget.dropped} network event(s) (limits ${consoleBudget.limit}/${networkBudget.limit}).`,
      );
    }
  }

  const failed = summaries.filter((item) => !item.exitOk);
  const summaryPath = resolve(outDir, 'summary.json');
  await writeFile(
    summaryPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        baseUrl: opts.baseUrl,
        total: summaries.length,
        passed: summaries.filter((s) => s.status === 'PASSED').length,
        failed: failed.length,
        journeys: summaries,
      },
      null,
      2,
    ),
    'utf8',
  );
  console.log(`[verify] summary: ${summaryPath}`);
  console.log(`[verify] ${summaries.length - failed.length}/${summaries.length} journeys passed.`);
  return failed.length === 0 ? 0 : 1;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error('[verify] fatal error:', error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  });
