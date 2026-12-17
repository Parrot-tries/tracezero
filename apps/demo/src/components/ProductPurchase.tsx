'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, ShoppingBag } from 'lucide-react';
import { useStore } from './StoreProvider';

export function ProductPurchase({ slug, name, inStock }: { slug: string; name: string; inStock: boolean }) {
  const { addToCart, hydrated } = useStore();
  const [notice, setNotice] = useState(false);

  return (
    <div className="mt-7">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="add-to-cart"
          disabled={!inStock || !hydrated}
          onClick={() => {
            addToCart(slug);
            setNotice(true);
          }}
          className="btn-primary"
        >
          <ShoppingBag aria-hidden="true" className="h-4 w-4" />
          {inStock ? 'Add to cart' : 'Out of stock'}
        </button>
        <Link href="/cart" className="btn-secondary">
          View cart
        </Link>
      </div>
      <div aria-live="polite" className="min-h-6 mt-3">
        {notice ? (
          <p data-testid="cart-added-notice" className="inline-flex items-center gap-1.5 rounded-md bg-pine/10 px-3 py-1.5 text-sm font-medium text-pine">
            <Check aria-hidden="true" className="h-4 w-4" />
            {name} was added to your cart.
          </p>
        ) : null}
      </div>
    </div>
  );
}
