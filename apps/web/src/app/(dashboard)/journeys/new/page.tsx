import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { NewJourneyForm } from '@/components/new-journey-form';
import { getCurrentUser } from '@/server/auth';
import { listProjectsForUser } from '@/server/queries';

export const metadata: Metadata = { title: 'New journey' };
export const dynamic = 'force-dynamic';

export default async function NewJourneyPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const projects = await listProjectsForUser(user.id);
  return (
    <NewJourneyForm
      user={user}
      projects={projects.map((project) => ({ id: project.id, name: project.name, baseUrl: project.baseUrl, isDemo: project.isDemo }))}
      initialProjectId={sp.project ?? null}
    />
  );
}
