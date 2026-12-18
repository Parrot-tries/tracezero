/**
 * Bounded per-execution console/network event budgets.
 *
 * Pages can emit thousands of console messages or network requests; without a
 * ceiling the worker writes an unbounded number of rows per execution. The
 * default matches the CLI verifier (500 events per channel) and can be raised
 * or lowered per deployment via environment variables.
 */

export const DEFAULT_EVENT_LIMIT = 500;
export const MAX_EVENT_LIMIT = 5000;

/** Parse an event-limit override. Invalid values fall back to the default. */
export function resolveEventLimit(raw: string | undefined, fallback: number = DEFAULT_EVENT_LIMIT): number {
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return fallback;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value > MAX_EVENT_LIMIT) return fallback;
  return value;
}

export interface EventBudget {
  readonly limit: number;
  /** Reserve one storage slot; returns false once the limit is reached. */
  tryStore(): boolean;
  readonly stored: number;
  readonly dropped: number;
}

export function createEventBudget(limit: number): EventBudget {
  if (!Number.isInteger(limit) || limit < 0) {
    throw new RangeError('Event limit must be a non-negative integer.');
  }
  let stored = 0;
  let dropped = 0;
  return {
    limit,
    tryStore(): boolean {
      if (stored < limit) {
        stored += 1;
        return true;
      }
      dropped += 1;
      return false;
    },
    get stored(): number {
      return stored;
    },
    get dropped(): number {
      return dropped;
    },
  };
}
