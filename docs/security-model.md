# Security model

This document describes the trust boundaries, protections and residual risks of TRACEZERO as implemented.

## Assets and trust boundaries

| Asset | Where | Protection |
| --- | --- | --- |
| User passwords | Database (`User.passwordHash`) | bcrypt hashes (`bcryptjs`, cost 10); plaintext is never stored or returned by any API. |
| Sessions | `Session` table + `tz_session` cookie | Random 256-bit token in an `HttpOnly`, `SameSite=Lax`, `Secure`-in-production, `Path=/` cookie valid for 7 days. Only the SHA-256 hash of the token is stored. Logout deletes the session row. |
| Projects, journeys, executions, evidence, baselines, reports | Database + evidence storage | Every read/write loads through ownership-scoped queries (`ownerId = session user`). Resources of other users return **404**, not 403, so existence is not disclosed. |
| S3/local credentials, database URL, session secret | Environment only | Read server-side from `.env`/host env. Never included in DTOs, HTML, reports or client bundles (only `NEXT_PUBLIC_APP_URL` is public). |
| Execution integrity | Worker/engine | Browser runs in a separate process. The web frontend cannot trigger browser automation directly; it can only create queue rows that the worker claims. |

## Authentication and authorization

- Registration validates name/email/password with Zod (password minimum length is enforced by the request schema); duplicate emails are rejected; passwords are hashed with bcrypt before storage.
- Login compares the bcrypt hash; failures return a generic invalid-credentials error. Session creation and cleanup of expired sessions happen server-side.
- `requireUser()` is called at the start of every protected API handler; server components call `getCurrentUser()` and redirect unauthenticated visitors to `/login`.
- Ownership is enforced in SQL (`where: { id, project: { ownerId: userId } }` or equivalent) in `apps/web/src/server/access.ts` and inline queries. This covers projects, settings, journeys, executions, execution steps, evidence, console/network events, comparisons, baselines and reports.
- The demo login route signs in only to the seeded demo account. It is off by default in production when `TRACEZERO_ENABLE_DEMO_LOGIN` is unset and must be explicitly set to `true` to enable. The public demo evidence endpoint (`/api/demo/evidence/:id`) serves images only for evidence belonging to the `isDemo` project.
- Auth throttling: `POST /api/auth/login`, `/register` and `/demo-login` consume a fixed-window counter keyed by a SHA-256 hash of route scope plus client address (first `X-Forwarded-For` value or `X-Real-IP`). Defaults are 20 attempts per 5 minutes per bucket; exhausted windows return `429` with `Retry-After` and `X-RateLimit-*` headers. State is stored in the `AuthRateLimit` table so instances share counters. This is throttling, not account lockout: a distributed set of addresses can still make attempts.
- CSRF posture: cookie is `SameSite=Lax`; state-changing endpoints require JSON bodies with `Content-Type: application/json` and reject malformed bodies. There is no separate CSRF token; browser cross-site form posts cannot send JSON. This is a reasonable baseline for a JSON API, but a dedicated token would be needed if cross-site embedding or `SameSite=None` were introduced.

## Input validation and request limits

- Zod schemas validate every request body, query/path parameter and stored definition at the boundary (`apps/web/src/server/schemas.ts`, `http.ts`, `packages/journey-schema`).
- JSON request bodies are limited to 256 KB by declared `Content-Length` and by actual byte length after reading; oversized bodies return 413. Optional-body endpoints also enforce the limit.
- Unexpected errors are logged server-side; production responses contain only `{ error: { code, message } }`, without stack traces.
- Journey definitions are re-validated before saving, before queuing and again inside the engine. Only the 15 supported actions exist; steps are strict objects, so unknown fields such as `script` are rejected.

## Browser execution policy (SSRF and origin control)

Threats considered: a user pointing the worker's browser at internal services, cloud metadata endpoints or arbitrary schemes; redirects or subresources escaping the allowlist; DNS answers changing between validation and connection; an allowed origin redirecting to a blocked destination.

Controls:

1. **Origin allowlist.** A project's base URL origin plus explicitly configured `allowedOrigins` (max 20) are the only origins a browser run may contact. `authorizeUrl` normalises origins with the URL parser and compares exact origins (no substring matching).
2. **Scheme and credential rules.** Only `http:` and `https:` are accepted; URLs with embedded usernames/passwords are rejected. Journey schema also rejects non-http(s) schemes in `navigate` URLs at validation time.
3. **DNS resolution and address classification.** For every request the hostname is resolved (literal IPs bypass DNS) and **all** returned addresses are classified:
   - Loopback (`127.0.0.0/8`, `::1`, IPv4-mapped loopback) — allowed only when the origin is allowlisted **and** `TRACEZERO_ALLOW_LOCAL_ORIGINS=true` (local development only; set `false` in production).
   - Blocked — unspecified `0.0.0.0/8`, private `10/8`, `172.16/12`, `192.168/16`, carrier-grade NAT `100.64/10`, link-local and cloud metadata `169.254/16` (includes `169.254.169.254`), protocol/documentation/benchmarking ranges, multicast, reserved, IPv6 unique-local `fc00::/7`, link-local `fe80::/10`, multicast `ff00::/8`, unspecified `::`, and IPv4-mapped/mapped forms of blocked addresses.
   - Mixed answers (one public and one private address) are rejected (fail closed). DNS errors and empty answers are rejected.
4. **Layered enforcement.**
   - `POST /api/journeys/:id/execute` runs the policy with real DNS before creating an execution.
   - The engine checks the resolved URL before each `navigate`.
   - The browser context routes **every** request (`context.route('**/*')`) through the policy, so redirects, subresources, fetches and WebSocket handshakes to non-allowlisted or blocked destinations are aborted (`blockedbyclient`) and recorded as network events or `POLICY_VIOLATION` for documents.
   - Service workers are blocked in the context (`serviceWorkers: 'block'`) so they cannot intercept requests behind the policy.
5. **No arbitrary script execution.** Journeys cannot inject or evaluate JavaScript. There is no `page.evaluate` of journey content, no custom script action and no `eval` of selectors beyond Playwright locators.

Residual risks:

- DNS is re-resolved per request rather than pinning the socket to a previously checked IP. This significantly reduces DNS-rebinding exposure but does not eliminate a TOCTOU window between resolution and the browser's own connection. A production hardening step would be a custom proxy or DNS-over-pinned-IP routing.
- The allowlist is per origin, not per path: an allowlisted origin may expose other endpoints. Only allowlist applications you control.
- Chromium itself is a large attack surface. The worker container runs Chromium with `--no-sandbox` (`TRACEZERO_NO_SANDBOX=true`) because containers usually lack user namespaces; run the worker in an isolated container/VM with minimal network reachability. Locally Chromium runs with its sandbox unless that flag is set.
- Local mode (`TRACEZERO_ALLOW_LOCAL_ORIGINS=true`) intentionally permits allowlisted loopback targets, which is how the demo store on `127.0.0.1:3001` is tested. Do not enable it on a shared or production worker.

## Evidence and file handling

- Storage keys are relative POSIX-style keys validated by `sanitizeStorageKey`: absolute paths, drive letters, empty segments, `.`/`..` and backslash forms are rejected or normalised, and `LocalEvidenceStorage` resolves the key under the storage root and verifies the prefix (traversal returns `null`/throws).
- Uploaded filenames are generated server-side; user input never becomes a filesystem path. Download names are sanitised.
- Stored images are served with `Content-Type` from stored metadata, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: private, max-age=600` and `Content-Disposition: inline` or `attachment` for downloads. This prevents stored HTML/JS from executing in the dashboard origin.
- Evidence view/download endpoints require an authenticated owner. The only public image endpoint is restricted to demo-project evidence.
- Report HTML: every dynamic value passes through `escapeHtml` (`& < > " '`), no `<script>` is emitted, inline event handlers are not used, and the HTML response sets `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'` and `nosniff`.
- JSON reports are served as `application/json` with `nosniff` and optional attachment disposition.

## Data collected from the browser under test

Collected: step outcomes and timings, targets (selectors/URLs), expected/actual values, error messages, screenshots, console level/message/location (truncated to 2000 chars), uncaught error messages, failed request URL/method/failure text/resource type, HTTP >= 400 URL/method/status/resource type.

Not collected: request/response bodies, headers, cookies, `Authorization` values, form values typed into fields other than what the journey itself specifies (journey `fill` values are stored in the journey definition and may appear in reports as step targets/expected values only if configured), localStorage, browser profiles (a fresh context is created per execution and discarded).

Screenshots can contain any content visible on the tested page, including personal data. Treat evidence as sensitive as the application under test.

## Error handling and resource limits

- Execution time is bounded by a global timeout (max 180 s) and per-step timeouts (max 30 s for project defaults, 60 s per step); the browser context is closed on timeout or cancellation and in a `finally` block.
- Queue claiming uses a guarded update to prevent two workers from running the same execution.
- The engine limits stored console/network events per execution: 500 per channel by default in the worker (`TRACEZERO_WORKER_MAX_CONSOLE_EVENTS` / `TRACEZERO_WORKER_MAX_NETWORK_EVENTS`, 0–5000) and the same defaults in the verify CLI (`TRACEZERO_VERIFY_MAX_*`). Excess events are dropped from storage; drop counts are logged (see KNOWN_ISSUES.md).
- Request body size limit: 256 KB. Upload of images is not accepted through the API; evidence is generated by the worker only.
- Auth rate-limit windows are bounded by `TRACEZERO_AUTH_RATE_LIMIT_MAX` (1–10000, default 20) and `TRACEZERO_AUTH_RATE_LIMIT_WINDOW_MS` (1000–86400000 ms, default 300000 ms). Invalid values fall back to defaults.

## Deployment hardening checklist

- Serve the dashboard over HTTPS (cookies are `Secure` in production).
- Set `TRACEZERO_ALLOW_LOCAL_ORIGINS=false` and leave `TRACEZERO_ENABLE_DEMO_LOGIN` unset or `false` unless a public demo is required.
- Deploy behind a reverse proxy or platform that overwrites `X-Forwarded-For` / `X-Real-IP`; otherwise clients can rotate the header to bypass per-address throttling.
- Apply database migrations before starting the release so `AuthRateLimit` exists.
- Use PostgreSQL and S3-compatible storage; do not rely on the dashboard host's filesystem.
- Isolate the worker container network and run it with a non-root Chromium sandbox strategy appropriate for your host.
- Keep dependencies updated (`npm audit` / Dependabot) and review browser installs from Playwright.

## Known gaps (honest list)

- Fixed-window auth throttling can be bypassed by an attacker rotating client addresses, and it trusts proxy-supplied address headers; there is no account lockout, CAPTCHA, email verification or password reset.
- No multi-factor authentication or API tokens for machine clients (CI uses the standalone CLI instead).
- No CSRF token beyond `SameSite=Lax` + JSON-only bodies.
- No audit log of who changed or deleted projects/journeys/baselines.
- Retention is a manual worker CLI (`npm run cleanup -- --older-than-days <days>`), not a daemon; deleting a project or journey removes rows and stored files through the API, while abandoned local evidence directories not referenced by rows are not garbage-collected. No scheduler is built in.
- S3 adapter is typechecked but not live-tested.
- The `/api/health` endpoint is public and reveals whether a worker is online; it does not expose project data.
