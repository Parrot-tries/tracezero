import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Types are checked by `npm run typecheck` (tsc --noEmit), not inside the
  // production build. This keeps CI steps explicit and avoids build-worker
  // crashes on constrained Windows hosts.
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    cpus: 2,
  },
};

export default nextConfig;
