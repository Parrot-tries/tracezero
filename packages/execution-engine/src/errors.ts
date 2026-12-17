import { isAssertionAction, type ErrorCategory, type JourneyAction } from '@tracezero/journey-schema';

export interface StepErrorInfo {
  category: ErrorCategory;
  message: string;
}

export interface ClassifyContext {
  action: JourneyAction;
  selector?: string;
  timeoutMs?: number;
  /** True when the main-frame document request was blocked by the URL policy. */
  blockedDocument?: boolean;
  blockedReason?: string;
}

/**
 * Map a Playwright error to a meaningful category and a readable message.
 * This is rule-based and deterministic; it never hides the original message.
 */
export function classifyStepError(error: unknown, ctx: ClassifyContext): StepErrorInfo {
  const raw = error instanceof Error ? error.message : String(error);
  const firstLine = raw.split('\n')[0]?.trim() ?? raw;
  const name = error instanceof Error ? error.name : '';
  const action = ctx.action;

  if (ctx.blockedDocument) {
    return {
      category: 'POLICY_VIOLATION',
      message: ctx.blockedReason
        ? `Navigation was blocked by the URL policy: ${ctx.blockedReason}`
        : 'Navigation was blocked by the URL policy.',
    };
  }

  if (/while parsing selector|is not a valid selector|Unexpected token .*selector|Unknown engine .* while parsing|Expected .* but .* selector/i.test(raw)) {
    return {
      category: 'INVALID_SELECTOR',
      message: `Invalid selector${ctx.selector ? ` "${ctx.selector}"` : ''}: ${firstLine}`,
    };
  }

  if (/net::ERR_|NS_ERROR_|page\.goto/.test(raw)) {
    return {
      category: 'NAVIGATION_ERROR',
      message: `Navigation failed: ${firstLine}`,
    };
  }

  if (name === 'TimeoutError' || /Timeout \d+ms exceeded|exceeded|timed out/i.test(firstLine)) {
    if (isAssertionAction(action)) {
      return {
        category: 'ASSERTION_FAILED',
        message: `Assertion did not pass within ${ctx.timeoutMs ?? 0} ms: ${firstLine}`,
      };
    }
    return {
      category: 'ELEMENT_NOT_FOUND',
      message: `Element${ctx.selector ? ` "${ctx.selector}"` : ''} was not found or not actionable within ${ctx.timeoutMs ?? 0} ms: ${firstLine}`,
    };
  }

  if (/Target page, context or browser has been closed|Target closed|Browser has been closed|browser has disconnected|Page crashed/i.test(raw)) {
    return {
      category: 'BROWSER_ERROR',
      message: `Browser error: ${firstLine}`,
    };
  }

  return {
    category: 'UNKNOWN',
    message: `${action} failed: ${raw.slice(0, 1000)}`,
  };
}
