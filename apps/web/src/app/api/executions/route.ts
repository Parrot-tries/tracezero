import { z } from 'zod';
import { requireUser } from '@/server/auth';
import { ApiError, handleRouteError, jsonOk } from '@/server/http';
import { listExecutionsForUser } from '@/server/queries';

const querySchema = z.object({
  status: z.enum(['QUEUED', 'RUNNING', 'PASSED', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'ERROR']).optional(),
  projectId: z.string().min(1).max(80).optional(),
  journeyId: z.string().min(1).max(80).optional(),
  triggerType: z.enum(['MANUAL', 'API', 'DEMO', 'CI', 'CLI']).optional(),
  from: z.string().min(1).max(40).optional(),
  to: z.string().min(1).max(40).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

function parseDate(value: string, endOfDay: boolean): Date {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = dateOnly ? new Date(`${value}T00:00:00.000Z`) : new Date(value);
  if (Number.isNaN(date.getTime())) throw new ApiError(422, 'INVALID_DATE', `"${value}" is not a valid date.`);
  if (dateOnly && endOfDay) date.setUTCHours(23, 59, 59, 999);
  return date;
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);
    const raw: Record<string, string> = {};
    for (const key of ['status', 'projectId', 'journeyId', 'triggerType', 'from', 'to', 'q', 'page', 'pageSize']) {
      const value = url.searchParams.get(key);
      if (value !== null && value.trim() !== '') raw[key] = value.trim();
    }
    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Query parameters are invalid.', parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
    }
    const q = parsed.data;
    const result = await listExecutionsForUser(user.id, {
      ...(q.status ? { status: q.status } : {}),
      ...(q.projectId ? { projectId: q.projectId } : {}),
      ...(q.journeyId ? { journeyId: q.journeyId } : {}),
      ...(q.triggerType ? { triggerType: q.triggerType } : {}),
      ...(q.from ? { from: parseDate(q.from, false) } : {}),
      ...(q.to ? { to: parseDate(q.to, true) } : {}),
      ...(q.q ? { q: q.q } : {}),
      ...(q.page ? { page: q.page } : {}),
      ...(q.pageSize ? { pageSize: q.pageSize } : {}),
    });
    return jsonOk(result);
  } catch (error) {
    return handleRouteError(error, 'GET /api/executions');
  }
}
