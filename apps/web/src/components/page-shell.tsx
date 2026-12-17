'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown, ChevronRight, LogOut, Moon, Search, Settings, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { apiFetch } from '@/lib/api-client';
import { MobileMenuButton, useShell, type ShellProject } from './app-shell';

export interface Crumb {
  label: string;
  href?: string;
}

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isDark = !mounted || resolvedTheme !== 'light';
  return (
    <button
      type="button"
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      className={className ?? 'rounded-md p-2 text-muted hover:bg-elevated hover:text-fg'}
    >
      {isDark ? <Sun aria-hidden="true" className="h-4 w-4" /> : <Moon aria-hidden="true" className="h-4 w-4" />}
    </button>
  );
}

interface TopbarUser {
  name: string;
  email: string;
}

function Topbar({ breadcrumbs, user, projects }: { breadcrumbs: Crumb[]; user: TopbarUser; projects: ShellProject[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [searchValue, setSearchValue] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [searchRef, setSearchRef] = useState<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      event.preventDefault();
      searchRef?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [searchRef]);

  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const signOut = async () => {
    setSigningOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Even if the request fails, send the user to the login page.
    }
    router.push('/login');
    router.refresh();
  };

  return (
    <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-bg/90 px-3 backdrop-blur sm:px-5">
      <MobileMenuButton />
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="flex items-center gap-1 overflow-hidden text-sm">
          {breadcrumbs.map((crumb, index) => {
            const last = index === breadcrumbs.length - 1;
            return (
              <li key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1">
                {index > 0 ? <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted/60" /> : null}
                {crumb.href && !last ? (
                  <Link href={crumb.href} className="truncate rounded px-1 py-0.5 text-muted hover:bg-elevated hover:text-fg">
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current={last ? 'page' : undefined} className={last ? 'truncate px-1 font-medium text-fg' : 'truncate px-1 text-muted'}>
                    {crumb.label}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="hidden items-center gap-2 md:flex">
        <label htmlFor="project-switcher" className="sr-only">
          Open project
        </label>
        <select
          id="project-switcher"
          aria-label="Open project"
          value=""
          onChange={(event) => {
            if (event.target.value) router.push(`/projects/${event.target.value}`);
          }}
          className="h-8 w-44 rounded-md border border-line bg-bg px-2 text-xs text-muted hover:text-fg"
        >
          <option value="">Jump to project…</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </div>

      <form
        action="/search"
        method="get"
        role="search"
        className="hidden items-center sm:flex"
        onSubmit={() => setSearchValue(searchValue.trim())}
      >
        <label htmlFor="global-search" className="sr-only">
          Search projects, journeys and executions
        </label>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input
            ref={setSearchRef}
            id="global-search"
            name="q"
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            placeholder="Search…"
            maxLength={80}
            className="h-8 w-36 rounded-md border border-line bg-bg pl-8 pr-6 text-xs text-fg placeholder:text-muted/70 focus:w-48 focus:outline-2 focus:outline-offset-1 focus:outline-accent"
          />
          <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-line px-1 text-[10px] text-muted lg:block">/</kbd>
        </div>
      </form>

      <ThemeToggle />

      <details className="group relative">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-elevated [&::-webkit-details-marker]:hidden">
          <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-elevated text-[11px] font-semibold">
            {initials || 'U'}
          </span>
          <span className="hidden max-w-28 truncate text-xs font-medium lg:inline">{user.name}</span>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 text-muted" />
          <span className="sr-only">User menu for {user.name}</span>
        </summary>
        <div className="absolute right-0 z-50 mt-2 w-60 rounded-lg border border-line bg-surface p-1.5 shadow-2xl">
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <div className="my-1 border-t border-line" />
          <Link href="/settings" className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-muted hover:bg-elevated hover:text-fg">
            <Settings aria-hidden="true" className="h-4 w-4" />
            Settings
          </Link>
          <Link href={pathname.startsWith('/docs') ? '/overview' : '/docs'} className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-muted hover:bg-elevated hover:text-fg">
            {pathname.startsWith('/docs') ? 'Dashboard' : 'Documentation'}
          </Link>
          <button
            type="button"
            onClick={signOut}
            disabled={signingOut}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-muted hover:bg-elevated hover:text-fg disabled:opacity-50"
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </details>
    </header>
  );
}

/**
 * Standard page frame: top bar with breadcrumbs, page heading, description and
 * contextual actions. Used by every dashboard page.
 */
export function PageShell({
  breadcrumbs,
  title,
  description,
  actions,
  meta,
  children,
  user,
  projects,
}: {
  breadcrumbs: Crumb[];
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  user: TopbarUser;
  projects: ShellProject[];
}) {
  return (
    <>
      <Topbar breadcrumbs={breadcrumbs} user={user} projects={projects} />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-fg sm:text-2xl">{title}</h1>
            {description ? <p className="mt-1.5 max-w-3xl text-sm text-muted">{description}</p> : null}
            {meta ? <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
        {children}
      </div>
    </>
  );
}

/** Re-export so pages can use the mobile drawer state if needed. */
export { useShell };
