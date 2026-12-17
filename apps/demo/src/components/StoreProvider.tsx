'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getProduct } from '@/lib/products';

/**
 * Client-side store state backed by localStorage. The sample store has no
 * server database on purpose: every browser context starts from the same
 * deterministic fixtures, which makes verification runs reproducible.
 */

export interface StoreUser {
  name: string;
  email: string;
}

export interface CartLine {
  slug: string;
  qty: number;
}

export interface OrderLine {
  slug: string;
  name: string;
  price: number;
  qty: number;
}

export interface Order {
  id: string;
  createdAt: string;
  items: OrderLine[];
  total: number;
  customer: {
    fullName: string;
    address: string;
    city: string;
    country: string;
    postal: string;
  };
  userEmail: string;
}

interface StoredUser extends StoreUser {
  password: string;
}

interface StoreContextValue {
  hydrated: boolean;
  user: StoreUser | null;
  cart: CartLine[];
  orders: Order[];
  cartCount: number;
  addToCart: (slug: string, qty?: number) => void;
  setQty: (slug: string, qty: number) => void;
  removeFromCart: (slug: string) => void;
  clearCart: () => void;
  register: (name: string, email: string, password: string) => { ok: true } | { ok: false; error: string };
  login: (email: string, password: string) => { ok: true } | { ok: false; error: string };
  logout: () => void;
  placeOrder: (customer: Order['customer']) => Order | null;
}

export const BUILTIN_USER: StoredUser = {
  name: 'Demo Shopper',
  email: 'demo@store.test',
  password: 'demo1234',
};

const KEYS = {
  user: 'tz_store_user',
  cart: 'tz_store_cart',
  users: 'tz_store_users',
  orders: 'tz_store_orders',
} as const;

const StoreContext = createContext<StoreContextValue | null>(null);

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode, quota); the session still works in memory.
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [user, setUser] = useState<StoreUser | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const usersRef = useRef<StoredUser[]>([BUILTIN_USER]);

  useEffect(() => {
    const storedUsers = readJson<StoredUser[]>(KEYS.users, []);
    usersRef.current = [BUILTIN_USER, ...storedUsers.filter((u) => u.email !== BUILTIN_USER.email)];
    const storedCart = readJson<CartLine[]>(KEYS.cart, []).filter((line) => getProduct(line.slug) && line.qty > 0);
    const storedOrders = readJson<Order[]>(KEYS.orders, []);
    const storedUser = readJson<StoreUser | null>(KEYS.user, null);
    setCart(storedCart);
    setOrders(storedOrders);
    if (storedUser && typeof storedUser.email === 'string' && typeof storedUser.name === 'string') {
      setUser({ name: storedUser.name, email: storedUser.email });
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    writeJson(KEYS.cart, cart);
  }, [cart, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    writeJson(KEYS.user, user);
  }, [user, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    writeJson(KEYS.orders, orders);
  }, [orders, hydrated]);

  const addToCart = useCallback((slug: string, qty = 1) => {
    const product = getProduct(slug);
    if (!product || !product.inStock) return;
    setCart((current) => {
      const existing = current.find((line) => line.slug === slug);
      if (existing) {
        return current.map((line) => (line.slug === slug ? { ...line, qty: Math.min(99, line.qty + qty) } : line));
      }
      return [...current, { slug, qty: Math.min(99, Math.max(1, qty)) }];
    });
  }, []);

  const setQty = useCallback((slug: string, qty: number) => {
    setCart((current) =>
      qty <= 0
        ? current.filter((line) => line.slug !== slug)
        : current.map((line) => (line.slug === slug ? { ...line, qty: Math.min(99, qty) } : line)),
    );
  }, []);

  const removeFromCart = useCallback((slug: string) => {
    setCart((current) => current.filter((line) => line.slug !== slug));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const persistUsers = useCallback((all: StoredUser[]) => {
    usersRef.current = all;
    writeJson(
      KEYS.users,
      all.filter((u) => u.email !== BUILTIN_USER.email),
    );
  }, []);

  const register = useCallback<StoreContextValue['register']>(
    (name, email, password) => {
      const trimmedName = name.trim();
      const normalizedEmail = email.trim().toLowerCase();
      if (usersRef.current.some((u) => u.email.toLowerCase() === normalizedEmail)) {
        return { ok: false, error: 'An account with this email already exists' };
      }
      const next: StoredUser = { name: trimmedName, email: normalizedEmail, password };
      persistUsers([...usersRef.current, next]);
      setUser({ name: trimmedName, email: normalizedEmail });
      return { ok: true };
    },
    [persistUsers],
  );

  const login = useCallback<StoreContextValue['login']>((email, password) => {
    const normalizedEmail = email.trim().toLowerCase();
    const match = usersRef.current.find((u) => u.email.toLowerCase() === normalizedEmail && u.password === password);
    if (!match) return { ok: false, error: 'Email or password is incorrect' };
    setUser({ name: match.name, email: match.email });
    return { ok: true };
  }, []);

  const logout = useCallback(() => setUser(null), []);

  const placeOrder = useCallback<StoreContextValue['placeOrder']>(
    (customer) => {
      const items: OrderLine[] = [];
      for (const line of cart) {
        const product = getProduct(line.slug);
        if (!product) continue;
        items.push({ slug: product.slug, name: product.name, price: product.price, qty: line.qty });
      }
      if (items.length === 0) return null;
      const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);
      const nextNumber = 1001 + orders.length;
      const order: Order = {
        id: `TZ-${nextNumber}`,
        createdAt: new Date().toISOString(),
        items,
        total,
        customer,
        userEmail: user?.email ?? '',
      };
      setOrders((current) => [...current, order]);
      setCart([]);
      return order;
    },
    [cart, orders.length, user],
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      hydrated,
      user,
      cart,
      orders,
      cartCount: cart.reduce((sum, line) => sum + line.qty, 0),
      addToCart,
      setQty,
      removeFromCart,
      clearCart,
      register,
      login,
      logout,
      placeOrder,
    }),
    [hydrated, user, cart, orders, addToCart, setQty, removeFromCart, clearCart, register, login, logout, placeOrder],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const context = useContext(StoreContext);
  if (!context) throw new Error('useStore must be used inside StoreProvider');
  return context;
}
