/**
 * Runtime feature switches. Keep these in one place so route handlers and
 * server components agree about what a deployment has enabled.
 */

/**
 * Demo login is on for local development and tests, off in production unless
 * the operator explicitly opts in with TRACEZERO_ENABLE_DEMO_LOGIN=true.
 */
export function isDemoLoginEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const raw = env.TRACEZERO_ENABLE_DEMO_LOGIN?.trim().toLowerCase();
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return env.NODE_ENV !== 'production';
}
