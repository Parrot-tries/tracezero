'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useStore } from '@/components/StoreProvider';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterPage() {
  const { register } = useStore();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) return setError('Name is required');
    if (!email.trim()) return setError('Email is required');
    if (!EMAIL_PATTERN.test(email.trim())) return setError('Enter a valid email address');
    if (password.length < 8) return setError('Password must be at least 8 characters');
    const result = register(name, email, password);
    if (!result.ok) return setError(result.error);
    setError(null);
    router.push('/account');
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6" data-testid="register-page">
      <h1 className="font-serif text-3xl tracking-tight">Create an account</h1>
      <p className="mt-1 text-sm text-ink-soft">Accounts are stored in this browser only.</p>

      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-4" data-testid="register-form">
        {error ? (
          <p
            data-testid="register-error"
            role="alert"
            className="rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-sm font-medium text-amber"
          >
            {error}
          </p>
        ) : null}

        <div>
          <label htmlFor="register-name" className="field-label">
            Full name
          </label>
          <input
            id="register-name"
            name="name"
            data-testid="register-name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="field-input"
            placeholder="Ada Lovelace"
          />
        </div>
        <div>
          <label htmlFor="register-email" className="field-label">
            Email
          </label>
          <input
            id="register-email"
            name="email"
            type="email"
            data-testid="register-email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="field-input"
            placeholder="you@example.test"
          />
        </div>
        <div>
          <label htmlFor="register-password" className="field-label">
            Password
          </label>
          <input
            id="register-password"
            name="password"
            type="password"
            data-testid="register-password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="field-input"
            placeholder="At least 8 characters"
          />
        </div>
        <button type="submit" data-testid="register-submit" className="btn-primary w-full">
          Create account
        </button>
      </form>

      <p className="mt-6 text-sm text-ink-soft">
        Already have an account?{' '}
        <Link href="/login" className="font-semibold text-pine underline-offset-2 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
