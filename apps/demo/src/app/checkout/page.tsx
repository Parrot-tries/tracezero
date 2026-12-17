'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { formatPrice, getProduct } from '@/lib/products';
import { useStore } from '@/components/StoreProvider';

const COUNTRIES = [
  { code: 'IN', name: 'India' },
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'DE', name: 'Germany' },
  { code: 'SG', name: 'Singapore' },
  { code: 'AU', name: 'Australia' },
];

export default function CheckoutPage() {
  const { user, cart, hydrated, placeOrder } = useStore();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('IN');
  const [postal, setPostal] = useState('');
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lines = cart
    .map((line) => ({ line, product: getProduct(line.slug) }))
    .filter((entry): entry is { line: (typeof cart)[number]; product: NonNullable<ReturnType<typeof getProduct>> } => Boolean(entry.product));
  const total = lines.reduce((sum, entry) => sum + entry.product.price * entry.line.qty, 0);

  if (!hydrated) {
    return <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-ink-soft">Loading checkout…</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:px-6" data-testid="checkout-login-required">
        <h1 className="font-serif text-3xl tracking-tight">Sign in to check out</h1>
        <p className="mt-2 text-sm text-ink-soft">Your cart is saved in this browser.</p>
        <Link href="/login?next=/checkout" data-testid="checkout-goto-login" className="btn-primary mt-6">
          Sign in
        </Link>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:px-6" data-testid="checkout-empty">
        <h1 className="font-serif text-3xl tracking-tight">Nothing to check out</h1>
        <p className="mt-2 text-sm text-ink-soft">Your cart is empty.</p>
        <Link href="/products" className="btn-primary mt-6">
          Browse products
        </Link>
      </div>
    );
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!fullName.trim()) return setError('Full name is required');
    if (!address.trim()) return setError('Street address is required');
    if (!city.trim()) return setError('City is required');
    if (!country) return setError('Country is required');
    if (!/^[A-Za-z0-9 -]{4,10}$/.test(postal.trim())) return setError('Enter a valid postal code (4–10 letters or digits)');
    if (!terms) return setError('Accept the demo terms to place the order');
    const order = placeOrder({ fullName: fullName.trim(), address: address.trim(), city: city.trim(), country, postal: postal.trim() });
    if (!order) return setError('Could not place the order. Your cart may be empty.');
    router.push(`/orders/${order.id}`);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6" data-testid="checkout-page">
      <h1 className="font-serif text-3xl tracking-tight">Checkout</h1>
      <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-ink-soft">
        <Lock aria-hidden="true" className="h-4 w-4" />
        Sample checkout. No payment is taken and no card details are needed.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-8 grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5 rounded-xl border border-line bg-card p-6">
          {error ? (
            <p
              data-testid="checkout-error"
              role="alert"
              className="rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-sm font-medium text-amber"
            >
              {error}
            </p>
          ) : null}

          <div>
            <label htmlFor="checkout-fullname" className="field-label">
              Full name
            </label>
            <input
              id="checkout-fullname"
              data-testid="checkout-fullname"
              autoComplete="name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="field-input"
              placeholder="Demo Shopper"
            />
          </div>
          <div>
            <label htmlFor="checkout-address" className="field-label">
              Street address
            </label>
            <input
              id="checkout-address"
              data-testid="checkout-address"
              autoComplete="street-address"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              className="field-input"
              placeholder="42 Evidence Lane"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="checkout-city" className="field-label">
                City
              </label>
              <input
                id="checkout-city"
                data-testid="checkout-city"
                autoComplete="address-level2"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                className="field-input"
                placeholder="Bengaluru"
              />
            </div>
            <div>
              <label htmlFor="checkout-postal" className="field-label">
                Postal code
              </label>
              <input
                id="checkout-postal"
                data-testid="checkout-postal"
                autoComplete="postal-code"
                value={postal}
                onChange={(event) => setPostal(event.target.value)}
                className="field-input"
                placeholder="560001"
              />
            </div>
          </div>
          <div>
            <label htmlFor="checkout-country" className="field-label">
              Country
            </label>
            <select
              id="checkout-country"
              data-testid="checkout-country"
              autoComplete="country"
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              className="field-input"
            >
              {COUNTRIES.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
          <label htmlFor="checkout-terms" className="flex items-start gap-2.5 text-sm">
            <input
              id="checkout-terms"
              type="checkbox"
              data-testid="checkout-terms"
              checked={terms}
              onChange={(event) => setTerms(event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#2e5a4c]"
            />
            <span>I understand this is a sample store and no real order or payment is created.</span>
          </label>
        </div>

        <aside className="h-fit rounded-xl border border-line bg-card p-6">
          <h2 className="text-base font-semibold">Order summary</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {lines.map(({ line, product }) => (
              <li key={product.slug} className="flex justify-between gap-3">
                <span>
                  {product.name} <span className="text-ink-soft">× {line.qty}</span>
                </span>
                <span className="font-medium">{formatPrice(product.price * line.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-ink-soft">Shipping</dt>
              <dd>Free</dd>
            </div>
            <div className="flex justify-between text-base font-semibold">
              <dt>Total</dt>
              <dd data-testid="checkout-total">{formatPrice(total)}</dd>
            </div>
          </dl>
          <button type="submit" data-testid="place-order" disabled={!terms} className="btn-primary mt-6 w-full">
            Place order
          </button>
          <p className="mt-3 text-center text-xs text-ink-soft">Accept the terms to enable the button.</p>
        </aside>
      </form>
    </div>
  );
}
