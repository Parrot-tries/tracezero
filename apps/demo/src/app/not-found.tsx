import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6" data-testid="not-found">
      <p className="text-xs font-semibold uppercase tracking-wide text-pine">404</p>
      <h1 className="mt-2 font-serif text-3xl tracking-tight">We could not find that page</h1>
      <p className="mt-2 text-sm text-ink-soft">It may have moved, or the link is out of date.</p>
      <Link href="/" className="btn-primary mt-6">
        Back to the homepage
      </Link>
    </div>
  );
}
