import {
  authorizeUrl,
  resolveExecutionConfig,
  type ExecutionConfig,
  type JourneyDefinition,
  type ValidationIssue,
} from '@tracezero/journey-schema';

export interface JourneyPolicyCheck {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: string[];
  baseUrl: string;
}

/**
 * Check journey URLs against the project's URL policy.
 *
 * When `resolveDns` is true (used before queueing an execution), DNS is resolved
 * and private/metadata destinations are rejected immediately. When false (draft
 * validation) literal addresses and origins are still checked.
 */
export async function checkJourneyPolicy(
  journey: JourneyDefinition,
  projectBaseUrl: string,
  settingsRaw: string | null | undefined,
  options: { resolveDns: boolean; allowLocalOrigins: boolean },
): Promise<JourneyPolicyCheck> {
  const config: ExecutionConfig = resolveExecutionConfig(projectBaseUrl, settingsRaw);
  const errors: ValidationIssue[] = [];
  const warnings: string[] = [];
  let baseUrl = projectBaseUrl;
  try {
    baseUrl = journey.baseUrl ? new URL(journey.baseUrl, projectBaseUrl).toString() : projectBaseUrl;
  } catch {
    errors.push({ path: 'baseUrl', message: `baseUrl "${journey.baseUrl}" is not a valid URL.` });
    return { valid: false, errors, warnings, baseUrl: projectBaseUrl };
  }

  for (let index = 0; index < journey.steps.length; index += 1) {
    const step = journey.steps[index];
    if (step.action !== 'navigate') continue;
    let absolute: string;
    try {
      absolute = new URL(step.url ?? '', baseUrl).toString();
    } catch {
      errors.push({ path: `steps[${index}].url`, message: `"${step.url}" is not a valid URL.` });
      continue;
    }
    const decision = await authorizeUrl(
      absolute,
      {
        baseUrl: projectBaseUrl,
        allowedOrigins: config.allowedOrigins,
        allowLocalOrigins: options.allowLocalOrigins,
      },
      options.resolveDns ? {} : { resolveDns: false, base: baseUrl },
    );
    if (!decision.allowed) {
      errors.push({
        path: `steps[${index}].url`,
        message: decision.reason ?? 'URL is not allowed by the project URL policy.',
      });
    }
  }

  const hasScreenshotStep = journey.steps.some((step) => step.action === 'screenshot');
  if (!hasScreenshotStep && config.screenshotPolicy === 'failure') {
    warnings.push('No screenshot step in this journey. Add a screenshot step to capture visual baselines, or set the screenshot policy to "every-step".');
  }

  return { valid: errors.length === 0, errors, warnings, baseUrl };
}
