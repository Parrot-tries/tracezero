import { requireUser } from '@/server/auth';
import { handleRouteError, jsonOk } from '@/server/http';
import { getExecutionDetailForUser } from '@/server/queries';
import { idParamSchema } from '@/server/schemas';

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const execution = await getExecutionDetailForUser(user.id, id);
    return jsonOk({ execution });
  } catch (error) {
    return handleRouteError(error, 'GET /api/executions/:id');
  }
}
