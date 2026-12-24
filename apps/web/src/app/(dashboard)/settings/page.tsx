import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Activity, BookOpen, ShieldCheck, UserRound } from 'lucide-react';
import { PageShell } from '@/components/page-shell';
import { DemoBadge } from '@/components/status-badge';
import { getCurrentUser } from '@/server/auth';
import { isDemoLoginEnabled } from '@/server/features';
import { getWorkerStatus, listProjectsForUser } from '@/server/queries';
import { formatRelative } from '@/lib/utils';

export const metadata: Metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const [projects, worker] = await Promise.all([listProjectsForUser(user.id), getWorkerStatus()]);
  const shellProjects = projects.map((project) => ({ id: project.id, name: project.name, isDemo: project.isDemo }));
  const demoLoginEnabled = isDemoLoginEnabled();
  const allowLocal = process.env.TRACEZERO_ALLOW_LOCAL_ORIGINS !== 'false';
  const storageDriver = (process.env.EVIDENCE_STORAGE ?? 'local').toLowerCase() === 's3' ? 's3' : 'local';

  return (
    <PageShell
      user={user}
      projects={shellProjects}
      breadcrumbs={[{ label: 'Settings' }]}
      title="Settings"
      description="Account identity, worker health and workspace configuration. Execution settings (timeouts, viewport, screenshot policy, visual threshold, allowed origins) are configured per project, because they affect what a browser run is allowed to do."
    >
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <UserRound aria-hidden="true" className="h-4 w-4 text-accent" />
            Account
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">Name</dt>
              <dd className="mt-0.5">{user.name}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">Email</dt>
              <dd className="mt-0.5 font-mono text-xs">{user.email}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">User ID</dt>
              <dd className="mt-0.5 break-all font-mono text-xs text-muted">{user.id}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-muted">
            Passwords are hashed with bcrypt. Sessions use an HttpOnly cookie that stores a random token; only its SHA-256 hash is kept in the database. This
            workspace does not have profile editing or account recovery yet.
          </p>
        </section>

        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Activity aria-hidden="true" className="h-4 w-4 text-accent" />
            Worker
          </h2>
          <div className="mt-4 flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${worker.online ? 'bg-success' : 'bg-failure'}`} aria-hidden="true" />
            <span className="text-sm font-medium">{worker.online ? 'Online' : 'Offline — no recent heartbeat'}</span>
          </div>
          <p className="mt-1 text-xs text-muted">
            {worker.online
              ? `${worker.activeWorkers} worker heartbeat(s) within the TTL.`
              : 'Queued executions stay QUEUED until a worker process starts polling. Start it with "npm run worker" on the computer that can launch Chromium.'}
          </p>
          <dl className="mt-4 space-y-2 font-mono text-[11px]">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">last heartbeat</dt>
              <dd>{worker.lastSeenAt ? formatRelative(worker.lastSeenAt) : 'never'}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">current executions</dt>
              <dd>
                {worker.currentExecutions.length === 0
                  ? 'none'
                  : worker.currentExecutions.map((id) => (
                      <Link key={id} href={`/executions/${id}`} className="mr-2 text-accent hover:underline">
                        {id.slice(0, 12)}
                      </Link>
                    ))}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">heartbeat TTL</dt>
              <dd>{process.env.WORKER_HEARTBEAT_TTL_MS ?? '15000'} ms</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-lg border border-line bg-surface p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold">Project execution settings</h2>
          <p className="mt-1 text-xs text-muted">Open a project to edit its base URL, allowed origins, timeout limits, viewport, screenshot policy and visual threshold.</p>
          {projects.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              No projects yet.{' '}
              <Link href="/projects" className="font-medium text-accent hover:underline">
                Create a project
              </Link>
              .
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Project</th>
                    <th className="px-3 py-2 font-medium">Base URL</th>
                    <th className="px-3 py-2 font-medium">Viewport</th>
                    <th className="px-3 py-2 font-medium">Global / step timeout</th>
                    <th className="px-3 py-2 font-medium">Screenshots</th>
                    <th className="px-3 py-2 font-medium">Visual threshold</th>
                    <th className="px-3 py-2 font-medium">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {projects.map((project) => (
                    <tr key={project.id}>
                      <td className="px-3 py-2.5 text-xs font-medium">
                        {project.name}
                        {project.isDemo ? <DemoBadge label="Demo" className="ml-1.5" /> : null}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-muted">{project.baseUrl}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">{project.settings.viewport.width}×{project.settings.viewport.height}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">{project.settings.globalTimeoutMs} / {project.settings.stepTimeoutMs} ms</td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">{project.settings.screenshotPolicy}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">{project.settings.visualThreshold}%</td>
                      <td className="px-3 py-2.5 text-xs">
                        <Link href={`/projects/${project.id}`} className="font-medium text-accent hover:underline">
                          Open
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Runtime environment (non-secret)</h2>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Evidence storage driver</dt>
              <dd className="font-mono">{storageDriver}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Demo login enabled</dt>
              <dd className="font-mono">{String(demoLoginEnabled)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Local origins allowed for execution</dt>
              <dd className="font-mono">{String(allowLocal)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Public app URL</dt>
              <dd className="font-mono">{process.env.NEXT_PUBLIC_APP_URL ?? 'not set'}</dd>
            </div>
          </dl>
          <p className="mt-3 text-[11px] text-muted">Secrets (SESSION_SECRET, database URL, S3 credentials) are never sent to the browser.</p>
        </section>

        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Security and documentation</h2>
          <div className="mt-3 space-y-2 text-sm">
            <Link href="/docs" className="flex items-center gap-2 text-muted hover:text-fg">
              <BookOpen aria-hidden="true" className="h-4 w-4" />
              Documentation and journey format
            </Link>
            <Link href="/docs#security" className="flex items-center gap-2 text-muted hover:text-fg">
              <ShieldCheck aria-hidden="true" className="h-4 w-4" />
              Security model summary
            </Link>
          </div>
          <p className="mt-3 text-xs text-muted">
            Repository documents: SECURITY.md, docs/security-model.md, docs/deployment.md and docs/execution-engine.md. Browser navigation is restricted to allowed
            origins; private, loopback (outside local development) and cloud metadata destinations are rejected.
          </p>
        </section>
      </div>
    </PageShell>
  );
}
