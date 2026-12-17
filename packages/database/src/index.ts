import { PrismaClient } from '@prisma/client';

/**
 * Shared Prisma client singleton. In development, Next.js hot reload would
 * otherwise create a new client for every module reload.
 */
const globalForPrisma = globalThis as unknown as { __tracezeroPrisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.__tracezeroPrisma ??
  new PrismaClient({
    log: process.env.PRISMA_LOG === 'true' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__tracezeroPrisma = prisma;
}

export * from '@prisma/client';
