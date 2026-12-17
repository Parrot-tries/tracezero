import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import type { NextConfig } from 'next';

// npm workspaces run scripts with cwd = apps/web. Load the repository-root .env
// so the dashboard, Prisma client and storage adapters see the same variables.
for (const candidate of [resolve(process.cwd(), '../../.env'), resolve(process.cwd(), '.env')]) {
  if (existsSync(candidate)) {
    loadEnv({ path: candidate, override: false });
    break;
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: [
    '@tracezero/database',
    '@tracezero/execution-engine',
    '@tracezero/journey-schema',
    '@tracezero/reporting',
    '@tracezero/visual-diff',
  ],
  serverExternalPackages: ['@prisma/client', '@aws-sdk/client-s3'],
  // Type checking and linting run as explicit commands (`npm run typecheck`,
  // `npm run lint`), not inside `next build`.
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    cpus: 2,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
