import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { getCurrentUser } from '@/server/auth';

export const metadata: Metadata = { title: 'Documentation' };

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-line pt-8">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-4 space-y-4 text-sm leading-relaxed text-muted">{children}</div>
    </section>
  );
}

function Code({ children }: { children: ReactNode }) {
  return (
    <pre className="overflow-x-auto rounded-lg border border-line bg-surface p-4 font-mono text-[12px] leading-relaxed text-fg/90">{children}</pre>
  );
}

const TOC = [
  ['quickstart', 'Quickstart'],
  ['journey-format', 'Journey format'],
  ['execution', 'Execution engine'],
  ['evidence', 'Evidence and reports'],
  ['visual', 'Visual comparison'],
  ['security', 'Security model'],
  ['api', 'REST API'],
  ['ci', 'CI and CLI'],
  ['deployment', 'Deployment'],
  ['limits', 'Known limitations'],
] as const;

export default async function DocsPage() {
  const user = await getCurrentUser();
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <PublicNav user={user} />
      <main className="mx-auto grid w-full max-w-[1200px] flex-1 gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[220px_1fr]">
        <aside className="h-fit lg:sticky lg:top-24">
          <p className="font-mono text-[11px] uppercase tracking-widest text-accent">Documentation</p>
          <nav aria-label="Documentation sections" className="mt-3 flex flex-wrap gap-1 lg:flex-col">
            {TOC.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="rounded-md px-2 py-1.5 text-sm text-muted hover:bg-elevated hover:text-fg">
                {label}
              </a>
            ))}
          </nav>
          <div className="mt-5 rounded-lg border border-line bg-surface p-3 text-xs text-muted">
            The repository also contains <code className="font-mono">README.md</code>, <code className="font-mono">docs/architecture.md</code>,{' '}
            <code className="font-mono">docs/security-model.md</code>, <code className="font-mono">docs/deployment.md</code>,{' '}
            <code className="font-mono">docs/journey-format.md</code> and <code className="font-mono">docs/execution-engine.md</code>.
          </div>
        </aside>

        <div className="min-w-0 space-y-12">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">TRACEZERO documentation</h1>
            <p className="mt-3 max-w-2xl text-sm text-muted">
              This page describes what the code actually does. Every command below has been run against this repository.
            </p>
          </div>

          <Section id="quickstart" title="Quickstart">
            <p>Requirements: Node.js 20 or newer (tested on Node 26), npm, Git. Local mode needs no cloud credentials.</p>
            <Code>{`git clone <your-repo-url> tracezero && cd tracezero
npm install
cp .env.example .env          # adjust SESSION_SECRET if you like
npm run db:migrate            # creates var/tracezero.db
npm run db:seed               # demo user, demo project, 7 journeys
npx playwright install chromium

# three terminals (or run them any way you prefer):
npm run dev:demo              # sample store  -> http://localhost:3001
npm run dev:web               # TRACEZERO      -> http://localhost:3000
npm run worker                # executes queued journeys

# then open http://localhost:3000/demo and click "Enter the demo workspace"`}</Code>
            <p>
              The demo account is <code className="font-mono text-fg">demo@tracezero.dev</code> / <code className="font-mono text-fg">tracezero-demo</code>. It only
              owns the seeded demo fixtures. The database URL is <code className="font-mono text-fg">file:../var/tracezero.db</code>, relative to{' '}
              <code className="font-mono">prisma/</code>.
            </p>
            <p>
              For production builds run <code className="font-mono text-fg">npm run build</code>, then{' '}
              <code className="font-mono text-fg">npm run start:demo</code>, <code className="font-mono text-fg">npm run start:web</code> and{' '}
              <code className="font-mono text-fg">npm run worker</code>.
            </p>
          </Section>

          <Section id="journey-format" title="Journey format (version 1)">
            <p>
              A journey is a strict JSON document. Unknown top-level keys, unknown step keys, unknown actions and fields that do not belong to an action are
              rejected with a path-based message such as <code className="font-mono text-fg">steps[2].selector: Action &quot;click&quot; requires &quot;selector&quot;.</code>
            </p>
            <Code>{`{
  "version": 1,
  "name": "Add product to cart",
  "description": "Optional text",
  "baseUrl": "http://localhost:3001",        // optional, must be an allowed origin
  "steps": [
    { "id": "step-1", "action": "navigate", "url": "/products/signal-keyboard" },
    { "id": "step-2", "action": "click", "selector": "[data-testid='add-to-cart']" },
    { "id": "step-3", "action": "assertText", "selector": "[data-testid='cart-total']",
      "expectedText": "$149.00", "matchMode": "contains", "timeoutMs": 5000 },
    { "id": "step-4", "action": "screenshot", "fullPage": false }
  ]
}`}</Code>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface text-[11px] uppercase tracking-wide text-muted">
                  <tr><th className="px-3 py-2">Action</th><th className="px-3 py-2">Required fields</th><th className="px-3 py-2">Optional fields</th><th className="px-3 py-2">Behaviour</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[
                    ['navigate', 'url', '—', 'Open an allowlisted URL (relative paths resolve against baseUrl). HTTP >= 400 fails.'],
                    ['click', 'selector', '—', 'Click the first matching element.'],
                    ['fill', 'selector, value', '—', 'Type text into the field.'],
                    ['select', 'selector, value', '—', 'Select an option by value or label.'],
                    ['check / uncheck', 'selector', '—', 'Set a checkbox state.'],
                    ['wait', 'selector', '—', 'Wait until the element is visible.'],
                    ['assertVisible / assertHidden', 'selector', '—', 'Verify visibility state until the timeout.'],
                    ['assertText', 'selector, expectedText', 'matchMode (contains|exact)', 'Poll the element text until it matches.'],
                    ['assertUrl', 'expectedUrl', 'urlMatch (contains|exact|pattern)', 'Compare page.url(); pattern supports * wildcards.'],
                    ['assertCount', 'selector, expectedCount', '—', 'Poll the number of matching elements.'],
                    ['assertEnabled / assertDisabled', 'selector', '—', 'Poll the enabled state.'],
                    ['screenshot', '—', 'fullPage (default false)', 'Capture PNG evidence tied to the step.'],
                  ].map((row) => (
                    <tr key={row[0]}>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-fg">{row[0]}</td>
                      <td className="px-3 py-2 font-mono">{row[1]}</td>
                      <td className="px-3 py-2 font-mono">{row[2]}</td>
                      <td className="px-3 py-2">{row[3]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Every step also accepts <code className="font-mono text-fg">label</code>, <code className="font-mono text-fg">timeoutMs</code> (100–60000) and{' '}
              <code className="font-mono text-fg">retries</code> (0–3). A journey has 1–100 steps with unique ids. Journey files never execute JavaScript.
            </p>
          </Section>

          <Section id="execution" title="Execution engine">
            <p>
              The worker (<code className="font-mono text-fg">apps/worker</code>) polls the database for the oldest <code className="font-mono">QUEUED</code>{' '}
              execution and claims it with a guarded update. Only one worker can win a claim. It then launches Chromium, creates an isolated context
              (fresh cookies/storage, configured viewport, service workers blocked), installs listeners and runs steps one by one.
            </p>
            <p>Statuses and allowed transitions:</p>
            <Code>{`QUEUED   -> RUNNING | CANCELLED | ERROR
RUNNING  -> PASSED | FAILED | CANCELLED | TIMED_OUT | ERROR
PASSED | FAILED | CANCELLED | TIMED_OUT | ERROR  -> (terminal, no outgoing transitions)

Step: PENDING -> RUNNING | SKIPPED ; RUNNING -> PASSED | FAILED | SKIPPED ; terminal steps have no outgoing transitions`}</Code>
            <ul className="list-disc space-y-1.5 pl-5">
              <li><strong className="text-fg">PASSED</strong>: every executed step passed.</li>
              <li><strong className="text-fg">FAILED</strong>: a test-level failure — assertion, missing element, invalid selector, navigation failure or policy violation.</li>
              <li><strong className="text-fg">TIMED_OUT</strong>: the global timeout (default 60 s, max 180 s) was exceeded; the browser context is closed to interrupt the running step.</li>
              <li><strong className="text-fg">CANCELLED</strong>: a queued execution was cancelled directly, or a running execution was cancelled and the worker closed the context.</li>
              <li><strong className="text-fg">ERROR</strong>: infrastructure could not complete the run (browser launch failure, persistence failure, invalid stored definition).</li>
            </ul>
            <p>
              Failure policy <code className="font-mono text-fg">stop</code> (default) marks the remaining steps <code className="font-mono">SKIPPED</code>;{' '}
              <code className="font-mono text-fg">continue</code> keeps running. Retries apply only to non-assertion actions and never to assertions. The step
              timeout is capped by the remaining global time. Cleanup runs in <code className="font-mono">finally</code>: timers are cleared and the context and
              browser are closed even after failures.
            </p>
            <p>
              Each project stores execution settings: viewport, global timeout, step timeout, retries, failure policy, screenshot policy (
              <code className="font-mono">failure</code>, <code className="font-mono">every-step</code>, <code className="font-mono">none</code>), visual threshold and
              mask regions. Settings are snapshotted into the execution record so later edits do not rewrite history.
            </p>
          </Section>

          <Section id="evidence" title="Evidence and reports">
            <p>
              Screenshots are captured as PNG, uploaded through the storage adapter and stored with keys under{' '}
              <code className="font-mono text-fg">executions/&lt;id&gt;/…</code>. Evidence types: <code className="font-mono">STEP_SCREENSHOT</code>,{' '}
              <code className="font-mono">FAILURE_SCREENSHOT</code>, <code className="font-mono">FINAL_SCREENSHOT</code>. Binaries are served only through{' '}
              <code className="font-mono text-fg">/api/evidence/:id</code> after an ownership check; the only public exception is evidence from the seeded demo
              project (<code className="font-mono text-fg">/api/demo/evidence/:id</code>).
            </p>
            <p>
              The worker records console messages (with <code className="font-mono">console</code> level, message and location), uncaught page errors as{' '}
              <code className="font-mono">error</code>, failed requests and HTTP 4xx/5xx responses. Request bodies, passwords and authorization headers are never
              collected.
            </p>
            <p>
              Reports are generated on request from persisted rows, so they never contain data that is not in the database:{' '}
              <code className="font-mono text-fg">GET /api/executions/:id/report?format=json|html&amp;download=1</code>. HTML reports contain no scripts, escape
              every dynamic value and have a print stylesheet.
            </p>
          </Section>

          <Section id="visual" title="Visual comparison">
            <p>
              Open a passed or failed execution report and choose <strong className="text-fg">Approve as baseline</strong> on a step screenshot. A baseline is
              stored as an immutable copy with its SHA-256 hash and dimensions; older active baselines for the same step become inactive. From then on, the
              worker automatically compares that step&apos;s screenshot with the active baseline after every finished execution. You can also re-run
              comparisons from the report with the project&apos;s current threshold and masks.
            </p>
            <p>
              Comparison uses <code className="font-mono text-fg">pngjs</code>: both images are padded to the larger canvas when dimensions differ (
              <code className="font-mono">normalized: true</code>), mask rectangles are excluded from scoring, a pixel counts as changed when any RGBA channel
              differs by more than the tolerance (default 0), and the changed-pixel percentage is compared with the project&apos;s threshold. A diff PNG is
              stored for inspection. Changed pixels are evidence to review, not proof of a regression; mask dynamic areas to avoid noise.
            </p>
          </Section>

          <Section id="security" title="Security model">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Passwords use bcrypt. Sessions are random 256-bit tokens stored as SHA-256 hashes with a 7-day expiry; the cookie is HttpOnly, SameSite=Lax and Secure in production.</li>
              <li>Every API route requires a session (except auth, health and demo-preview evidence) and checks ownership. Another user&apos;s resource returns 404.</li>
              <li>Journey destinations must match the project base URL origin or an origin in the project&apos;s allowlist. Every target is resolved with DNS; only <code className="font-mono">http</code>/<code className="font-mono">https</code> without embedded credentials is accepted.</li>
              <li>Cloud metadata, link-local, private, CGNAT, multicast, reserved and unspecified ranges are always blocked (for example <code className="font-mono">169.254.169.254</code>, <code className="font-mono">10.0.0.0/8</code>, <code className="font-mono">192.168.0.0/16</code>, <code className="font-mono">fc00::/7</code>, <code className="font-mono">fe80::/10</code>).</li>
              <li>Loopback (<code className="font-mono">127.0.0.0/8</code>, <code className="font-mono">::1</code>) works only for an explicitly allowlisted origin and only while <code className="font-mono">TRACEZERO_ALLOW_LOCAL_ORIGINS</code> is not <code className="font-mono">false</code>.</li>
              <li>The policy runs before navigation, before queueing an execution and again for every browser request through a route interceptor, which also covers redirects and subresources.</li>
              <li>JSON bodies are capped at 256 KB; timeouts and step counts are bounded; stored evidence keys are validated; HTML reports escape all dynamic content; generated reports expose no secrets.</li>
              <li>Full details and the threat model: <code className="font-mono text-fg">docs/security-model.md</code> in the repository.</li>
            </ul>
          </Section>

          <Section id="api" title="REST API">
            <p>
              Successful responses return JSON data directly; errors use <code className="font-mono text-fg">{'{ "error": { "code", "message", "details?" } }'}</code>{' '}
              with status 400/401/404/409/413/422/500. All endpoints except <code className="font-mono">/api/auth/*</code>,{' '}
              <code className="font-mono">/api/health</code> and <code className="font-mono">/api/demo/evidence/:id</code> need a session cookie.
            </p>
            <Code>{`POST   /api/auth/register | /api/auth/login | /api/auth/logout | /api/auth/demo-login
GET    /api/auth/me
GET    /api/projects                      POST /api/projects
GET    /api/projects/:id                  PATCH /api/projects/:id       DELETE /api/projects/:id
GET    /api/projects/:id/journeys         POST /api/projects/:id/journeys
GET    /api/journeys/:id                  PATCH /api/journeys/:id       DELETE /api/journeys/:id
POST   /api/journeys/:id/validate
POST   /api/journeys/:id/execute          (creates a QUEUED execution only)
GET    /api/journeys/:id/baselines        POST /api/journeys/:id/baselines
POST   /api/journeys/:id/compare
GET    /api/executions                    GET /api/executions/:id
POST   /api/executions/:id/cancel
GET    /api/executions/:id/report         GET /api/executions/:id/evidence
GET    /api/evidence/:id                  GET /api/comparisons/:id/diff
GET    /api/baselines                     DELETE /api/baselines/:id      GET /api/baselines/:id/image
GET    /api/search?q=                     GET /api/health`}</Code>
          </Section>

          <Section id="ci" title="CI and CLI">
            <p>
              Run journeys without a database or dashboard with the standalone CLI. It uses the same engine and writes reports and screenshots:
            </p>
            <Code>{`npm run verify -- \\
  --journeys examples/journeys/homepage-navigation.json,examples/journeys/add-to-cart.json,examples/journeys/complete-checkout.json \\
  --base-url http://127.0.0.1:3001 --out verify-artifacts

# exit code 0: every selected journey passed
# exit code 1: at least one failed, was invalid, or could not run
# exit code 2: invalid CLI arguments`}</Code>
            <p>
              Artifacts: <code className="font-mono text-fg">summary.json</code>, <code className="font-mono text-fg">reports/*.json</code>,{' '}
              <code className="font-mono text-fg">reports/*.html</code>, and <code className="font-mono text-fg">evidence/**/*.png</code>. Options include{' '}
              <code className="font-mono text-fg">--screenshot-policy (every-step|failure|none)</code>,{' '}
              <code className="font-mono text-fg">--global-timeout</code>, <code className="font-mono text-fg">--step-timeout</code>,{' '}
              <code className="font-mono text-fg">--allow-origin</code> and <code className="font-mono text-fg">--allow-local=false</code>.
            </p>
            <p>
              <code className="font-mono text-fg">.github/workflows/browser-verification.yml</code> is a reusable workflow (
              <code className="font-mono text-fg">workflow_call</code>) and manual dispatch (<code className="font-mono text-fg">workflow_dispatch</code>). Inputs:
              <code className="font-mono text-fg">journeys</code> (comma-separated example files; defaults to the five expected-pass journeys), optional{' '}
              <code className="font-mono text-fg">base_url</code>. It installs dependencies, installs Chromium, builds and starts the demo store, runs the CLI,
              uploads <code className="font-mono">verify-artifacts/</code> with <code className="font-mono">if: always()</code>, and fails the job when a required
              journey fails. Enable it from the Actions tab or call it from another workflow:
            </p>
            <Code>{`jobs:
  verify:
    uses: ./.github/workflows/browser-verification.yml
    with:
      journeys: examples/journeys/homepage-navigation.json,examples/journeys/add-to-cart.json`}</Code>
            <p>
              <code className="font-mono text-fg">.github/workflows/ci.yml</code> runs typecheck, lint, unit and integration tests, the worker engine tests
              (real Chromium against a local test page) and the production build.
            </p>
          </Section>

          <Section id="deployment" title="Deployment">
            <p>
              The dashboard/API deploy to Vercel with root directory <code className="font-mono">apps/web</code> and build command{' '}
              <code className="font-mono">npm run build -w @tracezero/web</code>. Vercel only serves the dashboard and API; the API never launches a browser.
            </p>
            <p>
              The worker is a long-lived Node process. Run it from a container with Chromium installed (<code className="font-mono">apps/worker/Dockerfile</code>)
              on a host such as Railway, Fly.io, Render or a VM. Point <code className="font-mono">DATABASE_URL</code> at PostgreSQL (switch the Prisma provider to{' '}
              <code className="font-mono">postgresql</code>; the schema is provider-neutral), set <code className="font-mono">EVIDENCE_STORAGE=s3</code> with bucket
              credentials so both Vercel and the worker read the same evidence, and set the same <code className="font-mono">DATABASE_URL</code> and{' '}
              <code className="font-mono">EVIDENCE_STORAGE</code> values for both. Full steps are in <code className="font-mono">docs/deployment.md</code>.
            </p>
          </Section>

          <Section id="limits" title="Known limitations">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Only Chromium is supported. There is no cross-browser matrix, no scheduled runs and no email or webhook notifications.</li>
              <li>The database queue is designed for a small number of workers. If a worker process crashes mid-run, its execution stays <code className="font-mono">RUNNING</code>; cancel it from the UI or restart the worker and cancel. There is no automatic stale-job reclaim.</li>
              <li>DNS is validated before navigation and on every request, but the browser resolves DNS again itself. The remaining TOCTOU window is documented in the security model.</li>
              <li>The S3 storage adapter is implemented but local development uses the filesystem adapter. The PostgreSQL switch requires running migrations against your own PostgreSQL instance.</li>
              <li>Visual comparisons are pixel counts. Anti-aliasing and dynamic content can cause differences; use mask regions and thresholds.</li>
              <li>Retries apply only to non-assertion actions. There is no per-step parallel execution; steps always run in order.</li>
              <li>Demo login (<code className="font-mono">/api/auth/demo-login</code>) signs in to the seeded demo account. It is off by default in production; set <code className="font-mono">TRACEZERO_ENABLE_DEMO_LOGIN=true</code> only when a public demo should be reachable. Auth endpoints are rate limited per client address; see <code className="font-mono">docs/deployment.md</code>.</li>
              <li>No password reset or email verification. Accounts are local to the instance.</li>
            </ul>
            <p>
              Ready to try it? <Link href="/demo" className="font-medium text-accent hover:underline">Open the guided demo</Link>.
            </p>
          </Section>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
