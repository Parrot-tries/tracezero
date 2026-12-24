import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@tracezero/database';
import { POST as demoLoginPost } from '@/app/api/auth/demo-login/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { isDemoLoginEnabled } from './features';
import { ApiError, handleRouteError } from './http';
import {
  consumeAuthRateLimit,
  enforceAuthRateLimit,
  getAuthRateLimitOptions,
  getClientIdentifier,
  rateLimitHeaders,
} from './rate-limit';

let sequence = 0;

function uniqueClient(label: string): string {
  sequence += 1;
  return `198.51.100.${sequence}-${label}`;
}

function loginRequest(clientIp: string): Request {
  return new Request('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': clientIp },
    body: JSON.stringify({ email: 'nobody@example.test', password: 'not-a-real-password' }),
  });
}

function withEnv(values: Record<string, string | undefined>): () => void {
  const previous = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return () => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

beforeAll(async () => {
  await prisma.authRateLimit.deleteMany();
});

afterEach(async () => {
  await prisma.authRateLimit.deleteMany();
});

afterAll(async () => {
  await prisma.authRateLimit.deleteMany();
  await prisma.$disconnect();
});

describe('demo login feature flag', () => {
  it('defaults off in production and on outside production', () => {
    expect(isDemoLoginEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(isDemoLoginEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(isDemoLoginEnabled({ NODE_ENV: 'test' })).toBe(true);
    expect(isDemoLoginEnabled({})).toBe(true);
  });

  it('honours an explicit true or false in any casing', () => {
    expect(isDemoLoginEnabled({ NODE_ENV: 'production', TRACEZERO_ENABLE_DEMO_LOGIN: 'true' })).toBe(true);
    expect(isDemoLoginEnabled({ NODE_ENV: 'production', TRACEZERO_ENABLE_DEMO_LOGIN: ' TRUE ' })).toBe(true);
    expect(isDemoLoginEnabled({ NODE_ENV: 'development', TRACEZERO_ENABLE_DEMO_LOGIN: 'false' })).toBe(false);
    expect(isDemoLoginEnabled({ NODE_ENV: 'development', TRACEZERO_ENABLE_DEMO_LOGIN: 'False' })).toBe(false);
  });

  it('returns 403 from the demo route in production when not explicitly enabled', async () => {
    const restore = withEnv({ NODE_ENV: 'production', TRACEZERO_ENABLE_DEMO_LOGIN: undefined });
    try {
      const response = await demoLoginPost(new Request('http://localhost:3000/api/auth/demo-login', { method: 'POST' }));
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({ error: { code: 'DEMO_LOGIN_DISABLED' } });
    } finally {
      restore();
    }
  });
});

describe('auth rate limit configuration', () => {
  it('uses bounded defaults for missing or malformed values', () => {
    expect(getAuthRateLimitOptions({})).toEqual({ limit: 20, windowMs: 300_000 });
    expect(getAuthRateLimitOptions({ TRACEZERO_AUTH_RATE_LIMIT_MAX: '0', TRACEZERO_AUTH_RATE_LIMIT_WINDOW_MS: 'nope' })).toEqual({
      limit: 20,
      windowMs: 300_000,
    });
    expect(getAuthRateLimitOptions({ TRACEZERO_AUTH_RATE_LIMIT_MAX: '7', TRACEZERO_AUTH_RATE_LIMIT_WINDOW_MS: '60000' })).toEqual({
      limit: 7,
      windowMs: 60_000,
    });
    expect(getAuthRateLimitOptions({ TRACEZERO_AUTH_RATE_LIMIT_MAX: '999999999' }).limit).toBe(20);
  });

  it('reads the first forwarded address and falls back safely', () => {
    expect(getClientIdentifier(new Request('http://localhost/', { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' } }))).toBe(
      '203.0.113.9',
    );
    expect(getClientIdentifier(new Request('http://localhost/', { headers: { 'x-real-ip': '203.0.113.10' } }))).toBe('203.0.113.10');
    expect(getClientIdentifier(new Request('http://localhost/'))).toBe('unknown');
  });
});

describe('auth rate limiting', () => {
  it('allows attempts up to the limit, blocks the next one, and stores only a hash', async () => {
    const client = uniqueClient('limit');
    const options = { limit: 2, windowMs: 60_000 };

    const first = await consumeAuthRateLimit('login', client, options);
    expect(first).toMatchObject({ allowed: true, limit: 2, remaining: 1, retryAfterSeconds: 0 });
    const second = await consumeAuthRateLimit('login', client, options);
    expect(second).toMatchObject({ allowed: true, limit: 2, remaining: 0 });
    const third = await consumeAuthRateLimit('login', client, options);
    expect(third).toMatchObject({ allowed: false, limit: 2, remaining: 0 });
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
    expect(third.retryAfterSeconds).toBeLessThanOrEqual(60);

    const rows = await prisma.authRateLimit.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toMatch(/^[a-f0-9]{64}$/);
    expect(rows[0].key).not.toContain(client);
    expect(rows[0].hits).toBe(2);
  });

  it('keeps scopes and client addresses in separate buckets', async () => {
    const options = { limit: 1, windowMs: 60_000 };
    const client = uniqueClient('scope');
    expect((await consumeAuthRateLimit('login', client, options)).allowed).toBe(true);
    expect((await consumeAuthRateLimit('login', client, options)).allowed).toBe(false);
    expect((await consumeAuthRateLimit('register', client, options)).allowed).toBe(true);
    expect((await consumeAuthRateLimit('demo-login', client, options)).allowed).toBe(true);
    expect((await consumeAuthRateLimit('login', uniqueClient('other'), options)).allowed).toBe(true);
  });

  it('opens a fresh window after the previous one expires', async () => {
    const client = uniqueClient('reset');
    const options = { limit: 1, windowMs: 60_000 };
    expect((await consumeAuthRateLimit('login', client, options)).allowed).toBe(true);
    expect((await consumeAuthRateLimit('login', client, options)).allowed).toBe(false);

    await prisma.authRateLimit.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const afterReset = await consumeAuthRateLimit('login', client, options);
    expect(afterReset.allowed).toBe(true);
    expect(await prisma.authRateLimit.count()).toBe(1);
  });

  it('throws a 429 ApiError with Retry-After and rate limit headers', async () => {
    const client = uniqueClient('enforce');
    const request = new Request('http://localhost:3000/api/auth/login', { headers: { 'x-forwarded-for': client } });
    const options = { limit: 1, windowMs: 60_000 };
    await enforceAuthRateLimit(request, 'login', options);

    let caught: unknown = null;
    try {
      await enforceAuthRateLimit(request, 'login', options);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBe(429);
    expect(apiError.code).toBe('RATE_LIMITED');
    expect(apiError.headers?.['Retry-After']).toMatch(/^\d+$/);
    expect(rateLimitHeaders({
      allowed: false,
      limit: 1,
      remaining: 0,
      retryAfterSeconds: 12,
      resetAt: new Date('2026-12-24T00:00:00.000Z'),
    })).toMatchObject({ 'Retry-After': '12', 'X-RateLimit-Limit': '1', 'X-RateLimit-Remaining': '0' });

    const response = handleRouteError(caught, 'test rate limit');
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe(apiError.headers?.['Retry-After']);
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'RATE_LIMITED' } });
  });

  it('rate limits the real login route handler after the configured threshold', async () => {
    const client = uniqueClient('route');
    const restore = withEnv({ TRACEZERO_AUTH_RATE_LIMIT_MAX: '2', TRACEZERO_AUTH_RATE_LIMIT_WINDOW_MS: '60000' });
    try {
      const first = await loginPost(loginRequest(client));
      expect(first.status).toBe(401);
      const second = await loginPost(loginRequest(client));
      expect(second.status).toBe(401);
      const third = await loginPost(loginRequest(client));
      expect(third.status).toBe(429);
      expect(third.headers.get('Retry-After')).toMatch(/^\d+$/);
      expect(third.headers.get('X-RateLimit-Limit')).toBe('2');
      await expect(third.json()).resolves.toMatchObject({ error: { code: 'RATE_LIMITED' } });
    } finally {
      restore();
    }
  });
});
