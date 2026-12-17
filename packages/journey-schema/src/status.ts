/**
 * Explicit status machines. A finished state has no outgoing transitions, and
 * every transition made by the API or the worker is checked against these maps.
 */

export const EXECUTION_STATUSES = [
  'QUEUED',
  'RUNNING',
  'PASSED',
  'FAILED',
  'CANCELLED',
  'TIMED_OUT',
  'ERROR',
] as const;
export type ExecutionStatus = (typeof EXECUTION_STATUSES)[number];

export const TERMINAL_EXECUTION_STATUSES: readonly ExecutionStatus[] = [
  'PASSED',
  'FAILED',
  'CANCELLED',
  'TIMED_OUT',
  'ERROR',
];

export const EXECUTION_TRANSITIONS: Record<ExecutionStatus, readonly ExecutionStatus[]> = {
  QUEUED: ['RUNNING', 'CANCELLED', 'ERROR'],
  RUNNING: ['PASSED', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'ERROR'],
  PASSED: [],
  FAILED: [],
  CANCELLED: [],
  TIMED_OUT: [],
  ERROR: [],
};

export function isExecutionStatus(value: unknown): value is ExecutionStatus {
  return typeof value === 'string' && (EXECUTION_STATUSES as readonly string[]).includes(value);
}

export function isTerminalExecutionStatus(status: string): boolean {
  return (TERMINAL_EXECUTION_STATUSES as readonly string[]).includes(status);
}

export function canTransitionExecution(from: ExecutionStatus, to: ExecutionStatus): boolean {
  return EXECUTION_TRANSITIONS[from].includes(to);
}

export const STEP_STATUSES = ['PENDING', 'RUNNING', 'PASSED', 'FAILED', 'SKIPPED'] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export const STEP_TRANSITIONS: Record<StepStatus, readonly StepStatus[]> = {
  PENDING: ['RUNNING', 'SKIPPED'],
  RUNNING: ['PASSED', 'FAILED', 'SKIPPED'],
  PASSED: [],
  FAILED: [],
  SKIPPED: [],
};

export function isStepStatus(value: unknown): value is StepStatus {
  return typeof value === 'string' && (STEP_STATUSES as readonly string[]).includes(value);
}

export function canTransitionStep(from: StepStatus, to: StepStatus): boolean {
  return STEP_TRANSITIONS[from].includes(to);
}

export const TRIGGER_TYPES = ['MANUAL', 'API', 'DEMO', 'CI', 'CLI'] as const;
export type TriggerType = (typeof TRIGGER_TYPES)[number];

export const JOURNEY_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'] as const;
export type JourneyStatus = (typeof JOURNEY_STATUSES)[number];

export const ERROR_CATEGORIES = [
  'ASSERTION_FAILED',
  'ELEMENT_NOT_FOUND',
  'INVALID_SELECTOR',
  'NAVIGATION_ERROR',
  'TIMEOUT',
  'POLICY_VIOLATION',
  'CANCELLED',
  'BROWSER_ERROR',
  'INTERNAL_ERROR',
  'UNKNOWN',
] as const;
export type ErrorCategory = (typeof ERROR_CATEGORIES)[number];

/** Human labels used in the dashboard (never rely on color alone). */
export const ERROR_CATEGORY_LABELS: Record<ErrorCategory, string> = {
  ASSERTION_FAILED: 'Assertion failed',
  ELEMENT_NOT_FOUND: 'Element not found',
  INVALID_SELECTOR: 'Invalid selector',
  NAVIGATION_ERROR: 'Navigation error',
  TIMEOUT: 'Timeout',
  POLICY_VIOLATION: 'Blocked by URL policy',
  CANCELLED: 'Cancelled',
  BROWSER_ERROR: 'Browser error',
  INTERNAL_ERROR: 'Internal error',
  UNKNOWN: 'Unknown error',
};

export const EVIDENCE_TYPES = ['STEP_SCREENSHOT', 'FAILURE_SCREENSHOT', 'FINAL_SCREENSHOT', 'DIFF_IMAGE'] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const VISUAL_COMPARISON_STATUSES = ['MATCH', 'CHANGED'] as const;
export type VisualComparisonStatus = (typeof VISUAL_COMPARISON_STATUSES)[number];

/**
 * Execution result classification:
 * - PASSED: every executed step passed
 * - FAILED: a test-level failure (assertion, missing element, selector,
 *   navigation, policy violation)
 * - TIMED_OUT: the global execution limit was exceeded
 * - CANCELLED: cancellation by the user or the system
 * - ERROR: the infrastructure could not complete the execution
 */
export type EngineOutcome = 'PASSED' | 'FAILED' | 'TIMED_OUT' | 'CANCELLED' | 'ERROR';
