import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { PRODUCTS, formatPrice, getProduct } from '@/lib/products';
import { ProductPurchase } from '@/components/ProductPurchase';

export function generateStaticParams() {
  return PRODUCTS.map((product) => ({ slug: product.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = getProduct(slug);
  return { title: product ? `${product.name} — Fieldwork Supply` : 'Product not found — Fieldwork Supply' };
}

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = getProduct(slug);
  if (!product) notFound();

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6" data-testid="product-page">
      <Link
        href="/products"
        data-testid="back-to-products"
        className="inline-flex items-center gap-1 text-sm font-medium text-ink-soft hover:text-ink"
      >
        <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        Back to all products
      </Link>

      <div className="mt-6 grid gap-10 md:grid-cols-2">
        <div
          aria-hidden="true"
          className="flex min-h-80 items-end rounded-2xl border border-line p-6"
          style={{ background: `linear-gradient(140deg, ${product.swatch} 0%, #efeae0 115%)` }}
        >
          <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">
            {product.category}
          </span>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-pine" data-testid="product-category">
            {product.category}
          </p>
          <h1 data-testid="product-title" className="mt-2 font-serif text-3xl leading-tight tracking-tight sm:text-4xl">
            {product.name}
          </h1>
          <p data-testid="product-price" className="mt-4 text-2xl font-semibold">
            {formatPrice(product.price)}
          </p>
          <p data-testid="product-stock" className={`mt-2 text-sm font-semibold ${product.inStock ? 'text-pine' : 'text-amber'}`}>
            {product.inStock ? 'In stock — ships in 2 working days' : 'Out of stock — back soon'}
          </p>
          <p data-testid="product-description" className="mt-5 text-base leading-relaxed text-ink-soft">
            {product.description}
          </p>

          <ProductPurchase slug={product.slug} name={product.name} inStock={product.inStock} />

          <dl className="mt-8 grid grid-cols-2 gap-4 border-t border-line pt-6 text-sm">
            <div>
              <dt className="font-semibold">Returns</dt>
              <dd className="mt-1 text-ink-soft">30 days, no questions.</dd>
            </div>
            <div>
              <dt className="font-semibold">Warranty</dt>
              <dd className="mt-1 text-ink-soft">Two years on every desk tool.</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
