import Link from 'next/link';
import type { Metadata } from 'next';
import {
  ArrowRight,
  Camera,
  CircleCheck,
  FileJson,
  GitBranch,
  Globe,
  Image as ImageIcon,
  ListChecks,
  Monitor,
  Route,
  ScrollText,
  ShieldCheck,
  Terminal,
  Workflow,
  Wrench,
} from 'lucide-react';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { HeroPreview, type HeroPreviewData } from '@/components/landing/hero-preview';
import { Reveal } from '@/components/landing/reveal';
import { getCurrentUser } from '@/server/auth';
import { getLatestDemoExecution } from '@/server/queries';
import { formatDuration } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'TRACEZERO — Prove every user journey',
  description: 'Real browser verification. Actionable evidence. Fewer broken releases.',
};

export const dynamic = 'force-dynamic';

const PROBLEMS = [
  { title: 'Broken navigation', text: 'A link or redirect no longer reaches the page it promises.' },
  { title: 'Failed interactions', text: 'A button exists, but clicking it does nothing useful.' },
  { title: 'Incorrect page states', text: 'The page loads, but the title, total or confirmation is wrong.' },
  { title: 'Missing elements', text: 'A selector that used to match now matches nothing.' },
  { title: 'Console errors', text: 'Uncaught exceptions that never show up in a unit test.' },
  { title: 'Silent visual drift', text: 'A layout change slips into production because nobody looked.' },
];

const WORKFLOW = [
  {
    step: '01',
    title: 'Define the journey',
    text: 'Use the visual editor or a versioned JSON document. The strict schema validates every step before it can run.',
  },
  {
    step: '02',
    title: 'Queue an execution',
    text: 'The API validates ownership, the journey and every destination URL, then writes a QUEUED execution record. It never launches a browser.',
  },
  {
    step: '03',
    title: 'Real Chromium run',
    text: 'The worker claims the job, opens an isolated browser context, executes each step and persists results as they happen.',
  },
  {
    step: '04',
    title: 'Inspect the evidence',
    text: 'Screenshots, console events, failed requests, pass/fail assertions, visual differences and a printable report.',
  },
];

const FEATURES = [
  {
    icon: Route,
    title: 'Versioned journey schema',
    text: '15 supported actions, strict Zod validation, readable path-based errors and schema versioning. Unknown actions are rejected.',
  },
  {
    icon: Monitor,
    title: 'Isolated browser contexts',
    text: 'Every run launches its own Chromium context with a chosen viewport. No shared cookies or storage between runs.',
  },
  {
    icon: Camera,
    title: 'Real screenshot evidence',
    text: 'Failure screenshots, step screenshots and final captures, stored through a local or S3-compatible storage adapter.',
  },
  {
    icon: ListChecks,
    title: 'Honest status semantics',
    text: 'PASSED, FAILED, TIMED_OUT, CANCELLED and ERROR mean different things. Impossible transitions are rejected.',
  },
  {
    icon: ShieldCheck,
    title: 'URL and DNS policy',
    text: 'Only allowlisted origins run. Private, link-local and cloud metadata ranges are blocked before navigation and on every request.',
  },
  {
    icon: ImageIcon,
    title: 'Deterministic visual comparison',
    text: 'Approved baselines, changed-pixel counts, thresholds, masking and a diff image. No AI claims, just pixel measurements.',
  },
  {
    icon: ScrollText,
    title: 'Structured reports',
    text: 'Every execution produces a JSON report and a printable, escaped HTML report with stable identifiers.',
  },
  {
    icon: GitBranch,
    title: 'CI-ready runner',
    text: 'A standalone CLI runs selected journey files in GitHub Actions and exits non-zero when a required journey fails.',
  },
];

const ACTIONS = [
  'navigate', 'click', 'fill', 'select', 'check', 'uncheck', 'wait',
  'assertVisible', 'assertHidden', 'assertText', 'assertUrl', 'screenshot',
  'assertCount', 'assertEnabled', 'assertDisabled',
];

export default async function LandingPage() {
  const [user, latest] = await Promise.all([getCurrentUser().catch(() => null), getLatestDemoExecution()]);

  let preview: HeroPreviewData | null = null;
  if (latest) {
    const screenshot = latest.evidence.find((item) => item.evidenceType === 'STEP_SCREENSHOT' && item.stepKey) ?? latest.evidence[0];
    const screenshotStep = screenshot?.stepKey ? latest.steps.find((step) => step.stepKey === screenshot.stepKey) : null;
    preview = {
      executionId: latest.id,
      journeyName: latest.journeyName,
      status: latest.status,
      durationMs: latest.duration,
      steps: latest.steps.slice(0, 6).map((step) => ({
        index: step.stepIndex,
        action: step.actionType,
        label: step.label,
        status: step.status,
        target: step.target,
        duration: step.duration,
      })),
      totalSteps: latest.steps.length,
      screenshotUrl: screenshot ? `/api/demo/evidence/${screenshot.id}` : null,
      screenshotStepLabel: screenshotStep ? `Step ${screenshotStep.stepIndex + 1} · ${formatDuration(screenshotStep.duration)}` : null,
      consoleErrors: latest.consoleEvents.filter((event) => event.level === 'error').length,
      networkFailures: latest.networkEvents.length,
      real: true,
    };
  }

  return (
    <div className="min-h-screen bg-bg">
      <PublicNav user={user} />

      {/* 1. Hero */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
        <div className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[720px] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-[1200px] gap-12 px-4 pb-16 pt-14 sm:px-6 lg:grid-cols-[1.02fr_1fr] lg:items-center lg:pb-24 lg:pt-20">
          <Reveal>
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 font-mono text-[11px] text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
              Evidence-first browser verification
            </p>
            <h1 className="mt-6 text-balance text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              PROVE EVERY USER JOURNEY.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
              Real browser verification. Actionable evidence. Fewer broken releases.
            </p>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
              A passing unit test does not mean your application works for its users. TRACEZERO runs real journeys in Chromium and keeps the proof:
              step results, screenshots, console errors, failed requests and visual differences.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register" className="inline-flex h-11 items-center gap-2 rounded-md bg-fg px-5 text-sm font-semibold text-bg hover:bg-fg/85">
                Start testing
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
              <Link href="/demo" className="inline-flex h-11 items-center gap-2 rounded-md border border-line bg-surface px-5 text-sm font-semibold text-fg hover:bg-elevated">
                Explore the demo
              </Link>
            </div>
            <dl className="mt-9 grid max-w-lg grid-cols-3 gap-4 border-t border-line pt-5 text-xs">
              <div>
                <dt className="font-mono text-muted">ENGINE</dt>
                <dd className="mt-1 font-medium text-fg">Playwright + Chromium</dd>
              </div>
              <div>
                <dt className="font-mono text-muted">WORKER</dt>
                <dd className="mt-1 font-medium text-fg">Separate Node process</dd>
              </div>
              <div>
                <dt className="font-mono text-muted">REPORTS</dt>
                <dd className="mt-1 font-medium text-fg">JSON + printable HTML</dd>
              </div>
            </dl>
          </Reveal>
          <Reveal delay={0.1}>
            <HeroPreview preview={preview} />
          </Reveal>
        </div>
      </section>

      {/* 2. Problem */}
      <section id="problem" className="scroll-mt-20 border-b border-line py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <Reveal>
            <p className="font-mono text-xs uppercase tracking-widest text-accent">The gap</p>
            <h2 className="mt-3 max-w-2xl text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
              A passing unit test is not proof that the product works.
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
              Real users do not call functions. They click, type, wait and expect the page to respond. These are the failures TRACEZERO is built to
              expose, and to prove with evidence.
            </p>
          </Reveal>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PROBLEMS.map((item, index) => (
              <Reveal key={item.title} delay={index * 0.03}>
                <div className="h-full rounded-lg border border-line bg-surface p-5">
                  <h3 className="text-sm font-semibold text-fg">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{item.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Workflow */}
      <section id="workflow" className="scroll-mt-20 border-b border-line bg-surface py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <Reveal>
            <p className="font-mono text-xs uppercase tracking-widest text-accent">How it works</p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">From definition to reproducible evidence.</h2>
          </Reveal>
          <ol className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW.map((item, index) => (
              <Reveal key={item.step} delay={index * 0.05}>
                <li className="flex h-full flex-col rounded-lg border border-line bg-bg p-5">
                  <span className="font-mono text-xs text-accent">{item.step}</span>
                  <h3 className="mt-3 text-base font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{item.text}</p>
                </li>
              </Reveal>
            ))}
          </ol>
          <div className="mt-8 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-bg px-4 py-3 font-mono text-xs text-muted">
            <Workflow aria-hidden="true" className="h-4 w-4 text-accent" />
            <span>API validates &amp; queues</span>
            <span aria-hidden="true">→</span>
            <span>worker claims atomically</span>
            <span aria-hidden="true">→</span>
            <span>Chromium runs steps</span>
            <span aria-hidden="true">→</span>
            <span>evidence stored</span>
            <span aria-hidden="true">→</span>
            <span>report generated</span>
          </div>
        </div>
      </section>

      {/* 4. Features */}
      <section id="features" className="scroll-mt-20 border-b border-line py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <Reveal>
            <p className="font-mono text-xs uppercase tracking-widest text-accent">Capabilities</p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Engineered for trustworthy results.</h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
              No decorative dashboards around an empty backend. Every feature below is connected to the execution engine and persisted evidence.
            </p>
          </Reveal>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <Reveal key={feature.title} delay={(index % 4) * 0.04}>
                  <div className="h-full rounded-lg border border-line bg-surface p-5">
                    <Icon aria-hidden="true" className="h-4.5 w-4.5 text-accent" />
                    <h3 className="mt-3 text-sm font-semibold">{feature.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">{feature.text}</p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Evidence viewer preview */}
      <section className="border-b border-line bg-surface py-16 sm:py-20">
        <div className="mx-auto grid max-w-[1200px] gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
          <Reveal>
            <p className="font-mono text-xs uppercase tracking-widest text-accent">Evidence viewer</p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">When a step fails, the answer is already attached.</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Every failed step records its target, expected value, actual value, error category and a screenshot captured at the moment of failure. Zoom
              in, switch steps and download the PNG.
            </p>
            <ul className="mt-6 space-y-3 text-sm">
              {[
                'Step number, execution id and timestamp on every screenshot',
                'Failure screenshot plus optional screenshots on every passed step',
                'Browser console events filtered by errors, warnings or all',
                'Failed requests and HTTP 4xx/5xx responses without request bodies or headers',
                'Changed pixels and masked regions for baseline comparisons',
              ].map((line) => (
                <li key={line} className="flex gap-2.5">
                  <CircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  <span className="text-muted">{line}</span>
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="overflow-hidden rounded-xl border border-line bg-bg shadow-xl">
              <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                <span className="font-mono text-[11px] text-muted">evidence · step 12 · assertText</span>
                <span className="rounded-full border border-failure/30 bg-failure/10 px-2 py-0.5 text-[10px] font-semibold text-failure">Assertion failed</span>
              </div>
              {preview?.screenshotUrl ? (
                <div className="relative bg-elevated/30">
                  <img src={preview.screenshotUrl} alt="Screenshot from a real TRACEZERO demo execution" className="max-h-[360px] w-full object-cover object-top" loading="lazy" />
                  <span className="absolute bottom-2 left-2 rounded bg-black/75 px-2 py-1 font-mono text-[10px] text-white">demo evidence · {preview.journeyName}</span>
                </div>
              ) : (
                <div className="px-5 py-4">
                  <div className="rounded-md border border-failure/30 bg-failure/10 px-3 py-2 font-mono text-xs text-failure">
                    Expected &quot;$0.00&quot; but found &quot;$149.00&quot;
                  </div>
                  <div className="mt-3 rounded-md border border-line bg-surface p-4 text-xs text-muted">
                    <p className="font-mono text-fg">[data-testid=&apos;cart-total&apos;]</p>
                    <p className="mt-2">Screenshots are captured by Chromium at run time. Run the guided demo to generate real evidence, then this page shows the latest
                      demo screenshot.</p>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-3 divide-x divide-line border-t border-line text-center text-[11px]">
                <div className="px-2 py-2.5">
                  <p className="font-mono text-fg">expected</p>
                  <p className="mt-0.5 text-muted">&quot;$0.00&quot;</p>
                </div>
                <div className="px-2 py-2.5">
                  <p className="font-mono text-fg">actual</p>
                  <p className="mt-0.5 text-muted">&quot;$149.00&quot;</p>
                </div>
                <div className="px-2 py-2.5">
                  <p className="font-mono text-fg">category</p>
                  <p className="mt-0.5 text-muted">ASSERTION_FAILED</p>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 6. GitHub Actions */}
      <section className="border-b border-line py-16 sm:py-20">
        <div className="mx-auto grid max-w-[1200px] gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
          <Reveal>
            <p className="font-mono text-xs uppercase tracking-widest text-accent">Continuous integration</p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Fail the pull request, not the release.</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              The repository ships a reusable GitHub Actions workflow and a standalone CLI that uses the same execution engine as the worker. It builds the
              demo store, starts it, runs the journeys you select, uploads screenshots and reports, and exits non-zero when a journey fails.
            </p>
            <ul className="mt-5 space-y-2 text-sm text-muted">
              <li>· Choose journeys with the <code className="font-mono text-fg">journeys</code> workflow input (comma-separated example files)</li>
              <li>· Artifacts: <code className="font-mono text-fg">verify-artifacts/</code> with summary, JSON/HTML reports and PNG evidence</li>
              <li>· No secrets required; no cloud services needed</li>
            </ul>
            <Link href="/docs#ci" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
              Read the CI guide
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
              <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 font-mono text-[11px] text-muted">
                <Terminal aria-hidden="true" className="h-3.5 w-3.5" />
                .github/workflows/browser-verification.yml
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-[11.5px] leading-relaxed text-muted">
{`on:
  workflow_dispatch:
    inputs:
      journeys:
        description: 'Journey JSON files (comma separated)'
        default: 'examples/journeys/homepage-navigation.json,...'
  workflow_call:
    inputs:
      journeys: { type: string, required: false }

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npm run build -w @tracezero/demo
      - run: npm run verify -- --journeys "\${{ inputs.journeys }}"
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: tracezero-evidence
          path: verify-artifacts/`}
              </pre>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 7. Example execution */}
      <section className="border-b border-line bg-surface py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <Reveal>
            <p className="font-mono text-xs uppercase tracking-widest text-accent">Journey format</p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Plain JSON. Strict validation. No scripts.</h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
              A journey is a versioned JSON document. TRACEZERO never runs JavaScript from a journey; it only executes the {ACTIONS.length} supported actions.
            </p>
          </Reveal>
          <div className="mt-10 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
            <Reveal>
              <div className="overflow-hidden rounded-xl border border-line bg-bg">
                <div className="flex items-center justify-between border-b border-line px-4 py-2.5 font-mono text-[11px] text-muted">
                  <span>examples/journeys/add-to-cart.json</span>
                  <FileJson aria-hidden="true" className="h-3.5 w-3.5" />
                </div>
                <pre className="overflow-x-auto p-4 font-mono text-[11.5px] leading-relaxed text-muted">
{`{
  "version": 1,
  "name": "Add product to cart",
  "steps": [
    { "id": "step-1", "action": "navigate", "url": "/products/signal-keyboard" },
    { "id": "step-2", "action": "assertText",
      "selector": "[data-testid='product-title']",
      "expectedText": "Signal Mechanical Keyboard" },
    { "id": "step-3", "action": "click", "selector": "[data-testid='add-to-cart']" },
    { "id": "step-4", "action": "assertText",
      "selector": "[data-testid='cart-count']", "expectedText": "1" },
    { "id": "step-5", "action": "screenshot" }
  ]
}`}
                </pre>
                <div className="flex flex-wrap gap-1.5 border-t border-line px-4 py-3">
                  {ACTIONS.map((action) => (
                    <span key={action} className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10.5px] text-muted">
                      {action}
                    </span>
                  ))}
                </div>
              </div>
            </Reveal>
            <Reveal delay={0.08}>
              <div className="flex h-full flex-col rounded-xl border border-line bg-bg p-5">
                <h3 className="text-sm font-semibold">Latest demo execution</h3>
                {latest ? (
                  <>
                    <div className="mt-4 flex items-center justify-between gap-3">
                      <span className="truncate text-sm font-medium">{latest.journeyName}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${latest.status === 'PASSED' ? 'border-success/30 bg-success/10 text-success' : 'border-failure/30 bg-failure/10 text-failure'}`}>
                        {latest.status}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      {latest.id} · {formatDuration(latest.duration)} · {latest.steps.length} steps · {latest.evidence.length} evidence file(s)
                    </p>
                    {latest.errorSummary ? (
                      <p className="mt-3 rounded-md border border-failure/25 bg-failure/10 px-3 py-2 font-mono text-[11px] leading-relaxed text-failure">{latest.errorSummary}</p>
                    ) : null}
                    <p className="mt-3 text-xs text-muted">
                      This summary comes from a real execution in the seeded demo workspace. The guided demo explains how to reproduce it in about two minutes.
                    </p>
                    <Link href="/demo" className="mt-5 inline-flex h-9 items-center justify-center gap-2 rounded-md border border-line px-3.5 text-sm font-medium hover:bg-elevated">
                      Run the demo yourself
                      <ArrowRight aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  </>
                ) : (
                  <>
                    <p className="mt-3 text-sm leading-relaxed text-muted">
                      No demo execution exists yet. Seed the database, start the demo store and the worker, then run a journey from the guided demo. Real results
                      will appear here — nothing is fabricated.
                    </p>
                    <Link href="/demo" className="mt-5 inline-flex h-9 items-center justify-center gap-2 rounded-md border border-line px-3.5 text-sm font-medium hover:bg-elevated">
                      Open the guided demo
                      <ArrowRight aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  </>
                )}
                <div className="mt-auto pt-6">
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-muted">
                    <div className="rounded-md border border-line bg-surface px-3 py-2">
                      <span className="font-mono text-fg">PASSED</span> · every executed step passed
                    </div>
                    <div className="rounded-md border border-line bg-surface px-3 py-2">
                      <span className="font-mono text-fg">FAILED</span> · assertion or interaction failed
                    </div>
                    <div className="rounded-md border border-line bg-surface px-3 py-2">
                      <span className="font-mono text-fg">TIMED_OUT</span> · global limit exceeded
                    </div>
                    <div className="rounded-md border border-line bg-surface px-3 py-2">
                      <span className="font-mono text-fg">ERROR</span> · infrastructure could not run
                    </div>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 8. Architecture */}
      <section className="border-b border-line py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <Reveal>
            <p className="font-mono text-xs uppercase tracking-widest text-accent">Architecture</p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">A modular monolith with an isolated browser worker.</h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
              The dashboard and API never launch a browser. Vercel can host the dashboard; the worker runs as a long-lived Node process with Chromium. The job
              queue is the database, so local mode needs no external broker.
            </p>
          </Reveal>
          <Reveal delay={0.06}>
            <div className="mt-10 overflow-x-auto rounded-xl border border-line bg-surface p-5 sm:p-7">
              <div className="mx-auto grid min-w-[680px] max-w-4xl grid-cols-4 items-center gap-3 font-mono text-[11px]">
                <div className="rounded-lg border border-line bg-bg px-3 py-3 text-center">
                  <Globe aria-hidden="true" className="mx-auto mb-1.5 h-4 w-4 text-accent" />
                  Browser
                  <p className="mt-1 text-muted">user + developer</p>
                </div>
                <div className="rounded-lg border border-line bg-bg px-3 py-3 text-center">
                  <Wrench aria-hidden="true" className="mx-auto mb-1.5 h-4 w-4 text-accent" />
                  Next.js dashboard + API
                  <p className="mt-1 text-muted">apps/web · Vercel</p>
                </div>
                <div className="rounded-lg border border-line bg-bg px-3 py-3 text-center">
                  <Workflow aria-hidden="true" className="mx-auto mb-1.5 h-4 w-4 text-accent" />
                  Database + queue
                  <p className="mt-1 text-muted">SQLite / PostgreSQL</p>
                </div>
                <div className="rounded-lg border border-line bg-bg px-3 py-3 text-center">
                  <Monitor aria-hidden="true" className="mx-auto mb-1.5 h-4 w-4 text-accent" />
                  Worker + Chromium
                  <p className="mt-1 text-muted">apps/worker · Node host</p>
                </div>
                <div className="col-span-4 grid grid-cols-2 gap-3 border-t border-dashed border-line pt-3">
                  <div className="rounded-lg border border-line bg-bg px-3 py-3 text-center">
                    Evidence storage
                    <p className="mt-1 text-muted">local filesystem · S3-compatible</p>
                  </div>
                  <div className="rounded-lg border border-line bg-bg px-3 py-3 text-center">
                    JSON + HTML report
                    <p className="mt-1 text-muted">generated from persisted records</p>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 9. Documentation CTA */}
      <section className="border-b border-line bg-surface py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <Reveal>
            <div className="rounded-2xl border border-line bg-bg p-7 sm:p-10">
              <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                <div className="max-w-2xl">
                  <p className="font-mono text-xs uppercase tracking-widest text-accent">Read before you run</p>
                  <h2 className="mt-3 text-2xl font-semibold tracking-tight">Honest documentation, written from the implementation.</h2>
                  <p className="mt-3 text-sm leading-relaxed text-muted">
                    Setup, journey format, execution states, the URL security model, deployment topology and known limitations. If something is not
                    implemented, it is not documented as working.
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Link href="/docs" className="inline-flex h-10 items-center gap-2 rounded-md bg-fg px-4 text-sm font-semibold text-bg hover:bg-fg/85">
                    Open documentation
                    <ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                  <Link href="/demo" className="inline-flex h-10 items-center gap-2 rounded-md border border-line px-4 text-sm font-medium hover:bg-elevated">
                    Try the demo
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
