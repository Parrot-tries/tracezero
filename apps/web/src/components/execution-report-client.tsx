'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileJson,
  Image as ImageIcon,
  Printer,
  RefreshCw,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { actionLabel, cn, formatDateTime, formatDuration, isTerminalStatus } from '@/lib/utils';
import type { ComparisonDTO, EvidenceDTO, ExecutionDetailDTO, StepDTO, UserDTO } from '@/lib/types';
import { Dialog } from './dialog';
import { PageShell } from './page-shell';
import { DemoBadge, IntentionalFailureBadge, StatusBadge } from './status-badge';
import { useToast } from './toast';
import { Button } from './ui';

interface Props {
  user: UserDTO;
  initial: ExecutionDetailDTO;
}

interface ExecutionResponse {
  execution: ExecutionDetailDTO;
}

interface CompareResponse {
  summary: { compared: number; changed: number; matched: number; skipped: number; errors: string[] };
}

function evidenceSize(evidence: EvidenceDTO): string | null {
  if (!evidence.metadata) return null;
  try {
    const parsed = JSON.parse(evidence.metadata) as { width?: number; height?: number };
    if (typeof parsed.width === 'number' && typeof parsed.height === 'number') return `${parsed.width}×${parsed.height}`;
  } catch {
    // Ignore malformed metadata.
  }
  return null;
}

function levelTone(level: string): string {
  if (level === 'error') return 'border-failure/30 bg-failure/10 text-failure';
  if (level === 'warning' || level === 'warn') return 'border-warning/30 bg-warning/10 text-warning';
  return 'border-line bg-elevated text-muted';
}

export function ExecutionReportClient({ user, initial }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [execution, setExecution] = useState(initial);
  const [canceling, setCanceling] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [approvedIds, setApprovedIds] = useState<Set<string>>(new Set());
  const [logTab, setLogTab] = useState<'console' | 'network'>('console');
  const [consoleFilter, setConsoleFilter] = useState<'all' | 'error' | 'warning' | 'other'>('all');
  const [networkFilter, setNetworkFilter] = useState<'all' | 'failed' | 'http-error'>('all');
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const terminalRefreshTimer = useRef<number | null>(null);

  const active = !isTerminalStatus(execution.status);
  const images = useMemo(() => execution.evidence.filter((item) => item.mimeType.startsWith('image/')), [execution.evidence]);
  const stepByKey = useMemo(() => new Map(execution.steps.map((step) => [step.stepKey, step])), [execution.steps]);
  const viewerEvidence = viewerIndex !== null ? images[viewerIndex] : undefined;

  const refreshOnce = useCallback(async () => {
    try {
      const result = await apiFetch<ExecutionResponse>(`/api/executions/${execution.id}`);
      setExecution(result.execution);
      return result.execution;
    } catch {
      return null;
    }
  }, [execution.id]);

  useEffect(() => {
    if (!active) return;
    let disposed = false;
    const tick = async () => {
      const next = await refreshOnce();
      if (disposed) return;
      if (next && isTerminalStatus(next.status)) {
        // The worker writes visual comparisons right after the final status.
        terminalRefreshTimer.current = window.setTimeout(() => {
          void refreshOnce().finally(() => router.refresh());
        }, 1500);
      }
    };
    const timer = window.setInterval(() => void tick(), 1500);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      if (terminalRefreshTimer.current) window.clearTimeout(terminalRefreshTimer.current);
    };
  }, [active, refreshOnce, router]);

  useEffect(() => {
    if (viewerIndex === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') setViewerIndex((current) => (current === null ? null : (current - 1 + images.length) % images.length));
      if (event.key === 'ArrowRight') setViewerIndex((current) => (current === null ? null : (current + 1) % images.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerIndex, images.length]);

  const openViewer = (evidenceId: string) => {
    const index = images.findIndex((item) => item.id === evidenceId);
    if (index >= 0) {
      setViewerIndex(index);
      setZoom(1);
    }
  };

  const cancelExecution = async () => {
    setCanceling(true);
    try {
      const result = await apiFetch<{ status: string; message: string }>(`/api/executions/${execution.id}/cancel`, { method: 'POST' });
      toast({ title: 'Cancellation requested', description: result.message, variant: 'info' });
      await refreshOnce();
      router.refresh();
    } catch (error) {
      toast({ title: 'Could not cancel execution', description: errorMessage(error), variant: 'error' });
    } finally {
      setCanceling(false);
    }
  };

  const compareWithBaselines = async () => {
    setComparing(true);
    try {
      const result = await apiFetch<CompareResponse>(`/api/journeys/${execution.journeyId}/compare`, {
        method: 'POST',
        body: JSON.stringify({ executionId: execution.id }),
      });
      const summary = result.summary;
      toast({
        title: `Compared ${summary.compared} screenshot(s)`,
        description: `${summary.matched} matched, ${summary.changed} changed, ${summary.skipped} skipped without a baseline.${summary.errors.length ? ` ${summary.errors[0]}` : ''}`,
        variant: summary.errors.length ? 'error' : 'success',
      });
      await refreshOnce();
      router.refresh();
    } catch (error) {
      toast({ title: 'Could not compare with baselines', description: errorMessage(error), variant: 'error' });
    } finally {
      setComparing(false);
    }
  };

  const approveBaseline = async (evidence: EvidenceDTO) => {
    setApprovingId(evidence.id);
    try {
      const result = await apiFetch<{ baseline: { stepKey: string; width: number; height: number } }>(`/api/journeys/${execution.journeyId}/baselines`, {
        method: 'POST',
        body: JSON.stringify({ evidenceId: evidence.id }),
      });
      setApprovedIds((current) => new Set(current).add(evidence.id));
      toast({
        title: 'Baseline approved',
        description: `Saved ${result.baseline.width}×${result.baseline.height} px for step "${evidence.stepKey}". Future runs compare against it automatically.`,
        variant: 'success',
      });
      // Compare this execution against the new baseline straight away.
      try {
        const compared = await apiFetch<CompareResponse>(`/api/journeys/${execution.journeyId}/compare`, {
          method: 'POST',
          body: JSON.stringify({ executionId: execution.id }),
        });
        const s = compared.summary;
        toast({ title: `Compared ${s.compared} screenshot(s)`, description: `${s.matched} matched, ${s.changed} changed, ${s.skipped} skipped.`, variant: 'info' });
      } catch (error) {
        toast({ title: 'Baseline saved, comparison failed', description: errorMessage(error), variant: 'error' });
      }
      await refreshOnce();
      router.refresh();
    } catch (error) {
      toast({ title: 'Could not approve baseline', description: errorMessage(error), variant: 'error' });
    } finally {
      setApprovingId(null);
    }
  };

  const consoleEvents = execution.consoleEvents;
  const filteredConsole = consoleEvents.filter((event) => {
    if (consoleFilter === 'all') return true;
    if (consoleFilter === 'error') return event.level === 'error';
    if (consoleFilter === 'warning') return event.level === 'warning' || event.level === 'warn';
    return event.level !== 'error' && event.level !== 'warning' && event.level !== 'warn';
  });
  const filteredNetwork = execution.networkEvents.filter((event) => {
    if (networkFilter === 'all') return true;
    if (networkFilter === 'failed') return Boolean(event.failureReason);
    return event.statusCode !== null && event.statusCode >= 400;
  });
  const consoleErrors = consoleEvents.filter((event) => event.level === 'error').length;
  const failedSteps = execution.steps.filter((step) => step.status === 'FAILED').length;
  const executedSteps = execution.steps.filter((step) => step.status !== 'PENDING' && step.status !== 'RUNNING').length;
  const shellProjects = [{ id: execution.projectId, name: execution.projectName, isDemo: execution.projectIsDemo }];

  return (
    <PageShell
      user={user}
      projects={shellProjects}
      breadcrumbs={[
        { label: 'Executions', href: '/executions' },
        { label: execution.id.slice(0, 12) },
      ]}
      title={
        <span className="flex flex-wrap items-center gap-2">
          {execution.journeyName}
          <StatusBadge status={execution.status} />
        </span>
      }
      description={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link href={`/projects/${execution.projectId}`} className="text-fg hover:underline">{execution.projectName}</Link>
          <span aria-hidden="true">·</span>
          <Link href={`/journeys/${execution.journeyId}`} className="text-fg hover:underline">Open journey editor</Link>
          <span aria-hidden="true">·</span>
          <code className="font-mono text-xs">{execution.id}</code>
        </span>
      }
      meta={
        <>
          {execution.projectIsDemo ? <DemoBadge /> : null}
          {execution.journeyIsIntentionalFailure ? <IntentionalFailureBadge /> : null}
          <span className="font-mono text-[11px] text-muted">trigger {execution.triggerType}</span>
          {execution.projectBaseUrl ? <span className="font-mono text-[11px] text-muted">{execution.projectBaseUrl}</span> : null}
        </>
      }
      actions={
        <>
          {active ? (
            <Button variant="danger" onClick={cancelExecution} loading={canceling} data-testid="cancel-execution">
              {!canceling ? <Square aria-hidden="true" className="h-3.5 w-3.5" /> : null}
              {execution.status === 'QUEUED' ? 'Cancel queued execution' : 'Cancel execution'}
            </Button>
          ) : null}
          {!active ? (
            <Button variant="secondary" onClick={compareWithBaselines} loading={comparing} data-testid="compare-execution">
              {!comparing ? <RefreshCw aria-hidden="true" className="h-4 w-4" /> : null}
              Compare with baselines
            </Button>
          ) : null}
          <a
            href={execution.reportHtmlUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-elevated px-3.5 text-sm font-medium text-fg hover:bg-line/50"
            data-testid="printable-report"
          >
            <Printer aria-hidden="true" className="h-4 w-4" />
            Printable HTML
          </a>
          <a
            href={execution.reportJsonUrl}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85"
            data-testid="download-json-report"
          >
            <FileJson aria-hidden="true" className="h-4 w-4" />
            Download JSON
          </a>
        </>
      }
    >
      {/* Live / result banner */}
      {execution.status === 'QUEUED' ? (
        <div role="status" className="mb-5 rounded-lg border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-accent">
          <p className="font-semibold">Queued — the worker has not started this execution yet.</p>
          <p className="mt-1 text-accent/90">
            Nothing is running. A worker process must send a heartbeat and claim this job. This page polls the persisted record every 1.5 seconds and shows
            cancelled if you cancel it or if the worker claims it.
          </p>
        </div>
      ) : null}

      {execution.status === 'RUNNING' ? (
        <div role="status" className="mb-5 rounded-lg border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-accent">
          <p className="font-semibold">
            Running — {executedSteps} of {execution.steps.length} step{execution.steps.length === 1 ? '' : 's'} finished
            {execution.cancelRequested ? ' · cancellation requested' : ''}.
          </p>
          <p className="mt-1 text-accent/90">
            Progress below comes from step rows the worker persisted. Step results and screenshots appear as they are written.
          </p>
        </div>
      ) : null}

      {execution.status === 'PASSED' ? (
        <div className="mb-5 flex items-start gap-3 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
          <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Every executed step passed.</p>
            <p className="mt-1 text-success/90">
              {execution.duration !== null ? `Finished in ${formatDuration(execution.duration)}. ` : ''}
              {consoleErrors > 0 ? `${consoleErrors} console error(s) were still recorded — review the console tab.` : 'No console errors were recorded.'}
            </p>
          </div>
        </div>
      ) : null}

      {isTerminalStatus(execution.status) && (execution.status === 'FAILED' || execution.status === 'TIMED_OUT' || execution.status === 'ERROR' || execution.status === 'CANCELLED') ? (
        <div
          role="alert"
          data-testid="error-summary"
          className={cn(
            'mb-5 rounded-lg border px-4 py-3 text-sm',
            execution.status === 'CANCELLED' ? 'border-warning/30 bg-warning/10 text-warning' : 'border-failure/30 bg-failure/10 text-failure',
          )}
        >
          <p className="font-semibold">
            {execution.status === 'FAILED'
              ? execution.journeyIsIntentionalFailure
                ? 'Failed as intended. This journey is a marked intentional-failure scenario.'
                : 'Test failure — the application did not satisfy at least one step.'
              : execution.status === 'TIMED_OUT'
                ? 'Timed out — the execution exceeded its global timeout.'
                : execution.status === 'CANCELLED'
                  ? 'Cancelled — this execution did not run to completion.'
                  : 'Execution error — the infrastructure could not complete the run.'}
          </p>
          <p className="mt-1 break-words font-mono text-xs leading-relaxed">
            {execution.errorCategory ? <span className="font-semibold">{execution.errorCategory}: </span> : null}
            {execution.errorSummary ?? 'No error summary was recorded.'}
          </p>
          {failedSteps > 0 ? <p className="mt-1 text-xs opacity-90">{failedSteps} step(s) failed; open the failed step below for expected vs actual values and screenshots.</p> : null}
        </div>
      ) : null}

      {/* Metadata */}
      <section aria-label="Execution metadata" className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {[
          { label: 'Status', value: <StatusBadge status={execution.status} /> },
          { label: 'Duration', value: formatDuration(execution.duration) },
          { label: 'Started', value: formatDateTime(execution.startedAt) },
          { label: 'Finished', value: formatDateTime(execution.finishedAt) },
          { label: 'Browser', value: `${execution.browser} ${execution.browserVersion ?? ''}`.trim() },
          { label: 'Trigger', value: execution.triggerType },
        ].map((item) => (
          <div key={item.label} className="rounded-lg border border-line bg-surface p-3">
            <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted">{item.label}</p>
            <div className="mt-1.5 break-all font-mono text-xs text-fg">{item.value}</div>
          </div>
        ))}
      </section>

      {execution.config ? (
        <details className="mb-6 rounded-lg border border-line bg-surface">
          <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <span>Configuration snapshot</span>
            <span className="font-mono text-[11px] font-normal text-muted">
              {execution.config.viewport.width}×{execution.config.viewport.height} · {execution.config.failurePolicy} · screenshots {execution.config.screenshotPolicy}
            </span>
          </summary>
          <dl className="grid gap-x-6 gap-y-2 border-t border-line px-4 py-3 font-mono text-[11px] sm:grid-cols-2 lg:grid-cols-3">
            <div><dt className="text-muted">viewport</dt><dd>{execution.config.viewport.width}×{execution.config.viewport.height}</dd></div>
            <div><dt className="text-muted">globalTimeoutMs</dt><dd>{execution.config.globalTimeoutMs}</dd></div>
            <div><dt className="text-muted">stepTimeoutMs</dt><dd>{execution.config.stepTimeoutMs}</dd></div>
            <div><dt className="text-muted">retries</dt><dd>{execution.config.retries}</dd></div>
            <div><dt className="text-muted">failurePolicy</dt><dd>{execution.config.failurePolicy}</dd></div>
            <div><dt className="text-muted">screenshotPolicy</dt><dd>{execution.config.screenshotPolicy}</dd></div>
            <div><dt className="text-muted">visualThreshold</dt><dd>{execution.config.visualThreshold}%</dd></div>
            <div><dt className="text-muted">startAtStepIndex</dt><dd>{execution.startAtStepIndex ?? 'first step'}</dd></div>
            <div><dt className="text-muted">allowedOrigins</dt><dd className="break-all">{execution.config.allowedOrigins.join(', ') || 'none'}</dd></div>
            <div><dt className="text-muted">maskRegions</dt><dd>{execution.config.maskRegions.length}</dd></div>
          </dl>
        </details>
      ) : null}

      {/* Visual comparisons */}
      <section aria-labelledby="comparisons-heading" className="mb-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="comparisons-heading" className="text-sm font-semibold">Visual comparisons</h2>
          <span className="font-mono text-[11px] text-muted">pixel comparison with pngjs · no AI</span>
        </div>
        {execution.comparisons.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line bg-surface px-4 py-5 text-sm text-muted">
            <p className="font-medium text-fg">No visual comparisons for this execution.</p>
            <p className="mt-1">
              Approve a step screenshot as a baseline below. Future executions of this journey compare that step automatically; use “Compare with baselines”
              to compare this execution now. Comparisons are skipped for steps without a baseline.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {execution.comparisons.map((comparison) => {
              const step = stepByKey.get(comparison.stepKey);
              return (
                <ComparisonCard
                  key={comparison.id}
                  comparison={comparison}
                  step={step}
                  stepLabel={step ? `Step ${step.stepIndex + 1} · ${actionLabel(step.actionType)}${step.label ? ` — ${step.label}` : ''}` : comparison.stepKey}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* Steps */}
      <section aria-labelledby="steps-heading" className="mb-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="steps-heading" className="text-sm font-semibold">Steps</h2>
          <span className="font-mono text-[11px] text-muted">
            {execution.steps.length} step(s) · {execution.steps.filter((s) => s.status === 'PASSED').length} passed · {failedSteps} failed ·{' '}
            {execution.steps.filter((s) => s.status === 'SKIPPED').length} skipped
          </span>
        </div>
        {execution.steps.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line bg-surface px-4 py-6 text-sm text-muted">
            {execution.status === 'QUEUED'
              ? 'Step rows are created when the worker claims this queued execution.'
              : 'No step records were created for this execution.'}
          </div>
        ) : (
          <ol className="space-y-3">
            {execution.steps.map((step) => (
              <li key={step.id} id={`step-${step.stepIndex + 1}`} className={cn('rounded-lg border bg-surface', step.status === 'FAILED' ? 'border-failure/40' : 'border-line')}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-elevated font-mono text-[11px] text-muted">
                    {step.stepIndex + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      <span>{actionLabel(step.actionType)}</span>
                      {step.label ? <span className="font-normal text-muted">— {step.label}</span> : null}
                      <span className="font-mono text-[10.5px] font-normal text-muted">{step.stepKey}</span>
                    </p>
                  </div>
                  <StatusBadge status={step.status} />
                  <span className="w-16 text-right font-mono text-[11px] text-muted">{formatDuration(step.duration)}</span>
                </div>
                <div className="space-y-2 px-4 py-3 text-xs">
                  {step.target ? (
                    <div className="flex gap-2">
                      <span className="w-16 shrink-0 font-mono text-[10.5px] uppercase text-muted">target</span>
                      <code className="min-w-0 break-all font-mono text-fg">{step.target}</code>
                    </div>
                  ) : null}
                  {step.expected ? (
                    <div className="flex gap-2">
                      <span className="w-16 shrink-0 font-mono text-[10.5px] uppercase text-muted">expected</span>
                      <span className="min-w-0 break-words font-mono text-fg">{step.expected}</span>
                    </div>
                  ) : null}
                  {step.actual !== null ? (
                    <div className="flex gap-2">
                      <span className="w-16 shrink-0 font-mono text-[10.5px] uppercase text-muted">actual</span>
                      <span className="min-w-0 break-words font-mono text-fg">{step.actual}</span>
                    </div>
                  ) : null}
                  {step.note ? (
                    <div className="flex gap-2">
                      <span className="w-16 shrink-0 font-mono text-[10.5px] uppercase text-muted">note</span>
                      <span className="text-muted">{step.note}</span>
                    </div>
                  ) : null}
                  {step.errorMessage || step.errorCategory ? (
                    <div className="mt-1 rounded-md border border-failure/30 bg-failure/10 px-3 py-2 text-failure">
                      <p>
                        <span className="font-mono text-[10.5px] font-semibold uppercase">{step.errorCategory ?? 'UNKNOWN'}</span>
                        <span className="ml-2 break-words font-mono text-[11px]">{step.errorMessage}</span>
                      </p>
                      <p className="mt-1 font-mono text-[10.5px] opacity-80">
                        failed at {formatDateTime(step.finishedAt)} · step started {formatDateTime(step.startedAt)}
                      </p>
                    </div>
                  ) : null}
                  {step.evidence.length > 0 ? (
                    <div className="flex flex-wrap items-start gap-3 pt-1">
                      {step.evidence.map((evidence) => (
                        <div key={evidence.id} className="w-44">
                          <button
                            type="button"
                            onClick={() => openViewer(evidence.id)}
                            className="group relative block w-full overflow-hidden rounded-md border border-line bg-bg"
                            aria-label={`Open ${evidence.evidenceType.toLowerCase().replace(/_/g, ' ')} for step ${step.stepIndex + 1}`}
                          >
                            <img src={evidence.viewUrl} alt={`Step ${step.stepIndex + 1} ${evidence.evidenceType.toLowerCase().replace(/_/g, ' ')}`} loading="lazy" className="h-24 w-full object-cover object-top transition-opacity group-hover:opacity-80" />
                            <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[9.5px] text-white">
                              {evidence.evidenceType.toLowerCase().replace(/_/g, ' ')}
                            </span>
                          </button>
                          {evidence.evidenceType === 'STEP_SCREENSHOT' ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="mt-1 h-7 w-full text-[11px]"
                              loading={approvingId === evidence.id}
                              disabled={approvedIds.has(evidence.id)}
                              onClick={() => void approveBaseline(evidence)}
                              data-testid={`approve-baseline-${evidence.id}`}
                            >
                              {approvedIds.has(evidence.id) ? 'Baseline approved' : 'Approve as baseline'}
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Evidence gallery */}
      <section aria-labelledby="evidence-heading" className="mb-8">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="evidence-heading" className="text-sm font-semibold">Captured evidence</h2>
          <span className="font-mono text-[11px] text-muted">{images.length} image file(s) stored</span>
        </div>
        {images.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line bg-surface px-4 py-5 text-sm text-muted">
            No screenshots were captured for this execution. Screenshot steps always capture evidence; automatic failure or per-step screenshots depend on the
            project screenshot policy.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {images.map((evidence) => {
              const step = evidence.stepKey ? stepByKey.get(evidence.stepKey) : null;
              return (
                <figure key={evidence.id} className="overflow-hidden rounded-lg border border-line bg-surface">
                  <button type="button" onClick={() => openViewer(evidence.id)} className="block w-full bg-bg" aria-label={`View ${evidence.evidenceType.toLowerCase().replace(/_/g, ' ')}`}>
                    <img src={evidence.viewUrl} alt={`${evidence.evidenceType.toLowerCase().replace(/_/g, ' ')}${step ? ` from step ${step.stepIndex + 1}` : ''}`} loading="lazy" className="h-36 w-full object-cover object-top" />
                  </button>
                  <figcaption className="space-y-1 px-3 py-2 text-[11px]">
                    <p className="flex items-center justify-between gap-2 font-semibold text-fg">
                      <span>{evidence.evidenceType.toLowerCase().replace(/_/g, ' ')}</span>
                      <span className="font-mono font-normal text-muted">{evidenceSize(evidence) ?? ''}</span>
                    </p>
                    <p className="text-muted">
                      {step ? `Step ${step.stepIndex + 1} · ${actionLabel(step.actionType)}` : 'Execution-level capture'}
                    </p>
                    <p className="font-mono text-[10px] text-muted">{formatDateTime(evidence.createdAt)}</p>
                    <div className="flex items-center gap-3 pt-0.5">
                      <button type="button" onClick={() => openViewer(evidence.id)} className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                        <ImageIcon aria-hidden="true" className="h-3 w-3" />
                        View
                      </button>
                      <a href={evidence.downloadUrl} className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                        <Download aria-hidden="true" className="h-3 w-3" />
                        Download
                      </a>
                    </div>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        )}
      </section>

      {/* Console and network events */}
      <section aria-labelledby="logs-heading" className="mb-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="logs-heading" className="text-sm font-semibold">Browser events</h2>
          <div role="tablist" aria-label="Event type" className="flex rounded-md border border-line bg-surface p-0.5">
            <button
              type="button"
              role="tab"
              aria-selected={logTab === 'console'}
              onClick={() => setLogTab('console')}
              className={cn('rounded px-3 py-1 text-xs font-medium', logTab === 'console' ? 'bg-elevated text-fg' : 'text-muted hover:text-fg')}
            >
              Console ({consoleEvents.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={logTab === 'network'}
              onClick={() => setLogTab('network')}
              className={cn('rounded px-3 py-1 text-xs font-medium', logTab === 'network' ? 'bg-elevated text-fg' : 'text-muted hover:text-fg')}
            >
              Network failures ({execution.networkEvents.length})
            </button>
          </div>
        </div>

        {logTab === 'console' ? (
          <div className="rounded-lg border border-line bg-surface">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
              <label htmlFor="console-filter" className="text-[11px] text-muted">Show</label>
              <select
                id="console-filter"
                value={consoleFilter}
                onChange={(event) => setConsoleFilter(event.target.value as typeof consoleFilter)}
                className="h-7 rounded-md border border-line bg-bg px-2 text-xs text-fg"
              >
                <option value="all">All events ({consoleEvents.length})</option>
                <option value="error">Errors ({consoleErrors})</option>
                <option value="warning">Warnings ({consoleEvents.filter((e) => e.level === 'warning' || e.level === 'warn').length})</option>
                <option value="other">Info and logs ({consoleEvents.filter((e) => e.level !== 'error' && e.level !== 'warning' && e.level !== 'warn').length})</option>
              </select>
              <span className="ml-auto font-mono text-[10.5px] text-muted">messages, locations and uncaught errors; no request bodies</span>
            </div>
            {filteredConsole.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted">
                {consoleEvents.length === 0 ? 'No browser console messages were recorded.' : 'No console events match this filter.'}
              </p>
            ) : (
              <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
                {filteredConsole.map((event) => (
                  <li key={event.id} className="px-3 py-2">
                    <details>
                      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-xs [&::-webkit-details-marker]:hidden">
                        <span className={cn('rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase', levelTone(event.level))}>{event.level}</span>
                        <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-fg">{event.message}</span>
                        <span className="font-mono text-[10px] text-muted">{formatDateTime(event.createdAt)}</span>
                      </summary>
                      <div className="mt-2 rounded-md border border-line bg-bg p-2.5">
                        <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-fg">{event.message}</pre>
                        {event.location ? <p className="mt-1.5 break-all font-mono text-[10.5px] text-muted">{event.location}</p> : null}
                        <p className="mt-1 font-mono text-[10.5px] text-muted">{formatDateTime(event.createdAt)}</p>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-line bg-surface">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
              <label htmlFor="network-filter" className="text-[11px] text-muted">Show</label>
              <select
                id="network-filter"
                value={networkFilter}
                onChange={(event) => setNetworkFilter(event.target.value as typeof networkFilter)}
                className="h-7 rounded-md border border-line bg-bg px-2 text-xs text-fg"
              >
                <option value="all">All network failures ({execution.networkEvents.length})</option>
                <option value="failed">Failed requests ({execution.networkEvents.filter((e) => e.failureReason).length})</option>
                <option value="http-error">HTTP 4xx / 5xx ({execution.networkEvents.filter((e) => (e.statusCode ?? 0) >= 400).length})</option>
              </select>
              <span className="ml-auto font-mono text-[10.5px] text-muted">no headers or bodies are stored</span>
            </div>
            {filteredNetwork.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted">
                {execution.networkEvents.length === 0 ? 'No failed requests and no HTTP 4xx/5xx responses were recorded.' : 'No network events match this filter.'}
              </p>
            ) : (
              <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
                {filteredNetwork.map((event) => (
                  <li key={event.id} className="px-3 py-2">
                    <details>
                      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-xs [&::-webkit-details-marker]:hidden">
                        <span className="rounded border border-line bg-elevated px-1.5 py-0.5 font-mono text-[10px] font-semibold">{event.method}</span>
                        <span className={cn('rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold', event.statusCode && event.statusCode >= 400 ? 'border-failure/30 bg-failure/10 text-failure' : 'border-warning/30 bg-warning/10 text-warning')}>
                          {event.statusCode ?? 'FAILED'}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-fg">{event.url}</span>
                        <span className="font-mono text-[10px] text-muted">{formatDateTime(event.createdAt)}</span>
                      </summary>
                      <dl className="mt-2 space-y-1 rounded-md border border-line bg-bg p-2.5 font-mono text-[11px]">
                        <div><dt className="inline text-muted">url: </dt><dd className="inline break-all text-fg">{event.url}</dd></div>
                        {event.failureReason ? <div><dt className="inline text-muted">failure: </dt><dd className="inline break-words text-warning">{event.failureReason}</dd></div> : null}
                        {event.statusCode !== null ? <div><dt className="inline text-muted">status: </dt><dd className="inline text-fg">{event.statusCode}</dd></div> : null}
                        {event.resourceType ? <div><dt className="inline text-muted">resource: </dt><dd className="inline text-fg">{event.resourceType}</dd></div> : null}
                        <div><dt className="inline text-muted">time: </dt><dd className="inline text-fg">{formatDateTime(event.createdAt)}</dd></div>
                      </dl>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <Link href="/executions" className="inline-flex items-center gap-1 hover:text-fg">
          <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
          Back to executions
        </Link>
        <span aria-hidden="true">·</span>
        <a href={execution.reportJsonUrl} className="inline-flex items-center gap-1 hover:text-fg">
          <FileJson aria-hidden="true" className="h-3.5 w-3.5" />
          JSON report
        </a>
        <a href={execution.reportHtmlUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-fg">
          <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
          HTML report
        </a>
      </div>

      {/* Evidence viewer */}
      <Dialog
        open={viewerIndex !== null && Boolean(viewerEvidence)}
        onClose={() => setViewerIndex(null)}
        title={
          viewerEvidence
            ? `${viewerEvidence.evidenceType.toLowerCase().replace(/_/g, ' ')} · ${viewerEvidence.stepKey ? `step ${(stepByKey.get(viewerEvidence.stepKey)?.stepIndex ?? 0) + 1}` : 'execution-level'}`
            : 'Evidence'
        }
        description={viewerEvidence ? `Execution ${execution.id} · captured ${formatDateTime(viewerEvidence.createdAt)}` : undefined}
        size="xl"
        footer={
          viewerEvidence ? (
            <>
              <span className="mr-auto font-mono text-[11px] text-muted">
                {viewerIndex !== null ? `${viewerIndex + 1} / ${images.length}` : ''}
                {evidenceSize(viewerEvidence) ? ` · ${evidenceSize(viewerEvidence)}` : ''} · zoom {Math.round(zoom * 100)}%
              </span>
              <Button variant="secondary" size="sm" onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))} aria-label="Zoom out">
                <ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />
                Zoom out
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))} aria-label="Zoom in">
                <ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />
                Zoom in
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setZoom(1)}>
                Fit
              </Button>
              <a href={viewerEvidence.viewUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs font-medium hover:bg-elevated">
                <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                Full size
              </a>
              <a href={viewerEvidence.downloadUrl} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-fg px-2.5 text-xs font-semibold text-bg hover:bg-fg/85">
                <Download aria-hidden="true" className="h-3.5 w-3.5" />
                Download PNG
              </a>
            </>
          ) : null
        }
      >
        {viewerEvidence ? (
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <Button variant="secondary" size="sm" onClick={() => { setViewerIndex((i) => (i === null ? null : (i - 1 + images.length) % images.length)); setZoom(1); }} disabled={images.length < 2}>
                <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />
                Previous
              </Button>
              <span className="truncate font-mono text-[11px] text-muted">
                {viewerEvidence.stepKey ? (() => { const step = stepByKey.get(viewerEvidence.stepKey as string); return step ? `Step ${step.stepIndex + 1} · ${actionLabel(step.actionType)}${step.label ? ` — ${step.label}` : ''}` : viewerEvidence.stepKey; })() : 'Final execution capture'}
              </span>
              <Button variant="secondary" size="sm" onClick={() => { setViewerIndex((i) => (i === null ? null : (i + 1) % images.length)); setZoom(1); }} disabled={images.length < 2}>
                Next
                <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="max-h-[62vh] overflow-auto rounded-lg border border-line bg-bg p-2">
              <img
                key={viewerEvidence.id}
                src={viewerEvidence.viewUrl}
                alt={`Evidence captured by Chromium for execution ${execution.id}`}
                style={{ width: `${zoom * 100}%`, maxWidth: 'none' }}
                className="h-auto max-w-none rounded"
              />
            </div>
            <dl className="mt-3 grid gap-2 text-[11px] sm:grid-cols-3">
              <div><dt className="font-mono uppercase text-muted">execution</dt><dd className="break-all font-mono text-fg">{execution.id}</dd></div>
              <div><dt className="font-mono uppercase text-muted">captured</dt><dd className="font-mono text-fg">{formatDateTime(viewerEvidence.createdAt)}</dd></div>
              <div><dt className="font-mono uppercase text-muted">evidence type</dt><dd className="font-mono text-fg">{viewerEvidence.evidenceType}</dd></div>
            </dl>
          </div>
        ) : null}
      </Dialog>
    </PageShell>
  );
}

function ComparisonCard({ comparison, stepLabel }: { comparison: ComparisonDTO; step?: StepDTO; stepLabel: string }) {
  const images: Array<{ label: string; url: string | null; caption: string }> = [
    { label: 'Baseline', url: comparison.baselineImageUrl, caption: 'Approved reference' },
    { label: 'Captured', url: comparison.capturedImageUrl, caption: 'This execution' },
    { label: 'Difference', url: comparison.diffImageUrl, caption: 'Red = changed pixels' },
  ];
  return (
    <article className="rounded-lg border border-line bg-surface p-4" data-testid="comparison-card">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">{stepLabel}</h3>
          <p className="mt-0.5 font-mono text-[11px] text-muted">
            changed {comparison.changedPixelCount} px ({comparison.changedPixelPercentage.toFixed(4)}%) · threshold {comparison.threshold}%
            {comparison.normalized ? ' · images normalised to the larger canvas' : ''}
          </p>
        </div>
        <StatusBadge status={comparison.status} />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {images.map((image) => (
          <figure key={image.label}>
            <figcaption className="mb-1 flex items-center justify-between text-[10.5px] font-medium uppercase tracking-wide text-muted">
              <span>{image.label}</span>
            </figcaption>
            <div className="flex h-32 items-start justify-center overflow-hidden rounded-md border border-line bg-bg">
              {image.url ? (
                <a href={image.url} target="_blank" rel="noreferrer" className="block h-full w-full">
                  <img src={image.url} alt={`${image.label} — ${image.caption}`} loading="lazy" className="h-full w-full object-cover object-top" />
                </a>
              ) : (
                <span className="flex h-full items-center px-2 text-center text-[11px] text-muted">Not available</span>
              )}
            </div>
            <p className="mt-1 text-[10.5px] text-muted">{image.caption}</p>
          </figure>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-muted">
        Changed pixels are evidence to inspect, not proof of a regression. Mask dynamic regions in project settings to reduce noise.
      </p>
    </article>
  );
}
