import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth-form';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { getCurrentUser } from '@/server/auth';

export const metadata: Metadata = { title: 'Create an account' };

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect('/overview');
  return (
    <div className="flex min-h-screen flex-col">
      <PublicNav user={null} />
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <AuthForm mode="register" />
      </main>
      <PublicFooter />
    </div>
  );
}
