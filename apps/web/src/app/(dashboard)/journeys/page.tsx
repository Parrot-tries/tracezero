import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus, Route, Search } from 'lucide-react';
import { PageShell } from '@/components/page-shell';
import { DemoBadge, IntentionalFailureBadge, StatusBadge } from '@/components/status-badge';
import { Button, Input, Select } from '@/components/ui';
import { getCurrentUser } from '@/server/auth';
import { listJourneysForUser, listProjectsForUser } from '@/server/queries';
import { formatDateTime } from '@/lib/utils';

export const metadata: Metadata = { title: 'Journeys' };
export const dynamic = 'force-dynamic';

export default async function JourneysPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string; q?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const [projects, rawJourneys] = await Promise.all([listProjectsForUser(user.id), listJourneysForUser(user.id, { q: sp.q?.slice(0, 80) })]);
  const projectId = sp.project && projects.some((project) => project.id === sp.project) ? sp.project : '';
  const journeys = projectId ? rawJourneys.filter((journey) => journey.projectId === projectId) : rawJourneys;
  const shellProjects = projects.map((project) => ({ id: project.id, name: project.name, isDemo: project.isDemo }));

  return (
    <PageShell
      user={user}
      projects={shellProjects}
      breadcrumbs={[{ label: 'Journeys' }]}
      title="Journeys"
      description="A journey is a versioned list of browser actions and deterministic assertions. Open one to edit, validate and run it."
      actions={
        <Link href="/journeys/new" className="inline-flex h-9 items-center gap-2 rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85">
          <Plus aria-hidden="true" className="h-4 w-4" />
          New journey
        </Link>
      }
    >
      <form method="get" action="/journeys" className="mb-6 flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-3">
        <div className="w-64 max-w-full">
          <label htmlFor="journey-filter-project" className="mb-1 block text-[11px] font-medium text-muted">
            Project
          </label>
          <Select id="journey-filter-project" name="project" defaultValue={projectId} className="h-8 text-xs">
            <option value="">All projects</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
                {project.isDemo ? ' (demo)' : ''}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-52 flex-1">
          <label htmlFor="journey-filter-q" className="mb-1 block text-[11px] font-medium text-muted">
            Search
          </label>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <Input id="journey-filter-q" name="q" defaultValue={sp.q ?? ''} placeholder="Journey name or description" className="h-8 pl-8 text-xs" maxLength={80} />
          </div>
        </div>
        <Button type="submit" size="sm" variant="secondary">
          Filter
        </Button>
        {projectId || sp.q ? (
          <Link href="/journeys" className="px-2 py-1.5 text-xs text-muted hover:text-fg">
            Reset
          </Link>
        ) : null}
      </form>

      {projects.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center">
          <Route aria-hidden="true" className="mx-auto h-8 w-8 text-muted" />
          <h2 className="mt-4 text-lg font-semibold">Create a project first</h2>
          <p className="mt-2 text-sm text-muted">Journeys belong to a project, and a project defines the base URL and allowed origins.</p>
          <Link href="/projects" className="mt-5 inline-flex h-9 items-center gap-2 rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85">
            Go to projects
          </Link>
        </div>
      ) : journeys.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-muted">
          <Route aria-hidden="true" className="mx-auto mb-3 h-6 w-6" />
          {sp.q || projectId ? 'No journeys match these filters.' : 'No journeys yet. Create one to start testing a user flow.'}
          <div className="mt-4">
            <Link href="/journeys/new" className="inline-flex h-9 items-center gap-2 rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85">
              <Plus aria-hidden="true" className="h-4 w-4" />
              New journey
            </Link>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Journey</th>
                  <th className="px-4 py-2.5 font-medium">Project</th>
                  <th className="px-4 py-2.5 text-right font-medium">Steps</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Last execution</th>
                  <th className="px-4 py-2.5 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {journeys.map((journey) => (
                  <tr key={journey.id} className="align-top hover:bg-elevated/40">
                    <td className="px-4 py-3">
                      <Link href={`/journeys/${journey.id}`} className="flex items-center gap-1.5 font-medium text-fg hover:text-accent hover:underline">
                        {journey.name}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {journey.isIntentionalFailure ? <IntentionalFailureBadge /> : null}
                        <span className="max-w-lg truncate text-xs text-muted">{journey.description || 'No description'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/projects/${journey.projectId}`} className="text-xs text-muted hover:text-fg hover:underline">
                        {journey.projectName}
                      </Link>
                      {journey.projectIsDemo ? <DemoBadge label="Demo" className="ml-1.5" /> : null}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{journey.stepCount}</td>
                    <td className="px-4 py-3"><StatusBadge status={journey.status} /></td>
                    <td className="px-4 py-3">
                      {journey.lastExecution ? (
                        <Link href={`/executions/${journey.lastExecution.id}`} className="inline-flex items-center gap-1.5 hover:underline">
                          <StatusBadge status={journey.lastExecution.status} />
                        </Link>
                      ) : (
                        <span className="font-mono text-[11px] text-muted">Never run</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-muted">{formatDateTime(journey.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </PageShell>
  );
}
