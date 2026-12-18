import './env';
import { REPO_ROOT } from './env';
import { createEvidenceStorageFromEnv } from '@tracezero/execution-engine';
import { prisma } from '@tracezero/database';
import { parseCleanupArgs, pruneOldExecutions, type CleanupCliOptions } from './retention';

/**
 * Evidence retention CLI.
 *
 * Usage:
 *   npm run cleanup -- --older-than-days 30 [--dry-run] [--project <id>] [--limit 1000] [--json]
 *
 * Deletes terminal executions older than the window together with their steps,
 * evidence rows, console/network events and visual comparisons, then deletes
 * the stored evidence/diff files. Baselines and queued/running executions are
 * never touched.
 */

const HELP = `TRACEZERO retention cleanup

Usage:
  npm run cleanup -- --older-than-days <days> [options]

Options:
  --older-than-days <days>   Delete terminal executions older than this (1-3650). Required.
  --dry-run                  Show what would be removed; delete nothing.
  --project <id>             Restrict cleanup to one project id.
  --limit <n>                Maximum executions handled in this run (1-10000, default 1000).
  --json                     Print the result as JSON.
  --help                     Show this help.

Only PASSED, FAILED, CANCELLED, TIMED_OUT and ERROR executions older than the
window are matched. QUEUED and RUNNING executions are never removed. Evidence
and diff files are deleted after their database rows are removed.
`;

function printHuman(options: CleanupCliOptions, result: Awaited<ReturnType<typeof pruneOldExecutions>>): void {
  const verb = result.dryRun ? 'Would remove' : 'Removed';
  process.stdout.write(`TRACEZERO retention cleanup — older than ${result.olderThanDays} day(s) (cutoff ${result.cutoff})\n`);
  process.stdout.write(
    `${verb} ${result.matchedCount} execution(s)${result.dryRun ? ' (dry run; nothing deleted)' : `, deleted ${result.deletedCount}, files deleted ${result.deletedFileCount}`}.\n`,
  );
  if (options.projectId) process.stdout.write(`Project filter: ${options.projectId}\n`);
  for (const candidate of result.candidates.slice(0, 50)) {
    process.stdout.write(
      `  - ${candidate.id}  project=${candidate.projectId}  status=${candidate.status}  created=${candidate.createdAt.toISOString()}  evidence=${candidate.evidenceCount}\n`,
    );
  }
  if (result.candidates.length > 50) process.stdout.write(`  ... ${result.candidates.length - 50} more\n`);
  if (result.failedFileDeletes.length > 0) {
    process.stdout.write(`Failed to delete ${result.failedFileDeletes.length} stored file(s):\n`);
    for (const key of result.failedFileDeletes) process.stdout.write(`  ! ${key}\n`);
  }
}

async function main(): Promise<number> {
  const parsed = parseCleanupArgs(process.argv.slice(2));
  if (!parsed.ok) {
    process.stderr.write(`[cleanup] ${parsed.error}\n`);
    process.stderr.write('Usage: npm run cleanup -- --older-than-days <days> [--dry-run] [--project <id>] [--limit <n>] [--json]\n');
    return 64;
  }
  const options = parsed.options;
  if (options.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (!process.env.DATABASE_URL) {
    process.stderr.write('[cleanup] DATABASE_URL is not set. Copy .env.example to .env in the repository root first.\n');
    return 1;
  }
  const storage = createEvidenceStorageFromEnv(process.env, REPO_ROOT);
  try {
    const result = await pruneOldExecutions(options, storage);
    if (options.json) {
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    } else {
      printHuman(options, result);
    }
    return result.failedFileDeletes.length > 0 ? 1 : 0;
  } catch (error) {
    process.stderr.write(`[cleanup] ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error('[cleanup] fatal error:', error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  });
