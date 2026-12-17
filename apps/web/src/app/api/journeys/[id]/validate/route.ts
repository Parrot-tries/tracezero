import { safeJsonParse } from '@tracezero/journey-schema';
import { getOwnedJourney } from '@/server/access';
import { requireUser } from '@/server/auth';
import { handleRouteError, jsonOk, readOptionalJsonBody } from '@/server/http';
import { validateDefinitionOffline } from '@/server/journey-detail';
import { idParamSchema, journeyValidateSchema } from '@/server/schemas';

interface Params {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const body = (await readOptionalJsonBody(request, journeyValidateSchema)) ?? {};
    const journey = await getOwnedJourney(user.id, id);

    // An unsaved draft can be validated by sending its definition. When the
    // body is omitted, the stored definition is validated.
    const rawDefinition = body.definition !== undefined ? body.definition : safeJsonParse(journey.definition);
    const check = await validateDefinitionOffline(rawDefinition, {
      baseUrl: journey.project.baseUrl,
      settings: journey.project.settings,
    });

    return jsonOk({
      valid: check.valid,
      errors: check.errors,
      warnings: check.warnings,
      baseUrl: check.baseUrl,
      stepCount: check.journey ? check.journey.steps.length : 0,
    });
  } catch (error) {
    return handleRouteError(error, 'POST /api/journeys/:id/validate');
  }
}

