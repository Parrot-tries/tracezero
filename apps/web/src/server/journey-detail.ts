import { validateJourney, safeJsonParse, resolveExecutionConfig } from '@tracezero/journey-schema';
import { getOwnedJourney } from './access';
import { checkJourneyPolicy } from './journey-check';
import { listExecutionsForUser } from './queries';
import { allowLocalOrigins } from './storage';
import type { JourneyDetailDTO } from '@/lib/types';

export async function getJourneyDetailForUser(userId: string, journeyId: string): Promise<JourneyDetailDTO> {
  const journey = await getOwnedJourney(userId, journeyId);
  const parsed = validateJourney(safeJsonParse(journey.definition));
  const definition = parsed.ok ? parsed.journey : null;
  const executionConfig = resolveExecutionConfig(journey.project.baseUrl, journey.project.settings?.configuration ?? null);
  const recent = await listExecutionsForUser(userId, { journeyId: journey.id, pageSize: 5 });

  return {
    id: journey.id,
    projectId: journey.projectId,
    projectName: journey.project.name,
    projectBaseUrl: journey.project.baseUrl,
    projectIsDemo: journey.project.isDemo,
    name: journey.name,
    description: journey.description,
    status: journey.status,
    isIntentionalFailure: journey.isIntentionalFailure,
    stepCount: definition ? definition.steps.length : 0,
    updatedAt: journey.updatedAt.toISOString(),
    createdAt: journey.createdAt.toISOString(),
    lastExecution: null,
    definition,
    storedDefinitionRaw: journey.definition,
    validationErrors: parsed.ok ? [] : parsed.errors,
    allowedOrigins: executionConfig.allowedOrigins,
    executionConfig,
    recentExecutions: recent.items,
    activeBaselineCount: journey.baselines.length,
  };
}

export interface DefinitionCheck {
  valid: boolean;
  errors: Array<{ path: string; message: string }>;
  warnings: string[];
  baseUrl: string;
  journey: import('@tracezero/journey-schema').JourneyDefinition | null;
}

/** Validate a journey definition and its URLs against the project policy (offline, no DNS). */
export async function validateDefinitionOffline(
  rawDefinition: unknown,
  project: { baseUrl: string; settingsRaw?: string | null; settings?: { configuration: string } | null },
): Promise<DefinitionCheck> {
  const settingsRaw = project.settingsRaw ?? project.settings?.configuration ?? null;
  const parsed = validateJourney(rawDefinition);
  if (!parsed.ok) {
    return { valid: false, errors: parsed.errors, warnings: [], baseUrl: project.baseUrl, journey: null };
  }
  const policy = await checkJourneyPolicy(parsed.journey, project.baseUrl, settingsRaw, {
    resolveDns: false,
    allowLocalOrigins: allowLocalOrigins(),
  });
  return {
    valid: policy.valid,
    errors: policy.errors,
    warnings: policy.warnings,
    baseUrl: policy.baseUrl,
    journey: parsed.journey,
  };
}
