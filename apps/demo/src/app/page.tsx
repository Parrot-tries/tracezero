import Link from 'next/link';
import { ArrowRight, PackageCheck, RefreshCw, Truck } from 'lucide-react';
import { PRODUCTS, formatPrice } from '@/lib/products';

const FEATURED = PRODUCTS.filter((p) => p.featured <= 3);

export default function HomePage() {
  return (
    <div data-testid="home-page">
      <section data-testid="home-hero" className="border-b border-line bg-[#efeae0]">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[1.15fr_0.85fr] md:py-24">
          <div>
            <p className="mb-4 inline-flex rounded-full border border-pine/25 bg-pine/10 px-3 py-1 text-xs font-semibold tracking-wide text-pine">
              Small-batch tools for desk work
            </p>
            <h1 data-testid="hero-title" className="max-w-xl font-serif text-4xl leading-tight tracking-tight sm:text-5xl">
              Field notes for focused work
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-ink-soft">
              Notebooks, keyboards and desk objects made for long sessions. No noise, no subscriptions, no dark patterns.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/products" data-testid="hero-shop-link" className="btn-primary">
                Browse the catalog
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
              <Link href="/register" data-testid="hero-register-link" className="btn-secondary">
                Create an account
              </Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {FEATURED.map((product) => (
              <Link
                key={product.slug}
                href={`/products/${product.slug}`}
                className="group flex flex-col justify-between rounded-xl border border-line bg-card p-4 shadow-sm transition-transform hover:-translate-y-0.5"
              >
                <div
                  aria-hidden="true"
                  className="mb-4 h-24 rounded-lg"
                  style={{ background: `linear-gradient(135deg, ${product.swatch}, #efeae0)` }}
                />
                <div>
                  <p className="text-sm font-semibold leading-snug group-hover:text-pine">{product.name}</p>
                  <p className="mt-1 text-sm text-ink-soft">{formatPrice(product.price)}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-6 sm:grid-cols-3">
          <div className="flex gap-3">
            <Truck aria-hidden="true" className="h-5 w-5 shrink-0 text-pine" />
            <div>
              <h2 className="text-sm font-semibold">Free shipping in this demo</h2>
              <p className="mt-1 text-sm text-ink-soft">Order totals in this sample store never add shipping or tax.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <PackageCheck aria-hidden="true" className="h-5 w-5 shrink-0 text-pine" />
            <div>
              <h2 className="text-sm font-semibold">Deterministic orders</h2>
              <p className="mt-1 text-sm text-ink-soft">A fresh browser session starts with order TZ-1001. That makes tests repeatable.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <RefreshCw aria-hidden="true" className="h-5 w-5 shrink-0 text-pine" />
            <div>
              <h2 className="text-sm font-semibold">Built for verification</h2>
              <p className="mt-1 text-sm text-ink-soft">Stable data-testid attributes and accessible labels on every control.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-line bg-card">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-serif text-2xl tracking-tight">The whole catalog</h2>
              <p className="mt-1 text-sm text-ink-soft">{PRODUCTS.length} products across paper, desk, bags and audio.</p>
            </div>
            <Link href="/products" className="text-sm font-semibold text-pine underline-offset-4 hover:underline">
              View all products
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
