import { prisma } from '@tracezero/database';
import { defaultProjectSettings, serializeProjectSettings } from '@tracezero/journey-schema';
import { requireUser } from '@/server/auth';
import { handleRouteError, jsonOk, readJsonBody } from '@/server/http';
import { listProjectsForUser } from '@/server/queries';
import { projectCreateSchema } from '@/server/schemas';
import { toProjectSummary } from '@/server/dto';

export async function GET() {
  try {
    const user = await requireUser();
    const projects = await listProjectsForUser(user.id);
    return jsonOk({ projects });
  } catch (error) {
    return handleRouteError(error, 'GET /api/projects');
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJsonBody(request, projectCreateSchema);
    const created = await prisma.project.create({
      data: {
        ownerId: user.id,
        name: body.name,
        description: body.description,
        baseUrl: body.baseUrl,
        settings: { create: { configuration: serializeProjectSettings(defaultProjectSettings()) } },
      },
      include: {
        settings: { select: { configuration: true } },
        _count: { select: { journeys: true, executions: true } },
      },
    });
    return jsonOk({ project: toProjectSummary(created) }, 201);
  } catch (error) {
    return handleRouteError(error, 'POST /api/projects');
  }
}
