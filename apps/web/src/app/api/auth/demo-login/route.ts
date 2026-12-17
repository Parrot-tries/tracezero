import { prisma } from '@tracezero/database';
import { attachSessionCookie, createSessionForUser } from '@/server/auth';
import { ApiError, handleRouteError, jsonOk } from '@/server/http';

const DEMO_ACCOUNT_EMAIL = 'demo@tracezero.dev';

/**
 * Sign in to the seeded demo workspace. This account only owns the seeded demo
 * fixtures. Disable with TRACEZERO_ENABLE_DEMO_LOGIN=false in production.
 */
export async function POST() {
  try {
    if ((process.env.TRACEZERO_ENABLE_DEMO_LOGIN ?? 'true').toLowerCase() === 'false') {
      throw new ApiError(403, 'DEMO_LOGIN_DISABLED', 'Demo login is disabled on this deployment.');
    }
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
    return response;
  } catch (error) {
    return handleRouteError(error, 'POST /api/auth/demo-login');
  }
}
