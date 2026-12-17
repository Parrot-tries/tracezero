import { buildReport, type ExecutionReport } from '@tracezero/reporting';
import { parseExecutionConfig } from '@tracezero/journey-schema';
import { getOwnedExecution } from './access';

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

/** Build the structured report for an execution owned by the given user. */
export async function loadExecutionReport(userId: string, executionId: string): Promise<ExecutionReport> {
  const execution = await getOwnedExecution(userId, executionId);
  return buildReport({
    appUrl: appUrl(),
    execution: {
      id: execution.id,
      status: execution.status,
      triggerType: execution.triggerType,
      browser: execution.browser,
      browserVersion: execution.browserVersion,
      errorSummary: execution.errorSummary,
      errorCategory: execution.errorCategory,
      startedAt: execution.startedAt,
      finishedAt: execution.finishedAt,
      duration: execution.duration,
      createdAt: execution.createdAt,
      config: parseExecutionConfig(execution.config),
    },
    project: {
      id: execution.project.id,
      name: execution.project.name,
      baseUrl: execution.project.baseUrl,
      isDemo: execution.project.isDemo,
    },
    journey: {
      id: execution.journey.id,
      name: execution.journey.name,
      description: execution.journey.description,
      intentionalFailure: execution.journey.isIntentionalFailure,
    },
    steps: execution.steps.map((step) => ({
      id: step.id,
      stepIndex: step.stepIndex,
      stepKey: step.stepKey,
      actionType: step.actionType,
      status: step.status,
      duration: step.duration,
      target: step.target,
      expected: step.expected,
      actual: step.actual,
      errorMessage: step.errorMessage,
      errorCategory: step.errorCategory,
      startedAt: step.startedAt,
      finishedAt: step.finishedAt,
      note: step.note,
    })),
    evidence: execution.evidence.map((item) => ({
      id: item.id,
      executionId: item.executionId,
      stepId: item.stepId,
      stepKey: item.stepKey,
      evidenceType: item.evidenceType,
      mimeType: item.mimeType,
      createdAt: item.createdAt,
    })),
    consoleEvents: execution.consoleEvents.map((event) => ({
      level: event.level,
      message: event.message,
      location: event.location,
      createdAt: event.createdAt,
    })),
    networkEvents: execution.networkEvents.map((event) => ({
      url: event.url,
      method: event.method,
      statusCode: event.statusCode,
      failureReason: event.failureReason,
      resourceType: event.resourceType,
      createdAt: event.createdAt,
    })),
    comparisons: execution.comparisons.map((comparison) => ({
      id: comparison.id,
      baselineId: comparison.baselineId,
      evidenceId: comparison.evidenceId,
      stepKey: comparison.stepKey,
      changedPixelCount: comparison.changedPixelCount,
      changedPixelPercentage: comparison.changedPixelPercentage,
      threshold: comparison.threshold,
      status: comparison.status,
      diffImagePath: comparison.diffImagePath,
      baselineImagePath: comparison.baseline.imagePath,
      metadata: comparison.metadata,
      createdAt: comparison.createdAt,
    })),
  });
}
