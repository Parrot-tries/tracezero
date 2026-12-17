'use client';

import type { OverviewSeriesPoint } from '@/server/queries';
import { formatDuration } from '@/lib/utils';

const WIDTH = 640;
const HEIGHT = 200;
const PAD = { top: 14, right: 10, bottom: 26, left: 34 };

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const base = 10 ** exponent;
  const fraction = value / base;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * base;
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-[200px] items-center justify-center rounded-md border border-dashed border-line text-xs text-muted">{message}</div>
  );
}

function XLabels({ data }: { data: OverviewSeriesPoint[] }) {
  const innerWidth = WIDTH - PAD.left - PAD.right;
  const step = innerWidth / Math.max(1, data.length);
  const every = data.length > 16 ? Math.ceil(data.length / 8) : data.length > 8 ? 2 : 1;
  return (
    <>
      {data.map((point, index) => {
        if (index % every !== 0 && index !== data.length - 1) return null;
        return (
          <text key={point.date} x={PAD.left + step * (index + 0.5)} y={HEIGHT - 8} textAnchor="middle" className="fill-muted font-mono text-[9px]">
            {point.label}
          </text>
        );
      })}
    </>
  );
}

function GridLines({ max, format }: { max: number; format?: (value: number) => string }) {
  const ticks = [0, 0.5, 1];
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  return (
    <>
      {ticks.map((tick) => {
        const value = max * tick;
        const y = PAD.top + innerHeight * (1 - tick);
        return (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y} y2={y} className="stroke-line" strokeDasharray={tick === 0 ? undefined : '3 3'} strokeWidth="1" />
            <text x={PAD.left - 6} y={y + 3} textAnchor="end" className="fill-muted font-mono text-[9px]">
              {format ? format(value) : Math.round(value)}
            </text>
          </g>
        );
      })}
    </>
  );
}

/** Daily execution volume split by outcome. */
export function PassFailChart({ data }: { data: OverviewSeriesPoint[] }) {
  const hasData = data.some((point) => point.total > 0);
  if (!hasData) return <EmptyChart message="No finished executions in this range yet." />;
  const max = niceMax(Math.max(...data.map((point) => point.total)));
  const innerWidth = WIDTH - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const step = innerWidth / data.length;
  const barWidth = Math.max(2, Math.min(22, step * 0.62));
  const label = `Executions per day: ${data.map((p) => `${p.label} ${p.total}`).join(', ')}`;

  return (
    <figure>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full" role="img" aria-label={label}>
        <GridLines max={max} />
        {data.map((point, index) => {
          const x = PAD.left + step * index + (step - barWidth) / 2;
          const parts: Array<{ value: number; className: string; name: string }> = [
            { value: point.passed, className: 'fill-success', name: 'passed' },
            { value: point.failed, className: 'fill-failure', name: 'failed' },
            { value: point.other, className: 'fill-warning', name: 'other' },
          ];
          let y = PAD.top + innerHeight;
          return (
            <g key={point.date}>
              <title>{`${point.date}: ${point.passed} passed, ${point.failed} failed, ${point.other} other`}</title>
              {parts.map((part) => {
                if (part.value <= 0) return null;
                const h = (part.value / max) * innerHeight;
                y -= h;
                return <rect key={part.name} x={x} y={y} width={barWidth} height={Math.max(1, h)} className={part.className} rx="1" />;
              })}
            </g>
          );
        })}
        <XLabels data={data} />
      </svg>
      <figcaption className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-success" aria-hidden="true" />Passed</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-failure" aria-hidden="true" />Failed</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-warning" aria-hidden="true" />Cancelled / timed out / error</span>
      </figcaption>
    </figure>
  );
}

/** Total finished executions per day. */
export function VolumeChart({ data }: { data: OverviewSeriesPoint[] }) {
  const hasData = data.some((point) => point.total > 0);
  if (!hasData) return <EmptyChart message="No finished executions in this range yet." />;
  const max = niceMax(Math.max(...data.map((point) => point.total)));
  const innerWidth = WIDTH - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const step = innerWidth / data.length;
  const barWidth = Math.max(2, Math.min(24, step * 0.55));
  const label = `Execution volume per day: ${data.map((p) => `${p.label} ${p.total}`).join(', ')}`;
  return (
    <figure>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full" role="img" aria-label={label}>
        <GridLines max={max} />
        {data.map((point, index) => {
          const x = PAD.left + step * index + (step - barWidth) / 2;
          const h = (point.total / max) * innerHeight;
          return (
            <g key={point.date}>
              <title>{`${point.date}: ${point.total} execution(s)`}</title>
              {point.total > 0 ? <rect x={x} y={PAD.top + innerHeight - h} width={barWidth} height={Math.max(1, h)} rx="1.5" className="fill-accent" /> : null}
            </g>
          );
        })}
        <XLabels data={data} />
      </svg>
    </figure>
  );
}

/** Average execution duration per day (only days with finished executions). */
export function DurationChart({ data }: { data: OverviewSeriesPoint[] }) {
  const points = data.map((point, index) => ({ point, index })).filter(({ point }) => point.avgDurationMs !== null);
  if (points.length === 0) return <EmptyChart message="Durations appear after executions finish." />;
  const max = niceMax(Math.max(...points.map(({ point }) => point.avgDurationMs ?? 0)));
  const innerWidth = WIDTH - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const step = innerWidth / data.length;
  const coords = points.map(({ point, index }) => ({
    x: PAD.left + step * (index + 0.5),
    y: PAD.top + innerHeight * (1 - (point.avgDurationMs ?? 0) / max),
    point,
  }));
  const path = coords.map((coord, index) => `${index === 0 ? 'M' : 'L'} ${coord.x.toFixed(1)} ${coord.y.toFixed(1)}`).join(' ');
  const label = `Average execution duration per day: ${points.map(({ point }) => `${point.label} ${formatDuration(point.avgDurationMs)}`).join(', ')}`;
  return (
    <figure>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full" role="img" aria-label={label}>
        <GridLines max={max} format={(value) => formatDuration(Math.round(value))} />
        {coords.length > 1 ? <path d={path} fill="none" className="stroke-accent" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /> : null}
        {coords.map((coord) => (
          <g key={coord.point.date}>
            <title>{`${coord.point.date}: avg ${formatDuration(coord.point.avgDurationMs)}`}</title>
            <circle cx={coord.x} cy={coord.y} r="3" className="fill-accent" />
          </g>
        ))}
        <XLabels data={data} />
      </svg>
    </figure>
  );
}
