import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { StoreProvider } from '@/components/StoreProvider';
import { StoreFooter, StoreHeader } from '@/components/StoreHeader';

export const metadata: Metadata = {
  title: 'Fieldwork Supply — sample store',
  description: 'A deterministic sample e-commerce application used by TRACEZERO demo journeys.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-paper text-ink">
        <StoreProvider>
          <StoreHeader />
          <main className="flex-1">{children}</main>
          <StoreFooter />
        </StoreProvider>
      </body>
    </html>
  );
}
