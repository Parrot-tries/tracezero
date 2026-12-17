import { getOwnedBaseline } from '@/server/access';
import { requireUser } from '@/server/auth';
import { ApiError, handleRouteError } from '@/server/http';
import { idParamSchema } from '@/server/schemas';
import { binaryResponse } from '@/server/serve';
import { getStorage } from '@/server/storage';

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const baseline = await getOwnedBaseline(user.id, id);
    const stored = await getStorage().get(baseline.imagePath);
    if (!stored) throw new ApiError(404, 'BASELINE_IMAGE_MISSING', 'The baseline image is missing from storage.');
    const download = new URL(request.url).searchParams.get('download') === '1';
    return binaryResponse(stored.data, baseline.mimeType, download ? `baseline-${baseline.stepKey}.png` : null);
  } catch (error) {
    return handleRouteError(error, 'GET /api/baselines/:id/image');
  }
}
