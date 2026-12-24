# Deployment

TRACEZERO is built as a local-first product. This document describes the realistic production topology, the configuration prepared in this repository, and exactly what has **not** been verified. No deployment was performed from the development workspace, and no cloud credentials are included.

## Topology

```
                         ┌─────────────────────────────────────────┐
   User's browser ─────► │ Vercel — apps/web (Next.js dashboard)   │
                         │  • server components + REST API         │
                         │  • session cookies (Secure, HttpOnly)   │
                         └───────┬──────────────────────┬──────────┘
                                 │                      │
                     PostgreSQL (managed)      S3-compatible object storage
                     • users, projects,        • screenshots (evidence)
                       journeys, executions,   • baselines, diff images
                       steps, evidence keys,
                       events, baselines,
                       comparisons, queue
                                 │
                         ┌───────▼──────────────────────────────┐
                         │ Node.js container host — apps/worker │
                         │  • polls the Execution table         │
                         │  • Playwright + Chromium             │
                         │  • writes results & evidence         │
                         └───────┬──────────────────────────────┘
                                 │ visits (origin allowlist, DNS policy)
                                 ▼
                     Application under test (public HTTPS URL)
```

Why this split: Vercel serverless/edge functions cannot run a persistent Playwright worker with a long-lived Chromium process, and Vercel's local filesystem is not persistent. The dashboard is a good fit for Vercel; the worker is a good fit for a small always-on container; the database and evidence must be persistent managed services.

A more detailed diagram of internal data flow is in [architecture.md](architecture.md).

## Component requirements

| Component | Host | Required configuration |
| --- | --- | --- |
| `apps/web` | Vercel (root directory `apps/web`, `apps/web/vercel.json`) | `DATABASE_URL` (PostgreSQL), `NEXT_PUBLIC_APP_URL` (public HTTPS URL), `SESSION_SECRET`, `EVIDENCE_STORAGE=s3` + `S3_*`, `TRACEZERO_ALLOW_LOCAL_ORIGINS=false`, `TRACEZERO_ENABLE_DEMO_LOGIN=false` (or omit it; production defaults off), optional `TRACEZERO_AUTH_RATE_LIMIT_MAX` / `TRACEZERO_AUTH_RATE_LIMIT_WINDOW_MS`. |
| `apps/worker` | Container host (Fly.io, Railway, Render, ECS, Kubernetes, a VM) using `apps/worker/Dockerfile` | `DATABASE_URL` (same database), `EVIDENCE_STORAGE=s3` + `S3_*`, `TRACEZERO_ALLOW_LOCAL_ORIGINS=false`, optional `WORKER_CONCURRENCY` (1–4), `WORKER_POLL_INTERVAL_MS`, `WORKER_HEARTBEAT_TTL_MS`, `TRACEZERO_NO_SANDBOX=true` (set in the Dockerfile), `WORKER_ID` if desired. `SESSION_SECRET` and `NEXT_PUBLIC_APP_URL` are not needed by the worker. |
| Database | Managed PostgreSQL | Reachable from both Vercel and the worker. Requires switching the Prisma provider (below). |
| Evidence storage | S3-compatible bucket (AWS S3, Cloudflare R2, MinIO, etc.) | Bucket + credentials with `PutObject`, `GetObject`, `DeleteObject`; optional `S3_ENDPOINT` and `S3_FORCE_PATH_STYLE=true` for non-AWS providers. |
| Demo store (`apps/demo`) | Optional in production | Only needed if you keep the seeded demo project/journeys. A real project should point at your own application's base URL. |

### Switching the database to PostgreSQL

The schema is written to be portable, but the repository ships with `provider = "sqlite"` and SQLite migrations only. For production:

1. Change `datasource db { provider = "sqlite" }` to `provider = "postgresql"` in `prisma/schema.prisma`.
2. Set `DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE?schema=public"` for web and worker.
3. Generate a PostgreSQL baseline migration against an empty database: remove `prisma/migrations/` in a branch and run `npx prisma migrate dev --name init_postgres` (or keep both migration folders in separate branches if you still need SQLite locally). Commit the PostgreSQL migrations.
4. Apply with `npx prisma migrate deploy` before starting the services.
5. Run `npm run db:seed` only when you want the demo workspace; otherwise register a normal user through `/register`.

This PostgreSQL path is **documented but not exercised** in the current workspace. The guarded queue claim (`updateMany` where `status = 'QUEUED'`) works on both databases.

### Evidence storage on S3

Set on **both** web and worker:

```
EVIDENCE_STORAGE=s3
S3_BUCKET=your-bucket
S3_REGION=auto
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com   # omit for AWS
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_FORCE_PATH_STYLE=true
# S3_PREFIX=tracezero/
```

Database rows store object keys (`executions/...`, `baselines/...`, `comparisons/...`). The web app streams objects through owner-checked routes, so the bucket does not need to be public. S3 mode has not been tested against a live bucket in this workspace (only the local adapter is covered by tests).

## Deploying the dashboard to Vercel

1. Push the repository to GitHub.
2. In Vercel, **Add New → Project** and import the repository.
3. Set **Root Directory** to `apps/web`. `apps/web/vercel.json` sets the framework to Next.js and the build command to run from the repository root (`npx prisma generate && npm run build -w @tracezero/web`), so workspace dependencies resolve.
4. Add the environment variables listed above for the Production and Preview environments.
5. Deploy and check `https://<your-domain>/api/health` (returns `status`, `database`, `worker`).
6. Keep `typescript.ignoreBuildErrors` and `eslint.ignoreDuringBuilds` in `apps/web/next.config.ts` in mind: type checking and linting are explicit CI steps (`npm run typecheck`, `npm run lint`), not part of `next build`. Ensure CI is green before merging.

Vercel caveats: cookies are `Secure` when `NODE_ENV=production`, so the dashboard must be served over HTTPS (Vercel does this). Function region should be close to the database for query latency.

## Deploying the worker container

The Dockerfile builds from the repository root because the worker imports workspace packages:

```bash
docker build -f apps/worker/Dockerfile -t tracezero-worker .
docker run --env-file .env.production tracezero-worker
```

What the image does: `node:22-bookworm-slim`, copies the monorepo, runs `npm ci`, `npx prisma generate`, `npx playwright install --with-deps chromium` (Chromium and OS libraries under `/ms-playwright`), sets `TRACEZERO_NO_SANDBOX=true`, and starts `npm run worker` (tsx). The worker needs outbound network access to the database, object storage and target applications. It does not expose a port. Health can be observed through the `WorkerHeartbeat` table (`/api/health` shows `worker.online`).

The Dockerfile has **not been built** in this workspace (no Docker daemon was used); treat the first build on your container host as unverified and check the Chromium launch with `TRACEZERO_NO_SANDBOX=true`.

## Database migrations

- Local: `npm run db:migrate` (creates `prisma/migrations/*` and applies them).
- CI: `npx prisma migrate deploy` (from `ci.yml`).
- Production: run `npx prisma migrate deploy` as a release step before deploying web/worker. Do not use `db push` or `migrate reset` against production data.

## Security settings in production

- `TRACEZERO_ALLOW_LOCAL_ORIGINS=false`: loopback targets are rejected; keeping it `true` would let a project owner target loopback services on the worker host (though still only origins they explicitly allowlisted).
- `TRACEZERO_ENABLE_DEMO_LOGIN` is off in production when unset. Leave it unset or `false`; set `true` only when the seeded demo account should be publicly reachable and the demo password is acceptable for that audience.
- Auth rate limiting is on by default: 20 attempts per client address and route (`login`, `register`, `demo-login`) per 5-minute fixed window. Tune with `TRACEZERO_AUTH_RATE_LIMIT_MAX` (1–10000) and `TRACEZERO_AUTH_RATE_LIMIT_WINDOW_MS` (1000–86400000). Counters live in the `AuthRateLimit` table, keys are SHA-256 hashes of scope plus address, and exhausted windows return `429` with `Retry-After` and `X-RateLimit-*` headers. The client address is read from the first `X-Forwarded-For` value or `X-Real-IP`; run behind Vercel or a reverse proxy that overwrites those headers so clients cannot spoof a new bucket per request.
- Keep `NEXT_PUBLIC_APP_URL` as the public HTTPS origin so report links are correct.
- Put the dashboard behind HTTPS; do not expose the worker to inbound traffic.
- Rotate `S3_*` keys and database credentials outside the repository; never commit `.env`.
- Run `npm run db:deploy` before starting a new release so the `AuthRateLimit` table exists. Existing installations created before this migration need the new migration applied.

## Health checks and observability

- `GET /api/health` (public): database reachability (`SELECT 1`) and worker heartbeat status; returns 503 if the database is down.
- Worker logs: startup line with id, storage adapter, concurrency, allow-local flag; claim/finish lines; warnings for skipped screenshots and visual comparison failures.
- Execution failure evidence is stored in the database and reports; no external monitoring is configured in this repository.

## What is verified vs. not verified

| Item | Status |
| --- | --- |
| Local mode (SQLite + local filesystem) | Verified end-to-end in this workspace: build, migrations, seed, worker, real Chromium runs, visual baseline/compare, HTTP smoke tests. |
| Auth hardening | Demo login defaults off in production when unset; login, register and demo-login use a database-backed fixed-window rate limit covered by automated tests. |
| Vercel dashboard deployment | Configuration prepared (`apps/web/vercel.json`, env list); not deployed or verified on Vercel. |
| Worker container | Dockerfile prepared; not built or run in this workspace. |
| PostgreSQL | Documented; provider switch and migrations not exercised. |
| S3 evidence storage | Adapter implemented and typechecked; not tested against a live bucket. |
| GitHub Actions | Passed on GitHub: CI and Browser verification, commit `adaa0b3`. |
