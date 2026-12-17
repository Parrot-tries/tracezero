import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ProjectsClient } from '@/components/projects-client';
import { getCurrentUser } from '@/server/auth';
import { listProjectsForUser } from '@/server/queries';

export const metadata: Metadata = { title: 'Projects' };
export const dynamic = 'force-dynamic';

export default async function ProjectsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const projects = await listProjectsForUser(user.id);
  return <ProjectsClient user={user} projects={projects} />;
}
