import './env';
import { runWorker } from './run-worker';

runWorker().catch((error: unknown) => {
  console.error('[tracezero-worker] fatal error:', error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
