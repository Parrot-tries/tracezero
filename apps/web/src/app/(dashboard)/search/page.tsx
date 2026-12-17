import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageShell } from '@/components/page-shell';
import { DemoBadge, IntentionalFailureBadge, StatusBadge } from '@/components/status-badge';
import { Button, Input } from '@/components/ui';
import { getCurrentUser } from '@/server/auth';
import { listExecutionsForUser, listJourneysForUser, listProjectsForUser } from '@/server/queries';
import { formatDateTime } from '@/lib/utils';

export const metadata: Metadata = { title: 'Search' };
export const dynamic = 'force-dynamic';

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 80);
  const projects = await listProjectsForUser(user.id);
  const shellProjects = projects.map((project) => ({ id: project.id, name: project.name, isDemo: project.isDemo }));

  let matchedProjects: typeof projects = [];
  let matchedJourneys: Awaited<ReturnType<typeof listJourneysForUser>> = [];
  let matchedExecutions: Awaited<ReturnType<typeof listExecutionsForUser>>['items'] = [];
  if (q) {
    const needle = q.toLowerCase();
    const [journeys, executions] = await Promise.all([listJourneysForUser(user.id, { q }), listExecutionsForUser(user.id, { q, pageSize: 10 })]);
    matchedProjects = projects.filter((project) =>
      [project.name, project.description, project.baseUrl].some((value) => value.toLowerCase().includes(needle)),
    );
    matchedJourneys = journeys;
    matchedExecutions = executions.items;
  }
  const total = matchedProjects.length + matchedJourneys.length + matchedExecutions.length;

  return (
    <PageShell
      user={user}
      projects={shellProjects}
      breadcrumbs={[{ label: 'Search' }]}
      title={q ? `Search results for “${q}”` : 'Search'}
      description="Search across your projects, journeys and execution IDs. Server-side search on records you own only."
    >
      <form method="get" action="/search" role="search" className="mb-6 flex max-w-xl items-end gap-2">
        <div className="flex-1">
          <label htmlFor="search-page-q" className="mb-1 block text-[11px] font-medium text-muted">
            Query
          </label>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <Input id="search-page-q" name="q" defaultValue={q} placeholder="Project, journey name or execution ID" className="h-9 pl-8 text-sm" maxLength={80} autoFocus />
          </div>
        </div>
        <Button type="submit" variant="primary">Search</Button>
      </form>

      {!q ? (
        <p className="text-sm text-muted">Type a query above. Press “/” anywhere in the dashboard to jump to the top bar search.</p>
      ) : total === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-muted">
          Nothing matched “{q}”. Try a shorter term, or paste the first characters of an execution ID.
        </div>
      ) : (
        <div className="space-y-8">
          {matchedProjects.length > 0 ? (
            <section aria-labelledby="search-projects">
              <h2 id="search-projects" className="mb-2 text-sm font-semibold">Projects ({matchedProjects.length})</h2>
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {matchedProjects.map((project) => (
                  <li key={project.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div>
                      <Link href={`/projects/${project.id}`} className="text-sm font-medium hover:text-accent hover:underline">{project.name}</Link>
                      {project.isDemo ? <DemoBadge label="Demo" className="ml-1.5" /> : null}
                      <p className="mt-0.5 text-xs text-muted">{project.description || 'No description'}</p>
                    </div>
                    <span className="font-mono text-[11px] text-muted">{project.baseUrl}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {matchedJourneys.length > 0 ? (
            <section aria-labelledby="search-journeys">
              <h2 id="search-journeys" className="mb-2 text-sm font-semibold">Journeys ({matchedJourneys.length})</h2>
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {matchedJourneys.map((journey) => (
                  <li key={journey.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0">
                      <Link href={`/journeys/${journey.id}`} className="text-sm font-medium hover:text-accent hover:underline">{journey.name}</Link>
                      {journey.isIntentionalFailure ? <IntentionalFailureBadge className="ml-1.5" /> : null}
                      <p className="mt-0.5 truncate text-xs text-muted">{journey.projectName} · {journey.stepCount} step(s) · {journey.description || 'No description'}</p>
                    </div>
                    <StatusBadge status={journey.status} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {matchedExecutions.length > 0 ? (
            <section aria-labelledby="search-executions">
              <h2 id="search-executions" className="mb-2 text-sm font-semibold">Executions ({matchedExecutions.length})</h2>
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {matchedExecutions.map((execution) => (
                  <li key={execution.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0">
                      <Link href={`/executions/${execution.id}`} className="font-mono text-xs text-accent hover:underline">{execution.id}</Link>
                      <p className="mt-0.5 text-xs text-muted">{execution.projectName} · {execution.journeyName}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={execution.status} />
                      <span className="font-mono text-[11px] text-muted">{formatDateTime(execution.createdAt)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </PageShell>
  );
}
