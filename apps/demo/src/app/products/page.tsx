'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { PRODUCTS, formatPrice } from '@/lib/products';

type SortKey = 'featured' | 'price-asc' | 'price-desc' | 'name-asc';

export default function ProductsPage() {
  const [sort, setSort] = useState<SortKey>('featured');

  const products = useMemo(() => {
    const list = [...PRODUCTS];
    switch (sort) {
      case 'price-asc':
        return list.sort((a, b) => a.price - b.price);
      case 'price-desc':
        return list.sort((a, b) => b.price - a.price);
      case 'name-asc':
        return list.sort((a, b) => a.name.localeCompare(b.name));
      default:
        return list.sort((a, b) => a.featured - b.featured);
    }
  }, [sort]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6" data-testid="products-page">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <h1 className="font-serif text-3xl tracking-tight">Shop all</h1>
          <p className="mt-1 text-sm text-ink-soft">{products.length} products. Everything ships from the same small workshop.</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="product-sort" className="text-sm font-medium text-ink-soft">
            Sort by
          </label>
          <select
            id="product-sort"
            data-testid="product-sort"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
            className="field-input w-48"
          >
            <option value="featured">Featured</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="name-asc">Name: A to Z</option>
          </select>
        </div>
      </div>

      <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4" data-testid="product-list">
        {products.map((product) => (
          <li
            key={product.slug}
            data-testid="product-card"
            data-product-slug={product.slug}
            className="flex flex-col rounded-xl border border-line bg-card p-4 shadow-sm"
          >
            <div
              aria-hidden="true"
              className="mb-4 flex h-36 items-end justify-between rounded-lg p-3"
              style={{ background: `linear-gradient(140deg, ${product.swatch} 0%, #efeae0 110%)` }}
            >
              {!product.inStock ? (
                <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-ink">Out of stock</span>
              ) : null}
            </div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{product.category}</p>
            <h2 className="mt-1 text-base font-semibold leading-snug" data-testid="product-name">
              {product.name}
            </h2>
            <p className="mt-1 flex-1 text-sm text-ink-soft">{product.blurb}</p>
            <div className="mt-4 flex items-center justify-between">
              <span data-testid="product-price" className="text-base font-semibold">
                {formatPrice(product.price)}
              </span>
              <Link
                href={`/products/${product.slug}`}
                data-testid="product-link"
                data-product-slug={product.slug}
                className="rounded-md border border-line px-3 py-1.5 text-sm font-semibold text-pine hover:border-pine"
              >
                View
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
