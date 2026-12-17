import { describe, expect, it } from 'vitest';
import { REPORT_SCHEMA_VERSION, buildReport, escapeHtml, renderHtmlReport, type BuildReportInput } from './index';

function sampleInput(): BuildReportInput {
  const now = new Date('2026-12-17T10:00:00.000Z');
  return {
    appUrl: 'https://tracezero.example.com/',
    execution: {
      id: 'exec-1',
      status: 'FAILED',
      triggerType: 'MANUAL',
      browser: 'chromium',
      browserVersion: '141.0.0.0',
      errorSummary: 'Step 2 (assertText) failed: <script>alert("summary")</script>',
      errorCategory: 'ASSERTION_FAILED',
      startedAt: now,
      finishedAt: new Date(now.getTime() + 2500),
      duration: 2500,
      createdAt: now,
      config: { viewport: { width: 1280, height: 800 } },
    },
    project: { id: 'proj-1', name: 'Shop <b>Demo</b>', baseUrl: 'https://shop.example.com', isDemo: true },
    journey: {
      id: 'journey-1',
      name: 'Checkout <script>alert("xss")</script>',
      description: 'desc & "quotes"',
      intentionalFailure: true,
    },
    steps: [
      {
        id: 'step-row-1',
        stepIndex: 0,
        stepKey: 'step-1',
        actionType: 'navigate',
        status: 'PASSED',
        duration: 800,
        target: '/',
        expected: 'https://shop.example.com/',
        actual: 'https://shop.example.com/',
        errorMessage: null,
        errorCategory: null,
        startedAt: now,
        finishedAt: now,
        label: 'Open home',
      },
      {
        id: 'step-row-2',
        stepIndex: 1,
        stepKey: 'step-2',
        actionType: 'assertText',
        status: 'FAILED',
        duration: 1700,
        target: '#total',
        expected: 'contains: $0.00',
        actual: '$149.00',
        errorMessage: 'Expected "#total" to contain "$0.00" but found "<img src=x onerror=alert(1)>".',
        errorCategory: 'ASSERTION_FAILED',
        startedAt: now,
        finishedAt: now,
      },
    ],
    evidence: [
      {
        id: 'ev-1',
        executionId: 'exec-1',
        stepId: 'step-row-2',
        stepKey: 'step-2',
        evidenceType: 'FAILURE_SCREENSHOT',
        mimeType: 'image/png',
        createdAt: now,
      },
    ],
    consoleEvents: [
      { level: 'error', message: 'console error <script>console.log(1)</script>', location: 'https://shop.example.com/app.js:1:2', createdAt: now },
      { level: 'log', message: 'info message', location: null, createdAt: new Date(now.getTime() + 10) },
    ],
    networkEvents: [
      {
        url: 'https://shop.example.com/api/cart?x="><script>alert(2)</script>',
        method: 'GET',
        statusCode: 404,
        failureReason: null,
        resourceType: 'fetch',
        createdAt: now,
      },
    ],
    comparisons: [
      {
        id: 'cmp-1',
        baselineId: 'base-1',
        evidenceId: 'ev-1',
        stepKey: 'step-2',
        changedPixelCount: 120,
        changedPixelPercentage: 0.75,
        threshold: 0.5,
        status: 'CHANGED',
        diffImagePath: 'comparisons/exec-1/cmp-1.png',
        baselineImagePath: 'baselines/base-1.png',
        metadata: JSON.stringify({ normalized: true }),
        createdAt: now,
      },
    ],
  };
}

describe('report building', () => {
  it('builds a structured, versioned report with accurate summaries', () => {
    const report = buildReport(sampleInput());
    expect(report.reportId).toBe('tzr_exec-1');
    expect(report.schemaVersion).toBe(REPORT_SCHEMA_VERSION);
    expect(report.metadata.application).toBe('TRACEZERO');
    expect(report.project).toMatchObject({ id: 'proj-1', isDemo: true, baseUrl: 'https://shop.example.com' });
    expect(report.journey.intentionalFailure).toBe(true);
    expect(report.result).toMatchObject({ executionId: 'exec-1', status: 'FAILED', durationMs: 2500, errorCategory: 'ASSERTION_FAILED' });
    expect(report.summary).toEqual({
      totalSteps: 2,
      passedSteps: 1,
      failedSteps: 1,
      skippedSteps: 0,
      consoleErrorCount: 1,
      failedRequestCount: 1,
      comparisonCount: 1,
      changedComparisonCount: 1,
    });
    expect(report.steps[0].label).toBe('Open home');
    expect(report.steps[1].error).toEqual({
      category: 'ASSERTION_FAILED',
      message: 'Expected "#total" to contain "$0.00" but found "<img src=x onerror=alert(1)>".',
    });
    expect(report.steps[1].evidence.map((item) => item.id)).toEqual(['ev-1']);
    expect(report.steps[0].evidence).toEqual([]);
    expect(report.evidence[0].viewUrl).toBe('https://tracezero.example.com/api/evidence/ev-1');
    expect(report.evidence[0].downloadUrl).toBe('https://tracezero.example.com/api/evidence/ev-1?download=1');
    expect(report.visualComparisons[0]).toMatchObject({
      status: 'CHANGED',
      normalized: true,
      diffImageUrl: 'https://tracezero.example.com/api/comparisons/cmp-1/diff',
      capturedImageUrl: 'https://tracezero.example.com/api/evidence/ev-1',
      baselineImageUrl: 'https://tracezero.example.com/api/baselines/base-1/image',
    });
    expect(report.consoleEvents[0].createdAt <= report.consoleEvents[1].createdAt).toBe(true);
  });

  it('supports custom evidence URL builders (used by the CLI for relative artifact paths)', () => {
    const input = sampleInput();
    input.urls = { evidence: (id) => ({ viewUrl: `evidence/${id}.png`, downloadUrl: `evidence/${id}.png` }) };
    const report = buildReport(input);
    expect(report.evidence[0].viewUrl).toBe('evidence/ev-1.png');
    expect(report.steps[1].evidence[0].downloadUrl).toBe('evidence/ev-1.png');
  });
});

describe('printable HTML report', () => {
  it('escapes every user-controlled value and never emits raw script markup', () => {
    const html = renderHtmlReport(buildReport(sampleInput()));
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('@media print');
    // No script tags at all: raw payloads must arrive escaped.
    expect(html.toLowerCase()).not.toContain('<script');
    expect(html).not.toContain('<img src=x onerror');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('Shop &lt;b&gt;Demo&lt;/b&gt;');
    expect(html).toContain('&lt;script&gt;console.log(1)&lt;/script&gt;');
    expect(html).toContain('&quot;&gt;&lt;script&gt;alert(2)&lt;/script&gt;');
    // Fixed context labels are present.
    expect(html).toContain('Demo data');
    expect(html).toContain('Intentional failure scenario');
    expect(html).toContain('Visual comparisons');
    expect(html).toContain('Changed pixels are evidence to inspect, not proof of a regression.');
  });

  it('escapeHtml covers ampersands, quotes and angle brackets', () => {
    expect(escapeHtml(`<a href="x" title='y'>&`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;');
    expect(escapeHtml(null)).toBe('');
  });

  it('omits optional sections when there are no events, comparisons or errors', () => {
    const input = sampleInput();
    input.execution.status = 'PASSED';
    input.execution.errorSummary = null;
    input.execution.errorCategory = null;
    input.consoleEvents = [];
    input.networkEvents = [];
    input.comparisons = [];
    input.steps = input.steps.map((step) => ({ ...step, status: 'PASSED', errorMessage: null, errorCategory: null }));
    input.evidence = [];
    const html = renderHtmlReport(buildReport(input));
    expect(html).not.toContain('class="error-summary"');
    expect(html).not.toContain('Visual comparisons');
    expect(html).not.toContain('Browser console events');
    expect(html).not.toContain('Network failures');
    expect(html).toContain('PASSED');
  });
});
