'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShoppingBag, UserRound } from 'lucide-react';
import { useStore } from './StoreProvider';

export function StoreHeader() {
  const { user, cartCount, logout, hydrated } = useStore();
  const router = useRouter();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" data-testid="nav-home" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-pine text-sm font-bold text-white">
            F
          </span>
          <span className="font-serif text-lg font-semibold tracking-tight">Fieldwork Supply</span>
        </Link>

        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-3">
          <Link
            href="/products"
            data-testid="nav-products"
            className="rounded-md px-3 py-2 text-sm font-medium text-ink-soft hover:bg-line/50 hover:text-ink"
          >
            Shop all
          </Link>
          <Link
            href="/cart"
            data-testid="nav-cart"
            className="relative flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-ink-soft hover:bg-line/50 hover:text-ink"
          >
            <ShoppingBag aria-hidden="true" className="h-4 w-4" />
            Cart
            <span
              data-testid="cart-count"
              className="inline-flex min-w-5 items-center justify-center rounded-full bg-pine px-1.5 py-0.5 text-xs font-semibold text-white"
            >
              {hydrated ? cartCount : 0}
            </span>
          </Link>

          {hydrated && user ? (
            <div className="flex items-center gap-1 border-l border-line pl-2 sm:gap-2 sm:pl-3">
              <Link
                href="/account"
                className="flex items-center gap-1.5 rounded-md px-2 py-2 text-sm font-medium text-ink hover:bg-line/50"
              >
                <UserRound aria-hidden="true" className="h-4 w-4" />
                <span data-testid="nav-account">{user.name}</span>
              </Link>
              <button
                type="button"
                data-testid="nav-logout"
                onClick={() => {
                  logout();
                  router.push('/');
                }}
                className="rounded-md px-2 py-2 text-sm font-medium text-ink-soft hover:bg-line/50 hover:text-ink"
              >
                Sign out
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 border-l border-line pl-2 sm:gap-2 sm:pl-3">
              <Link
                href="/login"
                data-testid="nav-login"
                className="rounded-md px-3 py-2 text-sm font-medium text-ink-soft hover:bg-line/50 hover:text-ink"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                data-testid="nav-register"
                className="rounded-md bg-ink px-3 py-2 text-sm font-semibold text-white hover:bg-ink/85"
              >
                Register
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}

export function StoreFooter() {
  return (
    <footer className="mt-auto border-t border-line bg-paper">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-ink-soft sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>Fieldwork Supply — the sample store used by the TRACEZERO demo journeys.</p>
        <p>
          Local fixtures only. No payments, no external services. <span className="text-ink">demo@store.test / demo1234</span>
        </p>
      </div>
    </footer>
  );
}
