import { prisma } from '@tracezero/database';
import { decodePng, hashImage } from '@tracezero/visual-diff';
import { getOwnedJourney } from '@/server/access';
import { requireUser } from '@/server/auth';
import { toBaseline } from '@/server/dto';
import { ApiError, handleRouteError, jsonOk, readJsonBody } from '@/server/http';
import { baselineCreateSchema, idParamSchema } from '@/server/schemas';
import { getStorage } from '@/server/storage';

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const journey = await getOwnedJourney(user.id, id);
    const rows = await prisma.baseline.findMany({
      where: { journeyId: journey.id },
      orderBy: [{ stepKey: 'asc' }, { createdAt: 'desc' }],
      include: { journey: { include: { project: { select: { id: true, name: true, isDemo: true } } } } },
    });
    return jsonOk({ baselines: rows.map((row) => toBaseline(row)) });
  } catch (error) {
    return handleRouteError(error, 'GET /api/journeys/:id/baselines');
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const body = await readJsonBody(request, baselineCreateSchema);
    const journey = await getOwnedJourney(user.id, id);

    const evidence = await prisma.evidence.findFirst({
      where: { id: body.evidenceId, execution: { journeyId: journey.id, project: { ownerId: user.id } } },
    });
    if (!evidence) throw new ApiError(404, 'EVIDENCE_NOT_FOUND', 'Evidence not found for this journey.');
    if (!evidence.stepKey) {
      throw new ApiError(422, 'BASELINE_NEEDS_STEP', 'Only screenshots linked to a step can become a baseline. Add a screenshot step to the journey.');
    }
    if (evidence.mimeType !== 'image/png') {
      throw new ApiError(422, 'UNSUPPORTED_EVIDENCE', 'Only PNG screenshots can become baselines.');
    }

    const storage = getStorage();
    const stored = await storage.get(evidence.storagePath);
    if (!stored) throw new ApiError(404, 'EVIDENCE_MISSING', 'The evidence file is missing from storage.');

    let width: number;
    let height: number;
    try {
      const png = decodePng(stored.data);
      width = png.width;
      height = png.height;
    } catch {
      throw new ApiError(422, 'INVALID_IMAGE', 'The evidence file is not a valid PNG image.');
    }

    const imageHash = hashImage(stored.data);
    const safeStepKey = evidence.stepKey.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40);
    const imagePath = `baselines/${journey.id}/${safeStepKey}-${imageHash.slice(0, 12)}.png`;
    await storage.put(imagePath, stored.data, 'image/png');

    const created = await prisma.$transaction(async (tx) => {
      await tx.baseline.updateMany({
        where: { journeyId: journey.id, stepKey: evidence.stepKey as string, active: true },
        data: { active: false },
      });
      return tx.baseline.create({
        data: {
          journeyId: journey.id,
          stepKey: evidence.stepKey as string,
          label: body.label ?? null,
          imagePath,
          imageHash,
          width,
          height,
          mimeType: 'image/png',
          active: true,
          approvedBy: user.id,
          approvedByName: user.name,
          sourceExecutionId: evidence.executionId,
          sourceEvidenceId: evidence.id,
        },
        include: { journey: { include: { project: { select: { id: true, name: true, isDemo: true } } } } },
      });
    });

    return jsonOk({ baseline: toBaseline(created) }, 201);
  } catch (error) {
    return handleRouteError(error, 'POST /api/journeys/:id/baselines');
  }
}
