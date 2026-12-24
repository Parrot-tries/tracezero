import bcrypt from 'bcryptjs';
import { prisma } from '@tracezero/database';
import { attachSessionCookie, createSessionForUser } from '@/server/auth';
import { ApiError, handleRouteError, jsonOk, readJsonBody } from '@/server/http';
import { applyRateLimitHeaders, enforceAuthRateLimit } from '@/server/rate-limit';
import { loginSchema } from '@/server/schemas';

export async function POST(request: Request) {
  try {
    const rateLimit = await enforceAuthRateLimit(request, 'login');
    const body = await readJsonBody(request, loginSchema);
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    const valid = user ? await bcrypt.compare(body.password, user.passwordHash) : false;
    if (!user || !valid) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    const session = await createSessionForUser(user.id);
    const response = jsonOk({ user: { id: user.id, email: user.email, name: user.name } });
    attachSessionCookie(response, session.token, session.maxAgeSeconds);
    applyRateLimitHeaders(response, rateLimit);
    return response;
  } catch (error) {
    return handleRouteError(error, 'POST /api/auth/login');
  }
}
