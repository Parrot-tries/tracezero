# TRACEZERO

**EVERY CRITICAL USER JOURNEY, PROVEN.**

[![CI](https://github.com/Parrot-tries/tracezero/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Parrot-tries/tracezero/actions/workflows/ci.yml)
[![Browser verification](https://github.com/Parrot-tries/tracezero/actions/workflows/browser-verification.yml/badge.svg?branch=main)](https://github.com/Parrot-tries/tracezero/actions/workflows/browser-verification.yml)
[![Deploy landing page](https://github.com/Parrot-tries/tracezero/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/Parrot-tries/tracezero/actions/workflows/pages.yml)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6)](https://www.typescriptlang.org)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[Live site](https://parrot-tries.github.io/tracezero/) · [Commercial support](COMMERCIAL.md) · [Portfolio case study](https://parrot-tries.github.io/#project-tracezero) · [Quick start](#quick-start-local-mode-no-cloud-credentials) · [Docs](#documentation)

TRACEZERO is an evidence-first browser journey verification platform. You define a user journey as a versioned JSON document, a real Node.js worker drives Chromium through it, and TRACEZERO stores the proof: step results, expected vs actual values, screenshots, browser console events, failed network requests, pixel comparisons against approved baselines, and downloadable reports.

A passing unit test does not prove that an application works for its users. TRACEZERO checks the things users actually hit: broken navigation, failed clicks and form fills, missing elements, wrong page state, failed assertions, console errors, failed network requests, unexpected visual changes and broken checkout flows.

> **Project status:** this repository contains a working local product: web dashboard, API, worker, execution engine, demo store, tests, CLI verifier and documentation. The static landing page in `site/` is live on GitHub Pages at <https://parrot-tries.github.io/tracezero/>. The full-stack product (dashboard, API, worker and demo store) runs locally only: it has **not** been deployed to Vercel or any public host, and the deployment configuration is prepared but not verified on the real services (see [Deployment](#deployment) and [Known limitations](#known-limitations)).

![TRACEZERO landing page](docs/screenshots/01-landing.png)

| Execution report (real run) | Journey editor |
| --- | --- |
| ![Passed execution report for the Complete checkout journey](docs/screenshots/12-passed-execution-report.png) | ![Journey editor](docs/screenshots/09-journey-editor.png) |
| **Intentionally failing demo journey** | **Overview dashboard** |
| ![Failed execution report](docs/screenshots/11-failed-execution-report.png) | ![Overview dashboard](docs/screenshots/05-overview.png) |

All screenshots in `docs/screenshots/` were captured with Playwright from the running application using real worker executions of the seeded demo project.

**The sample product — Fieldwork Supply demo store** (`apps/demo`, `http://localhost:3001`):

![Fieldwork Supply demo store product page for the Signal Mechanical Keyboard](docs/screenshots/03-demo-store.jpg)

### Links

- **Live landing page:** <https://parrot-tries.github.io/tracezero/> (static page in `site/`, published by `.github/workflows/pages.yml`)
- **Portfolio case study:** <https://parrot-tries.github.io/#project-tracezero>
- **Commercial support:** [COMMERCIAL.md](COMMERCIAL.md)

### At a glance

| | |
| --- | --- |
| What it is | Evidence-first browser journey verification: dashboard, REST API, execution worker and standalone CLI verifier |
| Engine | Playwright 1.66 driving real Chromium in a fresh browser context per execution |
| Journey format | Versioned JSON schema v1 with 15 actions, strict per-action validation and an origin allowlist |
| Stack | Next.js 15.5 (App Router), React 19, TypeScript 5.9 strict, Tailwind CSS 4, Prisma 6, Zod 4 |
| Storage | SQLite locally through Prisma; evidence on the local filesystem or S3-compatible object storage |
| Verification | 84 tests in 11 files including real Chromium runs; 5 passing and 2 intentional-failure example journeys |
| Status | Local product verified; static landing page live on GitHub Pages; full-stack deployment prepared but not deployed |
| License | MIT |

---

## Contents

- [What is in the box](#what-is-in-the-box) · [The problem](#the-problem) · [Main features](#main-features) · [Architecture](#architecture)
- [Prerequisites](#prerequisites) · [Quick start](#quick-start-local-mode-no-cloud-credentials) · [Creating and running a journey](#creating-and-running-a-journey) · [Visual regression workflow](#visual-regression-workflow)
- [Guided demo](#guided-demo) · [Execution states and failure categories](#execution-states-and-failure-categories) · [Tests and quality checks](#tests-and-quality-checks) · [GitHub Actions](#github-actions)
- [Deployment](#deployment) · [Commercial support](#commercial-support) · [Security considerations](#security-considerations) · [Known limitations](#known-limitations) · [Roadmap](#roadmap) · [Documentation](#documentation) · [License](#license)

## What is in the box

- **Web dashboard (`apps/web`)** — Next.js 15 App Router dashboard and REST API: landing page, guided demo, overview with real metrics and charts, projects, journeys, visual journey editor, execution history, execution report, evidence viewer, browser event log viewer, visual baseline management, search, settings.
- **Execution worker (`apps/worker`)** — separate Node.js process that polls the database queue, runs one journey at a time in a fresh browser context, persists every step, screenshot, console event, network event and visual comparison. Also exposes the standalone CLI verifier.
- **Execution engine (`packages/execution-engine`)** — the real Playwright/Chromium engine used by both the worker and the CLI. No mock or simulated results.
- **Journey schema (`packages/journey-schema`)** — Zod-validated, versioned journey format with 15 supported actions, strict per-action validation, URL/network destination policy and execution configuration.
- **Visual diff (`packages/visual-diff`)** — deterministic pixel comparison with pngjs: changed pixel count, percentage, threshold, masks, tolerance, dimension normalisation and diff images.
- **Reporting (`packages/reporting`)** — structured JSON report and printable, script-free HTML report with escaping of all user-controlled values.
- **Database (`prisma/`, `packages/database`)** — SQLite for local development, a portable schema that can be switched to PostgreSQL for production (see [docs/deployment.md](docs/deployment.md)).
- **Demo e-commerce store (`apps/demo`)** — a deterministic sample store (Fieldwork Supply) with catalog, product pages, cart, registration, login, account, checkout and order confirmation. It needs no external APIs.
- **Example journeys (`examples/journeys/`)** — 5 passing journeys and 2 intentionally failing journeys, seeded into the demo workspace.
- **Tests** — Vitest unit tests, database-backed integration tests, real-Chromium engine tests (pass, assertion failure, missing element, URL policy block, cancellation, timeout), and server ownership/report/visual tests.
- **GitHub Actions** — CI workflow and a reusable browser verification workflow that runs journeys and uploads artifacts.

## The problem

Unit tests and component tests call functions; users click, type, wait and expect the page to answer. Between a component and a checkout confirmation there are selectors, routes, client state, network requests and layout. Failures there are often discovered by users. TRACEZERO exists to make those failures visible, reproducible and provable before release.

## Prerequisites

- Node.js 20 or newer (tested with Node 26 locally; CI uses Node 22)
- npm 10 or newer (the repository uses npm workspaces; `package.json` lists approved install scripts for Prisma and esbuild under `allowScripts` for npm 11)
- No cloud accounts, paid APIs or AI services are required for local mode

## Quick start (local mode, no cloud credentials)

```bash
# 1. Install dependencies (from the repository root)
npm install
npx prisma generate

# 2. Create your environment file and set a session secret
cp .env.example .env
# edit SESSION_SECRET in .env (any long random string)

# 3. Create the SQLite database and seed the demo workspace
npm run db:migrate
npm run db:seed

# 4. Build and start the demo store (port 3001)
npm run build:demo
npm run start:demo

# 5. Start the browser execution worker (in a second terminal)
npm run worker

# 6. Build and start the dashboard (in a third terminal, port 3000)
npm run build:web
npm run start:web
```

Open <http://localhost:3000/demo> and click **Enter the demo workspace**, or sign in with the seeded demo account:

- Email: `demo@tracezero.dev`
- Password: `tracezero-demo`

For development with hot reload use `npm run dev:web`, `npm run dev:demo` and `npm run dev:worker` instead of the build/start commands. The worker processes one queued execution at a time by default (`WORKER_CONCURRENCY`).

### Environment setup

All variables are read from the repository root `.env` (loaded by `apps/web/next.config.ts` and `apps/worker/src/env.ts`). `.env` is git-ignored; `.env.example` is the template.

| Variable | Default | Used by | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | `file:../var/tracezero.db` | web, worker, Prisma | Database connection. Relative SQLite paths resolve from `prisma/`. |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | web | Public dashboard URL; used in report links and shown in settings. |
| `SESSION_SECRET` | — | web | Non-secret helper value; session tokens are random and stored SHA-256-hashed in the database. Set a long random value regardless. |
| `TRACEZERO_ALLOW_LOCAL_ORIGINS` | `true` | web, worker | Allow loopback destinations only for explicitly allowlisted origins. Set `false` in production. |
| `EVIDENCE_STORAGE` | `local` | web, worker | `local` filesystem storage or `s3`. |
| `EVIDENCE_LOCAL_DIR` | `./var/evidence` | web, worker | Local evidence directory (relative to repo root). |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `S3_PREFIX` | — | web, worker | S3-compatible object storage settings when `EVIDENCE_STORAGE=s3`. |
| `WORKER_POLL_INTERVAL_MS` | `1000` | worker | Queue poll interval. |
| `WORKER_CONCURRENCY` | `1` | worker | Number of executions the worker processes at once. |
| `WORKER_HEARTBEAT_TTL_MS` | `15000` | web, worker | A worker is shown offline when no heartbeat arrived within this window. |
| `TRACEZERO_WORKER_MAX_CONSOLE_EVENTS`, `TRACEZERO_WORKER_MAX_NETWORK_EVENTS` | `500` | worker | Per-execution caps on stored console and network rows (0–5000; invalid values fall back to 500). Events over the cap are dropped and the number dropped is logged once. |
| `TRACEZERO_VERIFY_MAX_CONSOLE_EVENTS`, `TRACEZERO_VERIFY_MAX_NETWORK_EVENTS` | `500` | verify CLI | Per-journey caps on console and network events kept in `npm run verify` reports (0–5000). |
| `DEMO_APP_URL` | `http://localhost:3001` | tooling/scripts | Sample store URL. |
| `TRACEZERO_ENABLE_DEMO_LOGIN` | on in development/test; off in production when unset | web | Enables `POST /api/auth/demo-login` for the seeded demo account. Set `true` only when a public demo is wanted. `.env.example` keeps it `true` for the local production-build quick start. |
| `TRACEZERO_AUTH_RATE_LIMIT_MAX` | `20` | web | Maximum attempts per client address and auth route inside the window (1–10000). Applies to login, register and demo-login. |
| `TRACEZERO_AUTH_RATE_LIMIT_WINDOW_MS` | `300000` | web | Fixed rate-limit window in milliseconds (1000–86400000). |
| `TRACEZERO_NO_SANDBOX` | unset | worker (containers) | Adds `--no-sandbox` to Chromium (used by the worker Dockerfile). |
| `TRACEZERO_DISABLE_GPU` | unset | worker | GPU is disabled by default; set to `false` to keep it. |

### Database migration and seed

```bash
npm run db:migrate    # prisma migrate dev (creates/applies migrations)
npm run db:deploy     # prisma migrate deploy (CI/production)
npm run db:seed       # demo user, demo project, demo settings, 7 journeys
npm run db:reset      # prisma migrate reset --force (destructive)
```

The seed creates the user `demo@tracezero.dev` (password `tracezero-demo`), the demo project **Fieldwork Supply (Demo Store)** at `http://localhost:3001` with its execution settings, and the 7 example journeys (intentional failures are marked with `isIntentionalFailure`).

## Main features

| Area | What works today |
| --- | --- |
| Projects | Create, edit, delete, search and filter projects; base URL; allowed origins; viewport, timeouts, retries, failure policy, screenshot policy, visual threshold, mask regions; execution history and success stats. |
| Journeys | Versioned JSON schema v1, 15 actions, strict validation with readable path-based errors, duplicate detection, templates, draft/active/archived status, intentional-failure flag. |
| Editor | Create/rename/edit journeys, add, remove, duplicate and reorder steps (native drag-and-drop plus keyboard move buttons), per-action fields, per-step timeout and retries, inline validation, server-side URL policy validation, save state, unsaved-changes warning, run whole journey or from a step. |
| Execution | Database queue (`QUEUED → RUNNING → PASSED / FAILED / CANCELLED / TIMED_OUT / ERROR`), guarded worker claim, heartbeat, cancel flag polling, global and step timeouts, retries for non-assertion actions, stop/continue failure policy. |
| Evidence | Real Chromium PNG screenshots per `screenshot` step, failure screenshots, per-step screenshots (`every-step` policy), final execution screenshot; stored through a storage adapter (local filesystem or S3-compatible). Batch endpoints are internal; per evidence item download and view are available. |
| Events | Console messages, uncaught page errors, failed requests and HTTP 4xx/5xx responses. Request bodies, headers, passwords and authorization values are not stored. |
| Reports | Structured JSON report (`?format=json`) and printable escaped HTML report (`?format=html`), stable report ID `tzr_<executionId>`, linked from every execution. |
| Visual regression | Approve a step screenshot as baseline; next executions compare the same step automatically; manual “Compare with baselines”; side-by-side baseline/captured/diff view; MATCH/CHANGED, changed pixels, percentage, threshold, masking and dimension normalisation. |
| Guided demo | `/demo` page runs the seeded journeys through the real worker, with an optional demo login. Demo data is labelled in the UI. |
| Security | bcrypt password hashes, hashed session tokens, HttpOnly/SameSite cookies, ownership checks returning 404, Zod validation at every boundary, 256 KB JSON body limit, origin allowlist, DNS resolution and IP classification (private, loopback, metadata ranges), route-level interception of every browser request, no journey JavaScript execution, CSP/sandbox headers on stored files, escaped HTML reports. |
| Accessibility | Semantic HTML, labelled inputs, keyboard-operable menus/dialogs/editor, focus-visible styles, reduced-motion support, status shown with text labels as well as colour. |

## Architecture

```
                         ┌──────────────────────────────────────────────┐
  Browser ─────────────► │ apps/web — Next.js dashboard + REST API      │
                         │  • session auth (bcrypt + hashed tokens)     │
                         │  • projects, journeys, executions, reports   │
                         │  • visual baseline approval, evidence serving│
                         └───────────────┬──────────────┬───────────────┘
                                         │              │
                       Prisma (SQLite/PostgreSQL)   Evidence storage adapter
                         queue + results + baselines   local filesystem or S3
                                         │              │
                         ┌───────────────▼──────────────▼───────────────┐
                         │ apps/worker — Node.js execution worker       │
                         │  • heartbeat + guarded queue claim           │
                         │  • cancellation polling                      │
                         │  • auto visual comparison after run          │
                         └───────────────┬──────────────────────────────┘
                                         │ imports
                         ┌───────────────▼──────────────────────────────┐
                         │ packages/execution-engine (Playwright)       │
                         │  • fresh Chromium context per execution      │
                         │  • URL policy before navigation + per request│
                         │  • 15 actions, screenshots, events, cleanup  │
                         └───────────────┬──────────────────────────────┘
                                         │ drives
                                  Chromium (Playwright)
                                         │ visits (origin allowlist)
                         ┌───────────────▼──────────────┐
                         │ apps/demo — sample store     │  or your own app
                         │ http://localhost:3001        │
                         └──────────────────────────────┘
```

More detail: [docs/architecture.md](docs/architecture.md), [docs/execution-engine.md](docs/execution-engine.md), [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md).

### Repository layout

```
apps/
  web/                 Next.js dashboard + API routes + tests
  worker/              execution worker, visual comparison, CLI verifier
  demo/                sample e-commerce store (port 3001)
packages/
  journey-schema/      journey schema, validation, status machines, URL policy, config, templates
  execution-engine/    Playwright engine, error classification, storage adapters, image comparison glue
  visual-diff/         pixel comparison with pngjs
  reporting/           JSON report builder + printable HTML renderer
  database/            shared Prisma client export
prisma/                schema, migrations, seed
examples/journeys/     5 passing + 2 intentionally failing journeys
scripts/               run-demo.ts, screenshots.ts
docs/                  architecture, deployment, journey format, execution engine, security model, screenshots
site/                  static landing page published to GitHub Pages
.github/               CI, reusable browser verification workflow, Pages deploy, issue/PR templates
```

### Tech stack

Next.js 15.5 (App Router) · React 19 · TypeScript 5.9 (strict) · Tailwind CSS v4 · shadcn-style components with Radix primitives where needed · Lucide icons · Framer Motion · Zod 4 · Prisma 6 · SQLite (local) / PostgreSQL-compatible schema · Playwright 1.66 + Chromium · pngjs · Vitest 3 · bcryptjs · AWS SDK v3 S3 client.

## Creating and running a journey

1. Open **Journeys → New journey** (or use a template in the editor).
2. Edit metadata and steps in the visual editor. Inline validation runs as you type; **Validate** also checks URLs against the project's allowed origins.
3. **Save** stores the draft. **Run journey** saves valid changes, queues an execution and opens its report.
4. Start the worker if you have not already (`npm run worker`); queued executions stay `QUEUED` until a worker claims them, and the UI says so.

A minimal journey:

```json
{
  "version": 1,
  "name": "Add product to cart",
  "description": "Verify the cart total after adding one product",
  "steps": [
    { "id": "step-1", "action": "navigate", "url": "/products/signal-keyboard" },
    { "id": "step-2", "action": "click", "selector": "[data-testid='add-to-cart']" },
    { "id": "step-3", "action": "assertText", "selector": "[data-testid='cart-total']", "expectedText": "$149.00" },
    { "id": "step-4", "action": "screenshot", "label": "Capture the cart" }
  ]
}
```

Full format reference: [docs/journey-format.md](docs/journey-format.md).

### Exact commands

```bash
# Run the dashboard (production build)
npm run build:web && npm run start:web

# Run the worker
npm run worker

# Run the demo store
npm run build:demo && npm run start:demo

# Run the 5 passing example journeys with the standalone CLI (no database needed)
npm run demo:run

# Also run the 2 intentionally failing journeys (expected exit code is reported by the script)
npm run demo:run -- --all

# Run specific journey files yourself
npm run verify -- --journeys examples/journeys/homepage-navigation.json,examples/journeys/add-to-cart.json \
  --base-url http://127.0.0.1:3001 --out verify-artifacts --screenshot-policy every-step --allow-local

# Prune executions older than 30 days (preview first; deletes rows and stored evidence files)
npm run cleanup -- --older-than-days 30 --dry-run
npm run cleanup -- --older-than-days 30
```

The retention CLI (`npm run cleanup -- --older-than-days <days> [--dry-run] [--project <id>] [--limit <n>] [--json]`) removes only terminal executions (`PASSED`, `FAILED`, `CANCELLED`, `TIMED_OUT`, `ERROR`) whose `finishedAt` — or `createdAt` when `finishedAt` is null — is older than the window. Database cascades remove steps, evidence rows, console/network events and visual comparisons; stored evidence and diff files are then deleted best-effort (exit code 1 if any file deletion fails, with the failed keys listed). Queued/running executions and baselines are never touched. Exit codes: `0` success, `1` error or failed file deletion, `64` invalid arguments. There is no built-in scheduler; run it from cron/Task Scheduler.

### REST API overview

All endpoints except `/api/health`, `/api/auth/*` and `/api/demo/evidence/:id` require a valid session cookie. All inputs are validated with Zod. Resources owned by another user return **404**.

| Method and path | Purpose |
| --- | --- |
| `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `GET /api/auth/me` | Account and session management. |
| `POST /api/auth/demo-login` | Sign in to the seeded demo account (when enabled). |
| `GET/POST /api/projects` | List and create projects. |
| `GET/PATCH/DELETE /api/projects/:id` | Read, update (metadata, base URL, origins, settings), delete a project. |
| `GET/POST /api/projects/:id/journeys` | List and create journeys in a project. |
| `GET/PATCH/DELETE /api/journeys/:id` | Read, save, delete a journey. |
| `POST /api/journeys/:id/validate` | Validate a definition (schema + URL policy, offline DNS). |
| `POST /api/journeys/:id/execute` | Queue an execution (optionally from a step with `startAtStepId`). |
| `GET /api/journeys/:id/baselines`, `POST /api/journeys/:id/baselines` | List baselines / approve an evidence item as baseline. |
| `POST /api/journeys/:id/compare` | Compare an execution's step screenshots with active baselines. |
| `GET /api/executions` | Paginated, filterable execution history (status, project, journey, trigger, date, ID search). |
| `GET /api/executions/:id`, `GET /api/executions/:id/evidence`, `POST /api/executions/:id/cancel` | Execution detail, evidence list, cancellation. |
| `GET /api/executions/:id/report?format=json\|html[&download=1]` | Structured JSON or printable HTML report. |
| `GET /api/baselines`, `DELETE /api/baselines/:id`, `GET /api/baselines/:id/image` | Baseline list, delete, image. |
| `GET /api/evidence/:id[?download=1]`, `GET /api/comparisons/:id/diff` | Owner-only evidence and diff images. |
| `GET /api/demo/evidence/:id` | Public image endpoint restricted to evidence from the demo project. |
| `GET /api/search?q=`, `GET /api/health` | Search and health probe (database + worker heartbeat). |

## Visual regression workflow

1. Run a journey that contains a `screenshot` step (all five passing demo journeys do).
2. Open the execution report and click **Approve as baseline** on the step screenshot. The image is copied into storage; any earlier active baseline for that step is deactivated (history is kept).
3. Run the journey again. The worker automatically compares the new step screenshot with the active baseline and stores a `VisualComparison` row plus a diff image.
4. Open the report to see **Baseline / Captured / Difference**, changed pixels, percentage and threshold. Use **Compare with baselines** to recompute comparisons for an existing execution.

Changed pixels are evidence to inspect, not proof of a regression. Dynamic regions can be excluded with `maskRegions` in project settings (coordinates apply to the normalised canvas). Images with different dimensions are padded to the larger canvas; padded pixels count as changed. No AI is involved.

## Guided demo

The demo page at `/demo` is the fastest demonstration:

1. Real project: **Fieldwork Supply (Demo Store)** with a base URL, allowed origins and execution settings.
2. Real journeys: 5 expected to pass and 2 marked **Intentional failure**.
3. Click **Enter the demo workspace** if not signed in, then run a journey or all journeys. The page polls persisted execution state; it never invents progress.
4. Open a passed report for step results, screenshots and reports; open a failed report for the failed step, `ASSERTION_FAILED`/`ELEMENT_NOT_FOUND`, expected vs actual, failure screenshot and downloadable JSON/HTML.

The two intentionally failing journeys fail for designed reasons: one clicks a reviews tab that does not exist (`ELEMENT_NOT_FOUND`), the other asserts the wrong cart total `$0.00` instead of `$149.00` (`ASSERTION_FAILED`).

## Execution states and failure categories

- Execution: `QUEUED`, `RUNNING`, `PASSED`, `FAILED`, `CANCELLED`, `TIMED_OUT`, `ERROR`. Finished states have no outgoing transitions; transitions are checked in code.
- Steps: `PENDING`, `RUNNING`, `PASSED`, `FAILED`, `SKIPPED`.
- `FAILED` means the application did not satisfy a step (assertion failed, element missing, invalid selector, navigation failure, blocked URL). `TIMED_OUT` means the global limit was exceeded. `ERROR` means the infrastructure could not complete the run. `CANCELLED` means the user or worker cancellation flag stopped it.
- Error categories: `ASSERTION_FAILED`, `ELEMENT_NOT_FOUND`, `INVALID_SELECTOR`, `NAVIGATION_ERROR`, `TIMEOUT`, `POLICY_VIOLATION`, `CANCELLED`, `BROWSER_ERROR`, `INTERNAL_ERROR`, `UNKNOWN`.

Details: [docs/execution-engine.md](docs/execution-engine.md).

## Tests and quality checks

```bash
npm run typecheck    # strict TypeScript in every workspace
npm run lint         # ESLint (web) with --max-warnings=0
npm test             # Vitest: unit, integration and real-Chromium engine tests
npm run build        # production builds of demo store and web dashboard
```

`npm test` uses an isolated SQLite database (`var/tracezero-test.db`) and test evidence folder (`var/test-evidence`), recreated by `vitest.global-setup.ts`; it never touches `var/tracezero.db`. Suites:

- `packages/journey-schema/src/journey.test.ts` — schema validation, 15 actions, strict fields, duplicate IDs, templates.
- `packages/journey-schema/src/url-policy.test.ts` — address classification, base URL validation, origin allowlist, DNS/metadata/private/loopback rejection, offline mode.
- `packages/journey-schema/src/status-config.test.ts` — status machines, config defaults, snapshot round trip.
- `packages/reporting/src/reporting.test.ts` — report structure, summaries, HTML escaping.
- `packages/visual-diff/src/visual-diff.test.ts` — changed pixels, thresholds, tolerance, masks, normalisation, diff PNG.
- `packages/execution-engine/src/storage.test.ts` — key sanitisation and local storage traversal safety.
- `packages/execution-engine/src/engine.test.ts` — **real Chromium** against a local fixture: passing form flow with evidence/console/network capture, assertion failure, missing element, origin block before navigation, cancellation, global timeout.
- `apps/web/src/server/server.test.ts` — database-backed ownership isolation (404 cross-user), execution history filters, report building/escaping, baseline matching, changed baseline detection, replace semantics, skipping steps without a baseline.
- `apps/web/src/server/commercial.test.ts` — demo-login production default, explicit demo-login overrides, auth rate-limit bounds, client-address extraction, per-scope hashed counters, window reset, 429 headers and the real login route threshold.

### Latest verification results

| Check | Result |
| --- | --- |
| `npm run typecheck` (all workspaces) | Passed |
| `npm run lint` | Passed |
| `npm run build -w @tracezero/web` | Passed (Next.js 15.5.31 production build) |
| `npm run build -w @tracezero/demo` | Passed |
| `npm test` | Passed — 84 tests in 11 files (unit, integration, real Chromium) |
| HTTP smoke test against production web server + worker + demo store | 79/79 checks passed (auth, projects, validation, execution, reports, evidence, failure, baselines, compare, cancel, cross-user 404s, malformed payloads, pages) |
| Standalone CLI (`npm run verify`) on 7 example journeys | 5 passed, 2 failed for the intended reasons |
| GitHub Actions workflows | CI passed on `aa7e647` ([run](https://github.com/Parrot-tries/tracezero/actions/runs/51626236769)); landing page deploy passed on `aa7e647` ([run](https://github.com/Parrot-tries/tracezero/actions/runs/51626236787)); browser verification last passed on `adaa0b3` ([run](https://github.com/Parrot-tries/tracezero/actions/runs/49972347216)) |
| Deployment (Vercel / container host) | Full-stack product: configuration prepared, **not deployed**. Static landing page is live on GitHub Pages. |

## GitHub Actions

Three workflows exist in `.github/workflows/`:

### `ci.yml`

Runs on pushes to `main` and pull requests: installs dependencies, generates Prisma, applies migrations, seeds the demo data, typechecks, lints, installs Chromium, runs `npm test`, and builds the demo store and web dashboard.

### `browser-verification.yml` (reusable)

Runs real Chromium journeys and uploads artifacts. It can be triggered manually from the Actions tab or called by another workflow:

```yaml
jobs:
  verify:
    uses: <owner>/<repo>/.github/workflows/browser-verification.yml@main
    with:
      journeys: examples/journeys/homepage-navigation.json,examples/journeys/add-to-cart.json
      base_url: http://127.0.0.1:3001
      screenshot_policy: every-step
```

- **Choosing journeys:** `journeys` is a comma-separated list of journey files. The default is the five passing demo journeys. Including `examples/journeys/expected-fail-*.json` makes the job fail on purpose and shows the failing step and screenshot in the artifacts.
- **Artifacts:** `verify-artifacts/summary.json`, JSON and printable HTML reports under `reports/`, PNG screenshots under `evidence/`, plus `demo-server.log`. Downloaded as the `tracezero-verification-artifacts` artifact (retained 14 days).
- **Interpreting failures:** open `summary.json` for status, error summary, passed/failed/skipped step counts and report paths; open the HTML report for the failed step, expected vs actual values, events and evidence links; the job fails when any selected journey does not pass.
- **Enabling:** CI runs automatically on pushes to `main` and pull requests (verified on `aa7e647`, [run 51626236769](https://github.com/Parrot-tries/tracezero/actions/runs/51626236769)); browser verification is manual or reusable (last success on `adaa0b3`). No secrets are required.

### `pages.yml`

Publishes the static landing page in `site/` to GitHub Pages on pushes to `main` that touch `site/**` or the workflow file, and on manual runs.

## Deployment

The architecture separates three pieces; Vercel cannot host a persistent Playwright worker:

- **Dashboard/API (`apps/web`)** → Vercel (root directory `apps/web`; `apps/web/vercel.json`). Needs a hosted database and persistent object storage for evidence.
- **Worker (`apps/worker`)** → any Node.js container host; `apps/worker/Dockerfile` builds a Debian image with Chromium and its OS libraries.
- **Database + evidence** → managed PostgreSQL (switch the Prisma provider from `sqlite` to `postgresql`, run migrations) and S3-compatible object storage (`EVIDENCE_STORAGE=s3`).

The full diagram, required environment variables per component and step-by-step instructions are in [docs/deployment.md](docs/deployment.md). No full-stack public deployment was performed from this workspace, and no cloud credentials are configured. The static landing page in `site/` is published separately by `.github/workflows/pages.yml`.

## Commercial support

TRACEZERO is MIT-licensed and free to self-host. For teams that want a working deployment or ongoing maintainer help, paid services are listed in [COMMERCIAL.md](COMMERCIAL.md):

| Plan | Price | Scope |
| --- | --- | --- |
| Community | $0 | Full MIT source, self-hosted, public issues |
| Commercial launch | $490 one-time | Dashboard, API and Chromium worker deployment on your accounts, environment hardening, two-journey smoke verification, handover notes, 30 days of email support |
| Maintainer support | $149/month | Priority email support, upgrade reviews, regression triage and two new journey definitions per month |

Paid plans are invoiced by email and do not change the MIT license. See [COMMERCIAL.md](COMMERCIAL.md) for scope, exclusions, the current verification status and how to start.

## Security considerations

- Passwords are hashed with bcrypt; session tokens are random 256-bit values stored only as SHA-256 hashes; cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` in production.
- Login, register and demo-login are rate limited per client address and route with a database-backed fixed window (default 20 attempts per 5 minutes). Exhausted windows return `429` with `Retry-After` and `X-RateLimit-*` headers. Keys are SHA-256 hashes of scope plus client address; raw IPs are not stored. The client address comes from the first `X-Forwarded-For` value or `X-Real-IP`, so deploy behind a trusted proxy that overwrites those headers.
- Every project/journey/execution/evidence/baseline lookup is scoped to the session user; other users receive 404. Evidence and report routes enforce the same rule.
- Request bodies are JSON-validated with Zod and capped at 256 KB. Unexpected errors return a generic message in production.
- Browser navigation is restricted to the project's explicit origin allowlist. Every request in the browser context passes through the URL policy: loopback only for allowlisted origins when enabled, private/link-local/metadata/multicast/reserved ranges rejected, `http`/`https` only, no embedded credentials, DNS resolved and all answers classified (mixed public/private answers are rejected).
- Journeys cannot execute JavaScript; only the 15 supported actions run, and steps are strict objects.
- Service workers are blocked in the execution context. Request headers, bodies, cookies and authorization values are not persisted. Stored images are served with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` and `Content-Disposition` where appropriate.
- HTML reports escape every dynamic value and contain no scripts.
- Demo login is a convenience for the seeded demo account. It is off by default in production when `TRACEZERO_ENABLE_DEMO_LOGIN` is unset; set it to `true` only when a public demo is wanted, or `false` to force it off.

Threat model, residual risks and non-goals: [SECURITY.md](SECURITY.md) and [docs/security-model.md](docs/security-model.md).

## Known limitations

See [KNOWN_ISSUES.md](KNOWN_ISSUES.md) for the maintained list. Highlights:

- SQLite is the active Prisma provider; PostgreSQL support is documented but the provider switch and its migrations have not been exercised here.
- No public deployment of the full-stack product; Vercel and container configurations are prepared but unverified on the real services. Only the static landing page in `site/` is hosted, on GitHub Pages.
- SQLite writes are serialised; the queue is database-backed and intended for modest concurrency. Auth routes have a per-address fixed-window rate limit, but no account lockout, CAPTCHA, email verification, password reset or profile editing. Auth rate-limit state lives in the database, so multiple web instances share counters; clearing expired rows happens opportunistically when a new window opens.
- Visual comparison is exact pixel comparison after optional masking; dynamic content needs masks. Only Chromium is supported.
- Single-user ownership model; no teams, roles or sharing. Baselines have no UI to re-activate an older inactive baseline (re-approve a screenshot instead).
- Screenshots are captured as PNG; evidence is stored per screenshot. Retention is manual via `npm run cleanup` (no background scheduler); deleting a project or journey still removes its rows and files through the API.
- No mobile app; desktop layouts are responsive down to mobile widths but small-screen tables scroll horizontally.

## Roadmap

- PostgreSQL migration path and verified Vercel + container deployment guide
- Scheduled runs and CI API tokens (scoped machine authentication)
- Step-level execution status streaming, run comparison between two executions
- Baseline management improvements (re-activate, annotate, per-step masking UI)
- Manual evidence retention (`npm run cleanup`) and project export/import
- Webhook notifications on failures

## Documentation

- [docs/architecture.md](docs/architecture.md)
- [docs/deployment.md](docs/deployment.md)
- [COMMERCIAL.md](COMMERCIAL.md)
- [docs/journey-format.md](docs/journey-format.md)
- [docs/execution-engine.md](docs/execution-engine.md)
- [docs/security-model.md](docs/security-model.md)
- [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md)
- [BUILD_LOG.md](BUILD_LOG.md) · [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) · [KNOWN_ISSUES.md](KNOWN_ISSUES.md)
- [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [LICENSE](LICENSE)
- [Landing page](https://parrot-tries.github.io/tracezero/) (source: `site/`)
- [Portfolio case study](https://parrot-tries.github.io/#project-tracezero)

## License

MIT — see [LICENSE](LICENSE).
