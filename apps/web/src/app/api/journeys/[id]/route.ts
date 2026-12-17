import { prisma } from '@tracezero/database';
import { JOURNEY_SCHEMA_VERSION, parseStoredJourney, validateJourney } from '@tracezero/journey-schema';
import { getOwnedJourney } from '@/server/access';
import { requireUser } from '@/server/auth';
import { collectJourneyStorageKeys, deleteStoredFiles } from '@/server/cleanup';
import { ApiError, handleRouteError, jsonOk, readJsonBody } from '@/server/http';
import { getJourneyDetailForUser } from '@/server/journey-detail';
import { idParamSchema, journeyUpdateSchema } from '@/server/schemas';

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const journey = await getJourneyDetailForUser(user.id, id);
    return jsonOk({ journey });
  } catch (error) {
    return handleRouteError(error, 'GET /api/journeys/:id');
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const body = await readJsonBody(request, journeyUpdateSchema);
    const existing = await getOwnedJourney(user.id, id);

    let name = body.name ?? existing.name;
    let description = body.description ?? existing.description;
    let definitionRaw = existing.definition;

    if (body.definition !== undefined) {
      const result = validateJourney(body.definition);
      if (!result.ok) {
        throw new ApiError(
          422,
          'INVALID_JOURNEY',
          'The journey definition is invalid.',
          result.errors.map((issue) => `${issue.path}: ${issue.message}`),
        );
      }
      name = body.name ?? result.journey.name;
      description = body.description ?? result.journey.description ?? '';
      definitionRaw = JSON.stringify({
        version: JOURNEY_SCHEMA_VERSION,
        name,
        description,
        ...(result.journey.baseUrl ? { baseUrl: result.journey.baseUrl } : {}),
        steps: result.journey.steps,
      });
    } else {
      const parsed = parseStoredJourney(existing.definition);
      if (parsed) {
        definitionRaw = JSON.stringify({ ...parsed, name, description });
      }
    }

    await prisma.journey.update({
      where: { id },
      data: {
        name,
        description,
        definition: definitionRaw,
        ...(body.status !== undefined ? { status: body.status } : {}),
      },
    });

    const journey = await getJourneyDetailForUser(user.id, id);
    return jsonOk({ journey });
  } catch (error) {
    return handleRouteError(error, 'PATCH /api/journeys/:id');
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    await getOwnedJourney(user.id, id);
    const keys = await collectJourneyStorageKeys(id);
    await prisma.journey.delete({ where: { id } });
    await deleteStoredFiles(keys);
    return jsonOk({ ok: true, deletedJourneyId: id });
  } catch (error) {
    return handleRouteError(error, 'DELETE /api/journeys/:id');
  }
}
