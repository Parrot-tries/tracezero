import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Image as ImageIcon } from 'lucide-react';
import { BaselinesClient } from '@/components/baselines-client';
import { PageShell } from '@/components/page-shell';
import { getCurrentUser } from '@/server/auth';
import { listBaselinesForUser, listProjectsForUser } from '@/server/queries';

export const metadata: Metadata = { title: 'Visual baselines' };
export const dynamic = 'force-dynamic';

export default async function BaselinesPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const [baselines, projects] = await Promise.all([listBaselinesForUser(user.id), listProjectsForUser(user.id)]);
  const shellProjects = projects.map((project) => ({ id: project.id, name: project.name, isDemo: project.isDemo }));
  const active = baselines.filter((baseline) => baseline.active).length;

  return (
    <PageShell
      user={user}
      projects={shellProjects}
      breadcrumbs={[{ label: 'Visual baselines' }]}
      title="Visual baselines"
      description="Approved reference screenshots. A baseline is created from a passing step screenshot in an execution report. Each new approval for the same step replaces the previous active baseline; history is kept as inactive rows."
      meta={
        <span className="font-mono text-[11px] text-muted">
          {active} active · {baselines.length - active} inactive · pixel comparison, threshold set per project
        </span>
      }
    >
      {baselines.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center">
          <ImageIcon aria-hidden="true" className="mx-auto h-8 w-8 text-muted" />
          <h2 className="mt-3 text-base font-semibold">No baselines yet</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted">
            Run a journey that contains a <code className="font-mono text-fg">screenshot</code> step (or enable per-step screenshots in project settings), open the
            execution report and click <strong className="font-medium text-fg">Approve as baseline</strong> on a step screenshot. The next execution of that journey
            compares the same step automatically.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href="/journeys" className="inline-flex h-8 items-center rounded-md bg-fg px-3 text-xs font-semibold text-bg hover:bg-fg/85">Open journeys</Link>
            <Link href="/executions" className="inline-flex h-8 items-center rounded-md border border-line px-3 text-xs font-medium hover:bg-elevated">Browse executions</Link>
          </div>
        </div>
      ) : (
        <BaselinesClient initial={baselines} />
      )}
    </PageShell>
  );
}
