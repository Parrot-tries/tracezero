import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * Single Vitest configuration for the monorepo.
 * - Node environment for all suites.
 * - Test database (`var/tracezero-test.db`) and test evidence folder are isolated
 *   from the development database and recreated by the global setup.
 * - Files run sequentially so SQLite never sees concurrent writers from our own
 *   test files.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'apps/web/src'),
    },
  },
  test: {
    environment: 'node',
    include: ['packages/*/src/**/*.test.ts', 'apps/worker/src/**/*.test.ts', 'apps/web/src/**/*.test.ts'],
    globalSetup: ['./vitest.global-setup.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'file:../var/tracezero-test.db',
      EVIDENCE_STORAGE: 'local',
      EVIDENCE_LOCAL_DIR: './var/test-evidence',
      TRACEZERO_ALLOW_LOCAL_ORIGINS: 'true',
      TRACEZERO_ENABLE_DEMO_LOGIN: 'true',
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      SESSION_SECRET: 'test-only-session-secret-0123456789abcdef0123456789abcdef',
      WORKER_HEARTBEAT_TTL_MS: '15000',
    },
  },
});
