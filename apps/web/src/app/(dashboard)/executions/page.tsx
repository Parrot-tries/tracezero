import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { AutoRefresh } from '@/components/auto-refresh';
import { PageShell } from '@/components/page-shell';
import { DemoBadge, IntentionalFailureBadge, StatusBadge } from '@/components/status-badge';
import { Button, Input, Select } from '@/components/ui';
import { getCurrentUser } from '@/server/auth';
import { listExecutionsForUser, listJourneysForUser, listProjectsForUser, type ExecutionFilters } from '@/server/queries';
import { formatDateTime, formatDuration, isTerminalStatus } from '@/lib/utils';

export const metadata: Metadata = { title: 'Executions' };
export const dynamic = 'force-dynamic';

const STATUSES = ['QUEUED', 'RUNNING', 'PASSED', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'ERROR'];
const TRIGGERS = ['MANUAL', 'API', 'DEMO', 'CI', 'CLI'];

function parseDate(value: string | undefined, endOfDay: boolean): Date | undefined {
  if (!value) return undefined;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = dateOnly ? new Date(`${value}T00:00:00.000Z`) : new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  if (dateOnly && endOfDay) date.setUTCHours(23, 59, 59, 999);
  return date;
}

export default async function ExecutionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const raw = await searchParams;
  const get = (key: string): string => {
    const value = raw[key];
    return typeof value === 'string' ? value.trim() : '';
  };

  const [projects, journeys] = await Promise.all([listProjectsForUser(user.id), listJourneysForUser(user.id)]);
  const status = STATUSES.includes(get('status')) ? get('status') : '';
  const triggerType = TRIGGERS.includes(get('triggerType')) ? get('triggerType') : '';
  const projectId = projects.some((project) => project.id === get('projectId')) ? get('projectId') : '';
  const journeyId = journeys.some((journey) => journey.id === get('journeyId')) ? get('journeyId') : '';
  const fromRaw = get('from');
  const toRaw = get('to');
  const q = get('q').slice(0, 80);
  const pageNumber = Math.max(1, Math.min(10_000, Number(get('page')) || 1));

  const filters: ExecutionFilters = {
    ...(status ? { status } : {}),
    ...(triggerType ? { triggerType } : {}),
    ...(projectId ? { projectId } : {}),
    ...(journeyId ? { journeyId } : {}),
    ...(q ? { q } : {}),
    ...(parseDate(fromRaw, false) ? { from: parseDate(fromRaw, false) } : {}),
    ...(parseDate(toRaw, true) ? { to: parseDate(toRaw, true) } : {}),
    page: pageNumber,
    pageSize: 20,
  };
  const result = await listExecutionsForUser(user.id, filters);
  const active = result.items.some((execution) => !isTerminalStatus(execution.status));
  const shellProjects = projects.map((project) => ({ id: project.id, name: project.name, isDemo: project.isDemo }));
  const hasFilters = Boolean(status || triggerType || projectId || journeyId || fromRaw || toRaw || q);

  const pageHref = (page: number): string => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ status, triggerType, projectId, journeyId, from: fromRaw, to: toRaw, q })) {
      if (value) params.set(key, value);
    }
    if (page > 1) params.set('page', String(page));
    const query = params.toString();
    return query ? `/executions?${query}` : '/executions';
  };

  const scopeJourneys = projectId ? journeys.filter((journey) => journey.projectId === projectId) : journeys;

  return (
    <PageShell
      user={user}
      projects={shellProjects}
      breadcrumbs={[{ label: 'Executions' }]}
      title="Executions"
      description="Every execution is a real worker run. Click an execution to open its report: step results, screenshots, console events, network failures and visual comparisons."
      meta={active ? <AutoRefresh active={active} /> : undefined}
    >
      <form method="get" action="/executions" className="mb-5 rounded-lg border border-line bg-surface p-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
          <div>
            <label htmlFor="filter-status" className="mb-1 block text-[11px] font-medium text-muted">Status</label>
            <Select id="filter-status" name="status" defaultValue={status} className="h-8 text-xs">
              <option value="">Any status</option>
              {STATUSES.map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="filter-project" className="mb-1 block text-[11px] font-medium text-muted">Project</label>
            <Select id="filter-project" name="projectId" defaultValue={projectId} className="h-8 text-xs">
              <option value="">Any project</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>{project.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="filter-journey" className="mb-1 block text-[11px] font-medium text-muted">Journey</label>
            <Select id="filter-journey" name="journeyId" defaultValue={journeyId} className="h-8 text-xs">
              <option value="">Any journey</option>
              {scopeJourneys.map((journey) => (
                <option key={journey.id} value={journey.id}>{journey.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="filter-trigger" className="mb-1 block text-[11px] font-medium text-muted">Trigger</label>
            <Select id="filter-trigger" name="triggerType" defaultValue={triggerType} className="h-8 text-xs">
              <option value="">Any trigger</option>
              {TRIGGERS.map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="filter-from" className="mb-1 block text-[11px] font-medium text-muted">From</label>
            <Input id="filter-from" name="from" type="date" defaultValue={fromRaw} className="h-8 text-xs" />
          </div>
          <div>
            <label htmlFor="filter-to" className="mb-1 block text-[11px] font-medium text-muted">To</label>
            <Input id="filter-to" name="to" type="date" defaultValue={toRaw} className="h-8 text-xs" />
          </div>
          <div>
            <label htmlFor="filter-q" className="mb-1 block text-[11px] font-medium text-muted">Execution ID</label>
            <Input id="filter-q" name="q" defaultValue={q} placeholder="Paste an ID or prefix" className="h-8 font-mono text-xs" maxLength={80} />
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit" size="sm" variant="secondary" className="h-8">Apply</Button>
            {hasFilters ? (
              <Link href="/executions" className="px-1.5 py-1.5 text-xs text-muted hover:text-fg">Reset</Link>
            ) : null}
          </div>
        </div>
      </form>

      <div className="mb-2 flex items-center justify-between text-xs text-muted">
        <span>
          {result.total} execution{result.total === 1 ? '' : 's'}
          {hasFilters ? ' match the current filters' : ''}
        </span>
        <span className="font-mono">page {result.page} of {result.totalPages}</span>
      </div>

      {result.items.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center">
          <Play aria-hidden="true" className="mx-auto h-7 w-7 text-muted" />
          <h2 className="mt-3 text-base font-semibold">{hasFilters ? 'No executions match these filters' : 'No executions yet'}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            {hasFilters
              ? 'Adjust or reset the filters to see more results.'
              : 'Run a journey from its editor, or use the guided demo to create real executions.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {hasFilters ? (
              <Link href="/executions" className="inline-flex h-8 items-center rounded-md border border-line px-3 text-xs font-medium hover:bg-elevated">Reset filters</Link>
            ) : (
              <>
                <Link href="/demo" className="inline-flex h-8 items-center rounded-md bg-fg px-3 text-xs font-semibold text-bg hover:bg-fg/85">Guided demo</Link>
                <Link href="/journeys" className="inline-flex h-8 items-center rounded-md border border-line px-3 text-xs font-medium hover:bg-elevated">Journeys</Link>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Execution</th>
                  <th className="px-4 py-2.5 font-medium">Project</th>
                  <th className="px-4 py-2.5 font-medium">Journey</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Trigger</th>
                  <th className="px-4 py-2.5 font-medium">Browser</th>
                  <th className="px-4 py-2.5 font-medium">Start time</th>
                  <th className="px-4 py-2.5 text-right font-medium">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.items.map((execution) => (
                  <tr key={execution.id} className="align-top hover:bg-elevated/40">
                    <td className="px-4 py-3">
                      <Link href={`/executions/${execution.id}`} className="font-mono text-xs text-accent hover:underline" title={execution.id}>
                        {execution.id}
                      </Link>
                      {execution.errorSummary || execution.failedStep ? (
                        <p className="mt-1 max-w-64 truncate text-[11px] text-muted" title={execution.failedStep?.errorMessage ?? execution.errorSummary ?? ''}>
                          {execution.errorSummary ?? execution.failedStep?.errorMessage}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/projects/${execution.projectId}`} className="text-xs text-muted hover:text-fg hover:underline">{execution.projectName}</Link>
                      {execution.projectIsDemo ? <DemoBadge label="Demo" className="ml-1.5" /> : null}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/journeys/${execution.journeyId}`} className="text-xs font-medium text-fg hover:text-accent hover:underline">{execution.journeyName}</Link>
                      {execution.journeyIsIntentionalFailure ? <IntentionalFailureBadge className="ml-1.5" /> : null}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={execution.status} /></td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted">{execution.triggerType}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted">
                      {execution.browser}
                      {execution.browserVersion ? <span className="block text-[10px] text-muted/80">{execution.browserVersion}</span> : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-muted">{formatDateTime(execution.startedAt ?? execution.createdAt)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-muted">{formatDuration(execution.duration)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result.totalPages > 1 ? (
        <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-xs">
          {result.page > 1 ? (
            <Link href={pageHref(result.page - 1)} className="inline-flex h-8 items-center gap-1 rounded-md border border-line px-3 font-medium hover:bg-elevated">
              <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />
              Previous
            </Link>
          ) : (
            <span className="inline-flex h-8 items-center gap-1 rounded-md border border-line px-3 font-medium opacity-40">
              <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />
              Previous
            </span>
          )}
          <span className="font-mono text-muted">Showing {(result.page - 1) * result.pageSize + 1}–{Math.min(result.total, result.page * result.pageSize)} of {result.total}</span>
          {result.page < result.totalPages ? (
            <Link href={pageHref(result.page + 1)} className="inline-flex h-8 items-center gap-1 rounded-md border border-line px-3 font-medium hover:bg-elevated">
              Next
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <span className="inline-flex h-8 items-center gap-1 rounded-md border border-line px-3 font-medium opacity-40">
              Next
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
            </span>
          )}
        </nav>
      ) : null}
    </PageShell>
  );
}
