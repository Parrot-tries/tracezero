import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-muted">404 · not found</p>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">This page does not exist</h1>
      <p className="mt-3 max-w-md text-sm text-muted">
        The page may have been removed, or the record does not exist for your account. Records owned by other users return 404 on purpose.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link href="/" className="inline-flex h-9 items-center rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85">
          Open TRACEZERO
        </Link>
        <Link href="/docs" className="inline-flex h-9 items-center rounded-md border border-line bg-elevated px-3.5 text-sm font-medium hover:bg-line/50">
          Documentation
        </Link>
      </div>
    </div>
  );
}
