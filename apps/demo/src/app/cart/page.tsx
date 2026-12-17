'use client';

import Link from 'next/link';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { formatPrice, getProduct } from '@/lib/products';
import { useStore } from '@/components/StoreProvider';

export default function CartPage() {
  const { cart, setQty, removeFromCart, user, hydrated } = useStore();

  const lines = cart
    .map((line) => ({ line, product: getProduct(line.slug) }))
    .filter((entry): entry is { line: (typeof cart)[number]; product: NonNullable<ReturnType<typeof getProduct>> } => Boolean(entry.product));
  const total = lines.reduce((sum, entry) => sum + entry.product.price * entry.line.qty, 0);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6" data-testid="cart-page">
      <h1 className="font-serif text-3xl tracking-tight">Your cart</h1>
      <p className="mt-1 text-sm text-ink-soft">Items stay in this browser. Nothing is charged in this sample store.</p>

      {!hydrated ? (
        <div className="mt-10 h-36 animate-pulse rounded-xl border border-line bg-card" aria-hidden="true" />
      ) : lines.length === 0 ? (
        <div data-testid="empty-cart" className="mt-10 rounded-xl border border-line bg-card p-10 text-center">
          <h2 className="text-lg font-semibold">Your cart is empty</h2>
          <p className="mt-1 text-sm text-ink-soft">Add something from the catalog and it will appear here.</p>
          <Link href="/products" data-testid="empty-cart-shop-link" className="btn-primary mt-5">
            Browse products
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[1.6fr_1fr]">
          <ul className="space-y-4">
            {lines.map(({ line, product }) => (
              <li
                key={product.slug}
                data-testid="cart-item"
                data-product-slug={product.slug}
                className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-card p-4"
              >
                <div
                  aria-hidden="true"
                  className="h-20 w-20 shrink-0 rounded-lg"
                  style={{ background: `linear-gradient(140deg, ${product.swatch}, #efeae0)` }}
                />
                <div className="min-w-40 flex-1">
                  <Link href={`/products/${product.slug}`} className="font-semibold hover:text-pine">
                    {product.name}
                  </Link>
                  <p className="mt-1 text-sm text-ink-soft">{formatPrice(product.price)} each</p>
                </div>
                <div className="flex items-center gap-1" aria-label={`Quantity for ${product.name}`}>
                  <button
                    type="button"
                    aria-label={`Decrease quantity of ${product.name}`}
                    data-testid="qty-decrease"
                    onClick={() => setQty(product.slug, line.qty - 1)}
                    className="rounded-md border border-line p-1.5 hover:border-ink-soft"
                  >
                    <Minus aria-hidden="true" className="h-4 w-4" />
                  </button>
                  <span data-testid="qty-value" className="w-8 text-center text-sm font-semibold">
                    {line.qty}
                  </span>
                  <button
                    type="button"
                    aria-label={`Increase quantity of ${product.name}`}
                    data-testid="qty-increase"
                    onClick={() => setQty(product.slug, line.qty + 1)}
                    className="rounded-md border border-line p-1.5 hover:border-ink-soft"
                  >
                    <Plus aria-hidden="true" className="h-4 w-4" />
                  </button>
                </div>
                <p className="w-24 text-right font-semibold" data-testid="cart-line-total">
                  {formatPrice(product.price * line.qty)}
                </p>
                <button
                  type="button"
                  aria-label={`Remove ${product.name} from cart`}
                  data-testid="cart-remove"
                  onClick={() => removeFromCart(product.slug)}
                  className="rounded-md p-1.5 text-ink-soft hover:bg-line/60 hover:text-ink"
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>

          <aside data-testid="cart-summary" className="h-fit rounded-xl border border-line bg-card p-6">
            <h2 className="text-base font-semibold">Order summary</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-soft">Subtotal</dt>
                <dd>{formatPrice(total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-soft">Shipping</dt>
                <dd>Free</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
                <dt>Total</dt>
                <dd data-testid="cart-total">{formatPrice(total)}</dd>
              </div>
            </dl>
            {user ? (
              <Link href="/checkout" data-testid="checkout-link" className="btn-primary mt-6 w-full">
                Continue to checkout
              </Link>
            ) : (
              <>
                <Link href="/login?next=/checkout" data-testid="checkout-login-link" className="btn-primary mt-6 w-full">
                  Sign in to check out
                </Link>
                <p className="mt-3 text-center text-xs text-ink-soft">
                  New here?{' '}
                  <Link href="/register" className="font-semibold text-pine underline-offset-2 hover:underline">
                    Create an account
                  </Link>
                </p>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
