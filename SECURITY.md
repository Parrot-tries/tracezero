# Security policy

## Supported versions

TRACEZERO is pre-1.0 (`0.1.x`). Security fixes are made on the `main` branch only; there are no maintained release branches yet.

## Reporting a vulnerability

Please **do not** open a public issue for a security problem.

Use GitHub's private vulnerability reporting for this repository (Security tab → "Report a vulnerability"). If that is not available, contact the repository owner privately through GitHub. Include:

- a description of the issue and its impact;
- steps to reproduce or a proof of concept;
- affected files, endpoints or versions;
- any suggested fix or mitigation.

Do not include real credentials, personal data or third-party systems in your report. You can expect an initial acknowledgement when the report is seen; this is a small project, so no fixed response deadline is promised.

## Scope

In scope (examples):

- Authentication or session weaknesses (cookie handling, session fixation, password hashing).
- Cross-user or cross-project access to projects, journeys, executions, evidence, baselines, reports or comparisons.
- URL policy bypasses: reaching loopback, private networks, cloud metadata endpoints or non-http(s) schemes from the browser engine; origin allowlist escapes through redirects or subresources.
- Stored XSS or HTML injection in the dashboard, evidence viewer or generated HTML reports.
- Path traversal or unauthorized file access through evidence/baseline storage keys or download routes.
- Secret leakage in responses, logs or reports.
- Server-side request forgery or arbitrary code execution through journey definitions.

Out of scope (and documented in `docs/security-model.md`):

- Missing features listed as known gaps (no account lockout, no password reset, no MFA, no CSRF token beyond SameSite=Lax + JSON-only bodies, no audit log). Auth routes do have a per-address fixed-window rate limit; bypassing it by spoofing proxy headers on an unprotected direct deployment is in scope.
- Issues that require the attacker to already control the server, the worker host, the database or the `SESSION_SECRET`.
- Chromium/Playwright vulnerabilities themselves (report those upstream); the worker runs Chromium with `--no-sandbox` only when `TRACEZERO_NO_SANDBOX=true` in containers.
- Findings from automated scanners without a demonstrated impact.
- Local development mode explicitly configured with `TRACEZERO_ALLOW_LOCAL_ORIGINS=true` allowing allowlisted loopback origins (this is required to test the local demo store).

## Security measures in the current code

- bcrypt password hashes (cost 10); password minimum length 8; generic login failure messages.
- Random 256-bit session tokens stored only as SHA-256 hashes; `tz_session` cookie is `HttpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV=production`, 7-day expiry; sessions are deleted on logout; expired sessions are cleaned up.
- Ownership-scoped queries returning 404 for other users' resources, including evidence, baseline images, diff images and reports.
- Zod validation on every request boundary; JSON bodies limited to 256 KB; generic production error responses.
- Strict journey schema with 15 declarative actions, no JavaScript execution, and re-validation before saving, queueing and running.
- URL/network policy: origin allowlist, http/https only, no embedded credentials, DNS resolution with fail-closed classification of loopback, private, link-local, metadata, CGNAT, multicast, reserved and IPv4-mapped ranges; enforced before navigation and again for every browser request; service workers blocked.
- Evidence served with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, and attachment disposition on download.
- HTML reports escape all dynamic content, contain no scripts, and are served with a restrictive CSP.
- Request/response headers on the dashboard include `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY` and a permissions policy that disables camera, microphone and geolocation.
- Login, register and demo-login are rate limited per client address and route with a database-backed fixed window (default 20 attempts per 5 minutes). Keys are SHA-256 hashes of scope plus address; `429` responses include `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`.
- Demo login is off by default in production when `TRACEZERO_ENABLE_DEMO_LOGIN` is unset. It must be explicitly set to `true` to expose the seeded demo account.

Read [docs/security-model.md](docs/security-model.md) for the full threat model and residual risks.

## Hardening checklist for operators

- Set `TRACEZERO_ALLOW_LOCAL_ORIGINS=false` in production and leave `TRACEZERO_ENABLE_DEMO_LOGIN` unset or `false`.
- Run behind a proxy or platform that overwrites `X-Forwarded-For` / `X-Real-IP`; tune `TRACEZERO_AUTH_RATE_LIMIT_MAX` and `TRACEZERO_AUTH_RATE_LIMIT_WINDOW_MS` for expected login volume.
- Apply database migrations before deploying so the `AuthRateLimit` table exists.
- Serve the dashboard over HTTPS.
- Use managed PostgreSQL and S3-compatible storage; isolate the worker container network.
- Keep `.env`, database files, evidence and generated artifacts out of version control.
- Rotate secrets and storage keys outside the repository.
