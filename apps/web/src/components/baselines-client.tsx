'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ExternalLink, Trash2 } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { formatDateTime } from '@/lib/utils';
import type { BaselineDTO } from '@/lib/types';
import { ConfirmDialog } from './dialog';
import { DemoBadge } from './status-badge';
import { useToast } from './toast';
import { Button } from './ui';

export function BaselinesClient({ initial }: { initial: BaselineDTO[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [baselines, setBaselines] = useState(initial);
  const [deleting, setDeleting] = useState<BaselineDTO | null>(null);
  const [busy, setBusy] = useState(false);

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await apiFetch(`/api/baselines/${deleting.id}`, { method: 'DELETE' });
      setBaselines((current) => current.filter((item) => item.id !== deleting.id));
      toast({ title: 'Baseline deleted', description: 'Future runs will skip this step until a new baseline is approved.', variant: 'success' });
      setDeleting(null);
      router.refresh();
    } catch (error) {
      toast({ title: 'Could not delete baseline', description: errorMessage(error), variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        {baselines.map((baseline) => (
          <article key={baseline.id} className={`overflow-hidden rounded-lg border bg-surface ${baseline.active ? 'border-line' : 'border-line/70 opacity-80'}`} data-testid="baseline-card">
            <div className="flex items-start gap-3 border-b border-line px-4 py-3">
              <a href={baseline.imageUrl} target="_blank" rel="noreferrer" className="block w-32 shrink-0 overflow-hidden rounded-md border border-line bg-bg" aria-label={`Open baseline image for ${baseline.journeyName}`}>
                <img src={baseline.imageUrl} alt={`Approved baseline for ${baseline.journeyName} step ${baseline.label ?? baseline.stepKey}`} loading="lazy" className="h-20 w-full object-cover object-top" />
              </a>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Link href={`/journeys/${baseline.journeyId}`} className="truncate text-sm font-medium hover:text-accent hover:underline">
                    {baseline.journeyName}
                  </Link>
                  {baseline.projectIsDemo ? <DemoBadge label="Demo" /> : null}
                  <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${baseline.active ? 'border-success/30 bg-success/10 text-success' : 'border-line bg-elevated text-muted'}`}>
                    {baseline.active ? 'Active' : 'Inactive (replaced)'}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted">
                  <Link href={`/projects/${baseline.projectId}`} className="hover:underline">{baseline.projectName}</Link>
                  <span aria-hidden="true"> · </span>
                  <span>{baseline.label ?? 'Step screenshot'}</span>
                </p>
                <p className="mt-1 font-mono text-[11px] text-muted">
                  {baseline.stepKey} · {baseline.width}×{baseline.height} px
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[11px] text-muted">
              <span>
                Approved by {baseline.approvedByName || 'user'} · <span className="font-mono">{formatDateTime(baseline.createdAt)}</span>
              </span>
              <div className="flex items-center gap-1">
                {baseline.sourceExecutionId ? (
                  <Link href={`/executions/${baseline.sourceExecutionId}`} className="inline-flex h-7 items-center gap-1 rounded-md px-2 font-medium text-accent hover:bg-elevated">
                    Source execution
                  </Link>
                ) : null}
                <a href={baseline.imageUrl} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1 rounded-md px-2 font-medium text-accent hover:bg-elevated">
                  <ExternalLink aria-hidden="true" className="h-3 w-3" />
                  Image
                </a>
                <Button variant="ghost" size="sm" className="h-7 px-2 text-failure hover:text-failure" onClick={() => setDeleting(baseline)} data-testid={`delete-baseline-${baseline.id}`}>
                  <Trash2 aria-hidden="true" className="h-3 w-3" />
                  Delete
                </Button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => {
          if (!busy) setDeleting(null);
        }}
        onConfirm={() => void confirmDelete()}
        title="Delete this baseline?"
        description={
          deleting
            ? `The approved baseline for "${deleting.journeyName}" (${deleting.label ?? deleting.stepKey}) and its stored image will be removed. Future executions will skip comparisons for this step until a new baseline is approved.`
            : ''
        }
        confirmLabel="Delete baseline"
        loading={busy}
      />
    </>
  );
}
