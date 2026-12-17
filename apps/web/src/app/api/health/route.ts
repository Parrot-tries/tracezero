import { prisma } from '@tracezero/database';
import { jsonOk } from '@/server/http';
import { getWorkerStatus } from '@/server/queries';

/** Public health probe: database connectivity + worker heartbeat. */
export async function GET() {
  let database = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = true;
  } catch {
    database = false;
  }
  const worker = await getWorkerStatus();
  return jsonOk(
    {
      status: database ? 'ok' : 'degraded',
      database,
      worker,
      timestamp: new Date().toISOString(),
    },
    database ? 200 : 503,
  );
}
