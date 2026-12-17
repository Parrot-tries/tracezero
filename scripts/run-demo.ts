import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Guided command-line demo: runs the example journeys against the demo store
 * with the same engine the worker uses. No database or dashboard is required.
 *
 *   npm run demo:run            # the 5 journeys that should pass
 *   npm run demo:run -- --all   # also the 2 intentionally failing journeys
 *
 * Environment: DEMO_APP_URL (default http://127.0.0.1:3001)
 */
const args = process.argv.slice(2);
const includeFailing = args.includes('--all');
const baseUrl = process.env.DEMO_APP_URL ?? 'http://127.0.0.1:3001';

const passing = [
  'homepage-navigation',
  'product-discovery',
  'add-to-cart',
  'form-validation',
  'complete-checkout',
];
const failing = ['expected-fail-missing-element', 'expected-fail-wrong-total'];
const names = includeFailing ? [...passing, ...failing] : passing;
const journeys = names.map((name) => `examples/journeys/${name}.json`).join(',');

const tsxCli = resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
if (!existsSync(tsxCli)) {
  console.error('tsx is not installed. Run "npm install" in the repository root first.');
  process.exit(1);
}

console.log(`[demo] running ${names.length} journey(s) against ${baseUrl}`);
const result = spawnSync(
  process.execPath,
  [tsxCli, 'apps/worker/src/cli.ts', '--journeys', journeys, '--base-url', baseUrl, '--out', 'verify-artifacts', '--allow-local'],
  { stdio: 'inherit', env: process.env },
);
if (includeFailing && result.status === 1) {
  console.log('[demo] Exit code 1 is expected here: the two intentional-failure journeys failed.');
  process.exit(0);
}
process.exit(result.status ?? 1);
