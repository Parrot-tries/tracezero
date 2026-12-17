# Architecture Decisions

Short records of the decisions that shape TRACEZERO. Each record states the
context, the decision and the consequence.

## ADR-001 — npm workspaces monorepo, TypeScript source packages

- **Context:** The dashboard, worker, demo app and shared logic must stay in one
  repository and run on Windows and Linux without native build tooling.
- **Decision:** Use npm workspaces (`apps/*`, `packages/*`). Internal packages
  export TypeScript source (`main: src/index.ts`). Next transpiles them with
  `transpilePackages`; the worker runs them through `tsx`; Vitest consumes them
  directly.
- **Consequence:** No separate package build step. Production worker image runs
  TypeScript through `tsx`. This keeps one source of truth and avoids stale dist
  folders.

## ADR-002 — Database-backed job queue instead of an external broker

- **Context:** The platform needs durable job dispatch for browser executions.
  Adding Redis or a hosted queue would add an external service to local setup.
- **Decision:** `Execution` rows with status `QUEUED` are the queue. The worker
  claims a job with a guarded `updateMany`, which makes claiming atomic on both
  SQLite and PostgreSQL. Cancellation is a `cancelRequested` flag that the worker
  polls while a step is in flight.
- **Consequence:** Local mode needs only SQLite. Throughput is bounded by worker
  polling and concurrency. The claim pattern and status machine are portable to
  PostgreSQL without code changes.

## ADR-003 — SQLite for local development, PostgreSQL-compatible schema

- **Context:** Local setup must work with zero credentials. Production needs
  durable, shared storage.
- **Decision:** Prisma schema uses the SQLite provider with `String` columns for
  JSON payloads (no provider-specific `Json` type). Production switches the
  provider to `postgresql`, runs migrations against PostgreSQL, and uses the same
  client code. JSON helpers in `@tracezero/journey-schema` and the packages
  validate stored JSON at read time.
- **Consequence:** No `Json` operators in queries (not needed). The provider
  switch is a one-line schema change plus a PostgreSQL migration baseline; this is
  documented in `docs/deployment.md`.

## ADR-004 — Separate worker process, dashboard never runs browsers

- **Context:** Browser automation is CPU and memory heavy, needs full Chromium,
  and cannot live in Vercel serverless functions.
- **Decision:** `apps/worker` is a long-lived Node process. `apps/web` only creates
  execution records and reads results. Landing page, dashboard, API and tests
  share the engine package but the API never launches a browser.
- **Consequence:** Vercel hosts only the dashboard/API. The worker runs on a Node
  host or container. Evidence storage is abstracted (local filesystem or
  S3-compatible) because serverless filesystems are ephemeral.

## ADR-005 — Evidence storage abstraction

- **Context:** Local development has no cloud credentials; production must not
  write evidence to a Vercel filesystem.
- **Decision:** `EvidenceStorage` interface with `put/get/delete`. Implementations:
  `LocalEvidenceStorage` (path traversal guarded) and `S3EvidenceStorage`
  (`@aws-sdk/client-s3`, optional, loaded only when `EVIDENCE_STORAGE=s3`).
  Evidence rows store the storage-relative key; binaries are served through an
  authenticated API route with ownership checks.
- **Consequence:** No public bucket required. Reports reference evidence by ID.
  S3 adapter is exercised in production configuration only (documented).

## ADR-006 — URL authorization and SSRF policy in a shared package

- **Context:** A journey can only navigate a browser. It must not be able to reach
  cloud metadata, private networks, internal services or unsupported schemes.
- **Decision:** `@tracezero/journey-schema/url-policy` performs: scheme allowlist
  (http/https only), credential rejection, origin allowlist (project `baseUrl`
  origin plus `settings.allowedOrigins`), DNS resolution of every target, rejection
  of metadata/private/link-local ranges, and loopback only when explicitly
  allowlisted AND `TRACEZERO_ALLOW_LOCAL_ORIGINS=true`. The worker re-checks every
  browser request through `context.route('**/*')`, which also covers redirects and
  subresources. No journey action executes JavaScript.
- **Consequence:** DNS is validated before navigation and again at request time;
  the remaining TOCTOU window (browser re-resolving DNS) is documented in
  `docs/security-model.md`.

## ADR-007 — Status machines are explicit

- **Context:** Impossible transitions (e.g. `PASSED → RUNNING`) would make results
  untrustworthy.
- **Decision:** `EXECUTION_TRANSITIONS` and `STEP_TRANSITIONS` in
  `@tracezero/journey-schema/status` define allowed transitions. API cancel and
  worker completion validate against them. Terminal states have no outgoing edges.
- **Consequence:** A finished execution cannot change status. Resetting a stale
  `RUNNING` row is an explicit operational action, not an automatic transition.

## ADR-008 — Failure taxonomy separates test failures from infrastructure errors

- **Context:** A failed assertion and a crashed browser mean different things.
- **Decision:** Execution statuses: `PASSED`, `FAILED` (test failure: assertion,
  missing element, invalid selector, navigation failure, policy violation),
  `TIMED_OUT` (global limit), `CANCELLED`, `ERROR` (launch/crash/persistence
  error). Every failed step stores `errorCategory`, `errorMessage`, target,
  expected and actual. Retries apply only to non-assertion actions, never to
  assertions.
- **Consequence:** Reports clearly separate "the app is broken" from "the test
  could not run".

## ADR-009 — Visual comparison with pngjs, deterministic and documented

- **Context:** Visual regression must be locally computable without AI services.
- **Decision:** `@tracezero/visual-diff` decodes PNGs, pads both images to the
  same canvas when sizes differ (normalized, size mismatch reported), applies
  configured mask rectangles, compares pixels with a per-channel tolerance, counts
  changed pixels and produces a diff image. Threshold is a percentage of changed
  pixels. Comparisons run automatically after an execution for screenshots that
  have an active baseline, and on demand via `POST /api/journeys/:id/compare`.
- **Consequence:** Changed pixels are evidence to inspect, not proof of a
  regression. Dynamic regions must be masked. Documented in `docs/execution-engine.md`.

## ADR-010 — Journey schema versioned and strict

- **Context:** Journey definitions are untrusted input from the API.
- **Decision:** Zod schema with `version: 1`, `.strict()` objects, a discriminated
  union of 15 supported actions, and bounded timeouts/retries. Unknown actions and
  keys are rejected with readable path-based errors. `http(s)` URLs are validated
  again at runtime by the URL policy.
- **Consequence:** Adding an action requires a schema change and an engine
  implementation. Old definitions stay valid via versioned parsing.

## ADR-011 — Local authentication with hashed passwords and DB sessions

- **Context:** The platform needs real ownership boundaries without an external
  auth provider.
- **Decision:** Email + password accounts, `bcryptjs` hashes, opaque session tokens
  stored as SHA-256 hashes in a `Session` table, delivered as `HttpOnly`,
  `SameSite=Lax` cookies (`Secure` in production). Every API route resolves the
  session and checks resource ownership through `Project.ownerId`.
- **Consequence:** No third-party auth dependency. A seeded demo user exists for
  the guided demo; demo login can be disabled with an environment variable.

## ADR-012 — Drag-and-drop with native HTML5 events plus keyboard controls

- **Context:** Step reordering is required; the editor must stay keyboard
  accessible and avoid React 19 peer conflicts.
- **Decision:** Step cards use native draggable handlers for pointer drag and
  explicit "Move up / Move down" buttons for keyboard users. No extra DnD
  dependency.
- **Consequence:** Reordering is real and testable; touch drag is not supported,
  keyboard/buttons are the supported path on touch devices.

## ADR-013 — No AI features in the core

- **Decision:** Failure diagnosis is rule-based and deterministic (categories,
  readable messages, failed step, evidence, expected vs actual). No AI API is
  needed for any core workflow.
- **Consequence:** The product works offline and results are reproducible.
