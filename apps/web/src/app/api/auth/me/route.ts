import { requireUser } from '@/server/auth';
import { handleRouteError, jsonOk } from '@/server/http';

export async function GET() {
  try {
    const user = await requireUser();
    return jsonOk({ user });
  } catch (error) {
    return handleRouteError(error, 'GET /api/auth/me');
  }
}
