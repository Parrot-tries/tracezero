'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { formatPrice } from '@/lib/products';
import { useStore } from '@/components/StoreProvider';

export default function OrderConfirmationPage() {
  const params = useParams<{ id: string }>();
  const { orders, hydrated } = useStore();
  const orderId = decodeURIComponent(params.id);
  const order = orders.find((item) => item.id === orderId);

  if (!hydrated) {
    return <div className="mx-auto max-w-3xl px-4 py-12 text-sm text-ink-soft">Loading order…</div>;
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14 text-center sm:px-6" data-testid="order-missing">
        <h1 className="font-serif text-3xl tracking-tight">Order not found</h1>
        <p className="mt-2 text-sm text-ink-soft">
          Order <span className="font-mono">{orderId}</span> is not stored in this browser session.
        </p>
        <Link href="/products" className="btn-primary mt-6">
          Browse products
        </Link>
      </div>
    );
  }

  const country = order.customer.country;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6" data-testid="order-confirmation">
      <div className="rounded-2xl border border-line bg-card p-8">
        <CheckCircle2 aria-hidden="true" className="h-10 w-10 text-pine" />
        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-pine">Order confirmed (demo)</p>
        <h1 className="mt-1 font-serif text-3xl tracking-tight">
          Thank you, {order.customer.fullName.split(' ')[0] || 'friend'}.
        </h1>
        <p className="mt-2 text-sm text-ink-soft">
          Order <span data-testid="order-number" className="font-mono font-semibold text-ink">{order.id}</span> has been recorded in this
          browser. No payment was taken.
        </p>

        <ul className="mt-8 divide-y divide-line border-y border-line">
          {order.items.map((item) => (
            <li key={item.slug} className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>
                {item.name} <span className="text-ink-soft">× {item.qty}</span>
              </span>
              <span className="font-medium">{formatPrice(item.price * item.qty)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex items-center justify-between text-base font-semibold">
          <span>Total</span>
          <span data-testid="order-total">{formatPrice(order.total)}</span>
        </div>

        <div className="mt-8 grid gap-6 text-sm sm:grid-cols-2">
          <div>
            <h2 className="font-semibold">Shipping to</h2>
            <address className="mt-1 not-italic leading-relaxed text-ink-soft">
              {order.customer.fullName}
              <br />
              {order.customer.address}
              <br />
              {order.customer.city}, {order.customer.postal}
              <br />
              {country}
            </address>
          </div>
          <div>
            <h2 className="font-semibold">What happens next?</h2>
            <p className="mt-1 leading-relaxed text-ink-soft">
              Nothing is shipped — this is a sample store. The order exists so verification journeys can assert a real confirmation state.
            </p>
          </div>
        </div>

        <Link href="/products" data-testid="continue-shopping" className="btn-primary mt-8">
          Continue shopping
        </Link>
      </div>
    </div>
  );
}
