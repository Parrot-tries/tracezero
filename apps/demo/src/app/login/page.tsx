'use client';

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useStore } from '@/components/StoreProvider';

function LoginForm() {
  const { login } = useStore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim()) return setError('Email is required');
    if (!password) return setError('Password is required');
    const result = login(email, password);
    if (!result.ok) return setError(result.error);
    setError(null);
    const next = searchParams.get('next');
    router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6" data-testid="login-page">
      <h1 className="font-serif text-3xl tracking-tight">Sign in</h1>
      <p className="mt-1 text-sm text-ink-soft">Use the demo account or an account you registered in this browser.</p>

      <div className="mt-5 rounded-lg border border-line bg-card px-4 py-3 text-sm">
        <p className="font-semibold">Demo account</p>
        <p className="mt-1 font-mono text-xs text-ink-soft">demo@store.test · demo1234</p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4" data-testid="login-form">
        {error ? (
          <p
            data-testid="login-error"
            role="alert"
            className="rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-sm font-medium text-amber"
          >
            {error}
          </p>
        ) : null}
        <div>
          <label htmlFor="login-email" className="field-label">
            Email
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            data-testid="login-email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="field-input"
            placeholder="demo@store.test"
          />
        </div>
        <div>
          <label htmlFor="login-password" className="field-label">
            Password
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            data-testid="login-password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="field-input"
            placeholder="demo1234"
          />
        </div>
        <button type="submit" data-testid="login-submit" className="btn-primary w-full">
          Sign in
        </button>
      </form>

      <p className="mt-6 text-sm text-ink-soft">
        New to Fieldwork Supply?{' '}
        <Link href="/register" className="font-semibold text-pine underline-offset-2 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-4 py-12 text-sm text-ink-soft">Loading…</div>}>
      <LoginForm />
    </Suspense>
  );
}
