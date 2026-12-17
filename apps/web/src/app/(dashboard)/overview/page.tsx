import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  CircleCheck,
  CircleX,
  Clock,
  Folder,
  Gauge,
  Play,
  Plus,
  RefreshCw,
  Server,
  TriangleAlert,
} from 'lucide-react';
import { PageShell } from '@/components/page-shell';
import { DemoBadge, IntentionalFailureBadge, StatusBadge } from '@/components/status-badge';
import { Button, Select } from '@/components/ui';
import { getCurrentUser } from '@/server/auth';
import { getOverviewData } from '@/server/queries';
import { actionLabel, formatDateTime, formatDuration, formatPercent, formatRelative, isTerminalStatus } from '@/lib/utils';

export const metadata: Metadata = { title: 'Overview' };
export const dynamic = 'force-dynamic';

const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
] as const;

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; project?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const rangeKey = RANGES.some((range) => range.value === sp.range) ? (sp.range as string) : '30';
  const rangeDays = rangeKey === 'all' ? null : Number(rangeKey);
  const data = await getOverviewData(user.id, { rangeDays, projectId: sp.project ?? null });

  const shellProjects = data.projects;
  const scopeProject = data.projectId ? data.projects.find((project) => project.id === data.projectId) : null;
  const demoInScope = scopeProject ? scopeProject.isDemo : data.hasDemoProjects;
  const activeCount = data.recent.filter((execution) => !isTerminalStatus(execution.status)).length;
  const isEmpty = data.metrics.total === 0 && data.recent.length === 0;
  const rangeLabel = RANGES.find((range) => range.value === rangeKey)?.label ?? 'Last 30 days';

  return (
    <PageShell
      user={user}
      projects={shellProjects}
      breadcrumbs={[{ label: 'Overview' }]}
      title="Overview"
      description="Real execution data from your projects. Queued and running executions are excluded from success-rate and duration metrics."
      meta={
        <>
          {demoInScope ? <DemoBadge label="Includes demo data" /> : null}
          {data.worker.online ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
              <Server aria-hidden="true" className="h-3 w-3" />
              Worker online · {data.worker.activeWorkers} active
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-semibold text-warning">
              <TriangleAlert aria-hidden="true" className="h-3 w-3" />
              Worker offline
            </span>
          )}
          <span className="font-mono text-[11px] text-muted">
            {data.worker.lastSeenAt ? `heartbeat ${formatRelative(data.worker.lastSeenAt)}` : 'no heartbeat recorded yet'}
          </span>
        </>
      }
      actions={
        <>
          <Link
            href="/executions"
            className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-elevated px-3.5 text-sm font-medium text-fg hover:bg-line/50"
          >
            <Play aria-hidden="true" className="h-4 w-4" />
            Executions
          </Link>
          <Link
            href="/journeys/new"
            className="inline-flex h-9 items-center gap-2 rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            New journey
          </Link>
        </>
      }
    >
      <form method="get" action="/overview" className="mb-6 flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-3">
        <div className="w-40">
          <label htmlFor="filter-range" className="mb-1 block text-[11px] font-medium text-muted">
            Date range
          </label>
          <Select id="filter-range" name="range" defaultValue={rangeKey} className="h-8 text-xs">
            {RANGES.map((range) => (
              <option key={range.value} value={range.value}>
                {range.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-64 max-w-full">
          <label htmlFor="filter-project" className="mb-1 block text-[11px] font-medium text-muted">
            Project
          </label>
          <Select id="filter-project" name="project" defaultValue={data.projectId ?? ''} className="h-8 text-xs">
            <option value="">All projects</option>
            {data.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
                {project.isDemo ? ' (demo)' : ''}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" size="sm" variant="secondary">
          Apply filters
        </Button>
        {data.projectId || rangeKey !== '30' ? (
          <Link href="/overview" className="px-2 py-1.5 text-xs text-muted hover:text-fg">
            Reset
          </Link>
        ) : null}
        <span className="ml-auto hidden font-mono text-[11px] text-muted sm:block">{rangeLabel}</span>
      </form>

      {!data.worker.online ? (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">The worker is not sending a heartbeat.</p>
            <p className="mt-0.5 text-warning/90">
              Start it with <code className="font-mono">npm run worker</code>. Queued executions stay queued (with their real status shown) until a worker claims
              them.
            </p>
          </div>
        </div>
      ) : null}

      {activeCount > 0 ? (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-accent">
          <RefreshCw aria-hidden="true" className="h-4 w-4 animate-spin" />
          <span>
            {activeCount} execution{activeCount === 1 ? ' is' : 's are'} queued or running. Statuses update from persisted worker records.
          </span>
          <Link href="/executions" className="ml-auto font-semibold underline-offset-4 hover:underline">
            Watch executions
          </Link>
        </div>
      ) : null}

      {isEmpty ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center">
          <Gauge aria-hidden="true" className="mx-auto h-8 w-8 text-muted" />
          <h2 className="mt-4 text-lg font-semibold">No executions yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            Metrics and charts appear after a real journey run. No sample numbers are shown here.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/demo" className="inline-flex h-9 items-center gap-2 rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85">
              Open guided demo
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
            <Link href="/projects" className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3.5 text-sm font-medium hover:bg-elevated">
              <Folder aria-hidden="true" className="h-4 w-4" />
              Projects
            </Link>
          </div>
        </div>
      ) : (
        <>
          <section aria-label="Metrics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            {[
              { label: 'Total executions', value: data.metrics.total, icon: Activity, hint: 'Includes queued and running' },
              { label: 'Passed', value: data.metrics.passed, icon: CircleCheck, tone: 'text-success', hint: 'Status PASSED' },
              { label: 'Failed', value: data.metrics.failed, icon: CircleX, tone: 'text-failure', hint: 'Test-level failures' },
              {
                label: 'Success rate',
                value: data.metrics.successRate === null ? '—' : formatPercent(data.metrics.successRate),
                icon: Gauge,
                hint: 'Passed ÷ finished tests',
              },
              {
                label: 'Avg duration',
                value: formatDuration(data.metrics.avgDurationMs),
                icon: Clock,
                hint: 'Finished executions',
              },
              { label: 'Active projects', value: data.metrics.activeProjects, icon: Folder, hint: 'Owned by you' },
            ].map((metric) => {
              const Icon = metric.icon;
              return (
                <div key={metric.label} className="rounded-lg border border-line bg-surface p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{metric.label}</p>
                    <Icon aria-hidden="true" className={`h-3.5 w-3.5 ${metric.tone ?? 'text-muted'}`} />
                  </div>
                  <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{metric.value}</p>
                  <p className="mt-1 text-[11px] text-muted">{metric.hint}</p>
                </div>
              );
            })}
          </section>

          {data.metrics.other > 0 ? (
            <p className="mt-2 font-mono text-[11px] text-muted">
              {data.metrics.other} execution(s) ended as cancelled, timed out or error. They count in the total and in the success-rate denominator.
            </p>
          ) : null}

          <section className="mt-6 grid gap-4 xl:grid-cols-3">
            <div className="rounded-lg border border-line bg-surface p-4">
              <h2 className="text-sm font-semibold">Execution volume over time</h2>
              <p className="mb-3 mt-0.5 text-[11px] text-muted">Finished executions per day</p>
              <VolumeChartLazy data={data.series} />
            </div>
            <div className="rounded-lg border border-line bg-surface p-4">
              <h2 className="text-sm font-semibold">Pass / fail trend</h2>
              <p className="mb-3 mt-0.5 text-[11px] text-muted">Outcome mix per day</p>
              <PassFailChartLazy data={data.series} />
            </div>
            <div className="rounded-lg border border-line bg-surface p-4">
              <h2 className="text-sm font-semibold">Execution duration trend</h2>
              <p className="mb-3 mt-0.5 text-[11px] text-muted">Daily average of finished executions</p>
              <DurationChartLazy data={data.series} />
            </div>
          </section>

          <section className="mt-6 grid gap-4 xl:grid-cols-[1.45fr_1fr]">
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <h2 className="text-sm font-semibold">Recent activity</h2>
                <Link href="/executions" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                  All executions
                  <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
              {data.recent.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted">No executions in this range.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-line text-[10.5px] uppercase tracking-wide text-muted">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Project</th>
                        <th className="px-4 py-2.5 font-medium">Journey</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                        <th className="px-4 py-2.5 text-right font-medium">Duration</th>
                        <th className="px-4 py-2.5 font-medium">Started</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {data.recent.map((execution) => (
                        <tr key={execution.id} className="hover:bg-elevated/40">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1.5">
                              <span className="max-w-36 truncate">{execution.projectName}</span>
                              {execution.projectIsDemo ? <DemoBadge label="Demo" /> : null}
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <Link href={`/executions/${execution.id}`} className="font-medium text-fg hover:text-accent hover:underline">
                              {execution.journeyName}
                            </Link>
                            {execution.journeyIsIntentionalFailure ? <IntentionalFailureBadge className="ml-1.5" /> : null}
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusBadge status={execution.status} />
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-muted">{formatDuration(execution.duration)}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-muted">{formatDateTime(execution.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <h2 className="text-sm font-semibold">Recent failures</h2>
                <Link href="/executions?status=FAILED" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                  Failed executions
                  <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
              {data.recentFailures.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted">No failed executions in this range.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.recentFailures.map((execution) => (
                    <li key={execution.id} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                            <span className="truncate">{execution.journeyName}</span>
                            {execution.journeyIsIntentionalFailure ? <IntentionalFailureBadge /> : null}
                          </p>
                          {execution.failedStep ? (
                            <p className="mt-1 font-mono text-[11px] text-failure">
                              Step {execution.failedStep.stepIndex + 1} · {actionLabel(execution.failedStep.actionType)} · {execution.failedStep.errorCategory ?? 'UNKNOWN'}
                            </p>
                          ) : (
                            <p className="mt-1 font-mono text-[11px] text-failure">{execution.errorCategory ?? 'UNKNOWN'}</p>
                          )}
                          <p className="mt-1 line-clamp-2 break-words text-xs text-muted">{execution.failedStep?.errorMessage ?? execution.errorSummary ?? 'No error summary recorded.'}</p>
                        </div>
                        <Link href={`/executions/${execution.id}`} className="shrink-0 text-xs font-semibold text-accent hover:underline">
                          Report
                        </Link>
                      </div>
                      <p className="mt-1.5 font-mono text-[10.5px] text-muted">{formatDateTime(execution.createdAt)} · {execution.triggerType}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </PageShell>
  );
}

import { DurationChart as DurationChartLazy, PassFailChart as PassFailChartLazy, VolumeChart as VolumeChartLazy } from '@/components/charts';
