'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/components/StoreProvider';

export default function AccountPage() {
  const { user, orders, hydrated, logout } = useStore();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace('/login?next=/account');
  }, [hydrated, user, router]);

  if (!hydrated) {
    return <div className="mx-auto max-w-3xl px-4 py-12 text-sm text-ink-soft">Loading account…</div>;
  }
  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-sm text-ink-soft">
        Redirecting to sign in…{' '}
        <Link href="/login?next=/account" className="font-semibold text-pine hover:underline">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6" data-testid="account-page">
      <h1 data-testid="account-greeting" className="font-serif text-3xl tracking-tight">
        Welcome, {user.name}
      </h1>
      <p className="mt-2 text-sm text-ink-soft">
        Signed in as <span className="font-medium text-ink">{user.email}</span>
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <section className="rounded-xl border border-line bg-card p-5">
          <h2 className="text-sm font-semibold">Orders in this browser</h2>
          <p className="mt-2 text-3xl font-semibold" data-testid="account-order-count">
            {orders.length}
          </p>
          {orders.length > 0 ? (
            <ul className="mt-3 space-y-1 text-sm">
              {orders.map((order) => (
                <li key={order.id}>
                  <Link href={`/orders/${order.id}`} className="font-medium text-pine underline-offset-2 hover:underline">
                    {order.id}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-soft">Completed checkouts appear here.</p>
          )}
        </section>
        <section className="rounded-xl border border-line bg-card p-5">
          <h2 className="text-sm font-semibold">Account actions</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/products" className="btn-secondary">
              Continue shopping
            </Link>
            <button
              type="button"
              data-testid="account-logout"
              className="btn-secondary"
              onClick={() => {
                logout();
                router.push('/');
              }}
            >
              Sign out
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
