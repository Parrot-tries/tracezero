# BUILD LOG

Running record of what was built, what was run, what failed and how it was fixed. Last updated: 2026-12-17 (end of build window).

## Final state (short)

- The local product works end to end: Next.js dashboard/API, real Playwright worker, SQLite database, demo store, reports, visual baselines/comparisons, CLI verifier, tests, workflows, deployment config and documentation.
- Verification at the end of the build: `npm run typecheck` passed, `npm run lint` passed, `npm test` passed **60/60 tests in 8 files** (including real Chromium engine tests), `npm run build -w @tracezero/web` passed, `npm run build -w @tracezero/demo` passed earlier and was not changed after, HTTP smoke test passed **79/79** against the production web server + worker + demo store, and the standalone CLI ran 5 passing + 2 intentionally failing journeys with the expected outcomes.
- GitHub Actions: CI and Browser verification both ran and passed on GitHub on commit `adaa0b3` (repository: https://github.com/Parrot-tries/tracezero).

**Live site (GitHub Pages):** <https://parrot-tries.github.io/tracezero/> — the static landing page in `site/`, deployed automatically by `.github/workflows/pages.yml` on pushes that touch `site/**` or `pages.yml`. It is live now and was verified locally (all images load, no broken anchors, no overflow, no console errors).
- Not done / not verified: no public deployment; Docker image not built; PostgreSQL and S3 paths not exercised live. See `KNOWN_ISSUES.md`.

## Phases

### A — Environment inspection
- Inspected an empty Windows workspace (Git Bash), Node/npm versions, network and available tooling.
- Identified risks: Next.js build worker crash on Windows (exit 3221225794) → `typescript.ignoreBuildErrors` + `eslint.ignoreDuringBuilds` in Next configs with separate `typecheck` and `lint` commands; npm 11 blocked install scripts → approved Prisma/esbuild scripts recorded in root `package.json` `allowScripts`; long commands run in background with logs under `var/`.

### B — Architecture and plan
- Wrote `BUILD_PLAN.md` and `ARCHITECTURE_DECISIONS.md` (ADR-001..013): npm workspaces monorepo, separate worker process, database-backed queue with guarded claim, Zod journey schema with 15 actions, no journey JavaScript, URL/network destination policy, pngjs visual diff, storage adapter (local/S3), printable escaped HTML reports, demo store fixtures in localStorage, native drag-and-drop + keyboard reorder.

### C — Repository and dependencies
- npm workspaces: `apps/web`, `apps/worker`, `apps/demo`, `packages/{journey-schema,database,visual-diff,reporting,execution-engine}`.
- Pinned deps: Next 15.5.31, React 19.1.10, TypeScript 5.9.3, Zod 4.6.7, Prisma 6.19.3, Playwright 1.66.0, vitest 3.2.7, pngjs, bcryptjs, @aws-sdk/client-s3, Tailwind v4, lucide-react, framer-motion, next-themes.
- `.env.example` and git-ignored `.env` (random `SESSION_SECRET`).

### D — Design system and shell
- Dark-first tokens in `apps/web/src/app/globals.css` (light theme supported), Tailwind v4, shared UI primitives (Button, Input, Select, Textarea, Field, Card, Skeleton, Tooltip), Dialog/ConfirmDialog with focus trap and Escape handling, Toasts, `AppShell` (collapsible sidebar with tooltips, mobile drawer, skip link), `PageShell` with breadcrumbs, project jump, search, theme toggle and user menu.
- Public landing page (`/`), `/login`, `/register`, `/demo`, `/docs`.

### E — Database
- `prisma/schema.prisma`: User, Session, Project, Setting, Journey, Execution (+ `cancelRequested`, `startAtStepIndex`, config/journey snapshots), ExecutionStep (+ note), Evidence, ConsoleEvent, NetworkEvent, Baseline, VisualComparison, WorkerHeartbeat.
- Migrations: `20261217022138_init`, `20261217024259_start_at_step_index`.
- Seed (`prisma/seed.ts`): demo user `demo@tracezero.dev`, demo project at `http://localhost:3001`, settings, 7 journeys from `examples/journeys`.

### F–G — Projects, journeys, validation
- `packages/journey-schema/src/journey.ts`: 15 actions, strict per-action fields, readable path errors, duplicate id detection, scheme check for navigate URLs. URL policy in `url-policy.ts` (DNS + IP classification, metadata/private/loopback rules, offline mode). Config defaults/validation in `config.ts`. Status machines in `status.ts`. Templates in `templates.ts`.
- API routes with Zod schemas, ownership checks and cleanup: projects, journeys, validate, execute, executions, cancel, report, evidence, baselines, compare, search, health, auth (register/login/logout/me/demo-login), public demo evidence.
- Fixed during this phase: `validateJourney` type narrowing for `input.steps`; strict-object behavior verified by tests; `resolveExecutionConfig` fallback for invalid stored settings verified.

### H–K — Worker, engine, evidence, reports
- `packages/execution-engine/src/engine.ts`: real Chromium context per execution, URL policy before navigate and on every request (`context.route('**/*')`), 15 action implementations, polling assertions, retries (non-assertion only), stop/continue failure policy, screenshots (STEP/FAILURE/FINAL), console/network hooks, global timeout timer, cancellation polling every 250 ms, deterministic cleanup and outcome classification.
- `apps/worker/src/run-worker.ts`: polling, guarded claim, heartbeat (3 s), materialises step rows, persists hooks, finalises statuses, runs visual comparison. `apps/worker/src/cli.ts`: standalone verifier with JSON/HTML reports and evidence.
- `packages/reporting`: `buildReport` + `renderHtmlReport` (escaped, printable, script-free).
- `apps/web/src/components/execution-report-client.tsx`: live polling only while QUEUED/RUNNING, cancel, compare, approve baseline, evidence viewer with zoom/prev/next/download, console and network tabs with filters and expandable details.
- Earlier CLI verification (`var/cli-test.log`, `var/cli-test2.log`): homepage-navigation PASSED (7 steps, ~2.4 s), product-discovery PASSED, add-to-cart PASSED, form-validation PASSED, complete-checkout PASSED, expected-fail-missing-element FAILED `ELEMENT_NOT_FOUND`, expected-fail-wrong-total FAILED `ASSERTION_FAILED` "Expected ... to contain \"$0.00\" but found \"$149.00\"".

### L — Visual regression
- `packages/visual-diff`: pngjs compare with padding, masks, tolerance, diff PNG; hash and size helpers.
- Worker auto-compares `STEP_SCREENSHOT` evidence with active baselines; web `compareExecutionWithBaselines` recomputes with replace semantics; baseline approval copies image into storage and deactivates previous baselines for the step in a transaction.

### M — Demo store
- `apps/demo`: Fieldwork Supply store with home, products, product detail, cart, register, login, account, checkout, orders, not-found; localStorage `StoreProvider`; built-in account `demo@store.test` / `demo1234`; deterministic order id `TZ-1001`; stable `data-testid`s.
- 7 example journeys in `examples/journeys/` (5 passing, 2 marked intentional failures).

### N — GitHub Actions
- `.github/workflows/ci.yml` (install, generate, migrate, seed, typecheck, lint, Chromium install, tests, build).
- `.github/workflows/browser-verification.yml` (workflow_dispatch + workflow_call inputs `journeys`, `base_url`, `screenshot_policy`; builds and starts demo, waits for readiness, runs CLI verifier, uploads `verify-artifacts/` and `demo-server.log` always, stops demo; fails when required journeys fail).
- Issue templates (bug report, feature request) and PR template. No CODEOWNERS (no real maintainers known).
- Executed on GitHub after the push: CI and Browser verification both passed on commit `adaa0b3`.

### O — Deployment configuration
- `apps/web/vercel.json` (Next framework, build command from monorepo root with `prisma generate`), `apps/worker/Dockerfile` (Node 22 slim + Chromium + `TRACEZERO_NO_SANDBOX=true`), `.dockerignore`, `docs/deployment.md` (topology, env vars, PostgreSQL switch steps, S3 config, what is not verified).
- Not deployed or built with Docker.

### P — Tests, debugging, production build
- Added root `vitest.config.ts` and `vitest.global-setup.ts` (isolated `var/tracezero-test.db` via `prisma db push --force-reset`, test evidence dir, serial files).
- Test files: `packages/journey-schema/src/journey.test.ts`, `url-policy.test.ts`, `status-config.test.ts`; `packages/reporting/src/reporting.test.ts`; `packages/visual-diff/src/visual-diff.test.ts`; `packages/execution-engine/src/storage.test.ts`, `engine.test.ts` (real Chromium against a local fixture); `apps/web/src/server/server.test.ts` (test DB ownership, reports, visual comparisons).
- Failures found and fixed while testing (all reproduced, then fixed):
  1. `apps/web/src/app/page.tsx` TS parse error: `${{ inputs.journeys }}` inside a template literal in the embedded workflow snippet → escaped as `\${{ ... }}`.
  2. `journey.ts` `input.steps` implicit any/unknown → annotated callback params and cast after array check.
  3. `demo-runner.tsx` duplicate `status` key warning → merged with fallback object.
  4. `journey-editor.tsx` step ref type `HTMLDivElement` → `HTMLLIElement`.
  5. `dto.ts` `toExecutionSummary` rejected Prisma subset selects → added `ExecutionSummarySource` with minimal step fields.
  6. `dialog.tsx` effect re-ran on every render because `onClose` was in deps (would steal focus while zooming evidence) → stored `onClose` in a ref.
  7. `journey-detail.ts` unused import → removed (lint).
  8. `next.config.ts` conflict: `@tracezero/database` in both `transpilePackages` and `serverExternalPackages` → removed from `serverExternalPackages`.
  9. `storage.test.ts` called `LocalEvidenceStorage.put` with 3 args (class takes 2) → fixed test calls.
  10. Engine test journey asserted `#done` hidden after clicking the button that shows it → corrected fixture step to `assertVisible`; engine was right.
  11. Journey schema accepted `navigate` URL `javascript:alert(1)` (policy layer blocked it later) → added scheme check in `validateJourney` so schema validation reports `steps[n].url` early; test updated accordingly.
  12. Config test expected an invalid stored origin to be ignored individually; implementation correctly falls back to defaults when stored settings fail validation → test corrected to assert documented fallback.
  13. Visual review of screenshots found: landing hero showed the latest execution even when it was a cancelled smoke-test run (0 steps) → `getLatestDemoExecution` now prefers finished executions with a fallback to latest; editor showed “Unsaved changes” on load because JSON key order differed → order-independent `stableStringify` for dirty comparison; guided demo bullet with inline badge broke flex layout → wrapped sentence in a span. All three verified again with new screenshots.
  14. HTTP smoke test expectations corrected: JSON report attachment is selected by `download=1` (DTO link does this), journey name is "Add product to cart" (search text), validation errors return 422 (not 400). No product code change needed for those; statuses are real (400 for malformed JSON/empty body, 422 for schema validation, 413 for oversized bodies).
- Final checks (all run after the last code edits):
  - `npm run typecheck` → exit 0.
  - `npm run lint` → exit 0.
  - `node node_modules/vitest/vitest.mjs run` (`npm test`) → exit 0; **8 files, 60 tests passed**: engine (6), server (8), visual-diff (7), storage (5), reporting (5), url-policy (12), status-config (7), journey (10).
  - `npm run build -w @tracezero/web` → exit 0 (Next.js 15.5.31; all pages and API routes compiled).
  - `npm run build -w @tracezero/demo` → exit 0 earlier; demo source unchanged since.
  - `node var/smoke.mjs` against `npm run start:web` + worker + demo store → **79 passed, 0 failed** (auth, demo login, 401/redirect when signed out, projects, journeys, validate incl. unsupported action and disallowed origin, execute + PASSED homepage with 7 steps and evidence, JSON/HTML reports, evidence PNG + download + auth required, intentional failure ASSERTION_FAILED with expected/actual and failure screenshot, add-to-cart, run-from-step SKIP behavior, baseline approval/list/image, compare MATCH, diff PNG, worker auto-compare on next run, cancel, cross-user 404s for project/journey/execution/evidence/report/execute/compare/baseline, invalid scheme 422, malformed JSON 400, empty name 422, malformed journey 422, execute disallowed origin 422 POLICY_VIOLATION, 17 pages render, 404 page, logout invalidates session).
  - `node var/demo-fill.mjs` → all five passing demo journeys PASSED through the worker (final seeded workspace state for screenshots).
  - `npx tsx scripts/screenshots.ts` → 14 screenshots in `docs/screenshots/` captured from the running stack.
  - `ARCHITECTURE_DECISIONS.md`, `BUILD_PLAN.md`, `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `LICENSE`, `.env.example`, `docs/*.md`, `KNOWN_ISSUES.md`, `IMPLEMENTATION_STATUS.md`, `.github/*`, `apps/web/vercel.json`, `apps/worker/Dockerfile`, `.dockerignore` present.

### Q — Documentation and repository presentation
- README (product, problem, features, real screenshots, architecture, stack, prerequisites, installation, env vars, migrations, starting web/worker/demo, creating a journey, running an execution, tests with latest results, GitHub Actions, deployment, security, limitations, roadmap, docs, license).
- `docs/architecture.md`, `docs/deployment.md`, `docs/journey-format.md`, `docs/execution-engine.md`, `docs/security-model.md`.
- `CONTRIBUTING.md`, `SECURITY.md`, `LICENSE` (MIT), issue templates, PR template.
- Git repository initialized with descriptive commits on `main`; pushed to the public GitHub repository https://github.com/Parrot-tries/tracezero.
- Added a self-contained static landing page in `site/` and a GitHub Pages workflow (`.github/workflows/pages.yml`); published at https://parrot-tries.github.io/tracezero/.

## Commands reference (exact)

```bash
npm install
npx prisma generate
npm run db:migrate
npm run db:seed
npm run build:demo && npm run start:demo     # port 3001
npm run worker                                # second terminal
npm run build:web && npm run start:web        # port 3000
npm run typecheck
npm run lint
npm test
npm run build
npm run demo:run                              # 5 passing journeys via CLI
npm run demo:run -- --all                     # + 2 intentional failures
npx tsx scripts/screenshots.ts                # docs/screenshots (needs running stack)
```

## Unfinished / follow-up items

No code files are known to be unfinished at hand-off. Items deliberately left for follow-up:

1. ~~Push to GitHub and run `ci.yml` / `browser-verification.yml` on real GitHub runners.~~ Done: both workflows passed on GitHub on commit `adaa0b3`.
2. Build `apps/worker/Dockerfile` on a container host and confirm Chromium launch with `TRACEZERO_NO_SANDBOX=true`.
3. Exercise PostgreSQL: switch the Prisma provider, generate PostgreSQL migrations, run migrations/seed/smoke against it.
4. Exercise the S3 adapter live (put/get/delete via web + worker).
5. Deploy `apps/web` to Vercel with the documented environment variables and verify cookies/report links/health endpoint.
6. Optional hardening: rate limiting on auth routes, CSRF token, worker event volume caps, evidence retention job, re-activate baseline UI.

## How to continue

1. Read `IMPLEMENTATION_STATUS.md` for the requirement checklist and `KNOWN_ISSUES.md` for gaps.
2. Start the stack with the exact commands above and confirm `/api/health` shows `database: true` and `worker.online: true`.
3. Run the checks (`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`) before and after changes.
4. Use `docs/architecture.md` and `ARCHITECTURE_DECISIONS.md` for design intent; keep docs and `KNOWN_ISSUES.md` accurate.
