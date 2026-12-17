import {
  AlertTriangle,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  FileText,
  Loader2,
  MinusCircle,
  Radio,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { cn, statusLabel } from '@/lib/utils';

type Tone = 'success' | 'failure' | 'warning' | 'muted' | 'accent';

const TONES: Record<Tone, string> = {
  success: 'border-success/30 bg-success/10 text-success',
  failure: 'border-failure/30 bg-failure/10 text-failure',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  muted: 'border-line bg-elevated text-muted',
  accent: 'border-accent/30 bg-accent/10 text-accent',
};

function iconFor(status: string): { tone: Tone; icon: ReactNode } {
  switch (status) {
    case 'PASSED':
    case 'MATCH':
    case 'ACTIVE':
      return { tone: 'success', icon: <CircleCheck aria-hidden="true" className="h-3.5 w-3.5" /> };
    case 'FAILED':
    case 'CHANGED':
    case 'ERROR':
      return { tone: 'failure', icon: <CircleX aria-hidden="true" className="h-3.5 w-3.5" /> };
    case 'TIMED_OUT':
      return { tone: 'failure', icon: <Clock aria-hidden="true" className="h-3.5 w-3.5" /> };
    case 'CANCELLED':
      return { tone: 'warning', icon: <MinusCircle aria-hidden="true" className="h-3.5 w-3.5" /> };
    case 'RUNNING':
      return { tone: 'accent', icon: <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" /> };
    case 'QUEUED':
    case 'PENDING':
      return { tone: 'muted', icon: <CircleDashed aria-hidden="true" className="h-3.5 w-3.5" /> };
    case 'SKIPPED':
      return { tone: 'muted', icon: <MinusCircle aria-hidden="true" className="h-3.5 w-3.5" /> };
    case 'DRAFT':
      return { tone: 'muted', icon: <FileText aria-hidden="true" className="h-3.5 w-3.5" /> };
    case 'ARCHIVED':
      return { tone: 'muted', icon: <MinusCircle aria-hidden="true" className="h-3.5 w-3.5" /> };
    default:
      return { tone: 'muted', icon: <CircleDashed aria-hidden="true" className="h-3.5 w-3.5" /> };
  }
}

/** Status pill that always combines an icon and a text label (never color alone). */
export function StatusBadge({ status, className, label }: { status: string; className?: string; label?: string }) {
  const { tone, icon } = iconFor(status);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-5',
        TONES[tone],
        className,
      )}
    >
      {icon}
      {label ?? statusLabel(status)}
    </span>
  );
}

export function DemoBadge({ label = 'Demo data', className }: { label?: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold leading-5 text-accent',
        className,
      )}
    >
      <Sparkles aria-hidden="true" className="h-3 w-3" />
      {label}
    </span>
  );
}

export function IntentionalFailureBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-semibold leading-5 text-warning',
        className,
      )}
    >
      <AlertTriangle aria-hidden="true" className="h-3 w-3" />
      Intentional failure
    </span>
  );
}

export function PolicyBadge({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border border-line bg-elevated px-2 py-0.5 text-[11px] font-medium text-muted', className)}>
      <ShieldAlert aria-hidden="true" className="h-3 w-3" />
      URL policy enforced
    </span>
  );
}

export function LiveBadge({ label = 'Live' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
      <Radio aria-hidden="true" className="h-3 w-3" />
      {label}
    </span>
  );
}
