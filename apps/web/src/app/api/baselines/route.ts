import { requireUser } from '@/server/auth';
import { handleRouteError, jsonOk } from '@/server/http';
import { listBaselinesForUser } from '@/server/queries';

export async function GET() {
  try {
    const user = await requireUser();
    const baselines = await listBaselinesForUser(user.id);
    return jsonOk({ baselines });
  } catch (error) {
    return handleRouteError(error, 'GET /api/baselines');
  }
}
