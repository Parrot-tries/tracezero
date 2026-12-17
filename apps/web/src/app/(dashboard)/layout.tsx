import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { prisma } from '@tracezero/database';
import { AppShell } from '@/components/app-shell';
import { getCurrentUser } from '@/server/auth';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const projects = await prisma.project.findMany({
    where: { ownerId: user.id },
    orderBy: [{ isDemo: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true, isDemo: true },
  });
  return (
    <AppShell user={{ name: user.name, email: user.email }} projects={projects}>
      {children}
    </AppShell>
  );
}
