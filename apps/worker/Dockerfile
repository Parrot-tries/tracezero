# TRACEZERO browser execution worker.
#
# Build from the repository root (the build context is the monorepo):
#   docker build -f apps/worker/Dockerfile -t tracezero-worker .
# Run:
#   docker run --env-file .env.production tracezero-worker
#
# The worker needs: DATABASE_URL (persistent PostgreSQL recommended, see
# docs/deployment.md), EVIDENCE_STORAGE=local|s3 plus the matching S3_* or
# EVIDENCE_LOCAL_DIR settings, and optionally TRACEZERO_ALLOW_LOCAL_ORIGINS,
# WORKER_CONCURRENCY, WORKER_HEARTBEAT_INTERVAL_MS. It does not need
# SESSION_SECRET and never serves HTTP.

FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    TRACEZERO_NO_SANDBOX=true

WORKDIR /app

# Install dependencies and Chromium with the OS libraries Chromium needs.
# `npm ci` uses the "allowScripts" list in package.json (Prisma, esbuild).
COPY . .
RUN npm ci \
    && npx prisma generate \
    && npx playwright install --with-deps chromium \
    && npm cache clean --force

# Containers usually run as root without user namespaces, so Chromium needs
# --no-sandbox. TRACEZERO_NO_SANDBOX enables that flag in the engine.
ENV TRACEZERO_NO_SANDBOX=true

CMD ["npm", "run", "worker"]
