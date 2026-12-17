import { prisma } from '@tracezero/database';
import { requireUser } from '@/server/auth';
import { handleRouteError, jsonOk } from '@/server/http';

/** Small search endpoint used by the top-bar search page. */
export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 80);
    if (!q) return jsonOk({ q, projects: [], journeys: [], executions: [] });

    const [projects, journeys, executions] = await Promise.all([
      prisma.project.findMany({
        where: { ownerId: user.id, OR: [{ name: { contains: q } }, { description: { contains: q } }, { baseUrl: { contains: q } }] },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        select: { id: true, name: true, baseUrl: true, isDemo: true },
      }),
      prisma.journey.findMany({
        where: { project: { ownerId: user.id }, OR: [{ name: { contains: q } }, { description: { contains: q } }] },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        select: { id: true, name: true, projectId: true, project: { select: { name: true } } },
      }),
      prisma.execution.findMany({
        where: { project: { ownerId: user.id }, id: { contains: q } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, status: true, journey: { select: { name: true } }, createdAt: true },
      }),
    ]);

    return jsonOk({
      q,
      projects,
      journeys: journeys.map((journey) => ({ id: journey.id, name: journey.name, projectId: journey.projectId, projectName: journey.project.name })),
      executions: executions.map((execution) => ({ id: execution.id, status: execution.status, journeyName: execution.journey.name, createdAt: execution.createdAt.toISOString() })),
    });
  } catch (error) {
    return handleRouteError(error, 'GET /api/search');
  }
}
