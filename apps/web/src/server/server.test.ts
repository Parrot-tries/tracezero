import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { prisma } from '@tracezero/database';
import { resolveExecutionConfig, serializeExecutionConfig } from '@tracezero/journey-schema';
import { renderHtmlReport } from '@tracezero/reporting';
import { hashImage } from '@tracezero/visual-diff';
import { getOwnedEvidence, getOwnedExecution, getOwnedJourney, getOwnedProject } from './access';
import { ApiError } from './http';
import { loadExecutionReport } from './reports';
import { getExecutionDetailForUser, listExecutionsForUser, listProjectsForUser } from './queries';
import { getStorage } from './storage';
import { compareExecutionWithBaselines } from './visual';

function png(width: number, height: number, rgba: [number, number, number, number]): Buffer {
  const image = new PNG({ width, height });
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = rgba[0];
    image.data[i + 1] = rgba[1];
    image.data[i + 2] = rgba[2];
    image.data[i + 3] = rgba[3];
  }
  return PNG.sync.write(image);
}

async function expectNotFound(promise: Promise<unknown>, code?: string) {
  let caught: unknown = null;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ApiError);
  if (caught instanceof ApiError) {
    expect(caught.status).toBe(404);
    if (code) expect(caught.code).toBe(code);
  }
}

const ids = {
  userA: 'test-user-a',
  userB: 'test-user-b',
  projectA: 'test-project-a',
  journeyA: 'test-journey-a',
  executionA: 'test-execution-a',
  stepPass: 'test-step-pass',
  stepShot: 'test-step-shot',
  evidenceA: 'test-evidence-a',
  baselineA: 'test-baseline-a',
};

const BASE_URL = 'https://app.example.test';
const CAPTURED_PATH = 'executions/test-execution-a/captured.png';
const BASELINE_PATH = 'baselines/test-baseline-a.png';

let journeyDefinition: string;

beforeAll(async () => {
  journeyDefinition = JSON.stringify({
    version: 1,
    name: 'Checkout screenshot',
    description: 'Fixture journey for server tests',
    steps: [
      { id: 'step-1', action: 'navigate', url: '/' },
      { id: 'step-shot', action: 'screenshot', fullPage: false },
    ],
  });

  await prisma.evidence.deleteMany();
  await prisma.visualComparison.deleteMany();
  await prisma.baseline.deleteMany();
  await prisma.executionStep.deleteMany();
  await prisma.execution.deleteMany();
  await prisma.journey.deleteMany();
  await prisma.setting.deleteMany();
  await prisma.project.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();

  await prisma.user.createMany({
    data: [
      { id: ids.userA, email: 'alice@example.test', name: 'Alice', passwordHash: 'x' },
      { id: ids.userB, email: 'bob@example.test', name: 'Bob', passwordHash: 'x' },
    ],
  });
  await prisma.project.create({
    data: {
      id: ids.projectA,
      ownerId: ids.userA,
      name: 'Shop <Demo>',
      description: 'Owned by Alice only',
      baseUrl: BASE_URL,
      settings: { create: { configuration: JSON.stringify({ screenshotPolicy: 'failure' }) } },
    },
  });
  await prisma.journey.create({
    data: {
      id: ids.journeyA,
      projectId: ids.projectA,
      name: 'Checkout <script>alert("xss")</script>',
      description: 'Fixture journey for server tests',
      definition: journeyDefinition,
      status: 'ACTIVE',
    },
  });
  const config = resolveExecutionConfig(BASE_URL, JSON.stringify({ screenshotPolicy: 'failure', visualThreshold: 0.5 }));
  await prisma.execution.create({
    data: {
      id: ids.executionA,
      journeyId: ids.journeyA,
      projectId: ids.projectA,
      status: 'FAILED',
      triggerType: 'MANUAL',
      browser: 'chromium',
      browserVersion: '141.0.0.0',
      errorSummary: 'Step 2 (screenshot) failed: <script>alert("summary")</script>',
      errorCategory: 'ASSERTION_FAILED',
      startedAt: new Date('2026-12-17T10:00:00.000Z'),
      finishedAt: new Date('2026-12-17T10:00:02.000Z'),
      duration: 2000,
      config: serializeExecutionConfig(config),
    },
  });
  await prisma.executionStep.createMany({
    data: [
      {
        id: ids.stepPass,
        executionId: ids.executionA,
        stepIndex: 0,
        stepKey: 'step-1',
        actionType: 'navigate',
        status: 'PASSED',
        duration: 500,
        target: '/',
        expected: `${BASE_URL}/`,
        actual: `${BASE_URL}/`,
        startedAt: new Date('2026-12-17T10:00:00.100Z'),
        finishedAt: new Date('2026-12-17T10:00:00.600Z'),
      },
      {
        id: ids.stepShot,
        executionId: ids.executionA,
        stepIndex: 1,
        stepKey: 'step-shot',
        actionType: 'screenshot',
        status: 'FAILED',
        duration: 1500,
        target: 'screenshot',
        errorMessage: 'Expected "<img src=x onerror=alert(1)>" to be visible.',
        errorCategory: 'ASSERTION_FAILED',
        startedAt: new Date('2026-12-17T10:00:00.600Z'),
        finishedAt: new Date('2026-12-17T10:00:02.000Z'),
      },
    ],
  });

  const storage = getStorage();
  const captured = png(20, 20, [200, 30, 30, 255]);
  await storage.put(CAPTURED_PATH, captured, 'image/png');
  await storage.put(BASELINE_PATH, captured, 'image/png');

  await prisma.evidence.create({
    data: {
      id: ids.evidenceA,
      executionId: ids.executionA,
      stepId: ids.stepShot,
      stepKey: 'step-shot',
      evidenceType: 'STEP_SCREENSHOT',
      storagePath: CAPTURED_PATH,
      mimeType: 'image/png',
      metadata: JSON.stringify({ width: 20, height: 20, fullPage: false }),
    },
  });
  await prisma.consoleEvent.create({
    data: { executionId: ids.executionA, level: 'error', message: 'Uncaught <b>boom</b>', location: 'app.js:1:1' },
  });
  await prisma.networkEvent.create({
    data: { executionId: ids.executionA, url: `${BASE_URL}/api/missing?x=<script>`, method: 'GET', statusCode: 404, resourceType: 'fetch' },
  });
  await prisma.baseline.create({
    data: {
      id: ids.baselineA,
      journeyId: ids.journeyA,
      stepKey: 'step-shot',
      label: 'Confirmation screenshot',
      imagePath: BASELINE_PATH,
      imageHash: hashImage(captured),
      width: 20,
      height: 20,
      active: true,
      approvedBy: ids.userA,
      approvedByName: 'Alice',
      sourceExecutionId: ids.executionA,
      sourceEvidenceId: ids.evidenceA,
    },
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('ownership and isolation', () => {
  it('lets the owner read their project, journey, execution and evidence', async () => {
    const project = await getOwnedProject(ids.userA, ids.projectA);
    expect(project.baseUrl).toBe(BASE_URL);
    expect(project.executionConfig.allowedOrigins).toEqual([BASE_URL]);
    expect((await getOwnedJourney(ids.userA, ids.journeyA)).id).toBe(ids.journeyA);
    expect((await getOwnedExecution(ids.userA, ids.executionA)).id).toBe(ids.executionA);
    expect((await getOwnedEvidence(ids.userA, ids.evidenceA)).id).toBe(ids.evidenceA);
  });

  it('returns 404 (not 403) for another user and keeps their lists empty', async () => {
    await expectNotFound(getOwnedProject(ids.userB, ids.projectA), 'PROJECT_NOT_FOUND');
    await expectNotFound(getOwnedJourney(ids.userB, ids.journeyA), 'JOURNEY_NOT_FOUND');
    await expectNotFound(getOwnedExecution(ids.userB, ids.executionA), 'EXECUTION_NOT_FOUND');
    await expectNotFound(getOwnedEvidence(ids.userB, ids.evidenceA), 'EVIDENCE_NOT_FOUND');
    await expectNotFound(getExecutionDetailForUser(ids.userB, ids.executionA), 'EXECUTION_NOT_FOUND');
    await expectNotFound(loadExecutionReport(ids.userB, ids.executionA), 'EXECUTION_NOT_FOUND');
    await expectNotFound(compareExecutionWithBaselines(ids.userB, ids.executionA), 'EXECUTION_NOT_FOUND');
    expect(await listProjectsForUser(ids.userB)).toHaveLength(0);
    expect((await listExecutionsForUser(ids.userB, { pageSize: 10 })).total).toBe(0);
    expect((await listExecutionsForUser(ids.userA, { pageSize: 10 })).total).toBe(1);
  });

  it('filters execution history by status and returns failed step info', async () => {
    const failed = await listExecutionsForUser(ids.userA, { status: 'FAILED', projectId: ids.projectA, q: ids.executionA.slice(0, 8) });
    expect(failed.total).toBe(1);
    expect(failed.items[0].failedStep).toMatchObject({ stepIndex: 1, actionType: 'screenshot', errorCategory: 'ASSERTION_FAILED' });
    expect(failed.items[0].projectIsDemo).toBe(false);
    expect((await listExecutionsForUser(ids.userA, { status: 'PASSED' })).total).toBe(0);
  });
});

describe('execution report', () => {
  it('builds a report for the owner with steps, evidence and browser events', async () => {
    const report = await loadExecutionReport(ids.userA, ids.executionA);
    expect(report.reportId).toBe(`tzr_${ids.executionA}`);
    expect(report.result.status).toBe('FAILED');
    expect(report.summary).toMatchObject({
      totalSteps: 2,
      passedSteps: 1,
      failedSteps: 1,
      consoleErrorCount: 1,
      failedRequestCount: 1,
    });
    expect(report.visualComparisons).toHaveLength(0);
    expect(report.evidence[0].viewUrl).toBe(`http://localhost:3000/api/evidence/${ids.evidenceA}`);
    expect(report.steps[1].evidence.map((item) => item.id)).toEqual([ids.evidenceA]);
    expect(report.configuration).toMatchObject({ screenshotPolicy: 'failure', visualThreshold: 0.5 });
  });

  it('renders printable HTML with all user-controlled content escaped', async () => {
    const html = renderHtmlReport(await loadExecutionReport(ids.userA, ids.executionA));
    expect(html).toContain('@media print');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;b&gt;boom&lt;/b&gt;');
    expect(html.toLowerCase()).not.toContain('<script');
    expect(html).not.toContain('<img src=x onerror');
    expect(html).toContain('ASSERTION_FAILED');
  });
});

describe('visual comparison against baselines', () => {
  it('matches an identical screenshot and records a diff image', async () => {
    const summary = await compareExecutionWithBaselines(ids.userA, ids.executionA);
    expect(summary).toEqual({ compared: 1, changed: 0, matched: 1, skipped: 0, errors: [] });
    const rows = await prisma.visualComparison.findMany({ where: { executionId: ids.executionA } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      baselineId: ids.baselineA,
      evidenceId: ids.evidenceA,
      stepKey: 'step-shot',
      status: 'MATCH',
      changedPixelCount: 0,
      changedPixelPercentage: 0,
      threshold: 0.5,
    });
    expect(rows[0].diffImagePath).toBeTruthy();
    const diff = await getStorage().get(rows[0].diffImagePath as string);
    expect(diff?.data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(existsSync(resolve(process.cwd(), 'var/test-evidence'))).toBe(true);
  });

  it('detects a changed baseline, replaces earlier comparisons and reports changed pixels', async () => {
    // Simulate a UI change: the approved baseline now shows a different colour.
    const changedBaseline = png(20, 20, [30, 30, 200, 255]);
    await getStorage().put(BASELINE_PATH, changedBaseline, 'image/png');
    const summary = await compareExecutionWithBaselines(ids.userA, ids.executionA);
    expect(summary.compared).toBe(1);
    expect(summary.changed).toBe(1);
    expect(summary.matched).toBe(0);
    const rows = await prisma.visualComparison.findMany({ where: { executionId: ids.executionA } });
    // Replace semantics: still exactly one comparison after a second run.
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('CHANGED');
    expect(rows[0].changedPixelCount).toBe(400);
    expect(rows[0].changedPixelPercentage).toBe(100);

    const detail = await getExecutionDetailForUser(ids.userA, ids.executionA);
    expect(detail.comparisons).toHaveLength(1);
    expect(detail.comparisons[0]).toMatchObject({ status: 'CHANGED', changedPixelCount: 400, normalized: false });
    expect(detail.comparisons[0].diffImageUrl).toBe(`/api/comparisons/${rows[0].id}/diff`);
    expect(detail.comparisons[0].capturedImageUrl).toBe(`/api/evidence/${ids.evidenceA}`);
  });

  it('skips steps that have no active baseline instead of inventing a comparison', async () => {
    await prisma.baseline.update({ where: { id: ids.baselineA }, data: { active: false } });
    const summary = await compareExecutionWithBaselines(ids.userA, ids.executionA);
    expect(summary).toEqual({ compared: 0, changed: 0, matched: 0, skipped: 1, errors: [] });
    expect(await prisma.visualComparison.count({ where: { executionId: ids.executionA } })).toBe(0);
    await prisma.baseline.update({ where: { id: ids.baselineA }, data: { active: true } });
  });
});
