import { clearSessionCookie, destroySessionByToken, getSessionToken } from '@/server/auth';
import { handleRouteError, jsonOk } from '@/server/http';

export async function POST() {
  try {
    const token = await getSessionToken();
    if (token) await destroySessionByToken(token);
    const response = jsonOk({ ok: true });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    return handleRouteError(error, 'POST /api/auth/logout');
  }
}
