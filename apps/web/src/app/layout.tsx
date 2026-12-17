import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { ThemeProvider } from '@/components/theme-provider';
import { ToastProvider } from '@/components/toast';

export const metadata: Metadata = {
  title: {
    default: 'TRACEZERO — Every critical user journey, proven.',
    template: '%s · TRACEZERO',
  },
  description:
    'TRACEZERO is an evidence-driven browser testing platform. Create journeys, run them in real Chromium, and inspect screenshots, console logs, network failures, visual comparisons and structured reports.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-bg font-sans text-fg antialiased">
        <ThemeProvider>
          <ToastProvider>{children}</ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
