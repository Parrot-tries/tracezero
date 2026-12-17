# Execution engine and worker

## Lifecycle

1. **Request.** `POST /api/journeys/:id/execute` authenticates the user, validates the body (`triggerType`, optional `startAtStepId`), loads the owned journey, re-validates its definition and runs the online URL policy (DNS). Invalid journeys return 422 `INVALID_JOURNEY`; disallowed URLs return 422 `POLICY_VIOLATION` before any execution record exists.
2. **Queue record.** An `Execution` is created with status `QUEUED`, trigger type (`MANUAL`, `API`, `DEMO`, `CI`, `CLI`; `API` is used when an `Authorization` header is present), browser, serialized effective config, journey snapshot and `startAtStepIndex` (when running from a later step). The API returns 201 with the queued execution.
3. **Claim.** The worker loop (`apps/worker/src/run-worker.ts`) polls for the oldest `QUEUED` execution and claims it with a guarded `updateMany` (`where: { id, status: 'QUEUED' }`). A second worker cannot claim the same row. On claim it sets `RUNNING`, `startedAt`, creates one `ExecutionStep` row per journey step in `PENDING` state, and updates its heartbeat with `currentExecutionId`.
4. **Engine run.** `runJourney` (`packages/execution-engine/src/engine.ts`) launches headless Chromium with `--disable-dev-shm-usage` (plus `--disable-gpu` unless `TRACEZERO_DISABLE_GPU=false`, and `--no-sandbox` only when `TRACEZERO_NO_SANDBOX=true`), opens a fresh browser context and page, attaches listeners and runs steps sequentially.
5. **Persist.** Hooks write step start/finish (status, duration, target, expected, actual, error category/message, note, timestamps), evidence (storage key, type, MIME, metadata), console events and network events. Console/network events are queued through a serial promise chain and flushed before the engine returns; a persistence error forces the outcome to `ERROR` (`INTERNAL_ERROR`).
6. **Finalise.** The worker maps the engine outcome to the execution row (`PASSED`, `FAILED`, `CANCELLED`, `TIMED_OUT`, `ERROR`), writes `finishedAt`, `duration`, `errorSummary`, `errorCategory`, browser version, marks steps that never finished as `SKIPPED`, then runs visual comparison. Comparison failures are logged and returned in the summary but never change the execution result.
7. **Cleanup.** The context and browser are closed in a `finally` block; the global timer and cancellation interval are cleared. The worker clears its heartbeat's `currentExecutionId`.

## Timeouts, retries and failure policy

- **Global timeout** (`globalTimeoutMs`, 5–180 s, default 60 s): a timer closes the browser context; remaining steps are recorded as `SKIPPED` with a note; outcome `TIMED_OUT`, category `TIMEOUT`.
- **Step timeout**: `min(step.timeoutMs ?? config.stepTimeoutMs, remaining global time)`, minimum 100 ms. Playwright actions/polls use this bound. A timeout during an action is classified by `classifyStepError` (for example `ELEMENT_NOT_FOUND` for a click that never found its target within the timeout, `ASSERTION_FAILED` for assertions that polled until timeout).
- **Retries**: `step.retries ?? config.retries` (0–2 project, 0–3 step). Only non-assertion actions are retried; assertions run once with their own polling loop. Retries sleep 300 ms and stop on cancellation/global timeout.
- **Failure policy** (`stop` default, or `continue`): on `stop`, the first failed step causes all later steps to be recorded `SKIPPED` with a note naming the failed step. Under `continue`, later steps still run; the execution outcome is still `FAILED` and the first failure is reported.
- **Cancellation**: while a step is running the engine polls `hooks.isCancelled` every 250 ms (and between steps). The worker's hook checks `Execution.cancelRequested`. Cancellation closes the context; the in-flight step is recorded `FAILED` with category `CANCELLED`; later steps are `SKIPPED`; outcome `CANCELLED`. Cancelling a `QUEUED` execution updates it directly to `CANCELLED` (status transition checked). Cancelling a finished execution returns 409.

## URL and network policy inside the engine

- Before every `navigate`, the resolved URL is checked with `authorizeUrl` (origin allowlist, scheme, credentials, DNS, address classes). DNS failures, disallowed origins and blocked destinations produce `POLICY_VIOLATION` and the browser is not sent to that URL.
- The browser context installs `context.route('**/*')` and calls `authorizeUrl` for **every** request (documents, redirects, scripts, images, fetch/XHR, WebSockets handshakes as requests). Disallowed requests are aborted with `blockedbyclient`; document blocks are recorded so a navigate blocked at request time is reported as `POLICY_VIOLATION`; blocked non-document requests are recorded as network events with `failureReason: "Blocked by URL policy: ..."`.
- DNS is re-resolved per request by the default resolver; this reduces DNS-rebinding risk (the check is repeated close to connection time) but does not pin the resolved IP at the socket layer (see `docs/security-model.md`).

## Outcome and error classification

`classifyStepError` (`packages/execution-engine/src/errors.ts`) maps Playwright errors to categories:

| Category | Typical cause |
| --- | --- |
| `ASSERTION_FAILED` | Expected text/URL/count/state did not match. |
| `ELEMENT_NOT_FOUND` | Selector did not match a visible/attached element before timeout (click/fill/wait timeouts). |
| `INVALID_SELECTOR` | Selector syntax rejected by Playwright. |
| `NAVIGATION_ERROR` | Navigation failed (DNS/connection error, HTTP >= 400, invalid URL). |
| `TIMEOUT` | Global timeout, or a timeout that is not better explained by element/assertion polling. |
| `POLICY_VIOLATION` | URL scheme/credentials/origin/destination rejected by policy. |
| `CANCELLED` | Execution was cancelled. |
| `BROWSER_ERROR` | Browser/page crashed or disconnected unexpectedly. |
| `INTERNAL_ERROR` | Persistence hook failure or other infrastructure error. |
| `UNKNOWN` | Fallback. |

Execution outcome rules: `CANCELLED` if cancelled; `TIMED_OUT` if the global limit was hit; `FAILED` if any step failed for a test-level reason (first failure is used for `errorSummary`); `PASSED` when every executed step passed; `ERROR` when the engine could not complete (browser launch failure, hook persistence failure). A run whose browser cannot launch returns `ERROR` and never `PASSED`.

## Evidence capture

| Policy (`screenshotPolicy`) | `screenshot` action | Failed step | Passed non-screenshot step | End of execution |
| --- | --- | --- | --- | --- |
| `failure` (default) | Always captured (`STEP_SCREENSHOT`, step key) | `FAILURE_SCREENSHOT` for the step | — | `FINAL_SCREENSHOT` (full page, execution-level, `stepKey: null`) |
| `every-step` | Always captured | `FAILURE_SCREENSHOT` | `STEP_SCREENSHOT` for the step | `FINAL_SCREENSHOT` |
| `none` | `screenshot` action still captures | — | — | — |

Screenshots are PNG buffers saved through `EvidenceStorage` under `executions/<executionId>/<timestamp>-<stepKey>-<type>-<random>.png`. Metadata stores `{ width, height, fullPage }`. A failure to capture a failure/step/final screenshot is written to stderr and does not change the step result; a failing `screenshot` action itself records an error for that step.

Visual comparison uses only `STEP_SCREENSHOT` rows with a non-null `stepKey` that matches an active baseline for the same journey (latest screenshot per step). `FAILURE_SCREENSHOT` and `FINAL_SCREENSHOT` are not compared.

## Collected browser events

- **Console**: `page.on('console')` → level (`message.type()`), message (max 2000 chars), location (`url:line:column` when available); `page.on('pageerror')` → level `error`, message `Uncaught page error: ...`. No evaluation of page variables or request data.
- **Network**: `requestfailed` → URL, method, resource type, failure text; `response` with status >= 400 → URL, method, status, resource type. Requests blocked by the URL policy are recorded once with the policy reason. Headers, bodies, cookies and authorization values are never stored.

## Run from a step

`POST /api/journeys/:id/execute` accepts `{ "startAtStepId": "<step id>" }`. The API resolves the 0-based index and stores it as `startAtStepIndex` (`null` for the first step). At run time the engine records all earlier steps as `SKIPPED` with note `Skipped: execution started at step N+1.` and begins executing at that index in a fresh browser context (earlier steps do not run, so state from them is not present).

## Standalone CLI verifier

`apps/worker/src/cli.ts` uses the same `runJourney` without a database or dashboard:

```bash
npm run verify -- \
  --journeys examples/journeys/homepage-navigation.json,examples/journeys/expected-fail-wrong-total.json \
  --base-url http://127.0.0.1:3001 \
  --out verify-artifacts \
  --screenshot-policy every-step \
  --global-timeout 60000 --step-timeout 10000 \
  --viewport-width 1280 --viewport-height 800 \
  --allow-origin https://cdn.example.com \
  --allow-local \
  --project-name "My verification"
```

It validates each file, runs it, writes `reports/<nn>-<slug>.json`, `reports/<nn>-<slug>.html`, PNG evidence under `evidence/<nn>-<slug>/...` and `summary.json`, prints per-journey results, and exits with code 1 when any journey is not `PASSED` (2 for invalid arguments). `--allow-local` (default true) controls loopback access; loopback is still only allowed for allowlisted origins (the base URL and `--allow-origin` values).

## Worker runtime

- Environment is loaded from the repository-root `.env` before the database client is created (`apps/worker/src/env.ts`).
- Heartbeat: one row in `WorkerHeartbeat` per worker id (`worker-<hostname>-<pid>`, or `WORKER_ID` with a slot suffix when concurrency > 1), upserted every 3 seconds and immediately after a claim, with `currentExecutionId` while running. `GET /api/health`, `/overview`, `/settings` and `/demo` show a worker as online only if a heartbeat arrived within `WORKER_HEARTBEAT_TTL_MS` (default 15 s). The heartbeat row is deleted on shutdown.
- Shutdown: `SIGINT`/`SIGTERM` stop claiming new work, let the active execution finish, and exit (forced exit after 20 seconds).
- Concurrency: `WORKER_CONCURRENCY` (default 1). With concurrency > 1 each slot claims its own execution through the guarded update.
- Errors during claim/process are logged; a claimed execution that throws is marked `ERROR` with `INTERNAL_ERROR` where possible, and the worker continues polling.
- Running more than one worker process is supported by the guarded claim; SQLite locks still serialise writes.
