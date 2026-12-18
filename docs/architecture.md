# Architecture

TRACEZERO is a modular monolith split into three runnable applications and five shared packages in an npm-workspaces repository. The dashboard never launches browsers; a separate worker does. This separation keeps Chromium resource use away from the web process and matches how the production system is meant to be deployed (Vercel for the dashboard, a container for the worker).

## Components

| Component | Path | Responsibility |
| --- | --- | --- |
| Web dashboard + API | `apps/web` | Next.js 15 App Router UI and Route Handlers. Authentication, ownership checks, Zod validation, project/journey/execution/baseline/report endpoints, evidence serving, demo login, server-rendered dashboard pages. |
| Execution worker | `apps/worker` | Long-running Node.js process. Claims queued executions, runs the engine, persists steps/evidence/events, polls cancellation, heartbeats, runs automatic visual comparison, finalises the execution. Also contains `cli.ts`, the standalone verifier. |
| Demo store | `apps/demo` | Deterministic Next.js e-commerce sample (Fieldwork Supply) used by the demo project and example journeys. State is client-side localStorage plus built-in fixture data; no external APIs. |
| Journey schema | `packages/journey-schema` | v1 journey schema and validation, 15 action definitions, status machines, execution config/defaults, URL/network destination policy, project templates. Shared by web, worker, CLI and tests. |
| Execution engine | `packages/execution-engine` | `runJourney` on Playwright/Chromium, error classification, evidence storage abstraction (local filesystem and S3-compatible), stored-image comparison helper. |
| Visual diff | `packages/visual-diff` | PNG decoding/encoding with pngjs, deterministic pixel comparison, masks, tolerance, dimension normalisation, diff image generation, hashing. |
| Reporting | `packages/reporting` | `buildReport` (stable JSON document) and `renderHtmlReport` (printable, script-free, escaped HTML). |
| Database | `prisma/`, `packages/database` | Prisma schema, migrations, seed script, shared client singleton. |

## Data model

```
User 1─* Project 1─1 Setting
              │
              ├─* Journey 1─* Baseline
              │       │
              │       └─* Execution 1─* ExecutionStep 1─* Evidence
              │                │            │
              │                │            └─* Evidence (stepId nullable)
              │                ├─* Evidence
              │                ├─* ConsoleEvent
              │                ├─* NetworkEvent
              │                └─* VisualComparison *─1 Baseline
              └─* Execution (denormalised projectId for scoped queries)
WorkerHeartbeat (one row per worker id)
Session *─1 User
```

- `Execution` stores a snapshot of the effective `config` and `journeySnapshot` so a report can be reproduced even after the journey or project settings change. `startAtStepIndex` records “run from step”.
- `Evidence.stepKey` stores the journey step id; `stepId` links to the `ExecutionStep` row when present. `VisualComparison` links an execution step screenshot (`evidenceId`) with the active `Baseline` for the same journey and `stepKey`.
- JSON payloads (settings, definitions, config snapshots, comparison metadata) are stored as strings so the schema is portable between SQLite and PostgreSQL; they are parsed and validated with Zod at read time.
- Indexes: `Project(ownerId)`, `Journey(projectId, status)`, `Execution(projectId, createdAt)`, `Execution(journeyId, createdAt)`, `Execution(status, createdAt)`, unique `ExecutionStep(executionId, stepIndex)`, `Evidence(executionId)`, `Evidence(stepId)`, `Baseline(journeyId, stepKey, active)`, `VisualComparison(executionId)`, `ConsoleEvent(executionId)`, `NetworkEvent(executionId)`, `Session(userId, expiresAt)`, `Setting(projectId unique)`.
- Cascades: deleting a user cascades to sessions and projects; deleting a project cascades to settings, journeys and executions; deleting an execution cascades to steps, evidence, events and comparisons; deleting a journey cascades to baselines (and comparisons via baseline). The API deletes stored files for evidence/baselines before/while removing rows (see `apps/web/src/server/cleanup.ts`).

## Request and execution flow

1. **UI → API.** The browser calls REST endpoints with the session cookie. Every handler authenticates (`requireUser`), validates params/body (`idParamSchema`, Zod schemas, 256 KB JSON limit) and loads resources through ownership-aware loaders (`apps/web/src/server/access.ts`). Resources owned by another user raise 404.
2. **Queue.** `POST /api/journeys/:id/execute` re-validates the stored definition, runs the URL policy (with DNS), resolves a `startAtStepId`, optionally overrides settings, snapshots config and journey, and inserts an `Execution` row with status `QUEUED`.
3. **Claim.** The worker updates a queued execution to `RUNNING` with a guarded `updateMany` (`where: { id, status: 'QUEUED' }`) so two workers cannot claim the same job. It materialises `ExecutionStep` rows as `PENDING` and writes `startedAt`/`browserVersion`.
4. **Run.** `runJourney` launches Chromium, creates an isolated context (`serviceWorkers: 'block'`, configured viewport, no storage reuse) and executes steps sequentially through hooks that persist step start/finish, evidence, console events and network events.
5. **Finalise.** The worker writes the final status (`PASSED`, `FAILED`, `CANCELLED`, `TIMED_OUT`, `ERROR`), duration, error summary/category, marks unexecuted steps `SKIPPED`, then runs automatic visual comparison for `STEP_SCREENSHOT` evidence with an active baseline. Comparison errors never change the execution result.
6. **Read.** The report page/server component loads the execution with all relations in one query (`executionDetailInclude`) and hands it to a client component that polls `GET /api/executions/:id` while the execution is `QUEUED` or `RUNNING`. Progress text is computed only from persisted step rows.
7. **Report.** JSON (`?format=json`) and HTML (`?format=html`) are generated on demand from the persisted execution through `loadExecutionReport` → `buildReport` → `renderHtmlReport`. No report data is cached or simulated.

## Status machines

Execution: `QUEUED → RUNNING | CANCELLED | ERROR`; `RUNNING → PASSED | FAILED | CANCELLED | TIMED_OUT | ERROR`; finished states have no outgoing transitions. Step: `PENDING → RUNNING | SKIPPED`; `RUNNING → PASSED | FAILED | CANCELLED`; finished states are terminal. Definitions live in `packages/journey-schema/src/status.ts`; the worker and cancel route apply transitions explicitly.

## Evidence storage

`EvidenceStorage` (`put`, `get`, `delete`, `kind`) has two adapters:

- `LocalEvidenceStorage` — root directory from `EVIDENCE_LOCAL_DIR`, resolves keys under the root and rejects traversal/absolute keys (`sanitizeStorageKey`).
- `S3EvidenceStorage` — any S3-compatible bucket (`S3_*` variables), optional prefix and path-style addressing.

Database rows hold storage keys, never absolute paths. Serving goes through owner-checked API routes that stream bytes with non-executable headers.

## Demo application

`apps/demo` is a separate Next.js app on port 3001. It uses fixture products and a `StoreProvider` that keeps cart, users (one built-in user `demo@store.test` / `demo1234`), orders and session in localStorage. `data-testid` attributes are stable because the example journeys depend on them. The store has no server API; it is intentionally deterministic so checkout order IDs (`TZ-1001`) and totals are predictable.

## Performance and scaling notes

- The queue is the `Execution` table; polling intervals default to 1 s (worker) and 1.5 s (report page, history auto-refresh 2 s). This is simple and requires no extra infrastructure, at the cost of polling load.
- SQLite writes are serialised. The guarded claim is safe for multiple workers, but SQLite is not recommended for high concurrency; switch to PostgreSQL for production (see `docs/deployment.md`).
- The worker processes one execution at a time per worker (`WORKER_CONCURRENCY` configurable); Chromium is launched per execution and closed deterministically in `finally`.
- Execution history is paginated (20 per page); evidence images use lazy loading and are never all loaded on list pages. Report pages load relation rows for one execution.
- Screenshots are compressed PNGs; large full-page screenshots can be several hundred KB. Console and network events are capped at 500 stored rows per channel per execution by default. Old executions and their stored evidence/diff files can be pruned with `npm run cleanup -- --older-than-days <days>` (manual, not scheduled).

## Significant structural decisions

See `ARCHITECTURE_DECISIONS.md` for the full ADR list (workspace layout, SQLite/Prisma, database queue, separate worker, no journey JS execution, URL policy, pngjs diff, local/S3 storage, permissive Next build type checking with separate typecheck/lint commands, native drag-and-drop editor, demo state in localStorage, API shape, storage adapters).
