import { prisma } from '@tracezero/database';
import {
  createEmptyJourney,
  JOURNEY_SCHEMA_VERSION,
  validateJourney,
} from '@tracezero/journey-schema';
import { getOwnedProject } from '@/server/access';
import { requireUser } from '@/server/auth';
import { ApiError, handleRouteError, jsonOk, readJsonBody } from '@/server/http';
import { listJourneysForUser } from '@/server/queries';
import { idParamSchema, journeyCreateSchema } from '@/server/schemas';

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const projectId = idParamSchema.parse((await params).id);
    await getOwnedProject(user.id, projectId);
    const journeys = await listJourneysForUser(user.id, { projectId });
    return jsonOk({ journeys });
  } catch (error) {
    return handleRouteError(error, 'GET /api/projects/:id/journeys');
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const projectId = idParamSchema.parse((await params).id);
    const project = await getOwnedProject(user.id, projectId);
    const body = await readJsonBody(request, journeyCreateSchema);

    let definition = createEmptyJourney(body.name);
    if (body.definition !== undefined) {
      const result = validateJourney(body.definition);
      if (!result.ok) {
        throw new ApiError(422, 'INVALID_JOURNEY', 'The journey definition is invalid.', result.errors.map((e) => `${e.path}: ${e.message}`));
      }
      definition = { ...result.journey, name: body.name };
    }
    definition = {
      version: JOURNEY_SCHEMA_VERSION,
      name: body.name,
      description: body.description || definition.description || '',
      ...(definition.baseUrl ? { baseUrl: definition.baseUrl } : {}),
      steps: definition.steps,
    };

    const created = await prisma.journey.create({
      data: {
        projectId,
        name: body.name,
        description: definition.description ?? '',
        definition: JSON.stringify(definition),
        status: 'DRAFT',
      },
    });

    return jsonOk(
      {
        journey: {
          id: created.id,
          projectId: created.projectId,
          projectName: project.name,
          projectIsDemo: project.isDemo,
          name: created.name,
          description: created.description,
          status: created.status,
          isIntentionalFailure: created.isIntentionalFailure,
          stepCount: definition.steps.length,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
          lastExecution: null,
        },
      },
      201,
    );
  } catch (error) {
    return handleRouteError(error, 'POST /api/projects/:id/journeys');
  }
}
