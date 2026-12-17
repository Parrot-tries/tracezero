import type {
  EngineOutcome,
  ErrorCategory,
  EvidenceType,
  ExecutionConfig,
  JourneyAction,
  StepStatus,
} from '@tracezero/journey-schema';
import type { Browser } from 'playwright';
import type { EvidenceStorage } from './storage';

export interface EvidenceUpload {
  /** Journey step id this evidence belongs to; null for execution-level evidence. */
  stepKey: string | null;
  evidenceType: EvidenceType;
  storagePath: string;
  mimeType: string;
  /** JSON string with details such as PNG width and height. */
  metadata: string | null;
  createdAt: Date;
}

export interface StepFinishedRecord {
  stepIndex: number;
  stepKey: string;
  actionType: JourneyAction;
  label: string | null;
  status: StepStatus;
  duration: number | null;
  target: string | null;
  expected: string | null;
  actual: string | null;
  errorMessage: string | null;
  errorCategory: ErrorCategory | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  note: string | null;
}

export interface ConsoleRecord {
  level: string;
  message: string;
  location: string | null;
  createdAt: Date;
}

export interface NetworkRecord {
  url: string;
  method: string;
  statusCode: number | null;
  failureReason: string | null;
  resourceType: string | null;
  createdAt: Date;
}

export interface RunHooks {
  onStarted?: (info: { startedAt: Date; browserVersion: string | null }) => Promise<void> | void;
  onStepStarted?: (info: { stepIndex: number; stepKey: string; actionType: JourneyAction; startedAt: Date }) => Promise<void> | void;
  onStepFinished?: (record: StepFinishedRecord) => Promise<void> | void;
  onEvidence?: (evidence: EvidenceUpload) => Promise<void> | void;
  onConsole?: (event: ConsoleRecord) => Promise<void> | void;
  onNetwork?: (event: NetworkRecord) => Promise<void> | void;
  /** Polled between steps and periodically while a step is in flight. */
  isCancelled?: () => Promise<boolean> | boolean;
}

export interface RunJourneyParams {
  executionId: string;
  journey: import('@tracezero/journey-schema').JourneyDefinition;
  projectBaseUrl: string;
  config: ExecutionConfig;
  storage: EvidenceStorage;
  hooks?: RunHooks;
  /** Whether loopback destinations are allowed for allowlisted origins. */
  allowLocalOrigins: boolean;
  /** Optional 0-based step index to start from. Earlier steps are recorded as SKIPPED. */
  startAtStepIndex?: number;
  /** Storage key prefix. Defaults to `executions/<executionId>`. */
  storagePrefix?: string;
  /** Test seams. */
  policyResolve?: (hostname: string) => Promise<string[]>;
  launchOptions?: Record<string, unknown>;
  chromiumExecutablePath?: string;
}

export interface RunJourneyResult {
  status: EngineOutcome;
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
  browserVersion: string | null;
  errorSummary: string | null;
  errorCategory: ErrorCategory | null;
}

/** Low-level helper exported for tests that want to launch Chromium directly. */
export type { Browser };
