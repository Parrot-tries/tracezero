import bcrypt from 'bcryptjs';
import { prisma } from '@tracezero/database';
import { attachSessionCookie, createSessionForUser } from '@/server/auth';
import { ApiError, handleRouteError, jsonOk, readJsonBody } from '@/server/http';
import { applyRateLimitHeaders, enforceAuthRateLimit } from '@/server/rate-limit';
import { registerSchema } from '@/server/schemas';

export async function POST(request: Request) {
  try {
    const rateLimit = await enforceAuthRateLimit(request, 'register');
    const body = await readJsonBody(request, registerSchema);
    const existing = await prisma.user.findUnique({ where: { email: body.email }, select: { id: true } });
    if (existing) throw new ApiError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');

    const passwordHash = await bcrypt.hash(body.password, 10);
    let user: { id: string; email: string; name: string };
    try {
      user = await prisma.user.create({
        data: { name: body.name, email: body.email, passwordHash },
        select: { id: true, email: true, name: true },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ApiError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
      }
      throw error;
    }

    const session = await createSessionForUser(user.id);
    const response = jsonOk({ user }, 201);
    attachSessionCookie(response, session.token, session.maxAgeSeconds);
    applyRateLimitHeaders(response, rateLimit);
    return response;
  } catch (error) {
    return handleRouteError(error, 'POST /api/auth/register');
  }
}
