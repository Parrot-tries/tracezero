import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ProjectDetailClient } from '@/components/project-detail-client';
import { getCurrentUser } from '@/server/auth';
import { getProjectDetailForUser } from '@/server/queries';
import { ApiError } from '@/server/http';
import { idParamSchema } from '@/server/schemas';

export const metadata: Metadata = { title: 'Project' };
export const dynamic = 'force-dynamic';

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  let id: string;
  try {
    id = idParamSchema.parse((await params).id);
  } catch {
    notFound();
  }
  try {
    const detail = await getProjectDetailForUser(user.id, id);
    return <ProjectDetailClient user={user} project={detail.project} journeys={detail.journeys} recentExecutions={detail.recentExecutions} />;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}
