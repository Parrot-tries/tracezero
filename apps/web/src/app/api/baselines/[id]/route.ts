import { prisma } from '@tracezero/database';
import { getOwnedBaseline } from '@/server/access';
import { requireUser } from '@/server/auth';
import { deleteStoredFiles } from '@/server/cleanup';
import { handleRouteError, jsonOk } from '@/server/http';
import { idParamSchema } from '@/server/schemas';

interface Params {
  params: Promise<{ id: string }>;
}

/** Delete a baseline (its comparisons cascade; the stored image is removed best-effort). */
export async function DELETE(_request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const baseline = await getOwnedBaseline(user.id, id);
    await prisma.baseline.delete({ where: { id: baseline.id } });
    await deleteStoredFiles([baseline.imagePath]);
    return jsonOk({ ok: true, deletedBaselineId: baseline.id });
  } catch (error) {
    return handleRouteError(error, 'DELETE /api/baselines/:id');
  }
}
