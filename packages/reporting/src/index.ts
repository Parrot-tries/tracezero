/**
 * Execution report construction and printable HTML rendering.
 *
 * The JSON report is a stable, self-contained document. The HTML report is
 * printable, has no scripts and escapes every user-controlled string.
 */

export const REPORT_SCHEMA_VERSION = 1 as const;

export interface ReportEvidence {
  id: string;
  evidenceType: string;
  mimeType: string;
  createdAt: string;
  viewUrl: string;
  downloadUrl: string;
}

export interface ReportStep {
  index: number;
  stepKey: string;
  action: string;
  label?: string;
  status: string;
  durationMs: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  target: string | null;
  expected: string | null;
  actual: string | null;
  note: string | null;
  error: { category: string; message: string } | null;
  evidence: ReportEvidence[];
}

export interface ReportConsoleEvent {
  createdAt: string;
  level: string;
  message: string;
  location: string | null;
}

export interface ReportNetworkEvent {
  createdAt: string;
  url: string;
  method: string;
  statusCode: number | null;
  failureReason: string | null;
  resourceType: string | null;
}

export interface ReportComparison {
  id: string;
  stepKey: string;
  status: string;
  changedPixelCount: number;
  changedPixelPercentage: number;
  threshold: number;
  normalized: boolean | null;
  baselineId: string;
  evidenceId: string | null;
  capturedImageUrl: string | null;
  baselineImageUrl: string;
  diffImageUrl: string | null;
  createdAt: string;
}

export interface ExecutionReport {
  reportId: string;
  schemaVersion: typeof REPORT_SCHEMA_VERSION;
  generatedAt: string;
  metadata: {
    application: 'TRACEZERO';
    triggerType: string;
    browser: string;
    browserVersion: string | null;
  };
  project: {
    id: string;
    name: string;
    baseUrl: string;
    isDemo: boolean;
  };
  journey: {
    id: string;
    name: string;
    description: string;
    intentionalFailure: boolean;
  };
  configuration: Record<string, unknown> | null;
  result: {
    executionId: string;
    status: string;
    errorSummary: string | null;
    errorCategory: string | null;
    startedAt: string | null;
    finishedAt: string | null;
    durationMs: number | null;
    createdAt: string;
  };
  summary: {
    totalSteps: number;
    passedSteps: number;
    failedSteps: number;
    skippedSteps: number;
    consoleErrorCount: number;
    failedRequestCount: number;
    comparisonCount: number;
    changedComparisonCount: number;
  };
  steps: ReportStep[];
  consoleEvents: ReportConsoleEvent[];
  networkEvents: ReportNetworkEvent[];
  visualComparisons: ReportComparison[];
  evidence: ReportEvidence[];
}

export interface BuildReportInput {
  appUrl: string;
  execution: {
    id: string;
    status: string;
    triggerType: string;
    browser: string;
    browserVersion: string | null;
    errorSummary: string | null;
    errorCategory: string | null;
    startedAt: Date | string | null;
    finishedAt: Date | string | null;
    duration: number | null;
    createdAt: Date | string;
    config: unknown;
  };
  project: { id: string; name: string; baseUrl: string; isDemo: boolean };
  journey: { id: string; name: string; description: string; intentionalFailure: boolean };
  steps: Array<{
    id: string;
    stepIndex: number;
    stepKey: string;
    actionType: string;
    status: string;
    duration: number | null;
    target: string | null;
    expected: string | null;
    actual: string | null;
    errorMessage: string | null;
    errorCategory: string | null;
    startedAt: Date | string | null;
    finishedAt: Date | string | null;
    note?: string | null;
    label?: string | null;
  }>;
  evidence: Array<{
    id: string;
    executionId: string;
    stepId: string | null;
    stepKey: string | null;
    evidenceType: string;
    mimeType: string;
    createdAt: Date | string;
  }>;
  consoleEvents: Array<{ level: string; message: string; location: string | null; createdAt: Date | string }>;
  networkEvents: Array<{
    url: string;
    method: string;
    statusCode: number | null;
    failureReason: string | null;
    resourceType: string | null;
    createdAt: Date | string;
  }>;
  comparisons: Array<{
    id: string;
    baselineId: string;
    evidenceId: string | null;
    stepKey: string;
    changedPixelCount: number;
    changedPixelPercentage: number;
    threshold: number;
    status: string;
    diffImagePath: string | null;
    baselineImagePath: string;
    metadata: string | null;
    createdAt: Date | string;
  }>;
  /**
   * Optional URL builders. The CLI uses relative artifact paths instead of
   * dashboard API URLs.
   */
  urls?: {
    evidence?: (evidenceId: string) => { viewUrl: string; downloadUrl: string };
  };
}

function iso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function normalizeAppUrl(appUrl: string): string {
  return appUrl.replace(/\/+$/, '');
}

function parseNormalized(metadata: string | null): boolean | null {
  if (!metadata) return null;
  try {
    const parsed: unknown = JSON.parse(metadata);
    if (parsed && typeof parsed === 'object' && 'normalized' in parsed) {
      return Boolean((parsed as { normalized?: unknown }).normalized);
    }
  } catch {
    // Ignore malformed metadata.
  }
  return null;
}

/** Build the structured execution report from persisted records. */
export function buildReport(input: BuildReportInput): ExecutionReport {
  const appUrl = normalizeAppUrl(input.appUrl);

  const evidence: ReportEvidence[] = input.evidence.map((item) => {
    const urls = input.urls?.evidence
      ? input.urls.evidence(item.id)
      : { viewUrl: `${appUrl}/api/evidence/${item.id}`, downloadUrl: `${appUrl}/api/evidence/${item.id}?download=1` };
    return {
      id: item.id,
      evidenceType: item.evidenceType,
      mimeType: item.mimeType,
      createdAt: iso(item.createdAt) ?? '',
      viewUrl: urls.viewUrl,
      downloadUrl: urls.downloadUrl,
    };
  });

  const steps: ReportStep[] = input.steps
    .slice()
    .sort((a, b) => a.stepIndex - b.stepIndex)
    .map((step) => ({
      index: step.stepIndex,
      stepKey: step.stepKey,
      action: step.actionType,
      ...(step.label ? { label: step.label } : {}),
      status: step.status,
      durationMs: step.duration,
      startedAt: iso(step.startedAt),
      finishedAt: iso(step.finishedAt),
      target: step.target,
      expected: step.expected,
      actual: step.actual,
      note: step.note ?? null,
      error:
        step.errorMessage || step.errorCategory
          ? { category: step.errorCategory ?? 'UNKNOWN', message: step.errorMessage ?? '' }
          : null,
      evidence: evidence.filter((e) => {
        const original = input.evidence.find((x) => x.id === e.id);
        return original ? original.stepId === step.id : false;
      }),
    }));

  const comparisons: ReportComparison[] = input.comparisons.map((c) => ({
    id: c.id,
    stepKey: c.stepKey,
    status: c.status,
    changedPixelCount: c.changedPixelCount,
    changedPixelPercentage: c.changedPixelPercentage,
    threshold: c.threshold,
    normalized: parseNormalized(c.metadata),
    baselineId: c.baselineId,
    evidenceId: c.evidenceId,
    capturedImageUrl: c.evidenceId ? `${appUrl}/api/evidence/${c.evidenceId}` : null,
    baselineImageUrl: `${appUrl}/api/baselines/${c.baselineId}/image`,
    diffImageUrl: c.diffImagePath ? `${appUrl}/api/comparisons/${c.id}/diff` : null,
    createdAt: iso(c.createdAt) ?? '',
  }));

  const consoleEvents: ReportConsoleEvent[] = input.consoleEvents
    .map((e) => ({ createdAt: iso(e.createdAt) ?? '', level: e.level, message: e.message, location: e.location }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const networkEvents: ReportNetworkEvent[] = input.networkEvents
    .map((e) => ({
      createdAt: iso(e.createdAt) ?? '',
      url: e.url,
      method: e.method,
      statusCode: e.statusCode,
      failureReason: e.failureReason,
      resourceType: e.resourceType,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return {
    reportId: `tzr_${input.execution.id}`,
    schemaVersion: REPORT_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    metadata: {
      application: 'TRACEZERO',
      triggerType: input.execution.triggerType,
      browser: input.execution.browser,
      browserVersion: input.execution.browserVersion,
    },
    project: {
      id: input.project.id,
      name: input.project.name,
      baseUrl: input.project.baseUrl,
      isDemo: input.project.isDemo,
    },
    journey: {
      id: input.journey.id,
      name: input.journey.name,
      description: input.journey.description,
      intentionalFailure: input.journey.intentionalFailure,
    },
    configuration: (input.execution.config as Record<string, unknown> | null) ?? null,
    result: {
      executionId: input.execution.id,
      status: input.execution.status,
      errorSummary: input.execution.errorSummary,
      errorCategory: input.execution.errorCategory,
      startedAt: iso(input.execution.startedAt),
      finishedAt: iso(input.execution.finishedAt),
      durationMs: input.execution.duration,
      createdAt: iso(input.execution.createdAt) ?? '',
    },
    summary: {
      totalSteps: steps.length,
      passedSteps: steps.filter((s) => s.status === 'PASSED').length,
      failedSteps: steps.filter((s) => s.status === 'FAILED').length,
      skippedSteps: steps.filter((s) => s.status === 'SKIPPED').length,
      consoleErrorCount: consoleEvents.filter((e) => e.level === 'error').length,
      failedRequestCount: networkEvents.length,
      comparisonCount: comparisons.length,
      changedComparisonCount: comparisons.filter((c) => c.status === 'CHANGED').length,
    },
    steps,
    consoleEvents,
    networkEvents,
    visualComparisons: comparisons,
    evidence,
  };
}

/** Escape a string for safe interpolation into HTML text or attributes. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function statusClass(status: string): string {
  if (status === 'PASSED' || status === 'MATCH') return 'ok';
  if (status === 'FAILED' || status === 'CHANGED' || status === 'ERROR' || status === 'TIMED_OUT') return 'bad';
  if (status === 'CANCELLED') return 'warn';
  return 'muted';
}

/**
 * Render a printable HTML report. All dynamic values are escaped. The document
 * contains no scripts and can be opened offline.
 */
export function renderHtmlReport(report: ExecutionReport): string {
  const r = report;
  const rows = r.steps
    .map((step) => {
      const evidence = step.evidence
        .map(
          (e) =>
            `<a href="${escapeHtml(e.downloadUrl)}">${escapeHtml(e.evidenceType.toLowerCase().replace(/_/g, ' '))}</a>`,
        )
        .join(' · ');
      const details: string[] = [];
      if (step.target) details.push(`<div><span class="k">target</span> <code>${escapeHtml(step.target)}</code></div>`);
      if (step.expected) details.push(`<div><span class="k">expected</span> <code>${escapeHtml(step.expected)}</code></div>`);
      if (step.actual !== null) details.push(`<div><span class="k">actual</span> <code>${escapeHtml(step.actual)}</code></div>`);
      if (step.note) details.push(`<div><span class="k">note</span> ${escapeHtml(step.note)}</div>`);
      if (step.error) {
        details.push(
          `<div class="error"><span class="k">error</span> <strong>${escapeHtml(step.error.category)}</strong> — ${escapeHtml(step.error.message)}</div>`,
        );
      }
      if (evidence) details.push(`<div><span class="k">evidence</span> ${evidence}</div>`);
      return `<tr>
        <td class="num">${step.index + 1}</td>
        <td><code>${escapeHtml(step.action)}</code>${step.label ? `<div class="sub">${escapeHtml(step.label)}</div>` : ''}</td>
        <td><span class="badge ${statusClass(step.status)}">${escapeHtml(step.status)}</span></td>
        <td class="num">${escapeHtml(formatDuration(step.durationMs))}</td>
        <td>${details.join('') || '<span class="muted">—</span>'}</td>
      </tr>`;
    })
    .join('\n');

  const comparisons = r.visualComparisons.length
    ? `<h2>Visual comparisons</h2>
      <table>
        <thead><tr><th>Step</th><th>Status</th><th>Changed pixels</th><th>Changed %</th><th>Threshold</th><th>Images</th></tr></thead>
        <tbody>
        ${r.visualComparisons
          .map(
            (c) => `<tr>
              <td><code>${escapeHtml(c.stepKey)}</code></td>
              <td><span class="badge ${statusClass(c.status)}">${escapeHtml(c.status)}</span></td>
              <td class="num">${c.changedPixelCount}</td>
              <td class="num">${c.changedPixelPercentage.toFixed(4)}%</td>
              <td class="num">${c.threshold}%</td>
              <td>${c.capturedImageUrl ? `<a href="${escapeHtml(c.capturedImageUrl)}">captured</a> · ` : ''}<a href="${escapeHtml(c.baselineImageUrl)}">baseline</a>${c.diffImageUrl ? ` · <a href="${escapeHtml(c.diffImageUrl)}">diff</a>` : ''}</td>
            </tr>`,
          )
          .join('\n')}
        </tbody>
      </table>`
    : '';

  const consoleBlock = r.consoleEvents.length
    ? `<h2>Browser console events (${r.consoleEvents.length})</h2>
      <table><thead><tr><th>Time</th><th>Level</th><th>Message</th></tr></thead><tbody>
      ${r.consoleEvents
        .map(
          (e) =>
            `<tr><td class="mono">${escapeHtml(e.createdAt)}</td><td><span class="badge ${e.level === 'error' ? 'bad' : e.level === 'warning' ? 'warn' : 'muted'}">${escapeHtml(e.level)}</span></td><td><code>${escapeHtml(e.message)}</code>${e.location ? `<div class="sub">${escapeHtml(e.location)}</div>` : ''}</td></tr>`,
        )
        .join('\n')}
      </tbody></table>`
    : '';

  const networkBlock = r.networkEvents.length
    ? `<h2>Network failures (${r.networkEvents.length})</h2>
      <table><thead><tr><th>Time</th><th>Method</th><th>Status</th><th>URL</th><th>Failure</th></tr></thead><tbody>
      ${r.networkEvents
        .map(
          (e) =>
            `<tr><td class="mono">${escapeHtml(e.createdAt)}</td><td><code>${escapeHtml(e.method)}</code></td><td class="num">${e.statusCode ?? '—'}</td><td><code>${escapeHtml(e.url)}</code></td><td>${escapeHtml(e.failureReason ?? '—')}</td></tr>`,
        )
        .join('\n')}
      </tbody></table>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TRACEZERO report ${escapeHtml(r.reportId)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; color: #0d1117; background: #fff; margin: 0; padding: 32px; line-height: 1.5; }
  .wrap { max-width: 980px; margin: 0 auto; }
  header { border-bottom: 1px solid #d8dee6; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
  .brand { font-weight: 700; letter-spacing: 0.14em; font-size: 13px; }
  h1 { font-size: 24px; margin: 6px 0 4px; }
  h2 { font-size: 16px; margin: 28px 0 10px; }
  .sub { color: #5b6675; font-size: 12px; }
  .mono, code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; }
  .muted { color: #6b7685; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin: 16px 0 24px; }
  .card { border: 1px solid #d8dee6; border-radius: 8px; padding: 12px 14px; }
  .card .k { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #5b6675; margin-bottom: 2px; }
  .k { font-weight: 600; color: #445064; margin-right: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e6eaef; vertical-align: top; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #5b6675; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  .badge { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; border: 1px solid currentColor; white-space: nowrap; }
  .badge.ok { color: #116b47; background: #e6f7ef; }
  .badge.bad { color: #a12631; background: #fdecee; }
  .badge.warn { color: #85560d; background: #fdf3e1; }
  .badge.muted { color: #4b5563; background: #f1f3f5; }
  .error { color: #a12631; margin-top: 4px; }
  .error-summary { border: 1px solid #f0c2c7; background: #fdf3f4; color: #8c1d28; padding: 10px 14px; border-radius: 8px; margin: 16px 0; white-space: pre-wrap; word-break: break-word; }
  a { color: #1f4fd1; }
  footer { margin-top: 36px; padding-top: 12px; border-top: 1px solid #d8dee6; font-size: 12px; color: #5b6675; }
  @media print { body { padding: 0; } a { color: inherit; text-decoration: none; } .card, tr { break-inside: avoid; } }
</style>
</head>
<body>
<div class="wrap">
<header>
  <div>
    <div class="brand">TRACEZERO</div>
    <h1>${escapeHtml(r.journey.name)} <span class="badge ${statusClass(r.result.status)}">${escapeHtml(r.result.status)}</span></h1>
    <div class="sub">Report <code>${escapeHtml(r.reportId)}</code> · execution <code>${escapeHtml(r.result.executionId)}</code> · generated ${escapeHtml(r.generatedAt)}</div>
  </div>
  <div class="sub" style="text-align:right">
    ${r.project.isDemo ? '<div><strong>Demo data</strong></div>' : ''}
    ${r.journey.intentionalFailure ? '<div><strong>Intentional failure scenario</strong></div>' : ''}
    <div>${escapeHtml(r.project.name)} · <code>${escapeHtml(r.project.baseUrl)}</code></div>
  </div>
</header>

${r.result.errorSummary ? `<div class="error-summary"><strong>${escapeHtml(r.result.errorCategory ?? 'Error')}</strong> — ${escapeHtml(r.result.errorSummary)}</div>` : ''}

<div class="grid">
  <div class="card"><span class="k">Status</span><strong>${escapeHtml(r.result.status)}</strong></div>
  <div class="card"><span class="k">Duration</span>${escapeHtml(formatDuration(r.result.durationMs))}</div>
  <div class="card"><span class="k">Started</span>${escapeHtml(r.result.startedAt ?? '—')}</div>
  <div class="card"><span class="k">Trigger</span>${escapeHtml(r.metadata.triggerType)}</div>
  <div class="card"><span class="k">Browser</span>${escapeHtml(r.metadata.browser)} ${escapeHtml(r.metadata.browserVersion ?? '')}</div>
  <div class="card"><span class="k">Steps</span>${r.summary.passedSteps} passed · ${r.summary.failedSteps} failed · ${r.summary.skippedSteps} skipped</div>
</div>

<h2>Steps</h2>
<table>
  <thead><tr><th class="num">#</th><th>Action</th><th>Status</th><th class="num">Duration</th><th>Details</th></tr></thead>
  <tbody>
${rows || '<tr><td colspan="5" class="muted">No steps recorded.</td></tr>'}
  </tbody>
</table>

${comparisons}
${consoleBlock}
${networkBlock}

<footer>
  TRACEZERO execution report · schema ${escapeHtml(r.schemaVersion)} · journey <code>${escapeHtml(r.journey.id)}</code> · project <code>${escapeHtml(r.project.id)}</code>.
  Values shown are taken from the persisted execution record. Changed pixels are evidence to inspect, not proof of a regression.
</footer>
</div>
</body>
</html>`;
}
