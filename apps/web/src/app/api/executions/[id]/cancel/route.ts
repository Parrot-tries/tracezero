import { prisma } from '@tracezero/database';
import { requireUser } from '@/server/auth';
import { ApiError, handleRouteError, jsonOk } from '@/server/http';
import { idParamSchema } from '@/server/schemas';

interface Params {
  params: Promise<{ id: string }>;
}

/**
 * Cancel an execution.
 * - QUEUED: transitions directly to CANCELLED (the worker never picks it up).
 * - RUNNING: sets cancelRequested; the worker polls the flag and closes the
 *   browser context. The final CANCELLED status is written by the worker.
 * - Terminal states: 409, no change.
 */
export async function POST(_request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const execution = await prisma.execution.findFirst({
      where: { id, project: { ownerId: user.id } },
      select: { id: true, status: true, cancelRequested: true },
    });
    if (!execution) throw new ApiError(404, 'EXECUTION_NOT_FOUND', 'Execution not found.');

    if (execution.status === 'QUEUED') {
      const now = new Date();
      await prisma.$transaction([
        prisma.executionStep.updateMany({
          where: { executionId: id, status: 'PENDING' },
          data: { status: 'SKIPPED', note: 'Cancelled before the worker started.' },
        }),
        prisma.execution.updateMany({
          where: { id, status: 'QUEUED' },
          data: {
            status: 'CANCELLED',
            finishedAt: now,
            duration: 0,
            errorSummary: 'Cancelled before the worker started.',
            errorCategory: 'CANCELLED',
            cancelRequested: true,
          },
        }),
      ]);
      return jsonOk({ id, status: 'CANCELLED', message: 'The queued execution was cancelled.' });
    }

    if (execution.status === 'RUNNING') {
      await prisma.execution.updateMany({ where: { id, status: 'RUNNING' }, data: { cancelRequested: true } });
      return jsonOk({
        id,
        status: 'RUNNING',
        cancellationRequested: true,
        message: 'Cancellation requested. The worker will close the browser context and mark the execution CANCELLED.',
      });
    }

    throw new ApiError(409, 'EXECUTION_TERMINAL', `This execution already finished with status ${execution.status} and cannot be cancelled.`);
  } catch (error) {
    return handleRouteError(error, 'POST /api/executions/:id/cancel');
  }
}
