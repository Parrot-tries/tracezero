import type { ExecutionConfig, JourneyDefinition, ProjectSettings, ValidationIssue } from '@tracezero/journey-schema';

export interface UserDTO {
  id: string;
  email: string;
  name: string;
}

export interface ProjectSummaryDTO {
  id: string;
  name: string;
  description: string;
  baseUrl: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  settings: ProjectSettings;
  journeyCount: number;
  executionCount: number;
  passedCount: number;
  failedCount: number;
  successRate: number | null;
  lastExecutionAt: string | null;
}

export interface JourneySummaryDTO {
  id: string;
  projectId: string;
  projectName: string;
  projectIsDemo: boolean;
  name: string;
  description: string;
  status: string;
  isIntentionalFailure: boolean;
  stepCount: number;
  updatedAt: string;
  createdAt: string;
  lastExecution: {
    id: string;
    status: string;
    createdAt: string;
    duration: number | null;
  } | null;
}

export interface JourneyDetailDTO extends JourneySummaryDTO {
  definition: JourneyDefinition | null;
  storedDefinitionRaw: string;
  validationErrors: ValidationIssue[];
  projectBaseUrl: string;
  allowedOrigins: string[];
  executionConfig: ExecutionConfig;
  recentExecutions: ExecutionSummaryDTO[];
  activeBaselineCount: number;
}

export interface StepDTO {
  id: string;
  stepIndex: number;
  stepKey: string;
  actionType: string;
  label: string | null;
  status: string;
  duration: number | null;
  target: string | null;
  expected: string | null;
  actual: string | null;
  errorMessage: string | null;
  errorCategory: string | null;
  note: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  evidence: EvidenceDTO[];
}

export interface EvidenceDTO {
  id: string;
  executionId: string;
  stepId: string | null;
  stepKey: string | null;
  evidenceType: string;
  mimeType: string;
  metadata: string | null;
  createdAt: string;
  viewUrl: string;
  downloadUrl: string;
}

export interface ConsoleEventDTO {
  id: string;
  level: string;
  message: string;
  location: string | null;
  createdAt: string;
}

export interface NetworkEventDTO {
  id: string;
  url: string;
  method: string;
  statusCode: number | null;
  failureReason: string | null;
  resourceType: string | null;
  createdAt: string;
}

export interface ComparisonDTO {
  id: string;
  baselineId: string;
  evidenceId: string | null;
  stepKey: string;
  status: string;
  changedPixelCount: number;
  changedPixelPercentage: number;
  threshold: number;
  normalized: boolean | null;
  diffImageUrl: string | null;
  capturedImageUrl: string | null;
  baselineImageUrl: string;
  createdAt: string;
}

export interface ExecutionSummaryDTO {
  id: string;
  journeyId: string;
  journeyName: string;
  journeyIsIntentionalFailure: boolean;
  projectId: string;
  projectName: string;
  projectIsDemo: boolean;
  status: string;
  triggerType: string;
  browser: string;
  browserVersion: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  duration: number | null;
  errorSummary: string | null;
  errorCategory: string | null;
  cancelRequested: boolean;
  createdAt: string;
  failedStep: {
    stepIndex: number;
    actionType: string;
    errorCategory: string | null;
    errorMessage: string | null;
  } | null;
}

export interface ExecutionDetailDTO extends ExecutionSummaryDTO {
  config: ExecutionConfig | null;
  journeyDescription: string;
  projectBaseUrl: string;
  startAtStepIndex: number | null;
  steps: StepDTO[];
  evidence: EvidenceDTO[];
  consoleEvents: ConsoleEventDTO[];
  networkEvents: NetworkEventDTO[];
  comparisons: ComparisonDTO[];
  reportJsonUrl: string;
  reportHtmlUrl: string;
}

export interface BaselineDTO {
  id: string;
  journeyId: string;
  journeyName: string;
  projectId: string;
  projectName: string;
  projectIsDemo: boolean;
  stepKey: string;
  label: string | null;
  width: number;
  height: number;
  active: boolean;
  approvedBy: string;
  approvedByName: string;
  sourceExecutionId: string | null;
  sourceEvidenceId: string | null;
  createdAt: string;
  imageUrl: string;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface WorkerStatusDTO {
  online: boolean;
  lastSeenAt: string | null;
  activeWorkers: number;
  currentExecutions: string[];
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
