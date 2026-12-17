'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('Dashboard route error:', error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center px-4 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-failure/30 bg-failure/10 text-failure">
        <TriangleAlert aria-hidden="true" className="h-6 w-6" />
      </span>
      <h1 className="mt-5 text-xl font-semibold tracking-tight">This page could not be loaded</h1>
      <p className="mt-2 text-sm text-muted">
        The server returned an error while loading this view. Your data was not changed. You can retry, or go back to the overview.
      </p>
      {error.digest ? <p className="mt-3 font-mono text-[11px] text-muted">reference: {error.digest}</p> : null}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={reset}
          className="inline-flex h-9 items-center rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85"
        >
          Try again
        </button>
        <Link href="/overview" className="inline-flex h-9 items-center rounded-md border border-line bg-elevated px-3.5 text-sm font-medium hover:bg-line/50">
          Go to overview
        </Link>
      </div>
    </div>
  );
}
