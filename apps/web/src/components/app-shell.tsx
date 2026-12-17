'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  Folder,
  Image as ImageIcon,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Route,
  Settings,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip } from './ui';

export interface ShellProject {
  id: string;
  name: string;
  isDemo: boolean;
}

interface ShellContextValue {
  openMobile: () => void;
}

const ShellContext = createContext<ShellContextValue>({ openMobile: () => undefined });

export function useShell(): ShellContextValue {
  return useContext(ShellContext);
}

const NAV_ITEMS = [
  { href: '/overview', label: 'Overview', icon: LayoutDashboard },
  { href: '/projects', label: 'Projects', icon: Folder },
  { href: '/journeys', label: 'Journeys', icon: Route },
  { href: '/executions', label: 'Executions', icon: Play },
  { href: '/baselines', label: 'Visual baselines', icon: ImageIcon },
  { href: '/settings', label: 'Settings', icon: Settings },
  { href: '/docs', label: 'Documentation', icon: BookOpen },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === '/overview') return pathname === '/overview';
  if (href === '/docs') return pathname.startsWith('/docs');
  return pathname === href || pathname.startsWith(`${href}/`);
}

function BrandMark({ collapsed }: { collapsed: boolean }) {
  return (
    <Link href="/overview" className="flex items-center gap-2.5 rounded-md px-1 py-1" aria-label="TRACEZERO overview">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-elevated">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 6h16M4 12h10M4 18h6" strokeLinecap="round" />
          <circle cx="18" cy="12" r="2.5" className="text-accent" stroke="currentColor" />
        </svg>
      </span>
      {!collapsed ? <span className="text-sm font-bold tracking-[0.18em]">TRACEZERO</span> : null}
    </Link>
  );
}

function NavList({
  pathname,
  collapsed,
  onNavigate,
}: {
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Primary" className="flex flex-1 flex-col gap-0.5 px-2 py-4">
      {NAV_ITEMS.map((item) => {
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        const link = (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            aria-label={collapsed ? item.label : undefined}
            className={cn(
              'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors',
              active ? 'bg-elevated text-fg' : 'text-muted hover:bg-elevated/60 hover:text-fg',
              collapsed && 'justify-center px-0',
            )}
          >
            <Icon aria-hidden="true" className={cn('h-4 w-4 shrink-0', active && 'text-accent')} />
            {!collapsed ? <span className="truncate">{item.label}</span> : null}
            {active && !collapsed ? <span className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" /> : null}
          </Link>
        );
        return collapsed ? (
          <Tooltip key={item.href} label={item.label}>
            {link}
          </Tooltip>
        ) : (
          link
        );
      })}
    </nav>
  );
}

export function AppShell({
  user,
  projects: _projects,
  children,
}: {
  user: { name: string; email: string };
  projects: ShellProject[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem('tz_sidebar_collapsed') === '1');
    } catch {
      // Ignore storage errors.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem('tz_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  };

  const showCollapsed = hydrated && collapsed;

  return (
    <ShellContext.Provider value={{ openMobile: () => setMobileOpen(true) }}>
      <div className="min-h-screen bg-bg">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-md focus:bg-elevated focus:px-3 focus:py-2 focus:text-sm focus:text-fg"
        >
          Skip to main content
        </a>

        {/* Desktop sidebar */}
        <aside
          className={cn(
            'no-print fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-surface lg:flex',
            showCollapsed ? 'w-16' : 'w-60',
          )}
        >
          <div className={cn('flex h-14 items-center border-b border-line px-3', showCollapsed ? 'justify-center' : 'justify-between')}>
            <BrandMark collapsed={showCollapsed} />
            {!showCollapsed ? (
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label="Collapse sidebar"
                className="rounded-md p-1.5 text-muted hover:bg-elevated hover:text-fg"
              >
                <PanelLeftClose aria-hidden="true" className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          {showCollapsed ? (
            <div className="flex justify-center border-b border-line py-2">
              <Tooltip label="Expand sidebar">
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label="Expand sidebar"
                  className="rounded-md p-1.5 text-muted hover:bg-elevated hover:text-fg"
                >
                  <PanelLeftOpen aria-hidden="true" className="h-4 w-4" />
                </button>
              </Tooltip>
            </div>
          ) : null}
          <NavList pathname={pathname} collapsed={showCollapsed} />
          <div className={cn('border-t border-line px-4 py-3 text-[11px] text-muted', showCollapsed && 'px-2 text-center')}>
            {showCollapsed ? 'v0.1' : 'v0.1.0 · Local evidence mode'}
          </div>
        </aside>

        {/* Mobile drawer */}
        {mobileOpen ? (
          <div className="no-print fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-black/60" aria-hidden="true" onClick={() => setMobileOpen(false)} />
            <div role="dialog" aria-modal="true" aria-label="Navigation" className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-line bg-surface shadow-2xl">
              <div className="flex h-14 items-center justify-between border-b border-line px-3">
                <BrandMark collapsed={false} />
                <button
                  type="button"
                  aria-label="Close navigation"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-md p-1.5 text-muted hover:bg-elevated hover:text-fg"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
              <NavList pathname={pathname} collapsed={false} onNavigate={() => setMobileOpen(false)} />
              <div className="border-t border-line px-4 py-3 text-[11px] text-muted">{user.email}</div>
            </div>
          </div>
        ) : null}

        <div className={cn('flex min-h-screen flex-col', showCollapsed ? 'lg:pl-16' : 'lg:pl-60')}>
          <div id="main-content" className="flex-1">
            {children}
          </div>
        </div>
      </div>
    </ShellContext.Provider>
  );
}

export function MobileMenuButton() {
  const { openMobile } = useShell();
  return (
    <button
      type="button"
      onClick={openMobile}
      aria-label="Open navigation"
      className="rounded-md p-2 text-muted hover:bg-elevated hover:text-fg lg:hidden"
    >
      <Menu aria-hidden="true" className="h-4.5 w-4.5" />
    </button>
  );
}
