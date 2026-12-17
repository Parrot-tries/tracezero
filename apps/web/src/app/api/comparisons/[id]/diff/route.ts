import { getOwnedComparison } from '@/server/access';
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
    const comparison = await getOwnedComparison(user.id, id);
    if (!comparison.diffImagePath) throw new ApiError(404, 'DIFF_NOT_FOUND', 'No difference image was stored for this comparison.');
    const stored = await getStorage().get(comparison.diffImagePath);
    if (!stored) throw new ApiError(404, 'DIFF_MISSING', 'The difference image is missing from storage.');
    const download = new URL(request.url).searchParams.get('download') === '1';
    return binaryResponse(stored.data, 'image/png', download ? `diff-${comparison.stepKey}.png` : null);
  } catch (error) {
    return handleRouteError(error, 'GET /api/comparisons/:id/diff');
  }
}
