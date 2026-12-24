import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { UserDTO } from '@/lib/types';
import { ThemeToggle } from './page-shell';

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="TRACEZERO home">
      <span className="flex h-8 w-8 items-center justify-center rounded-md border border-line bg-elevated">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 6h16M4 12h10M4 18h6" strokeLinecap="round" />
          <circle cx="18" cy="12" r="2.5" className="text-accent" stroke="currentColor" />
        </svg>
      </span>
      <span className="text-sm font-bold tracking-[0.18em]">TRACEZERO</span>
    </Link>
  );
}

export function PublicNav({ user }: { user: UserDTO | null }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />
        <nav aria-label="Public" className="hidden items-center gap-1 md:flex">
          <Link href="/#problem" className="rounded-md px-3 py-2 text-sm text-muted hover:bg-elevated hover:text-fg">
            Why TRACEZERO
          </Link>
          <Link href="/#workflow" className="rounded-md px-3 py-2 text-sm text-muted hover:bg-elevated hover:text-fg">
            Workflow
          </Link>
          <Link href="/#features" className="rounded-md px-3 py-2 text-sm text-muted hover:bg-elevated hover:text-fg">
            Features
          </Link>
          <Link href="/demo" className="rounded-md px-3 py-2 text-sm text-muted hover:bg-elevated hover:text-fg">
            Demo
          </Link>
          <Link href="/docs" className="rounded-md px-3 py-2 text-sm text-muted hover:bg-elevated hover:text-fg">
            Docs
          </Link>
        </nav>
        <div className="flex items-center gap-1.5">
          <ThemeToggle />
          {user ? (
            <Link
              href="/overview"
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85"
            >
              Open dashboard
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <>
              <Link href="/login" className="rounded-md px-3 py-2 text-sm font-medium text-muted hover:bg-elevated hover:text-fg">
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-fg px-3.5 text-sm font-semibold text-bg hover:bg-fg/85"
              >
                Start testing
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-3 text-sm text-muted">
            Evidence-first browser journey verification. Every result comes from a real Chromium run, with screenshots you can inspect.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-8 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Product</p>
            <ul className="mt-2.5 space-y-2">
              <li><Link href="/#workflow" className="text-muted hover:text-fg">Workflow</Link></li>
              <li><Link href="/#features" className="text-muted hover:text-fg">Features</Link></li>
              <li><Link href="/demo" className="text-muted hover:text-fg">Guided demo</Link></li>
              <li><Link href="/docs" className="text-muted hover:text-fg">Documentation</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Get started</p>
            <ul className="mt-2.5 space-y-2">
              <li><Link href="/register" className="text-muted hover:text-fg">Create an account</Link></li>
              <li><Link href="/login" className="text-muted hover:text-fg">Sign in</Link></li>
              <li><Link href="/overview" className="text-muted hover:text-fg">Dashboard</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Repository docs</p>
            <ul className="mt-2.5 space-y-2 font-mono text-xs text-muted">
              <li>docs/architecture.md</li>
              <li>docs/execution-engine.md</li>
              <li>docs/journey-format.md</li>
              <li>docs/security-model.md</li>
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-1 px-4 py-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© 2026 TRACEZERO. MIT licensed.</p>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://github.com/Parrot-tries/tracezero/blob/main/COMMERCIAL.md"
              className="hover:text-fg"
              rel="noopener"
            >
              Commercial support
            </a>
            <span>Built for developers who need proof, not promises.</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
