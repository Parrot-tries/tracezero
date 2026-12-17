'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Camera, ListChecks, Terminal } from 'lucide-react';
import { actionLabel, cn, formatDuration } from '@/lib/utils';
import { StatusBadge } from '../status-badge';

export interface HeroPreviewStep {
  index: number;
  action: string;
  label: string | null;
  status: string;
  target: string | null;
  duration: number | null;
}

export interface HeroPreviewData {
  executionId: string;
  journeyName: string;
  status: string;
  durationMs: number | null;
  steps: HeroPreviewStep[];
  totalSteps: number;
  screenshotUrl: string | null;
  screenshotStepLabel: string | null;
  consoleErrors: number;
  networkFailures: number;
  real: boolean;
}

const SAMPLE: HeroPreviewData = {
  executionId: 'sample-preview',
  journeyName: 'Add product to cart',
  status: 'PASSED',
  durationMs: 2840,
  steps: [
    { index: 0, action: 'navigate', label: 'Open a product', status: 'PASSED', target: '/products/signal-keyboard', duration: 412 },
    { index: 1, action: 'click', label: 'Add to cart', status: 'PASSED', target: "[data-testid='add-to-cart']", duration: 198 },
    { index: 2, action: 'assertText', label: 'Check the cart total', status: 'PASSED', target: "[data-testid='cart-total']", duration: 86 },
    { index: 3, action: 'screenshot', label: 'Capture the cart', status: 'PASSED', target: 'viewport', duration: 142 },
  ],
  totalSteps: 4,
  screenshotUrl: null,
  screenshotStepLabel: null,
  consoleErrors: 0,
  networkFailures: 0,
  real: false,
};

/**
 * Product preview shown in the landing hero. When the demo workspace has real
 * executions, the component shows data from the latest one. Otherwise it shows
 * a clearly labelled illustrative preview.
 */
export function HeroPreview({ preview }: { preview: HeroPreviewData | null }) {
  const data = preview ?? SAMPLE;
  const [tab, setTab] = useState<'steps' | 'screenshot'>('steps');

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
      <div className="flex items-center gap-2 border-b border-line bg-elevated/60 px-4 py-2.5">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
        </span>
        <span className="ml-2 truncate font-mono text-[11px] text-muted">
          {data.real ? `execution ${data.executionId.slice(0, 12)}` : 'illustrative preview'}
        </span>
        <span className="ml-auto flex items-center gap-2">
          {data.real ? (
            <span className="rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">Real run</span>
          ) : (
            <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[10px] font-semibold text-warning">Sample · run the demo</span>
          )}
          <StatusBadge status={data.status} />
        </span>
      </div>

      <div className="flex flex-col gap-3 px-4 pb-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-fg">{data.journeyName}</p>
          <p className="mt-0.5 font-mono text-[11px] text-muted">
            {data.totalSteps} steps · {formatDuration(data.durationMs)} · {data.consoleErrors} console errors · {data.networkFailures} network failures
          </p>
        </div>
        <div role="tablist" aria-label="Preview panel" className="flex shrink-0 rounded-md border border-line bg-bg p-0.5">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'steps'}
            onClick={() => setTab('steps')}
            className={cn('inline-flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium', tab === 'steps' ? 'bg-elevated text-fg' : 'text-muted hover:text-fg')}
          >
            <ListChecks aria-hidden="true" className="h-3 w-3" />
            Steps
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'screenshot'}
            onClick={() => setTab('screenshot')}
            className={cn('inline-flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium', tab === 'screenshot' ? 'bg-elevated text-fg' : 'text-muted hover:text-fg')}
          >
            <Camera aria-hidden="true" className="h-3 w-3" />
            Screenshot
          </button>
        </div>
      </div>

      <div className="mx-4 mb-4 overflow-hidden rounded-lg border border-line bg-bg">
        {tab === 'steps' ? (
          <ol className="divide-y divide-line">
            {data.steps.map((step) => (
              <li key={step.index} className="flex items-center gap-3 px-3 py-2.5">
                <span className="w-4 shrink-0 font-mono text-[11px] text-muted">{step.index + 1}</span>
                <StatusBadge status={step.status} label="" className="px-1.5" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-fg">
                    {actionLabel(step.action)}
                    {step.label ? <span className="font-normal text-muted"> — {step.label}</span> : null}
                  </p>
                  <p className="truncate font-mono text-[11px] text-muted">{step.target ?? '—'}</p>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-muted">{step.duration !== null ? `${step.duration} ms` : '—'}</span>
              </li>
            ))}
            {data.totalSteps > data.steps.length ? (
              <li className="px-3 py-2 font-mono text-[11px] text-muted">+ {data.totalSteps - data.steps.length} more step(s) in the full report</li>
            ) : null}
          </ol>
        ) : (
          <div className="flex aspect-[16/10] items-center justify-center bg-elevated/40">
            {data.screenshotUrl ? (
              <a href={data.screenshotUrl} target="_blank" rel="noreferrer" className="group relative block h-full w-full">
                <img src={data.screenshotUrl} alt="Screenshot captured during the demo execution" className="h-full w-full object-cover object-top" loading="lazy" />
                <span className="absolute bottom-2 right-2 rounded bg-black/70 px-2 py-1 font-mono text-[10px] text-white">
                  {data.screenshotStepLabel ?? 'captured step'}
                </span>
              </a>
            ) : (
              <div className="px-6 text-center">
                <Terminal aria-hidden="true" className="mx-auto h-5 w-5 text-muted" />
                <p className="mt-2 text-xs font-medium text-fg">{data.real ? 'This execution has no screenshot yet.' : 'Real screenshots appear here after a demo run.'}</p>
                <p className="mt-1 text-[11px] text-muted">
                  Screenshots are captured by Chromium during the execution and stored as evidence. Nothing is pre-rendered.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line bg-elevated/40 px-4 py-2.5">
        <span className="font-mono text-[11px] text-muted">chromium · isolated context · URL policy enforced</span>
        <Link href="/demo" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
          Open guided demo
          <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
