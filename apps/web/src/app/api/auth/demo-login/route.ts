import { prisma } from '@tracezero/database';
import { attachSessionCookie, createSessionForUser } from '@/server/auth';
import { isDemoLoginEnabled } from '@/server/features';
import { ApiError, handleRouteError, jsonOk } from '@/server/http';
import { applyRateLimitHeaders, enforceAuthRateLimit } from '@/server/rate-limit';

const DEMO_ACCOUNT_EMAIL = 'demo@tracezero.dev';

/**
 * Sign in to the seeded demo workspace. Off by default in production; set
 * TRACEZERO_ENABLE_DEMO_LOGIN=true only when the demo account should be public.
 */
export async function POST(request: Request) {
  try {
    if (!isDemoLoginEnabled()) {
      throw new ApiError(403, 'DEMO_LOGIN_DISABLED', 'Demo login is disabled on this deployment.');
    }
    const rateLimit = await enforceAuthRateLimit(request, 'demo-login');
    const user = await prisma.user.findUnique({
      where: { email: DEMO_ACCOUNT_EMAIL },
      select: { id: true, email: true, name: true },
    });
    if (!user) {
      throw new ApiError(503, 'DEMO_NOT_SEEDED', 'The demo workspace is not seeded. Run "npm run db:seed" first.');
    }
    const session = await createSessionForUser(user.id);
    const response = jsonOk({ user });
    attachSessionCookie(response, session.token, session.maxAgeSeconds);
    applyRateLimitHeaders(response, rateLimit);
    return response;
  } catch (error) {
    return handleRouteError(error, 'POST /api/auth/demo-login');
  }
}
