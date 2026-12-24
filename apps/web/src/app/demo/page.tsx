import Link from 'next/link';
import type { Metadata } from 'next';
import { prisma } from '@tracezero/database';
import { ArrowRight, CircleCheck, CircleX, Terminal } from 'lucide-react';
import { DemoRunner, type DemoJourneyItem } from '@/components/demo-runner';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { DemoBadge, IntentionalFailureBadge, StatusBadge } from '@/components/status-badge';
import { getCurrentUser } from '@/server/auth';
import { isDemoLoginEnabled } from '@/server/features';
import { getWorkerStatus } from '@/server/queries';
import { formatDuration } from '@/lib/utils';

export const metadata: Metadata = { title: 'Guided demo' };
export const dynamic = 'force-dynamic';

export default async function DemoPage() {
  const user = await getCurrentUser();
  const worker = await getWorkerStatus();

  const project = await prisma.project.findFirst({
    where: { isDemo: true },
    orderBy: { createdAt: 'asc' },
    include: {
      journeys: {
        orderBy: [{ isIntentionalFailure: 'asc' }, { name: 'asc' }],
        include: { executions: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true } } },
      },
      executions: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: { journey: { select: { name: true, isIntentionalFailure: true } } },
      },
    },
  });

  const journeys: DemoJourneyItem[] = (project?.journeys ?? []).map((journey) => {
    let stepCount = 0;
    try {
      const parsed = JSON.parse(journey.definition) as { steps?: unknown[] };
      stepCount = Array.isArray(parsed.steps) ? parsed.steps.length : 0;
    } catch {
      stepCount = 0;
    }
    return {
      id: journey.id,
      name: journey.name,
      description: journey.description,
      stepCount,
      isIntentionalFailure: journey.isIntentionalFailure,
      lastStatus: journey.executions[0]?.status ?? null,
    };
  });

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <PublicNav user={user} />
      <main className="flex-1">
        <section className="border-b border-line">
          <div className="mx-auto max-w-[1100px] px-4 py-12 sm:px-6">
            <p className="font-mono text-xs uppercase tracking-widest text-accent">Guided demonstration · about two minutes</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">See a real failure, with proof.</h1>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted sm:text-base">
              This page uses the seeded <strong className="font-medium text-fg">Fieldwork Supply</strong> sample store. Running a journey queues a real execution,
              the worker drives Chromium, and the results below come from the database. Nothing on this page is simulated in the browser.
            </p>
            <div className="mt-6 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-muted">1 · real project</span>
              <span className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-muted">2 · real journey</span>
              <span className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-muted">3 · real Chromium run</span>
              <span className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-muted">4 · real screenshot evidence</span>
              <span className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-muted">5 · generated report</span>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6">
          {!project ? (
            <div className="rounded-xl border border-warning/30 bg-warning/10 p-6 text-sm text-warning">
              <h2 className="text-base font-semibold">The demo workspace is not seeded yet.</h2>
              <ol className="mt-3 list-inside list-decimal space-y-1.5 text-warning/90">
                <li>Copy <code className="font-mono">.env.example</code> to <code className="font-mono">.env</code></li>
                <li>Run <code className="font-mono">npm run db:migrate</code> then <code className="font-mono">npm run db:seed</code></li>
                <li>Start the demo store with <code className="font-mono">npm run dev:demo</code> (port 3001)</li>
                <li>Start the worker with <code className="font-mono">npm run worker</code></li>
                <li>Reload this page</li>
              </ol>
            </div>
          ) : (
            <div className="grid gap-8 lg:grid-cols-[1.6fr_1fr]">
              <div>
                <div className="mb-5 flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold tracking-tight">{project.name}</h2>
                  <DemoBadge />
                  <span className="font-mono text-[11px] text-muted">{project.baseUrl}</span>
                </div>
                <DemoRunner journeys={journeys} signedIn={Boolean(user)} workerOnline={worker.online} demoLoginEnabled={isDemoLoginEnabled()} />
              </div>

              <aside className="space-y-4">
                <div className="rounded-xl border border-line bg-surface p-5">
                  <h2 className="text-sm font-semibold">Before you run</h2>
                  <ul className="mt-3 space-y-2.5 text-sm text-muted">
                    <li className="flex gap-2">
                      <span className="font-mono text-xs text-accent">1</span>
                      <span>
                        Demo store running at <code className="font-mono text-fg">{project.baseUrl}</code> (<code className="font-mono">npm run dev:demo</code> or{' '}
                        <code className="font-mono">npm start -w @tracezero/demo</code>).
                      </span>
                    </li>
                    <li className="flex gap-2">
                      <span className="font-mono text-xs text-accent">2</span>
                      <span>
                        Worker running: <code className="font-mono text-fg">npm run worker</code>.{' '}
                        {worker.online ? (
                          <span className="font-medium text-success">Heartbeat received.</span>
                        ) : (
                          <span className="font-medium text-warning">No heartbeat right now.</span>
                        )}
                      </span>
                    </li>
                    <li className="flex gap-2">
                      <span className="font-mono text-xs text-accent">3</span>
                      <span>
                        The project&apos;s allowed origin is its base URL. Loopback targets are accepted only for explicitly allowlisted origins.
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="rounded-xl border border-line bg-surface p-5">
                  <h2 className="text-sm font-semibold">What the demo proves</h2>
                  <ul className="mt-3 space-y-2.5 text-sm">
                    <li className="flex gap-2 text-muted">
                      <CircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                      Five journeys should pass: navigation, discovery, cart, form validation and checkout.
                    </li>
                    <li className="flex gap-2 text-muted">
                      <CircleX aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-failure" />
                      <span>
                        Two journeys are marked{' '}
                        <IntentionalFailureBadge className="align-middle" /> and must fail: a missing element and a wrong expected total.
                      </span>
                    </li>
                    <li className="flex gap-2 text-muted">
                      <Terminal aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                      A failure report shows the failed step, expected vs actual, error category, screenshot, console events, network events and downloads.
                    </li>
                  </ul>
                </div>

                {project.executions.length > 0 ? (
                  <div className="rounded-xl border border-line bg-surface p-5">
                    <h2 className="text-sm font-semibold">Latest demo executions</h2>
                    <ul className="mt-3 space-y-2.5">
                      {project.executions.map((execution) => (
                        <li key={execution.id} className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-fg">{execution.journey.name}</p>
                            <p className="font-mono text-[10.5px] text-muted">{formatDuration(execution.duration)}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <StatusBadge status={execution.status} />
                            {user ? (
                              <Link href={`/executions/${execution.id}`} className="inline-flex items-center gap-0.5 font-semibold text-accent hover:underline">
                                Report
                                <ArrowRight aria-hidden="true" className="h-3 w-3" />
                              </Link>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">
                    No demo executions yet. Run the journeys to produce real results.
                  </div>
                )}
              </aside>
            </div>
          )}
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
