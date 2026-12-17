import { createServer, type Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveExecutionConfig, type ExecutionConfig, type JourneyDefinition } from '@tracezero/journey-schema';
import { runJourney } from './engine';
import { LocalEvidenceStorage } from './storage';
import type { EvidenceUpload, StepFinishedRecord } from './types';

const FIXTURE_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>TRACEZERO engine fixture</title></head>
<body>
  <h1 id="title">Engine fixture</h1>
  <label for="name">Name</label>
  <input id="name" />
  <button id="greet" type="button">Greet</button>
  <p id="greeting" aria-live="polite"></p>
  <p id="done" hidden>Done</p>
  <div id="slow-area"></div>
  <script>
    console.log('fixture ready');
    fetch('/missing.json').catch(function () {});
    document.getElementById('greet').addEventListener('click', function () {
      var value = document.getElementById('name').value;
      document.getElementById('greeting').textContent = 'Hello ' + value;
      document.getElementById('done').hidden = false;
      setTimeout(function () {
        var el = document.getElementById('late');
        if (!el) {
          el = document.createElement('p');
          el.id = 'late';
          el.textContent = 'Loaded late';
          document.getElementById('slow-area').appendChild(el);
        }
      }, 300);
    });
  </script>
</body>
</html>`;

let server: Server;
let baseUrl: string;
let evidenceRoot: string;
let storage: LocalEvidenceStorage;

function journey(steps: JourneyDefinition['steps']): JourneyDefinition {
  return { version: 1, name: 'Engine test journey', description: 'Local fixture', steps };
}

function config(overrides: Record<string, unknown> = {}): ExecutionConfig {
  return resolveExecutionConfig(baseUrl, JSON.stringify({ stepTimeoutMs: 1500, screenshotPolicy: 'failure', ...overrides }));
}

const localResolve = async () => ['127.0.0.1'];

function collect() {
  const steps: StepFinishedRecord[] = [];
  const evidence: EvidenceUpload[] = [];
  const consoleMessages: string[] = [];
  const network: Array<{ url: string; statusCode: number | null; failureReason: string | null }> = [];
  return {
    steps,
    evidence,
    consoleMessages,
    network,
    hooks: {
      onStepFinished: (record: StepFinishedRecord) => {
        steps.push(record);
      },
      onEvidence: (item: EvidenceUpload) => {
        evidence.push(item);
      },
      onConsole: (event: { message: string }) => {
        consoleMessages.push(event.message);
      },
      onNetwork: (event: { url: string; statusCode: number | null; failureReason: string | null }) => {
        network.push({ url: event.url, statusCode: event.statusCode, failureReason: event.failureReason });
      },
    },
  };
}

beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === '/missing.json') {
      response.writeHead(404, { 'Content-Type': 'application/json' });
      response.end('{"error":"not found"}');
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(FIXTURE_HTML);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Fixture server did not bind to a port.');
  baseUrl = `http://127.0.0.1:${address.port}`;
  evidenceRoot = await mkdtemp(join(tmpdir(), 'tracezero-engine-test-'));
  storage = new LocalEvidenceStorage(evidenceRoot);
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(evidenceRoot, { recursive: true, force: true });
});

describe('runJourney (real Chromium against a local fixture)', () => {
  it('passes a real form flow, captures step evidence, console events and failed requests', async () => {
    const run = collect();
    const result = await runJourney({
      executionId: 'engine-pass',
      journey: journey([
        { id: 'open', action: 'navigate', url: '/' },
        { id: 'fill-name', action: 'fill', selector: '#name', value: 'Ada' },
        { id: 'click-greet', action: 'click', selector: '#greet' },
        { id: 'greeting', action: 'assertText', selector: '#greeting', expectedText: 'Hello Ada' },
        { id: 'done-visible', action: 'assertVisible', selector: '#done', timeoutMs: 1000 },
        { id: 'late-wait', action: 'wait', selector: '#late', timeoutMs: 3000 },
        { id: 'shot', action: 'screenshot', fullPage: false },
      ]),
      projectBaseUrl: baseUrl,
      config: config(),
      storage,
      hooks: run.hooks,
      allowLocalOrigins: true,
      policyResolve: localResolve,
    });

    expect(result.status).toBe('PASSED');
    expect(result.errorSummary).toBeNull();
    expect(result.browserVersion).toBeTruthy();
    expect(run.steps.map((step) => step.status)).toEqual(['PASSED', 'PASSED', 'PASSED', 'PASSED', 'PASSED', 'PASSED', 'PASSED']);
    expect(run.steps[3].actual).toBe('Hello Ada');
    expect(run.steps[3].expected).toBe('contains: Hello Ada');

    const stepShot = run.evidence.find((item) => item.evidenceType === 'STEP_SCREENSHOT');
    expect(stepShot).toBeDefined();
    expect(stepShot?.stepKey).toBe('shot');
    expect(stepShot?.mimeType).toBe('image/png');
    const stored = await storage.get(stepShot!.storagePath);
    expect(stored?.data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    const metadata = JSON.parse(stepShot!.metadata ?? '{}') as { width: number; height: number };
    expect(metadata.width).toBe(1280);
    expect(metadata.height).toBe(800);
    // Final screenshot is also captured under the default failure policy.
    expect(run.evidence.some((item) => item.evidenceType === 'FINAL_SCREENSHOT')).toBe(true);

    expect(run.consoleMessages.some((message) => message.includes('fixture ready'))).toBe(true);
    expect(run.network.some((event) => event.url.endsWith('/missing.json') && event.statusCode === 404)).toBe(true);
  });

  it('fails an incorrect assertion with ASSERTION_FAILED, expected/actual values and a failure screenshot', async () => {
    const run = collect();
    const result = await runJourney({
      executionId: 'engine-assert',
      journey: journey([
        { id: 'open', action: 'navigate', url: '/' },
        { id: 'fill-name', action: 'fill', selector: '#name', value: 'Ada' },
        { id: 'click-greet', action: 'click', selector: '#greet' },
        { id: 'greeting', action: 'assertText', selector: '#greeting', expectedText: 'Hello Bob', timeoutMs: 600 },
        { id: 'after', action: 'assertVisible', selector: '#done' },
      ]),
      projectBaseUrl: baseUrl,
      config: config(),
      storage,
      hooks: run.hooks,
      allowLocalOrigins: true,
      policyResolve: localResolve,
    });

    expect(result.status).toBe('FAILED');
    expect(result.errorCategory).toBe('ASSERTION_FAILED');
    expect(result.errorSummary).toContain('Step 4 (assertText) failed');
    const failed = run.steps[3];
    expect(failed.status).toBe('FAILED');
    expect(failed.errorCategory).toBe('ASSERTION_FAILED');
    expect(failed.expected).toBe('contains: Hello Bob');
    expect(failed.actual).toBe('Hello Ada');
    expect(failed.errorMessage).toContain('"Hello Ada"');
    // Failure policy "stop": the remaining step is recorded as SKIPPED, not executed.
    expect(run.steps[4].status).toBe('SKIPPED');
    expect(run.steps[4].note).toContain('Skipped after step 4 failed');
    const failureShot = run.evidence.find((item) => item.evidenceType === 'FAILURE_SCREENSHOT');
    expect(failureShot?.stepKey).toBe('greeting');
    const stored = await storage.get(failureShot!.storagePath);
    expect(stored?.data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  });

  it('reports a missing element as ELEMENT_NOT_FOUND', async () => {
    const run = collect();
    const result = await runJourney({
      executionId: 'engine-missing',
      journey: journey([
        { id: 'open', action: 'navigate', url: '/' },
        { id: 'click-missing', action: 'click', selector: '#does-not-exist', timeoutMs: 500 },
      ]),
      projectBaseUrl: baseUrl,
      config: config({ screenshotPolicy: 'failure' }),
      storage,
      hooks: run.hooks,
      allowLocalOrigins: true,
      policyResolve: localResolve,
    });
    expect(result.status).toBe('FAILED');
    expect(result.errorCategory).toBe('ELEMENT_NOT_FOUND');
    expect(run.steps[1].errorCategory).toBe('ELEMENT_NOT_FOUND');
    expect(run.steps[1].errorMessage).toMatch(/does not exist|not found|waiting for/i);
  });

  it('blocks navigation outside the allowed origins before the browser leaves', async () => {
    const run = collect();
    const result = await runJourney({
      executionId: 'engine-policy',
      journey: journey([{ id: 'evil', action: 'navigate', url: 'https://evil.example.test/phish' }]),
      projectBaseUrl: baseUrl,
      config: config(),
      storage,
      hooks: run.hooks,
      allowLocalOrigins: true,
      policyResolve: localResolve,
    });
    expect(result.status).toBe('FAILED');
    expect(result.errorCategory).toBe('POLICY_VIOLATION');
    expect(result.errorSummary).toContain('not in the project');
    expect(run.steps[0].errorCategory).toBe('POLICY_VIOLATION');
  });

  it('cancels a running execution when the cancellation flag is set', async () => {
    const run = collect();
    const result = await runJourney({
      executionId: 'engine-cancel',
      journey: journey([
        { id: 'open', action: 'navigate', url: '/' },
        { id: 'fill-name', action: 'fill', selector: '#name', value: 'Ada' },
        { id: 'long-wait', action: 'wait', selector: '#never-appears', timeoutMs: 20_000 },
        { id: 'never', action: 'assertVisible', selector: '#done' },
      ]),
      projectBaseUrl: baseUrl,
      config: config({ screenshotPolicy: 'none', stepTimeoutMs: 20_000 }),
      storage,
      hooks: {
        ...run.hooks,
        isCancelled: () => run.steps.length >= 2,
      },
      allowLocalOrigins: true,
      policyResolve: localResolve,
    });
    expect(result.status).toBe('CANCELLED');
    expect(result.errorCategory).toBe('CANCELLED');
    expect(run.steps[2].status === 'SKIPPED' || run.steps[2].errorCategory === 'CANCELLED').toBe(true);
    expect(run.steps[3].status).toBe('SKIPPED');
    expect(run.evidence).toHaveLength(0);
  });

  it('times out an execution that exceeds the global timeout', async () => {
    const run = collect();
    const result = await runJourney({
      executionId: 'engine-timeout',
      journey: journey([
        { id: 'open', action: 'navigate', url: '/' },
        { id: 'long-wait', action: 'wait', selector: '#never-appears', timeoutMs: 30_000 },
      ]),
      projectBaseUrl: baseUrl,
      config: config({ screenshotPolicy: 'none', stepTimeoutMs: 30_000, globalTimeoutMs: 5000 }),
      storage,
      hooks: run.hooks,
      allowLocalOrigins: true,
      policyResolve: localResolve,
    });
    expect(result.status).toBe('TIMED_OUT');
    expect(result.errorCategory).toBe('TIMEOUT');
    expect(result.errorSummary).toContain('global timeout');
    expect(run.steps[1].status).toBe('FAILED');
    expect(run.steps[1].errorCategory).toBe('TIMEOUT');
  });
});
