'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';

/** Periodically refresh server components while any execution is still active. */
export function AutoRefresh({ active, label }: { active: boolean; label?: string }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => router.refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [active, router]);
  if (!active) return null;
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-accent" aria-live="polite">
      <RefreshCw aria-hidden="true" className="h-3 w-3 animate-spin" />
      {label ?? 'Live · refreshing every 2 s'}
    </span>
  );
}
