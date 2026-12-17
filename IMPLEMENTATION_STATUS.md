# IMPLEMENTATION STATUS

Last updated: 2026-12-17. Status legend: **Done** (implemented and verified in this workspace), **Done (unverified on service)** (implemented/configured, but the external service was not exercised here), **Partial**, **Not done**.

## Completion conditions

| Requirement | Status | Evidence / notes |
| --- | --- | --- |
| Dashboard loads | Done | Pages render in production build (HTTP smoke checks on 17 pages) and in screenshots. |
| Projects: create, edit, delete, search, filter, open details, configure base URLs, view history | Done | API + UI; ownership-scoped; smoke-tested create (second user) and page renders; project detail shows journeys, executions, stats and settings form. |
| Journeys: create, save, validate, rename, edit descriptions, add/remove/reorder/duplicate steps, configure selectors, timeouts, expected outcomes, drafts, execute | Done | Editor with inline + server validation, native drag-and-drop and keyboard move buttons, dirty tracking, beforeunload warning, Run from here. Smoke covers create, validate, execute, run-from-step. |
| Real browser launches, navigates, executes actions and assertions, records failures, captures screenshots, cleans up | Done | Engine tests (6, real Chromium) and smoke test; CLI 7 example journeys; worker runs through queue. |
| Execution history loads with filters and pagination | Done | `/executions` server page with filters (status, project, journey, trigger, from/to date, execution ID search) and pagination; `GET /api/executions`. |
| Detailed reports load; step results correct; evidence viewable; JSON downloadable; HTML printable | Done | HTML/JSON report endpoints, escape tests, smoke checks, report UI with evidence viewer and logs. |
| Baselines can be created; screenshots compared; differences measured; results inspectable | Done | Baseline approval, storage copies, worker auto-compare, manual compare, MATCH verified through HTTP and UI screenshots; CHANGED verified in DB-backed tests (changed pixel count/percentage, diff image, replace semantics, inactive-baseline skip). |
| Sample application works independently | Done | `apps/demo` production build; store pages used by demo journeys; no external APIs. |
| Passing journeys pass; intentionally failing journeys fail for the expected reason; evidence genuine | Done | 5 PASSED + 2 FAILED (`ELEMENT_NOT_FOUND`, `ASSERTION_FAILED` with expected `$0.00` vs actual `$149.00`) via CLI and via worker/API; failures reproducible. |
| GitHub Actions workflow exists; dependencies install; browser install works; tests run; artifacts upload; failures return failing status | Done | `ci.yml` and reusable `browser-verification.yml` both passed on GitHub on commit `adaa0b3` (CI run 49972271209, Browser verification run 49972347216). CLI exits 1 on failing journeys (verified locally: 7-journey run exited 1 with 2 failing). |
| TypeScript checks pass | Done | `npm run typecheck` exit 0 (all workspaces). |
| Linting passes | Done | `npm run lint` exit 0 (`eslint src --max-warnings=0`). |
| Unit tests pass | Done | 60/60 across 8 files (includes integration + real Chromium). |
| Integration tests pass | Done | `apps/web/src/server/server.test.ts` against isolated test DB; HTTP smoke 79/79. |
| Production build passes | Done | `apps/web` Next production build exit 0; `apps/demo` production build exit 0. |
| README accurate; setup instructions work; architecture documented; deployment requirements explained; limitations disclosed | Done | README, docs/*, KNOWN_ISSUES.md. Local setup path executed in this workspace. |

## Execution engine and security

| Requirement | Status | Evidence / notes |
| --- | --- | --- |
| Lifecycle QUEUED/RUNNING/PASSED/FAILED/CANCELLED/TIMED_OUT/ERROR with valid transitions | Done | Status machines + guarded transitions; engine tests cover PASSED, FAILED, CANCELLED, TIMED_OUT, POLICY_VIOLATION; server test covers FAILED; smoke covers PASSED/FAILED/cancel request path. |
| Step states PENDING/RUNNING/PASSED/FAILED/SKIPPED | Done | Step rows materialised as PENDING, finish hooks, SKIPPED on stop policy/cancel/timeout/start-at-step; engine tests assert SKIPPED. |
| 15 actions supported, no journey JS execution | Done | Schema test covers every action; strict objects reject unknown fields; engine switch is exhaustive. |
| Execution configuration (browser, viewport, timeouts, retries, failure policy, screenshot policy, visual threshold, masks, allowed origins) | Done | Project settings + execution config snapshot; editor/Report show snapshot; config tests. |
| Failure detail: category, readable message, failed step reference, timestamp, evidence when available | Done | Persisted on steps/executions; shown in UI, reports, tests. |
| Evidence storage abstraction; local + production object storage | Done / Partial | Local adapter tested and used; S3 adapter implemented and typechecked, not live-tested. |
| Evidence viewer: navigation, step association, zoom, full size, timestamp, step number, execution ID, download | Done | Evidence modal and gallery; verified by screenshots and code path. |
| Console and network event capture with filters (errors, warnings, failed requests, all) | Done | Engine hooks; report client tabs/filters/expandable details; engine test asserts captured console + 404 network event. |
| Visual comparison workflow and views | Done | See above; documented masking/normalisation; no AI claims. |
| Auth: bcrypt, hashed sessions, HttpOnly/SameSite/Secure cookie | Done | Code inspection; smoke tests for session, 401, cross-user 404, logout. |
| Ownership checks return 404 across resources | Done | Server tests + smoke (project, journey, execution, evidence, report, execute, compare, baseline delete). |
| Request validation and size limits | Done | Zod at all boundaries; 256 KB JSON limit; malformed JSON 400 / schema 422 / oversized 413; smoke covers malformed and schema errors. |
| URL/origin/DNS/metadata/private/loopback rules, route interception, service workers blocked | Done (residual TOCTOU documented) | Unit tests for URL policy and classification; engine tests for origin block; HTTP policy violation 422; docs/security-model.md. |
| HTML escaping and safe stored file serving | Done | Reporting/server tests assert no raw `<script`/`onerror`; binary responses set nosniff + sandbox CSP. |
| No secrets in API responses/logs | Done | DTOs exclude secrets; settings page shows only public runtime values; production error messages generic. |

## Interface and experience

| Requirement | Status | Notes |
| --- | --- | --- |
| Application shell: sidebar with active state, collapsible mode with tooltips, mobile drawer, keyboard accessible; top bar with breadcrumbs, project selector, search, user menu, theme toggle | Done | `app-shell.tsx`, `page-shell.tsx`; screenshots show dark theme; light theme implemented via tokens/next-themes (not screenshotted). |
| Public landing page with hero, problem, workflow, features, evidence preview, GitHub Actions snippet, example execution, architecture, docs CTA, footer | Done | `/` screenshot; hero shows latest real finished demo execution with “Real run” label, falling back to clearly labelled sample only when no demo execution exists. |
| Public pages: /demo guided demo, /docs, /login, /register | Done | Screenshots/smoke. |
| Dashboard overview: real metrics, charts, filters, recent activity, recent failures, empty states | Done | Real data from DB; demo data badge; charts SVG components; screenshots. |
| Executions and report pages, baselines, settings, search, loading/error/not-found | Done | Pages implemented and smoke-rendered; screenshots for executions/report/baselines/settings. |
| Toast notifications, confirmation dialogs, empty states, skeletons, error boundary, retry | Done | Toasts, ConfirmDialog (baseline delete, project/journey delete), loading.tsx, error.tsx with reset, empty states throughout. |
| No fake metrics/progress or dead buttons | Done | Progress derived from persisted step counts; queued/running states explain themselves; buttons wired to APIs or navigation. |
| Accessibility (labels, focus, keyboard dialogs, reduced motion, text status) | Partial | Implemented pragmatically; no formal WCAG audit with screen readers. Drag handles rely on arrow buttons for keyboard reordering. |

## Deliverables checklist

| Deliverable | Status |
| --- | --- |
| Next.js application | Done (`apps/web`) |
| Database + migrations + seed | Done (SQLite; PostgreSQL switch documented, not exercised) |
| Journey definition system + visual editor | Done |
| Playwright execution worker + execution lifecycle | Done |
| Screenshot evidence + storage abstraction | Done (local verified, S3 not live-tested) |
| Browser event logging | Done |
| Execution history + detailed reports (JSON/HTML) | Done |
| Visual regression with baselines | Done |
| Sample e-commerce app | Done (`apps/demo`) |
| Demonstration journeys (5 pass + 2 intentional failures) | Done |
| GitHub Actions CI + reusable verification | Done (passed on GitHub, commit `adaa0b3`) |
| Security documentation | Done (`SECURITY.md`, `docs/security-model.md`) |
| Deployment configuration | Configured, not deployed (`vercel.json`, `Dockerfile`, `docs/deployment.md`) |
| Professional README with real screenshots | Done (`docs/screenshots/*.png` captured from running app) |
| Public static landing page on GitHub Pages | Done (`site/`, deployed by `.github/workflows/pages.yml`) |
| Automated test suite | Done (60 tests, 8 files; all passing at hand-off) |
| Maintained logs | `BUILD_LOG.md`, `BUILD_PLAN.md`, `ARCHITECTURE_DECISIONS.md`, `KNOWN_ISSUES.md`, this file |

## Test summary (final run)

| Suite | Tests | Result |
| --- | --- | --- |
| `packages/journey-schema/src/journey.test.ts` | 10 | Passed |
| `packages/journey-schema/src/url-policy.test.ts` | 12 | Passed |
| `packages/journey-schema/src/status-config.test.ts` | 7 | Passed |
| `packages/reporting/src/reporting.test.ts` | 5 | Passed |
| `packages/visual-diff/src/visual-diff.test.ts` | 7 | Passed |
| `packages/execution-engine/src/storage.test.ts` | 5 | Passed |
| `packages/execution-engine/src/engine.test.ts` (real Chromium) | 6 | Passed |
| `apps/web/src/server/server.test.ts` (test DB) | 8 | Passed |
| **Total** | **60** | **All passed** |

Other final checks: typecheck exit 0, lint exit 0, web production build exit 0, demo production build exit 0, HTTP smoke 79/79, CLI 7 journeys → 5 passed + 2 failed as designed, screenshots 14/14.

## Known failing tests

None at hand-off. Earlier failures encountered during development are listed with their fixes in `BUILD_LOG.md`.

## Next priority

1. Verify worker Docker image build and Chromium launch with `TRACEZERO_NO_SANDBOX=true`.
2. Verify PostgreSQL migration path and S3 storage against real services; then deploy the dashboard to Vercel and the worker to a container host.
3. Optional hardening items listed in `KNOWN_ISSUES.md`.
