import { prisma } from '@tracezero/database';
import { resolveExecutionConfig } from '@tracezero/journey-schema';
import { getOwnedJourney } from '@/server/access';
import { requireUser } from '@/server/auth';
import { ApiError, handleRouteError, jsonOk, readJsonBody } from '@/server/http';
import { compareSchema, idParamSchema } from '@/server/schemas';
import { compareExecutionWithBaselines } from '@/server/visual';

interface Params {
  params: Promise<{ id: string }>;
}

/**
 * Re-run visual comparisons for an execution of this journey against the
 * currently active baselines. Uses the project's current threshold and masks.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const journeyId = idParamSchema.parse((await params).id);
    const body = await readJsonBody(request, compareSchema);
    const journey = await getOwnedJourney(user.id, journeyId);

    const execution = await prisma.execution.findFirst({
      where: { id: body.executionId, journeyId: journey.id, project: { ownerId: user.id } },
      select: { id: true, status: true, config: true },
    });
    if (!execution) throw new ApiError(404, 'EXECUTION_NOT_FOUND', 'Execution not found for this journey.');
    if (execution.status === 'QUEUED' || execution.status === 'RUNNING') {
      throw new ApiError(409, 'EXECUTION_NOT_FINISHED', 'Wait for the execution to finish before comparing screenshots.');
    }

    const config = resolveExecutionConfig(journey.project.baseUrl, journey.project.settings?.configuration ?? null);
    const summary = await compareExecutionWithBaselines(user.id, execution.id, config);
    return jsonOk({ summary, executionId: execution.id });
  } catch (error) {
    return handleRouteError(error, 'POST /api/journeys/:id/compare');
  }
}
