import { prisma } from '@tracezero/database';
import {
  resolveExecutionConfig,
  safeJsonParse,
  serializeExecutionConfig,
  validateJourney,
} from '@tracezero/journey-schema';
import { getOwnedJourney } from '@/server/access';
import { requireUser } from '@/server/auth';
import { ApiError, handleRouteError, jsonOk, readOptionalJsonBody } from '@/server/http';
import { checkJourneyPolicy } from '@/server/journey-check';
import { idParamSchema, executeSchema } from '@/server/schemas';
import { allowLocalOrigins } from '@/server/storage';

interface Params {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const body = (await readOptionalJsonBody(request, executeSchema)) ?? {};
    const journey = await getOwnedJourney(user.id, id);

    const validated = validateJourney(safeJsonParse(journey.definition));
    if (!validated.ok) {
      throw new ApiError(
        422,
        'INVALID_JOURNEY',
        'The journey definition is invalid. Fix it in the editor before running.',
        validated.errors.map((issue) => `${issue.path}: ${issue.message}`),
      );
    }
    const definition = validated.journey;

    // Online check: resolves DNS and rejects disallowed origins and private or
    // metadata destinations before an execution record is created.
    const settingsRaw = journey.project.settings?.configuration ?? null;
    const policy = await checkJourneyPolicy(definition, journey.project.baseUrl, settingsRaw, {
      resolveDns: true,
      allowLocalOrigins: allowLocalOrigins(),
    });
    if (!policy.valid) {
      throw new ApiError(
        422,
        'POLICY_VIOLATION',
        'The journey cannot run because one or more URLs are not allowed.',
        policy.errors.map((issue) => `${issue.path}: ${issue.message}`),
      );
    }

    let startAtStepIndex: number | null = null;
    if (body.startAtStepId) {
      const index = definition.steps.findIndex((step) => step.id === body.startAtStepId);
      if (index < 0) {
        throw new ApiError(422, 'INVALID_STEP', `Step "${body.startAtStepId}" does not exist in this journey.`);
      }
      startAtStepIndex = index > 0 ? index : null;
    }

    const config = resolveExecutionConfig(journey.project.baseUrl, settingsRaw);
    const triggerType = body.triggerType ?? (request.headers.get('authorization') ? 'API' : 'MANUAL');

    const execution = await prisma.execution.create({
      data: {
        journeyId: journey.id,
        projectId: journey.projectId,
        status: 'QUEUED',
        triggerType,
        browser: config.browser,
        config: serializeExecutionConfig(config),
        journeySnapshot: JSON.stringify(definition),
        startAtStepIndex,
      },
      select: { id: true, status: true, journeyId: true, projectId: true, triggerType: true, startAtStepIndex: true, createdAt: true },
    });

    return jsonOk(
      {
        execution: {
          ...execution,
          createdAt: execution.createdAt.toISOString(),
          journeyName: journey.name,
          message: startAtStepIndex
            ? `Queued from step ${startAtStepIndex + 1}. Earlier steps will be recorded as skipped.`
            : 'Queued. The worker will pick it up when it polls the queue.',
        },
      },
      201,
    );
  } catch (error) {
    return handleRouteError(error, 'POST /api/journeys/:id/execute');
  }
}

