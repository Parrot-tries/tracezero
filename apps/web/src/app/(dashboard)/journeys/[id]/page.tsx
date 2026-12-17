import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { JourneyEditor } from '@/components/journey-editor';
import { getCurrentUser } from '@/server/auth';
import { getJourneyDetailForUser } from '@/server/journey-detail';
import { ApiError } from '@/server/http';
import { idParamSchema } from '@/server/schemas';

export const metadata: Metadata = { title: 'Journey editor' };
export const dynamic = 'force-dynamic';

export default async function JourneyEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  let id: string;
  try {
    id = idParamSchema.parse((await params).id);
  } catch {
    notFound();
  }
  try {
    const journey = await getJourneyDetailForUser(user.id, id);
    return <JourneyEditor user={user} journey={journey} />;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}
