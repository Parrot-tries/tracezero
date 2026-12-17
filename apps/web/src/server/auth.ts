import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { prisma } from '@tracezero/database';
import { ApiError } from './http';
import type { UserDTO } from '@/lib/types';

export const SESSION_COOKIE = 'tz_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function sessionCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeSeconds,
  };
}

/** Create a database-backed session and return the opaque token (never stored in plaintext). */
export async function createSessionForUser(userId: string): Promise<{ token: string; maxAgeSeconds: number }> {
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await prisma.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt },
  });
  // Opportunistic cleanup of expired sessions for this user.
  await prisma.session.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } }).catch(() => undefined);
  return { token, maxAgeSeconds: Math.floor(SESSION_TTL_MS / 1000) };
}

export function attachSessionCookie(response: NextResponse, token: string, maxAgeSeconds: number): void {
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(maxAgeSeconds));
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions(0), maxAge: 0 });
}

export async function destroySessionByToken(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } }).catch(() => undefined);
}

interface SessionUserRow {
  id: string;
  email: string;
  name: string;
  sessions: Array<{ id: string; expiresAt: Date }>;
}

async function userFromToken(token: string | undefined): Promise<UserDTO | null> {
  if (!token || token.length < 32) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  return session.user;
}

/** Current signed-in user for server components and route handlers. */
export async function getCurrentUser(): Promise<UserDTO | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  return userFromToken(token);
}

export async function requireUser(): Promise<UserDTO> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
  return user;
}

export async function getSessionToken(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}

export type { SessionUserRow };
