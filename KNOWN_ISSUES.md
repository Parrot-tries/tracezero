# Known issues and limitations

This file records real gaps. Nothing here is hidden to make the project look more complete.

## Not verified

Verified on GitHub: `ci.yml` and `browser-verification.yml` both passed on commit `adaa0b3`.

- **No public deployment.** `apps/web/vercel.json` and `apps/worker/Dockerfile` are prepared, but nothing was deployed to Vercel or any container host, and the Docker image was not built here.
- **PostgreSQL path is documented, not exercised.** The Prisma provider is `sqlite`; switching to `postgresql` and generating PostgreSQL migrations has not been tested. PostgreSQL-specific migration SQL does not exist in the repository.
- **S3 evidence storage is typechecked, not live-tested.** Only the local filesystem adapter is covered by tests and manual verification.
- **The worker Dockerfile is unverified.** Chromium `--no-sandbox` inside the container and Playwright system libraries have not been built or run here.

## Functional limitations

- **Chromium only.** The browser enum accepts `chromium`; Firefox/WebKit are not supported.
- **No rate limiting, account lockout or CAPTCHA** on register/login/demo-login; a database-backed fixed-window limit exists on all three routes (20 attempts per 5 minutes per client address and route by default), but there is no account lockout, CAPTCHA, email verification, password reset, profile editing or account deletion UI. A distributed attacker using many addresses is not stopped by the per-address window.
- **Client address trust.** The auth limiter keys on the first `X-Forwarded-For` value or `X-Real-IP`. Hosted platforms overwrite these headers; a direct internet-facing Node server without a trusted proxy could let a client spoof them and bypass the limit. Terminate TLS at a proxy that sets these headers.
- **No teams or sharing.** Every resource has a single owner (the user who created it). There are no roles, organisations, or machine API tokens. The CI verifier is a standalone CLI without database access, not an API-token client.
- **Demo login** signs in to the seeded demo account. It is off by default in production when `TRACEZERO_ENABLE_DEMO_LOGIN` is unset; setting it to `true` turns it on explicitly. The demo account is shared by everyone who uses the same instance; it is meant for local evaluation.
- **Baseline management is minimal.** Approving a new baseline deactivates the previous one for that step; there is no UI to re-activate an old baseline or delete baseline history in bulk, and no annotation beyond a free-text label set via API (`label` field on POST baselines; the report UI does not ask for it).
- **Visual comparison is exact pixel comparison** with optional colour tolerance and mask rectangles in project settings. It is not semantic and can be noisy for dynamic content (clocks, carousels, ads, animations, fonts). Mask regions must be configured via project settings (no drawing UI).
- **Mask/region coordinates** apply to the normalised (larger-canvas) image. Images with different dimensions are padded; padded pixels count as changed.
- **Screenshot policy** applies to the whole execution. `FINAL_SCREENSHOT` is captured at the end of non-cancelled, non-timed-out runs when the policy is not `none`.
- **Console/network events are capped per execution in both paths.** The worker stores at most 500 console and 500 network rows per execution by default (`TRACEZERO_WORKER_MAX_CONSOLE_EVENTS` / `TRACEZERO_WORKER_MAX_NETWORK_EVENTS`, 0–5000), logs the dropped counts once, and notes truncation in the run log; the verify CLI applies the same default 500-per-channel cap (`TRACEZERO_VERIFY_MAX_*`).
- **Retention is manual.** `npm run cleanup -- --older-than-days <days> [--dry-run] [--project <id>] [--limit <n>] [--json]` deletes terminal executions older than the window (rows cascade; evidence/diff files deleted best-effort) and never touches queued/running executions or baselines. There is no built-in scheduler or web UI for retention, and storage files whose rows were already removed outside this CLI are not garbage-collected.
- **No step-level re-run of a single action.** “Run from here” starts a fresh browser context at the chosen step; state from earlier steps is absent, so journeys that depend on prior state will fail unless the start step establishes it.
- **Retry semantics**: assertions are never retried; retries apply only to non-assertion actions.
- **Pagination** exists for executions (20 per page) and API filters, but not for projects, journeys or baselines lists (fine for current scale).
- **Search** is case-insensitive-ish substring matching via Prisma `contains` on projects (name/description/baseUrl), journeys (name/description) and execution IDs. It is not full-text and SQLite `contains` is case-insensitive only for ASCII.
- **Overview charts** bucket executions per UTC day, and “all time” is capped at the last 30 days for readability. The demo store and seeded demo data are labelled as demo data; there is no non-demo seeded account.
- **Editor drag-and-drop** uses native HTML5 drag events on the drag handle; it is mouse/pointer oriented. Keyboard users reorder with the Move up / Move down buttons. Touch drag is not supported; the arrow buttons remain available.
- **Unsaved-changes warning** uses `beforeunload` (closing/reloading the tab). In-app navigation to another route via the sidebar is not blocked by a confirmation dialog.
- **Demo store** persists its state in browser localStorage per origin. Its built-in account (`demo@store.test` / `demo1234`) and orders are deterministic fixtures, not server-side data.
- **Next.js build type checking/linting is disabled inside `next build`** (`typescript.ignoreBuildErrors`, `eslint.ignoreDuringBuilds`) because the build worker crashed on Windows in this environment. Types and lint are enforced separately with `npm run typecheck` and `npm run lint`; CI runs both before building. A clean environment should consider re-enabling them.
- **Session cookie `Secure` flag** follows `NODE_ENV=production`. Serving a production build over plain HTTP on a non-localhost host will prevent the cookie from being sent; use HTTPS or `npm run dev:web` for plain-HTTP experiments.
- **Windows build environment**: `next build` is slow and occasionally fragile here; production build passed and is started with `npm run start:web`.
- **Playwright install scripts / npm 11**: the repository root `package.json` lists approved install scripts under `allowScripts` (prisma, @prisma/client, @prisma/engines, esbuild). Older/newer npm versions may handle this differently; if binaries are missing run `npm install-scripts approve ...` or `npx prisma generate`.
- **Accessibility** is implemented pragmatically (labels, focus styles, keyboard dialogs, reduced motion, text status labels), but no formal WCAG 2.2 AA audit with assistive technologies has been performed. Drag handles are not keyboard-focusable; the arrow buttons provide the equivalent action.
- **Mobile** layouts are responsive, but dense tables scroll horizontally on small screens. No native mobile app.

## Residual security considerations

See `docs/security-model.md`. Key residuals: DNS is re-resolved per request rather than pinning the socket IP (small TOCTOU window); the origin allowlist is per origin, not per path; no CSRF token beyond SameSite=Lax + JSON-only bodies; auth rate limiting trusts proxy-supplied client-address headers and is per address, not per account; Chromium runs with `--no-sandbox` in containers when `TRACEZERO_NO_SANDBOX=true`; screenshots may contain sensitive data visible in the tested application.
