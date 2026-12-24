'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Sparkles } from 'lucide-react';
import { apiFetch, errorDetails, errorMessage } from '@/lib/api-client';
import { Button, Field, Input } from './ui';
import { useToast } from './toast';

type Mode = 'login' | 'register';

export function AuthForm({ mode, demoLoginEnabled = true }: { mode: Mode; demoLoginEnabled?: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setDetails([]);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        if (!name.trim()) throw new Error('Name is required.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('Enter a valid email address.');
        if (password.length < 8) throw new Error('Password must be at least 8 characters.');
        await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
        });
      } else {
        if (!email.trim() || !password) throw new Error('Enter your email and password.');
        await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
        });
      }
      toast({ title: mode === 'register' ? 'Account created' : 'Signed in', variant: 'success' });
      router.push('/overview');
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setDetails(errorDetails(caught));
    } finally {
      setSubmitting(false);
    }
  };

  const demoLogin = async () => {
    setError(null);
    setDetails([]);
    setDemoLoading(true);
    try {
      await apiFetch('/api/auth/demo-login', { method: 'POST' });
      toast({ title: 'Demo workspace opened', description: 'This account owns only the seeded demo project.', variant: 'success' });
      router.push('/demo');
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md">
      <div className="rounded-xl border border-line bg-surface p-6 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">{mode === 'register' ? 'Start testing' : 'Sign in to TRACEZERO'}</h1>
        <p className="mt-1.5 text-sm text-muted">
          {mode === 'register'
            ? 'Create a local account. No email verification, no external identity provider.'
            : 'Use your account, or open the seeded demo workspace.'}
        </p>

        <form onSubmit={submit} noValidate className="mt-6 space-y-4" data-testid={mode === 'register' ? 'register-form' : 'login-form'}>
          {error ? (
            <div role="alert" data-testid="auth-error" className="rounded-md border border-failure/30 bg-failure/10 px-3 py-2 text-sm text-failure">
              <p>{error}</p>
              {details.length > 0 ? (
                <ul className="mt-1 list-inside list-disc text-xs">
                  {details.map((detail, index) => (
                    <li key={index}>{detail}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {mode === 'register' ? (
            <Field label="Name" htmlFor="auth-name">
              <Input
                id="auth-name"
                name="name"
                data-testid="register-name"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ada Lovelace"
                maxLength={80}
                required
              />
            </Field>
          ) : null}

          <Field label="Email" htmlFor="auth-email">
            <Input
              id="auth-email"
              name="email"
              type="email"
              data-testid={mode === 'register' ? 'register-email' : 'login-email'}
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              maxLength={254}
              required
            />
          </Field>

          <Field
            label="Password"
            htmlFor="auth-password"
            hint={mode === 'register' ? 'At least 8 characters. Stored as a bcrypt hash.' : undefined}
          >
            <Input
              id="auth-password"
              name="password"
              type="password"
              data-testid={mode === 'register' ? 'register-password' : 'login-password'}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              maxLength={200}
              required
            />
          </Field>

          <Button type="submit" variant="primary" size="lg" className="w-full" loading={submitting} data-testid="auth-submit">
            {mode === 'register' ? 'Create account' : 'Sign in'}
            {!submitting ? <ArrowRight aria-hidden="true" className="h-4 w-4" /> : null}
          </Button>
        </form>

        {demoLoginEnabled ? (
          <>
            <div className="my-6 flex items-center gap-3 text-xs text-muted">
              <span className="h-px flex-1 bg-line" />
              or
              <span className="h-px flex-1 bg-line" />
            </div>

            <Button variant="secondary" size="lg" className="w-full" onClick={demoLogin} loading={demoLoading} data-testid="demo-login-button">
              <Sparkles aria-hidden="true" className="h-4 w-4 text-accent" />
              Enter the demo workspace
            </Button>
            <p className="mt-2 text-xs text-muted">
              Seeded demo account: <span className="font-mono">demo@tracezero.dev</span> / <span className="font-mono">tracezero-demo</span>. It only owns demo
              data.
            </p>
          </>
        ) : (
          <p className="mt-6 rounded-md border border-line bg-bg px-3 py-2 text-xs text-muted" data-testid="demo-login-disabled">
            Demo sign-in is disabled on this deployment. Use a local account instead.
          </p>
        )}
      </div>

      <p className="mt-5 text-center text-sm text-muted">
        {mode === 'register' ? (
          <>
            Already have an account?{' '}
            <Link href="/login" className="font-medium text-fg underline-offset-4 hover:underline">
              Sign in
            </Link>
          </>
        ) : (
          <>
            New to TRACEZERO?{' '}
            <Link href="/register" className="font-medium text-fg underline-offset-4 hover:underline">
              Create an account
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
