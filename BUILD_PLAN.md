# TRACEZERO — Build Plan

Status: ACTIVE
Last updated: 2026-12-17

## 1. Product goal

TRACEZERO is an evidence-driven browser journey verification platform. A developer
defines a journey (a small, versioned JSON document), TRACEZERO runs it in a real
Chromium browser through an isolated worker, and stores step results, assertions,
screenshots, console events, network failures, reports and visual comparisons.

Core promise: **every result is backed by evidence from a real execution**. No fake
progress, no fabricated metrics, no simulated assertions.

## 2. Environment findings

| Item | Finding | Decision |
| --- | --- | --- |
| OS / shell | Windows, Git Bash (MINGW64) | POSIX syntax in scripts; no shell-specific npm scripts |
| Node / npm | Node 26.15.0, npm 11.21.3 | npm workspaces (pnpm is not installed) |
| Browsers | Playwright browser cache exists, Chrome/Edge installed | Install Playwright Chromium matching pinned Playwright version |
| Locked versions | Next 16, Prisma 7/8, TypeScript 7 are latest | Pin Next 15.5, React 19.1, Prisma 6.19, TypeScript 5.9, Vitest 3.2 for known stable APIs |
| Next env loading | `npm run -w` sets cwd to the app directory | `next.config.ts` loads root `.env` via dotenv; worker and CLI do the same |
| SQLite JSON | Prisma SQLite does not support `Json` reliably | JSON stored in `String` columns with typed parse/serialize helpers |
| Deployment | Vercel cannot host a persistent browser worker | Dashboard on Vercel; worker runs as a separate long-lived Node process (Docker) |
| Evidence storage | Vercel filesystem is not persistent | Storage abstraction: local filesystem (dev) + S3-compatible adapter (prod) |

## 3. Architecture (modular monolith + separate worker)

```
apps/web      Next.js dashboard + REST API (server components + route handlers)
apps/worker   Long-lived Node worker: claims QUEUED executions, drives Playwright
apps/demo     Sample e-commerce store (Next.js, port 3001, no external APIs)
packages/journey-schema   Journey Zod schema, status machines, URL/DNS policy
packages/database         Prisma generated client singleton
packages/execution-engine Playwright runner + evidence storage adapters
packages/visual-diff      Pixel comparison with pngjs (masking, normalization)
packages/reporting        Structured JSON report + escaped printable HTML
prisma/                   Schema, migrations, seed
examples/journeys         Single source of truth for demo journeys (JSON)
docs/                     Architecture, engine, format, security, deployment
```

Job dispatch uses the database as the queue:

1. `POST /api/journeys/:id/execute` validates ownership, journey schema and allowed
   origins. It creates an `Execution` with status `QUEUED`. It never runs a browser.
2. The worker polls for the oldest `QUEUED` execution and claims it atomically
   (`updateMany` guarded by `status: QUEUED`).
3. The worker opens an isolated Chromium context, executes steps, persists step
   results/evidence/events as they happen, then writes the final status.
4. The dashboard reads persisted state only. Running pages poll the API and refresh
   when real step rows change. Progress is derived from persisted step records.

## 4. Phases and exit checks

| Phase | Scope | Exit check |
| --- | --- | --- |
| A | Inspect environment | Done (above) |
| B | Plan + ADR | This file, `ARCHITECTURE_DECISIONS.md` |
| C | Workspace, deps, Prisma schema, migration, seed | `prisma migrate` + seed succeed |
| D | Design tokens, app shell, landing, auth | Typecheck; pages render |
| E | Projects + settings API/UI | API smoke test |
| F | Journeys: schema, editor, validation, execution request | Unit tests for schema |
| G | Worker + execution engine + evidence + report | Real run of demo journeys passes/fails as designed |
| H | Visual regression (baselines, compare, diff view) | Real comparison of two runs |
| I | Demo e-commerce app + 7 journeys | Demo builds; journeys run against it |
| J | GitHub Actions (CI + reusable verification workflow + CLI) | Workflow files; CLI verified locally |
| K | Tests (unit/integration/browser/security) | `npm test` passes |
| L | Lint, typecheck, production build | All pass |
| M | Docs, README, deployment, final review | Docs match implementation |

## 5. Priorities if time is short

1. Real execution engine and trustworthy statuses.
2. Journey creation/editing/validation.
3. Evidence capture and viewer.
4. Reports and execution history.
5. Working demo with real runs.
6. Tests and CI.
7. Deployment preparation.
8. Visual polish.
