# Contributing to TRACEZERO

Thanks for considering a contribution. TRACEZERO values correctness and evidence over surface area: a feature is done when it works, is tested, and its documentation matches reality.

## Development setup

Requirements: Node.js 20+ (22 recommended), npm 11, Git. Chromium is installed through Playwright.

```bash
git clone <your-fork-url>
cd tracezero
npm install
npx prisma generate
cp .env.example .env        # set a long random SESSION_SECRET
npm run db:migrate
npm run db:seed
npx playwright install chromium
```

Run the three processes in separate terminals:

```bash
npm run dev:demo     # http://localhost:3001
npm run dev:worker   # execution worker
npm run dev:web      # http://localhost:3000
```

The seeded demo account is `demo@tracezero.dev` / `tracezero-demo`. The guided demo lives at `/demo`.

## Before you open a pull request

Run the same checks as CI:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

`npm test` uses an isolated test database (`var/tracezero-test.db`) and test evidence folder; it does not touch your development database. Browser tests launch real Chromium against a local fixture, so they need `npx playwright install chromium` to have run.

If you change UI, check it in a browser and attach or describe what you saw. Screenshots in `docs/screenshots/` are captured from the running app with `npx tsx scripts/screenshots.ts`; regenerate them only when the UI intentionally changes.

## Project conventions

- **Strict TypeScript** everywhere. Avoid `any`; validate untrusted input with Zod at boundaries.
- **No fake data in product code.** Metrics, statuses and reports must come from persisted records. Seed data is allowed only in `prisma/seed.ts` and must be labelled as demo data in the UI.
- **No journey JavaScript.** New journey capabilities must be declarative actions with explicit validation. Do not add `page.evaluate` of user-provided content.
- **Ownership checks.** Any new resource lookup must be scoped to the session user; other users get 404 (use `apps/web/src/server/access.ts`).
- **Status transitions.** Use the machines in `packages/journey-schema/src/status.ts`; do not write arbitrary status changes.
- **Errors.** Return `{ error: { code, message, details? } }` via `ApiError`/`handleRouteError`; never leak stack traces in production responses.
- **URL policy.** Any browser navigation or new way to reach the network must go through `authorizeUrl` / the context route. Never weaken the origin allowlist or the private/metadata blocking rules.
- **UI.** Use the existing design tokens (`bg`, `surface`, `elevated`, `line`, `fg`, `muted`, `accent`, `success`, `failure`, `warning`), Lucide icons, and the shared components in `apps/web/src/components`. Status must never rely on colour alone. Every button must do something real.
- **Docs.** If behaviour, commands or environment variables change, update README and the relevant `docs/*.md`. Do not document features that do not exist; put gaps in `KNOWN_ISSUES.md`.
- **No new dependencies without a reason.** Prefer what the repository already uses. Core functionality must keep working without AI or paid services.

## Repository layout

See the README "Repository layout" section. Shared logic belongs in `packages/*`; the web app should not launch browsers; the worker should not serve HTTP.

## Database changes

Edit `prisma/schema.prisma`, then:

```bash
npm run db:migrate -- --name describe_your_change
```

Commit the generated migration under `prisma/migrations/`. Keep JSON payloads as strings for SQLite/PostgreSQL portability, and keep the PostgreSQL switch documented in `docs/deployment.md` in mind. Do not edit already-applied migrations.

## Adding a journey action

This is a cross-cutting change. Update, in one pull request:

1. `packages/journey-schema/src/journey.ts` — action list, allowed fields, required fields, labels, target/expectation descriptions.
2. `packages/execution-engine/src/engine.ts` — execution semantics and expected/actual reporting; `errors.ts` if new error causes exist.
3. Editor UI (`apps/web/src/components/journey-editor.tsx`) — icon, fields and default payload.
4. Docs (`docs/journey-format.md`, README feature list) and tests (`journey.test.ts`, `engine.test.ts`).
5. Make sure the action cannot execute arbitrary code and stays within the URL policy.

## Tests

- Unit tests live next to the package code (`packages/*/src/*.test.ts`).
- Web server tests live in `apps/web/src/server/server.test.ts` and use the isolated test database.
- Browser tests use a local HTTP fixture and assert real outcomes, including failure categories and evidence. Do not weaken assertions to make a test pass.
- If you fix a bug, add the smallest test that reproduces it.

## Commits and pull requests

- Keep commits focused and describe why the change exists. A subject in imperative mood plus a short body is enough.
- One logical change per pull request. Describe what changed, how you verified it, and anything you could not verify.
- Do not commit `.env`, database files, `var/`, `verify-artifacts/` or other generated output (they are git-ignored).
- Fill in the pull request template; link an issue when one exists.

## Reporting bugs and requesting features

Use the GitHub issue templates. For security problems, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Code of conduct

Be direct, be respectful, assume good faith and focus on the engineering problem. Harassment or personal attacks are not acceptable in any project space.
