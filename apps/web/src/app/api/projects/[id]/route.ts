import { prisma } from '@tracezero/database';
import { serializeProjectSettings } from '@tracezero/journey-schema';
import { getOwnedProject } from '@/server/access';
import { requireUser } from '@/server/auth';
import { collectProjectStorageKeys, deleteStoredFiles } from '@/server/cleanup';
import { ApiError, handleRouteError, jsonOk, readJsonBody } from '@/server/http';
import { getProjectDetailForUser } from '@/server/queries';
import { idParamSchema, projectUpdateSchema } from '@/server/schemas';

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const detail = await getProjectDetailForUser(user.id, id);
    return jsonOk(detail);
  } catch (error) {
    return handleRouteError(error, 'GET /api/projects/:id');
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const body = await readJsonBody(request, projectUpdateSchema);
    await getOwnedProject(user.id, id);

    const hasProjectFields = body.name !== undefined || body.description !== undefined || body.baseUrl !== undefined;
    if (!hasProjectFields && body.settings === undefined) {
      throw new ApiError(422, 'EMPTY_UPDATE', 'Provide at least one field to update.');
    }

    await prisma.$transaction(async (tx) => {
      if (hasProjectFields) {
        await tx.project.update({
          where: { id },
          data: {
            ...(body.name !== undefined ? { name: body.name } : {}),
            ...(body.description !== undefined ? { description: body.description } : {}),
            ...(body.baseUrl !== undefined ? { baseUrl: body.baseUrl } : {}),
          },
        });
      }
      if (body.settings !== undefined) {
        const configuration = serializeProjectSettings(body.settings);
        await tx.setting.upsert({
          where: { projectId: id },
          create: { projectId: id, configuration },
          update: { configuration },
        });
      }
    });

    const detail = await getProjectDetailForUser(user.id, id);
    return jsonOk(detail);
  } catch (error) {
    return handleRouteError(error, 'PATCH /api/projects/:id');
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    await getOwnedProject(user.id, id);
    const keys = await collectProjectStorageKeys(id);
    await prisma.project.delete({ where: { id } });
    await deleteStoredFiles(keys);
    return jsonOk({ ok: true, deletedProjectId: id });
  } catch (error) {
    return handleRouteError(error, 'DELETE /api/projects/:id');
  }
}
