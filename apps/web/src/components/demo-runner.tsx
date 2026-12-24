'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, CircleAlert, Play, Square, TriangleAlert } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { cn, formatDuration, isTerminalStatus } from '@/lib/utils';
import { Button } from './ui';
import { StatusBadge, IntentionalFailureBadge } from './status-badge';
import { useToast } from './toast';

export interface DemoJourneyItem {
  id: string;
  name: string;
  description: string;
  stepCount: number;
  isIntentionalFailure: boolean;
  lastStatus: string | null;
}

interface RunState {
  executionId?: string;
  status: 'idle' | 'queued' | 'running' | 'done' | 'error';
  finalStatus?: string;
  durationMs?: number | null;
  error?: string;
}

interface ExecuteResponse {
  execution: { id: string; status: string };
}

interface ExecutionResponse {
  execution: { id: string; status: string; duration: number | null };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function DemoRunner({
  journeys,
  signedIn,
  workerOnline,
  demoLoginEnabled = true,
}: {
  journeys: DemoJourneyItem[];
  signedIn: boolean;
  workerOnline: boolean;
  demoLoginEnabled?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [runs, setRuns] = useState<Record<string, RunState>>({});
  const [signingIn, setSigningIn] = useState(false);
  const [runningAll, setRunningAll] = useState(false);
  const [activeJourneyId, setActiveJourneyId] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const updateRun = (id: string, next: Partial<RunState>) => {
    setRuns((current) => ({ ...current, [id]: { ...(current[id] ?? ({ status: 'idle' } as RunState)), ...next } }));
  };

  const enterDemo = async () => {
    setSigningIn(true);
    try {
      await apiFetch('/api/auth/demo-login', { method: 'POST' });
      router.refresh();
    } catch (error) {
      toast({ title: 'Could not open the demo workspace', description: errorMessage(error), variant: 'error' });
    } finally {
      setSigningIn(false);
    }
  };

  const runJourney = async (journey: DemoJourneyItem): Promise<RunState> => {
    try {
      updateRun(journey.id, { status: 'queued', error: undefined, executionId: undefined, finalStatus: undefined });
      const created = await apiFetch<ExecuteResponse>(`/api/journeys/${journey.id}/execute`, {
        method: 'POST',
        body: JSON.stringify({ triggerType: 'DEMO' }),
      });
      const executionId = created.execution.id;
      updateRun(journey.id, { executionId, status: 'queued' });

      const deadline = Date.now() + 120_000;
      let finalStatus = 'QUEUED';
      let duration: number | null = null;
      while (Date.now() < deadline) {
        await sleep(800);
        const polled = await apiFetch<ExecutionResponse>(`/api/executions/${executionId}`);
        finalStatus = polled.execution.status;
        duration = polled.execution.duration;
        if (finalStatus === 'RUNNING' || finalStatus === 'QUEUED') {
          updateRun(journey.id, { status: finalStatus === 'RUNNING' ? 'running' : 'queued' });
        }
        if (isTerminalStatus(finalStatus)) break;
      }
      if (!isTerminalStatus(finalStatus)) {
        updateRun(journey.id, { status: 'error', error: 'The execution did not finish within 120 seconds. Check that the worker is running.' });
        return { executionId, status: 'error', error: 'Timed out waiting for the worker.' };
      }
      updateRun(journey.id, { status: 'done', finalStatus, durationMs: duration, executionId });
      return { executionId, status: 'done', finalStatus, durationMs: duration };
    } catch (error) {
      const message = errorMessage(error);
      updateRun(journey.id, { status: 'error', error: message });
      return { status: 'error', error: message };
    }
  };

  const runAll = async () => {
    setRunningAll(true);
    setFinished(false);
    let passed = 0;
    let expectedFailures = 0;
    let unexpected = 0;
    for (const journey of journeys) {
      setActiveJourneyId(journey.id);
      const result = await runJourney(journey);
      if (result.status === 'done') {
        if (result.finalStatus === 'PASSED' && !journey.isIntentionalFailure) passed += 1;
        else if (result.finalStatus === 'FAILED' && journey.isIntentionalFailure) expectedFailures += 1;
        else unexpected += 1;
      } else {
        unexpected += 1;
      }
    }
    setActiveJourneyId(null);
    setRunningAll(false);
    setFinished(true);
    toast({
      title: `Demo run finished: ${passed} passed, ${expectedFailures} expected failures${unexpected ? `, ${unexpected} unexpected` : ''}`,
      description: unexpected ? 'Open the executions list to inspect what happened.' : 'All executions are real browser runs with stored evidence.',
      variant: unexpected ? 'error' : 'success',
    });
    router.refresh();
  };

  const runSingle = async (journey: DemoJourneyItem) => {
    setActiveJourneyId(journey.id);
    setFinished(false);
    const result = await runJourney(journey);
    setActiveJourneyId(null);
    setFinished(true);
    if (result.status === 'done') {
      toast({
        title: `${journey.name}: ${result.finalStatus}`,
        description: journey.isIntentionalFailure
          ? result.finalStatus === 'FAILED'
            ? 'Failed as intended. Open the report to see the failed step and evidence.'
            : 'This journey is expected to fail, but it passed. Check the demo app.'
          : result.finalStatus === 'PASSED'
            ? 'All steps passed. Open the report to inspect screenshots.'
            : 'The journey failed. Open the report to see why.',
        variant: 'info',
      });
    } else {
      toast({ title: `Could not run ${journey.name}`, description: result.error, variant: 'error' });
    }
    router.refresh();
  };

  const completedIds = Object.entries(runs).filter(([, run]) => run.status === 'done' || run.status === 'error').map(([id]) => id);
  const hasRuns = Object.values(runs).some((run) => run.status !== 'idle');

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold">Run the demo journeys</h2>
          <p className="mt-1 text-sm text-muted">
            {journeys.length} seeded journeys: 5 expected to pass, 2 designed to fail. Each run goes through the real queue and Chromium worker.
          </p>
          {hasRuns ? (
            <p className="mt-1 font-mono text-[11px] text-muted">
              {completedIds.length} of {journeys.length} finished
              {activeJourneyId ? ' · waiting for worker…' : ''}
            </p>
          ) : null}
        </div>
        {!signedIn ? (
          demoLoginEnabled ? (
            <Button variant="primary" size="lg" onClick={enterDemo} loading={signingIn} data-testid="demo-enter">
              Enter the demo workspace
            </Button>
          ) : null
        ) : (
          <Button
            variant="primary"
            size="lg"
            onClick={runAll}
            loading={runningAll}
            disabled={!workerOnline || runningAll}
            data-testid="demo-run-all"
          >
            {!runningAll ? <Play aria-hidden="true" className="h-4 w-4" /> : null}
            {runningAll ? 'Running all journeys…' : 'Run all demo journeys'}
          </Button>
        )}
      </div>

      {signedIn && !workerOnline ? (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">No worker heartbeat detected.</p>
            <p className="mt-1 text-warning/90">
              Start the worker in another terminal with <code className="font-mono">npm run worker</code>. Queued executions wait until the worker claims
              them.
            </p>
          </div>
        </div>
      ) : null}

      {!signedIn ? (
        <p className="text-sm text-muted">
          {demoLoginEnabled
            ? "Sign in first. The demo workspace uses the seeded demo account and never touches other accounts' projects."
            : 'Demo sign-in is disabled on this deployment. Sign in with a local account that owns a project, or enable TRACEZERO_ENABLE_DEMO_LOGIN for a local demo.'}
        </p>
      ) : null}

      <ul className="space-y-3">
        {journeys.map((journey) => {
          const run = runs[journey.id];
          const busy = activeJourneyId === journey.id || run?.status === 'queued' || run?.status === 'running';
          return (
            <li key={journey.id} className="rounded-xl border border-line bg-surface p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold">{journey.name}</h3>
                    {journey.isIntentionalFailure ? <IntentionalFailureBadge /> : null}
                    {journey.lastStatus ? (
                      <span className="font-mono text-[10.5px] text-muted">last: {journey.lastStatus}</span>
                    ) : (
                      <span className="font-mono text-[10.5px] text-muted">not run yet</span>
                    )}
                  </div>
                  <p className="mt-1.5 max-w-3xl text-sm text-muted">{journey.description}</p>
                  <p className="mt-1 font-mono text-[11px] text-muted">{journey.stepCount} steps</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {signedIn ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => runSingle(journey)}
                      disabled={!workerOnline || busy || runningAll}
                      data-testid={`demo-run-${journey.id}`}
                    >
                      {busy ? <Square aria-hidden="true" className="h-3.5 w-3.5" /> : <Play aria-hidden="true" className="h-3.5 w-3.5" />}
                      {busy ? 'Running…' : 'Run'}
                    </Button>
                  ) : null}
                </div>
              </div>

              {run && run.status !== 'idle' ? (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
                  {run.status === 'queued' ? (
                    <StatusBadge status="QUEUED" label="Queued — waiting for the worker" />
                  ) : run.status === 'running' ? (
                    <StatusBadge status="RUNNING" label="Running in Chromium" />
                  ) : run.status === 'error' ? (
                    <span className="inline-flex items-center gap-1.5 text-failure">
                      <CircleAlert aria-hidden="true" className="h-3.5 w-3.5" />
                      {run.error}
                    </span>
                  ) : (
                    <>
                      <StatusBadge status={run.finalStatus ?? 'ERROR'} />
                      {run.durationMs !== undefined && run.durationMs !== null ? (
                        <span className="font-mono text-muted">{formatDuration(run.durationMs)}</span>
                      ) : null}
                      {journey.isIntentionalFailure && run.finalStatus === 'FAILED' ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 font-semibold text-warning">
                          <Check aria-hidden="true" className="h-3 w-3" />
                          Failed as intended
                        </span>
                      ) : null}
                      {journey.isIntentionalFailure && run.finalStatus === 'PASSED' ? (
                        <span className="text-warning">Expected to fail, but passed — check the demo app.</span>
                      ) : null}
                      {run.executionId ? (
                        <Link
                          href={`/executions/${run.executionId}`}
                          className={cn('ml-auto inline-flex items-center gap-1 font-semibold text-accent hover:underline')}
                        >
                          Open report
                        </Link>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {finished && signedIn ? (
        <div className="rounded-xl border border-line bg-elevated/50 p-5 text-sm">
          <p className="font-semibold">See the real output</p>
          <p className="mt-1 text-muted">
            Open the overview for real metrics, or the executions list to inspect a failure step by step. Each report includes the screenshots captured during
            the run.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/overview" className="inline-flex h-8 items-center rounded-md border border-line bg-surface px-3 text-xs font-semibold hover:bg-elevated">
              Open overview
            </Link>
            <Link href="/executions" className="inline-flex h-8 items-center rounded-md border border-line bg-surface px-3 text-xs font-semibold hover:bg-elevated">
              Browse executions
            </Link>
            <Link href="/baselines" className="inline-flex h-8 items-center rounded-md border border-line bg-surface px-3 text-xs font-semibold hover:bg-elevated">
              Visual baselines
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
