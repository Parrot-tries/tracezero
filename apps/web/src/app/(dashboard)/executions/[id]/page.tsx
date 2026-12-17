import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ExecutionReportClient } from '@/components/execution-report-client';
import { getCurrentUser } from '@/server/auth';
import { ApiError } from '@/server/http';
import { getExecutionDetailForUser } from '@/server/queries';
import { idParamSchema } from '@/server/schemas';

export const metadata: Metadata = { title: 'Execution report' };
export const dynamic = 'force-dynamic';

export default async function ExecutionReportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  let id: string;
  try {
    id = idParamSchema.parse((await params).id);
  } catch {
    notFound();
  }
  try {
    const execution = await getExecutionDetailForUser(user.id, id);
    return <ExecutionReportClient user={user} initial={execution} />;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}
