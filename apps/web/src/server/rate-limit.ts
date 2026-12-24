import { createHash } from 'node:crypto';
import type { NextResponse } from 'next/server';
import { prisma } from '@tracezero/database';
import { ApiError } from './http';

export type AuthRateLimitScope = 'login' | 'register' | 'demo-login';

export interface AuthRateLimitOptions {
  limit: number;
  windowMs: number;
}

export interface AuthRateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: Date;
}

const DEFAULT_LIMIT = 20;
const DEFAULT_WINDOW_MS = 5 * 60 * 1000;
const MAX_LIMIT = 10_000;
const MIN_WINDOW_MS = 1_000;
const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;

function parseBoundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export function getAuthRateLimitOptions(env: Record<string, string | undefined> = process.env): AuthRateLimitOptions {
  return {
    limit: parseBoundedInt(env.TRACEZERO_AUTH_RATE_LIMIT_MAX, DEFAULT_LIMIT, 1, MAX_LIMIT),
    windowMs: parseBoundedInt(env.TRACEZERO_AUTH_RATE_LIMIT_WINDOW_MS, DEFAULT_WINDOW_MS, MIN_WINDOW_MS, MAX_WINDOW_MS),
  };
}

/**
 * Best-effort client address behind a trusted reverse proxy. Hosted platforms
 * such as Vercel overwrite X-Forwarded-For; direct internet exposure without a
 * proxy should not trust this header.
 */
export function getClientIdentifier(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = request.headers.get('x-real-ip')?.trim();
  return (forwarded || realIp || 'unknown').slice(0, 128).toLowerCase();
}

function throttleKey(scope: AuthRateLimitScope, clientId: string): string {
  return createHash('sha256').update(`${scope}\u0000${clientId}`).digest('hex');
}

export function rateLimitHeaders(result: AuthRateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt.getTime() / 1000)),
  };
  if (!result.allowed) headers['Retry-After'] = String(result.retryAfterSeconds);
  return headers;
}

export function applyRateLimitHeaders(response: NextResponse, result: AuthRateLimitResult): NextResponse {
  for (const [name, value] of Object.entries(rateLimitHeaders(result))) {
    response.headers.set(name, value);
  }
  return response;
}

function blockedResult(limit: number, resetAt: Date, now: Date): AuthRateLimitResult {
  return {
    allowed: false,
    limit,
    remaining: 0,
    retryAfterSeconds: Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000)),
    resetAt,
  };
}

/**
 * Count one attempt in a fixed window. State lives in the database so limits
 * hold across multiple web instances. Only a hash of scope + client id is stored.
 */
export async function consumeAuthRateLimit(
  scope: AuthRateLimitScope,
  clientId: string,
  options: AuthRateLimitOptions = getAuthRateLimitOptions(),
): Promise<AuthRateLimitResult> {
  const now = new Date();
  const key = throttleKey(scope, clientId);
  const existing = await prisma.authRateLimit.findUnique({ where: { key } });

  if (!existing || existing.expiresAt.getTime() <= now.getTime()) {
    const resetAt = new Date(now.getTime() + options.windowMs);
    const row = await prisma.authRateLimit.upsert({
      where: { key },
      create: { key, windowStart: now, hits: 1, expiresAt: resetAt },
      update: { windowStart: now, hits: 1, expiresAt: resetAt },
    });
    // New windows are a natural point to drop expired rows.
    await prisma.authRateLimit.deleteMany({ where: { expiresAt: { lte: now }, key: { not: key } } }).catch(() => undefined);
    return {
      allowed: true,
      limit: options.limit,
      remaining: Math.max(0, options.limit - 1),
      retryAfterSeconds: 0,
      resetAt: row.expiresAt,
    };
  }

  if (existing.hits >= options.limit) {
    return blockedResult(options.limit, existing.expiresAt, now);
  }

  const updated = await prisma.authRateLimit.updateMany({
    where: { key, expiresAt: { gt: now }, hits: { lt: options.limit } },
    data: { hits: { increment: 1 } },
  });
  if (updated.count === 0) {
    const latest = await prisma.authRateLimit.findUnique({ where: { key } });
    return blockedResult(options.limit, latest?.expiresAt ?? now, now);
  }
  return {
    allowed: true,
    limit: options.limit,
    remaining: Math.max(0, options.limit - existing.hits - 1),
    retryAfterSeconds: 0,
    resetAt: existing.expiresAt,
  };
}

/**
 * Consume an auth attempt and throw a 429 ApiError with Retry-After headers
 * when the window is exhausted.
 */
export async function enforceAuthRateLimit(
  request: Request,
  scope: AuthRateLimitScope,
  options: AuthRateLimitOptions = getAuthRateLimitOptions(),
): Promise<AuthRateLimitResult> {
  const result = await consumeAuthRateLimit(scope, getClientIdentifier(request), options);
  if (!result.allowed) {
    const message = `Too many authentication attempts. Try again in ${result.retryAfterSeconds} seconds.`;
    throw new ApiError(429, 'RATE_LIMITED', message, { retryAfterSeconds: result.retryAfterSeconds }, rateLimitHeaders(result));
  }
  return result;
}
