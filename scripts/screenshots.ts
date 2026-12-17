import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, request, type BrowserContext } from 'playwright';

/**
 * Capture documentation screenshots from a running TRACEZERO stack:
 *   web (http://127.0.0.1:3000), demo store (http://127.0.0.1:3001), worker.
 *
 * Usage: npx tsx scripts/screenshots.ts
 * Output: docs/screenshots/*.png
 *
 * Screenshots show real data from the seeded demo workspace. Run the guided
 * demo first (or use `npm run demo:run -- --all` plus at least one dashboard
 * run) so reports and baselines exist.
 */
const WEB = (process.env.SCREENSHOT_WEB_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const DEMO = (process.env.DEMO_APP_URL ?? 'http://127.0.0.1:3001').replace(/\/$/, '');
const OUT = resolve(process.cwd(), 'docs/screenshots');

interface Api {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
}

function client(base: string, cookie: string): Api {
  const headers = { Cookie: cookie, Accept: 'application/json' };
  const parse = async <T>(response: Response): Promise<T> => {
    if (!response.ok) throw new Error(`${response.url} returned HTTP ${response.status}`);
    return (await response.json()) as T;
  };
  return {
    get: async <T>(path: string) => parse<T>(await fetch(base + path, { headers })),
    post: async <T>(path: string, body?: unknown) =>
      parse<T>(
        await fetch(base + path, {
          method: 'POST',
          headers: { ...headers, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
      ),
  };
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });

  // Sign in as the seeded demo user and reuse the session cookie in Chromium.
  const apiContext = await request.newContext({ baseURL: WEB });
  const login = await apiContext.post('/api/auth/demo-login');
  if (!login.ok()) throw new Error(`Demo login failed with HTTP ${login.status()}. Is the web server running and seeded?`);
  const cookies = await apiContext.storageState();
  const cookieHeader = cookies.cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
  const api = client(WEB, cookieHeader);

  const { projects } = await api.get<{ projects: Array<{ id: string; isDemo: boolean }> }>('/api/projects');
  const demoProject = projects.find((project) => project.isDemo);
  if (!demoProject) throw new Error('Seeded demo project not found.');
  const { journeys } = await api.get<{ journeys: Array<{ id: string; name: string }> }>(`/api/projects/${demoProject.id}/journeys`);
  const editorJourney = journeys.find((journey) => /add product to cart/i.test(journey.name)) ?? journeys[0];

  const browser = await chromium.launch({ headless: true });
  const anon: BrowserContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const signedIn: BrowserContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    storageState: cookies,
  });

  async function shot(context: BrowserContext, name: string, url: string, options: { waitFor?: string; settleMs?: number } = {}) {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
    if (options.waitFor) await page.waitForSelector(options.waitFor, { timeout: 15_000 }).catch(() => undefined);
    await page.waitForTimeout(options.settleMs ?? 900);
    await page.screenshot({ path: resolve(OUT, `${name}.png`) });
    await page.close();
    console.log(`captured ${name}.png`);
  }

  // Public pages (signed out).
  await shot(anon, '01-landing', `${WEB}/`, { settleMs: 1400 });
  await shot(anon, '02-guided-demo', `${WEB}/demo`, { settleMs: 1000 });
  await shot(anon, '03-demo-store', `${DEMO}/`, { settleMs: 900 });
  await shot(anon, '04-docs', `${WEB}/docs`, { settleMs: 700 });

  // Dashboard pages (signed in as the demo user).
  await shot(signedIn, '05-overview', `${WEB}/overview`, { settleMs: 1200 });
  await shot(signedIn, '06-projects', `${WEB}/projects`, { settleMs: 800 });
  await shot(signedIn, '07-project-detail', `${WEB}/projects/${demoProject.id}`, { settleMs: 900 });
  await shot(signedIn, '08-journeys', `${WEB}/journeys`, { settleMs: 700 });
  await shot(signedIn, '09-journey-editor', `${WEB}/journeys/${editorJourney.id}`, { waitFor: '[data-testid="validation-panel"]', settleMs: 900 });
  await shot(signedIn, '10-executions', `${WEB}/executions`, { settleMs: 700 });

  // Latest finished PASSED and FAILED demo executions, if they exist.
  const failed = await api.get<{ items: Array<{ id: string }> }>(`/api/executions?status=FAILED&projectId=${demoProject.id}&pageSize=1`).catch(() => ({ items: [] }));
  const passed = await api.get<{ items: Array<{ id: string }> }>(`/api/executions?status=PASSED&projectId=${demoProject.id}&pageSize=1`).catch(() => ({ items: [] }));
  if (failed.items[0]) {
    await shot(signedIn, '11-failed-execution-report', `${WEB}/executions/${failed.items[0].id}`, { waitFor: '[data-testid="error-summary"]', settleMs: 1200 });
  }
  if (passed.items[0]) {
    await shot(signedIn, '12-passed-execution-report', `${WEB}/executions/${passed.items[0].id}`, { settleMs: 1200 });
  }
  await shot(signedIn, '13-baselines', `${WEB}/baselines`, { settleMs: 800 });
  await shot(signedIn, '14-settings', `${WEB}/settings`, { settleMs: 700 });

  await browser.close();
  await apiContext.dispose();
  console.log(`screenshots written to ${OUT}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
